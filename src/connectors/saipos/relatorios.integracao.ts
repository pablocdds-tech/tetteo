import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { SaiposClient, SaiposError, type Period } from "./client";
import {
  reprocessarPeriodo,
  sincronizarRelatorios,
  solicitarHistorico,
} from "./sincronizar-relatorios";

const url = new URL(process.env.DATABASE_URL ?? "");
if (
  process.env.NODE_ENV !== "test" ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Testes Saipos exigem banco local exclusivo _test.");
delete process.env.SAIPOS_DETAILS_ENABLED;
delete process.env.SAIPOS_REVIEW_DAYS;
after(() => db.$disconnect());

const loja = () => 1_000_000 + Math.floor(Math.random() * 1_000_000_000);
async function vincular(organizacaoId: string) {
  const unidade = await db.unidade.create({
    data: { organizacaoId, nome: "Teste", codigo: "rel-" + randomUUID() },
  });
  return db.saiposVinculo.create({
    data: {
      organizacaoId,
      unidadeId: unidade.id,
      lojaSaiposId: loja(),
      cursor: "2026-12-20T10:00:00",
      coberturaDesde: "2026-12-01",
    },
  });
}

// API SIMULADA: filtra por turno/vencimento como a documentação descreve.
type Simulada = { shift_date: string } & Record<string, unknown>;
function api(lojaId: number) {
  const estado = {
    vendas: [] as Simulada[],
    lancamentos: [] as ({ date: string } & Record<string, unknown>)[],
    falha: null as ((p: Period, tipo: string) => Error | null) | null,
    consultas: [] as Period[],
    pausa: false,
  };
  const dentro = (d: string, p: Period) =>
    p.column === "updated_at" ||
    (d >= p.start.slice(0, 10) && d <= p.end.slice(0, 10));
  const consultar = (p: Period, tipo: string) => {
    estado.consultas.push(p);
    const erro = estado.falha?.(p, tipo);
    if (erro) throw erro;
  };
  const cliente = {
    emPausa: () => estado.pausa,
    completeSales: async (p: Period, id: number) => {
      assert.equal(id, lojaId);
      consultar(p, "vendas");
      return estado.vendas
        .filter((v) => dentro(v.shift_date, p))
        .map((v) => ({ ...v }));
    },
    financialEntries: async (p: Period) => {
      consultar(p, "financeiro");
      return estado.lancamentos.filter((l) => dentro(l.date, p));
    },
  } as unknown as SaiposClient;
  const venda = (id_sale: number, shift_date: string, extra = {}) => ({
    id_store: lojaId,
    id_sale,
    total_amount: 100,
    id_sale_type: 1,
    partner_sale: null,
    canceled: "N",
    shift_date,
    created_at: `${shift_date}T20:00:00`,
    updated_at: `${shift_date}T21:00:00`,
    delivery: { delivery_fee: 8, district: "Centro" },
    payments: [
      { payment_amount: 60, desc_store_payment_type: "Pix" },
      { payment_amount: 40, desc_store_payment_type: "Dinheiro" },
    ],
    ...extra,
  });
  return { estado, cliente, venda };
}

test("recente: reimporta sem duplicar, aplica cancelamento, ignora versão antiga e isola lojas", async () => {
  const org = await db.organizacao.create({
    data: { nome: "Relatórios", slug: randomUUID() },
  });
  const a = await vincular(org.id),
    b = await vincular(org.id);
  const { estado, cliente, venda } = api(a.lojaSaiposId);
  const inicio = new Date("2026-12-21T12:00:00-03:00");
  const depois = (min: number) => new Date(inicio.getTime() + min * 60000);
  estado.vendas = [
    // Criada às 00h30 do dia 21, mas do turno do dia 20.
    venda(1, "2026-12-20", {
      created_at: "2026-12-21T00:30:00",
      updated_at: "2026-12-21T00:40:00",
    }),
  ];
  estado.lancamentos = [
    {
      id_store: a.lojaSaiposId,
      id_store_fin_transaction: 7,
      amount: -50,
      date: "2026-12-20",
      paid: "Y",
      created_at: "2026-12-20T10:00:00",
      updated_at: "2026-12-20T10:00:00",
    },
  ];
  await sincronizarRelatorios(a.id, cliente, inicio);
  assert.deepEqual(await sincronizarRelatorios(a.id, cliente, depois(5)), {
    ignorada: true,
  });
  await sincronizarRelatorios(a.id, cliente, depois(31));
  const escopo = { organizacaoId: org.id, unidadeId: a.unidadeId };
  const ler = () =>
    db.saiposVenda.findMany({
      where: escopo,
      include: { complemento: { include: { pagamentos: true } } },
    });
  let vendas = await ler();
  assert.equal(vendas.length, 1);
  assert.equal(vendas[0].dataTurno, "2026-12-20");
  assert.equal(vendas[0].complemento?.pagamentos.length, 2);
  assert.equal(vendas[0].complemento?.entregaCentavos, 800);
  assert.equal(await db.saiposLancamento.count({ where: escopo }), 1);

  estado.vendas = [
    venda(1, "2026-12-20", {
      canceled: "Y",
      updated_at: "2026-12-21T12:40:00",
      payments: [],
    }),
  ];
  await sincronizarRelatorios(a.id, cliente, depois(62));
  // Resposta atrasada, mais antiga que a gravada: não pode ressuscitar a venda.
  estado.vendas = [venda(1, "2026-12-20")];
  await sincronizarRelatorios(a.id, cliente, depois(93));
  vendas = await ler();
  assert.equal(vendas.length, 1);
  assert.equal(vendas[0].cancelada, true);
  assert.equal(vendas[0].complemento?.pagamentos.length, 0);

  assert.equal(
    await db.saiposVenda.count({ where: { unidadeId: b.unidadeId } }),
    0,
  );
  estado.vendas = [venda(2, "2026-12-20", { id_store: b.lojaSaiposId })];
  await sincronizarRelatorios(a.id, cliente, depois(124));
  assert.equal((await ler()).length, 1, "venda de outra loja é recusada");
  assert.equal(
    (
      await db.saiposPeriodo.findFirstOrThrow({
        where: { ...escopo, origem: "RECENTE", tipo: "VENDAS" },
      })
    ).estado,
    "ERRO",
  );
});

test("vencimento futuro de conta antiga entra, uma leitura por dia", async () => {
  const org = await db.organizacao.create({
    data: { nome: "Relatórios", slug: randomUUID() },
  });
  const v = await vincular(org.id);
  const { estado, cliente } = api(v.lojaSaiposId);
  estado.lancamentos = [
    {
      id_store: v.lojaSaiposId,
      id_store_fin_transaction: 9,
      amount: -80,
      date: "2027-06-10",
      paid: "N",
      created_at: "2026-01-05T10:00:00",
      updated_at: "2026-01-05T10:00:00",
    },
  ];
  // O simulador devolve tudo em updated_at; aqui a conta antiga não mudou.
  const original = cliente.financialEntries.bind(cliente);
  cliente.financialEntries = async (p, id) =>
    p.column === "updated_at" ? [] : original(p, id);
  const agora = new Date("2026-12-21T12:00:00-03:00");
  const futuras = () =>
    estado.consultas.filter((c) => c.end.startsWith("2027-")).length;
  await sincronizarRelatorios(v.id, cliente, agora);
  assert.equal(
    (
      await db.saiposLancamento.findFirstOrThrow({
        where: { unidadeId: v.unidadeId },
      })
    ).vencimento,
    "2027-06-10",
  );
  assert.equal(futuras(), 1);
  await sincronizarRelatorios(
    v.id,
    cliente,
    new Date(agora.getTime() + 31 * 60000),
  );
  assert.equal(futuras(), 1);
});

test("falha no recente preserva cursor; financeiro com erro não perde as vendas", async () => {
  const org = await db.organizacao.create({
    data: { nome: "Relatórios", slug: randomUUID() },
  });
  const v = await vincular(org.id);
  const { estado, cliente, venda } = api(v.lojaSaiposId);
  estado.vendas = [venda(1, "2026-12-20")];
  estado.falha = (_p, tipo) =>
    tipo === "financeiro"
      ? new SaiposError("temporary", "Falha simulada.")
      : null;
  const agora = new Date("2026-12-21T12:00:00-03:00");
  await sincronizarRelatorios(v.id, cliente, agora);
  let vinculo = await db.saiposVinculo.findUniqueOrThrow({
    where: { id: v.id },
  });
  assert.equal(vinculo.relatoriosCursor, null);
  assert.equal(vinculo.relatoriosSucessoEm, null);
  assert.equal(vinculo.relatoriosDono, null);
  assert.equal(
    await db.saiposVenda.count({ where: { unidadeId: v.unidadeId } }),
    1,
  );
  estado.falha = null;
  await sincronizarRelatorios(
    v.id,
    cliente,
    new Date(agora.getTime() + 31 * 60000),
  );
  vinculo = await db.saiposVinculo.findUniqueOrThrow({ where: { id: v.id } });
  assert.equal(vinculo.relatoriosCursor, "2026-12-21T12:31:00");
});

test("histórico: buraco com erro não conta como coberto e é retomado", async () => {
  const org = await db.organizacao.create({
    data: { nome: "Relatórios", slug: randomUUID() },
  });
  const usuario = await db.usuario.create({
    data: { nome: "Diretor", email: `${randomUUID()}@teste.local` },
  });
  const v = await vincular(org.id);
  const escopo = { organizacaoId: org.id, unidadeId: v.unidadeId };
  const { estado, cliente, venda } = api(v.lojaSaiposId);
  const agora = new Date();
  // Períodos relativos a hoje; a cobertura começa há 10 dias.
  const dias = (n: number) =>
    new Date(agora.getTime() - 3 * 3600000 - n * 86400000)
      .toISOString()
      .slice(0, 10);
  await db.saiposVinculo.update({
    where: { id: v.id },
    data: { coberturaDesde: dias(10), relatoriosTentativaEm: agora },
  });
  const criados = await solicitarHistorico(escopo, dias(45), usuario.id, agora);
  assert.equal(criados, 6);
  assert.equal(
    await solicitarHistorico(escopo, dias(45), usuario.id, agora),
    0,
    "repetir o pedido não duplica",
  );
  estado.vendas = [1, 20, 40].map((n, i) => venda(i + 1, dias(n)));
  const meio = await db.saiposPeriodo.findFirstOrThrow({
    where: { ...escopo, tipo: "VENDAS", de: dias(30) },
  });
  estado.falha = (p, tipo) =>
    tipo === "vendas" && p.start.startsWith(meio.de)
      ? new SaiposError("temporary", "Falha simulada.")
      : null;
  await sincronizarRelatorios(v.id, cliente, agora);
  await sincronizarRelatorios(v.id, cliente, agora);
  const ler = async () => ({
    vinculo: await db.saiposVinculo.findUniqueOrThrow({ where: { id: v.id } }),
    meio: await db.saiposPeriodo.findUniqueOrThrow({ where: { id: meio.id } }),
  });
  let atual = await ler();
  assert.equal(atual.meio.estado, "ERRO");
  assert.equal(atual.meio.concluidoEm, null);
  assert.equal(atual.vinculo.coberturaDesde, dias(15));
  for (const c of estado.consultas)
    assert.ok(Date.parse(c.end) - Date.parse(c.start) < 15 * 86400000);

  estado.falha = null;
  assert.equal(await reprocessarPeriodo(escopo, meio.id, usuario.id), true);
  assert.equal(
    await reprocessarPeriodo(
      { ...escopo, unidadeId: "outra" },
      meio.id,
      usuario.id,
    ),
    false,
  );
  await sincronizarRelatorios(v.id, cliente, agora);
  atual = await ler();
  assert.equal(atual.meio.estado, "CONCLUIDO");
  assert.equal(atual.vinculo.coberturaDesde, dias(45));
  assert.equal(
    await db.saiposVenda.count({ where: { unidadeId: v.unidadeId } }),
    3,
  );
});

test("período vazio fica incompleto; limite da API pausa sem gastar tentativa; queda é retomada", async () => {
  const org = await db.organizacao.create({
    data: { nome: "Relatórios", slug: randomUUID() },
  });
  const v = await vincular(org.id);
  const escopo = { organizacaoId: org.id, unidadeId: v.unidadeId };
  const { estado, cliente } = api(v.lojaSaiposId);
  const agora = new Date();
  await db.saiposVinculo.update({
    where: { id: v.id },
    data: { relatoriosTentativaEm: agora },
  });
  const periodo = await db.saiposPeriodo.create({
    data: {
      ...escopo,
      tipo: "VENDAS",
      origem: "HISTORICO",
      de: "2026-11-16",
      ate: "2026-11-30",
    },
  });
  const ler = () =>
    db.saiposPeriodo.findUniqueOrThrow({ where: { id: periodo.id } });
  estado.falha = () => new SaiposError("rate_limit", "Limite simulado.", 429);
  await sincronizarRelatorios(v.id, cliente, agora);
  assert.equal((await ler()).estado, "ERRO");
  assert.equal((await ler()).execucoes, 0);
  assert.deepEqual(await sincronizarRelatorios(v.id, cliente, agora), {
    ignorada: true,
  });

  // Processo caiu com o período em EXECUTANDO.
  estado.falha = null;
  await db.saiposVinculo.update({
    where: { id: v.id },
    data: { relatoriosPausaAte: null },
  });
  await db.saiposPeriodo.update({
    where: { id: periodo.id },
    data: { estado: "EXECUTANDO" },
  });
  const mais = (min: number) => new Date(agora.getTime() + min * 60000);
  await sincronizarRelatorios(v.id, cliente, agora);
  assert.equal((await ler()).estado, "ERRO");
  await db.saiposVinculo.update({
    where: { id: v.id },
    data: { relatoriosTentativaEm: mais(35) },
  });
  await sincronizarRelatorios(v.id, cliente, mais(35));
  const final = await ler();
  assert.equal(final.estado, "INCOMPLETO");
  assert.equal(final.concluidoEm, null);
  assert.equal(
    (await db.saiposVinculo.findUniqueOrThrow({ where: { id: v.id } }))
      .coberturaDesde,
    "2026-12-01",
  );
});

test("relatórios esperam a pausa aberta por outra consulta sem perder a vez", async () => {
  const org = await db.organizacao.create({
    data: { nome: "Saipos Test", slug: randomUUID() },
  });
  const v = await vincular(org.id);
  const { estado, cliente } = api(v.lojaSaiposId);
  estado.pausa = true;
  assert.deepEqual(await sincronizarRelatorios(v.id, cliente), {
    ignorada: true,
  });
  const durante = await db.saiposVinculo.findUniqueOrThrow({
    where: { id: v.id },
  });
  assert.equal(estado.consultas.length, 0);
  assert.equal(durante.relatoriosTentativaEm, null);
  assert.equal(durante.relatoriosPausaAte, null);
  assert.equal(durante.relatoriosDono, null, "libera a concessão");

  estado.pausa = false;
  assert.deepEqual(await sincronizarRelatorios(v.id, cliente), {
    ignorada: false,
  });
  assert.ok(estado.consultas.length > 0);
});
