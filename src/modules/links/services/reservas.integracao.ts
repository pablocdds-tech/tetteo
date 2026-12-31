import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { bookedPartySize } from "@/server/atendimento-reservas";
import { db } from "@/server/db";
import { conteudoInicial } from "../pagina/inicial";
import type { DadosDaReserva } from "../pagina/reservas";
import type { ConfiguracaoDoSite } from "../pagina/types";
import {
  avisar,
  avisarMudanca,
  escolherNumero,
  listarNumeros,
  numeroAindaServe,
  rodarLembretes,
  type Enviar,
} from "./avisos";
import {
  abrirCurriculo,
  excluirCandidatura,
  listarCandidaturas,
  mudarCandidatura,
  receberCandidatura,
} from "./candidaturas";
import {
  cancelarPeloCliente,
  consultarReserva,
  criarBloqueio,
  criarReserva,
  horariosLivres,
  mudarReserva,
  removerBloqueio,
  reservasDoDia,
} from "./reservas";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Este teste exige PostgreSQL local exclusivo _test.");

// Segunda-feira, 10h em Fortaleza.
const AGORA = new Date("2027-03-01T13:00:00Z");
const DIA = "2027-03-05";
let pasta = "";
before(async () => {
  pasta = await mkdtemp(path.join(tmpdir(), "links-"));
  process.env.ARQUIVOS_DIR = pasta;
});
beforeEach(() => db.linksPagina.updateMany({ data: { publicada: false } }));
after(async () => {
  await db.linksPagina.updateMany({ data: { publicada: false } });
  await rm(pasta, { recursive: true, force: true });
  await db.$disconnect();
});

/** Duas mesas de quatro lugares que se juntam, 18h às 23h todo dia. */
function conteudo(): ConfiguracaoDoSite {
  const cfg = conteudoInicial("Rede fictícia", "Loja fictícia");
  cfg.lojas[0] = {
    ...cfg.lojas[0],
    horarios: [0, 1, 2, 3, 4, 5, 6].map((dia) => ({
      dia,
      salao: [{ abre: "18:00", fecha: "23:00" }],
    })),
    canais: { whatsapp: { numero: "84990000000" } },
    reservas: {
      ativa: true,
      mesas: [
        { id: "M01", lugares: 4, juntaCom: ["M02"] },
        { id: "M02", lugares: 4 },
      ],
      duracaoMin: 90,
      intervaloMin: 0,
      passoMin: 30,
      antecedenciaMinMin: 60,
      antecedenciaMaxDias: 30,
      grupoMaximo: 8,
      toleranciaMin: 15,
    },
  };
  cfg.vagas = {
    ativa: true,
    titulo: "Trabalhe com a gente",
    cargos: ["Atendente"],
    turnos: ["Noite"],
    consentimento: "Autorizo o uso na seleção.",
  };
  return cfg;
}
async function cenario(permissoes = ["*"]) {
  const org = await db.organizacao.create({
    data: { nome: "Rede fictícia", slug: `links-res-${randomUUID()}` },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja fictícia", codigo: "A" },
  });
  const usuario = await db.usuario.create({
    data: {
      nome: "Recepção fictícia",
      email: `${randomUUID()}@example.invalid`,
      status: "ATIVO",
    },
  });
  const ctx: ContextoSessao = {
    usuario: { ...usuario, avatarUrl: null },
    organizacao: { id: org.id, nome: org.nome },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade],
    podeVerRedeInteira: false,
    ehDiretor: permissoes.includes("*"),
    permissoes: new Set(permissoes),
  };
  const cfg = conteudo();
  await db.linksPagina.create({
    data: {
      organizacaoId: org.id,
      unidadeId: unidade.id,
      revisao: 1,
      conteudo: JSON.parse(JSON.stringify(cfg)),
    },
  });
  return {
    ctx,
    pagina: {
      organizacaoId: org.id,
      unidadeId: unidade.id,
      cfg,
      canalAvisosId: null as string | null,
    },
  };
}
const pedido = (extra: Partial<DadosDaReserva> = {}): DadosDaReserva => ({
  lojaId: "loja",
  data: DIA,
  hora: "19:00",
  pessoas: 4,
  nome: "Cliente Fictício",
  telefone: `8499${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
  aceite: true,
  ...extra,
});
const livre = async (
  pagina: Parameters<typeof horariosLivres>[0],
  hora: string,
  pessoas = 4,
) =>
  (await horariosLivres(
    pagina,
    { lojaId: "loja", data: DIA, pessoas },
    AGORA,
  ))!.find((h) => h.hora === hora)!;

async function numeroDeAtendimento(
  p: { organizacaoId: string; unidadeId: string },
  extra: { privateToUserId?: string; mode?: string } = {},
) {
  const conta = await db.avChannelAccount.create({
    data: {
      organizationId: p.organizacaoId,
      storeId: p.unidadeId,
      name: "Atendimento fictício",
      mode: "EVOLUTION",
      ...extra,
    },
  });
  await db.avChannelConnection.create({
    data: {
      organizationId: p.organizacaoId,
      storeId: p.unidadeId,
      accountId: conta.id,
      encryptedCredentials: "cifra-ficticia",
      settings: {},
      bindingKey: randomUUID(),
    },
  });
  return conta.id;
}

test("a última mesa não é dada duas vezes, nem com pedidos ao mesmo tempo", async () => {
  const { pagina } = await cenario();
  const r = await Promise.allSettled(
    Array.from({ length: 5 }, () => criarReserva(pagina, pedido(), AGORA)),
  );
  const feitas = r.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
  assert.equal(feitas.length, 2);
  assert.deepEqual(feitas.map((x) => x.mesas[0]).sort(), ["M01", "M02"]);
  for (const x of r)
    if (x.status === "rejected") assert.match(x.reason.message, /lotar/);
  assert.equal((await livre(pagina, "19:00")).motivo, "lotado");
  assert.equal((await livre(pagina, "20:30")).disponivel, true);
});

test("acompanhar e cancelar exigem código e fim do telefone, na unidade certa", async () => {
  const [a, b] = [await cenario(), await cenario()];
  const r = await criarReserva(
    a.pagina,
    pedido({ telefone: "84990001234" }),
    AGORA,
  );
  await assert.rejects(
    consultarReserva(a.pagina, r.codigo, "9999", AGORA),
    /Não encontramos/,
  );
  await assert.rejects(
    consultarReserva(b.pagina, r.codigo, "1234", AGORA),
    /Não encontramos/,
  );
  const achada = await consultarReserva(
    a.pagina,
    ` ${r.codigo.toLowerCase()} `,
    "1234",
    AGORA,
  );
  assert.equal(achada.podeCancelar, true);
  await cancelarPeloCliente(a.pagina, r.codigo, "1234", AGORA);
  await assert.rejects(
    cancelarPeloCliente(a.pagina, r.codigo, "1234", AGORA),
    /não pode mais/,
  );
  await assert.rejects(
    criarReserva(a.pagina, pedido({ data: "2027-13-40" }), AGORA),
    /Escolha o dia/,
  );
});

test("página e atendimento por WhatsApp contam o mesmo salão", async () => {
  const { ctx, pagina } = await cenario();
  const conta = await numeroDeAtendimento(pagina);
  const escopoAv = {
    organizationId: pagina.organizacaoId,
    storeId: pagina.unidadeId,
    accountId: conta,
  };
  const conversa = await db.avConversation.create({
    data: {
      ...escopoAv,
      externalCustomerId: "ficticio-1",
      displayName: "Fictício",
    },
  });
  const slot = await db.avReservationSlot.create({
    data: { ...escopoAv, date: DIA, time: "19:00", capacity: 8 },
  });
  await db.avReservation.create({
    data: {
      ...escopoAv,
      conversationId: conversa.id,
      externalCustomerId: "ficticio-1",
      slotId: slot.id,
      guestName: "Cliente do atendimento",
      partySize: 4,
      idempotencyKey: randomUUID(),
      payloadHash: "x",
    },
  });
  // O atendimento ocupou uma mesa: sobra uma, e grupo de oito não cabe mais.
  assert.equal((await livre(pagina, "19:00", 8)).disponivel, false);
  const r = await criarReserva(pagina, pedido(), AGORA);
  assert.deepEqual(r.mesas, ["M02"]);
  assert.equal((await livre(pagina, "19:00")).disponivel, false);
  // E o atendimento enxerga a da página.
  assert.equal(await bookedPartySize(db, escopoAv, DIA, "19:00"), 8);
  // Quem chegou às 19h fica 90 minutos: ocupa 18h e 20h, mas não 17h30 nem 20h30.
  for (const [hora, ocupados] of [
    ["17:30", 0],
    ["18:00", 4],
    ["20:00", 4],
    ["20:30", 0],
  ] as const)
    assert.equal(
      await bookedPartySize(db, escopoAv, DIA, hora),
      ocupados,
      hora,
    );
  const dia = await reservasDoDia(ctx, DIA);
  assert.deepEqual(dia.peloAtendimento, [{ hora: "19:00", pessoas: 4 }]);
  assert.doesNotMatch(
    JSON.stringify(dia.peloAtendimento),
    /Cliente do atendimento/,
  );
  await mudarReserva(ctx, r.id, "cancelada");
  assert.equal(await bookedPartySize(db, escopoAv, DIA, "19:00"), 4);
});

test("equipe: situações, bloqueio, permissão e isolamento", async () => {
  const { ctx, pagina } = await cenario();
  const r = await criarReserva(pagina, pedido(), AGORA);
  await mudarReserva(ctx, r.id, "confirmada");
  await assert.rejects(mudarReserva(ctx, r.id, "confirmada"), /já mudou/);
  const outra = await cenario();
  await assert.rejects(
    mudarReserva(outra.ctx, r.id, "cancelada"),
    /não encontrada/,
  );
  const leitora = await cenario(["links.ver"]);
  await assert.rejects(reservasDoDia(leitora.ctx, DIA), /permissão/);
  await assert.rejects(listarCandidaturas(leitora.ctx), /permissão/);

  await criarBloqueio(ctx, pagina.cfg, {
    lojaId: "loja",
    data: DIA,
    inicio: "20:00",
    fim: "21:00",
  });
  assert.equal((await livre(pagina, "20:30")).motivo, "bloqueado");
  const bloqueio = await db.linksBloqueio.findFirstOrThrow({
    where: { unidadeId: pagina.unidadeId },
  });
  await assert.rejects(removerBloqueio(outra.ctx, bloqueio.id), /já foi/);
  await removerBloqueio(ctx, bloqueio.id);
  assert.equal((await livre(pagina, "20:30")).disponivel, true);
});

test("avisos: um por vez, sem repetir o incerto, e o registro não guarda dado pessoal", async () => {
  const { pagina } = await cenario();
  const enviados: { numero: string; texto: string }[] = [];
  let modo: "aceito" | "incerto" | "nao-chegou" | "cai" = "aceito";
  const enviar: Enviar = async (_canal, numero, texto) => {
    enviados.push({ numero, texto });
    if (modo === "cai") throw new Error("caiu");
    return modo === "aceito"
      ? { tipo: "aceito", idMensagem: "msg-1" }
      : { tipo: modo, motivo: "motivo fictício" };
  };
  const r = await criarReserva(
    pagina,
    pedido({ telefone: "84990001234" }),
    AGORA,
  );
  // Sem número escolhido, nada sai e nada é registrado.
  await avisarMudanca(enviar, pagina, r, "criada");
  assert.equal(enviados.length, 0);
  assert.equal(await db.linksAviso.count({ where: { reservaId: r.id } }), 0);

  const ligada = { ...pagina, canalAvisosId: "canal-ficticio" };
  await Promise.all([
    avisarMudanca(enviar, ligada, r, "criada"),
    avisarMudanca(enviar, ligada, r, "criada"),
  ]);
  assert.deepEqual(enviados.map((e) => e.numero).sort(), [
    "5584990000000",
    "5584990001234",
  ]);
  const registros = await db.linksAviso.findMany({
    where: { reservaId: r.id },
  });
  assert.equal(registros.length, 2);
  assert.doesNotMatch(JSON.stringify(registros), /84990|Cliente Fict/);

  enviados.length = 0;
  modo = "cai";
  assert.equal(
    (await avisar(enviar, ligada, r, "reservaConfirmada"))?.tipo,
    "incerto",
  );
  modo = "aceito";
  assert.equal(await avisar(enviar, ligada, r, "reservaConfirmada"), null);
  assert.equal(
    (
      await avisar(enviar, ligada, r, "reservaConfirmada", {
        mesmoIncerto: true,
      })
    )?.tipo,
    "aceito",
  );
  assert.equal(
    await avisar(enviar, ligada, r, "reservaConfirmada", {
      mesmoIncerto: true,
    }),
    null,
  );
  assert.equal(enviados.length, 2);
});

test("lembrete: na véspera, só para confirmada, uma vez, mesmo com duas cópias do servidor", async () => {
  const { ctx, pagina } = await cenario();
  const ligada = { ...pagina, canalAvisosId: "canal-ficticio" };
  let n = 0;
  const enviar: Enviar = async () => {
    n++;
    return { tipo: "aceito", idMensagem: "x" };
  };
  const confirmada = await criarReserva(pagina, pedido(), AGORA);
  await criarReserva(pagina, pedido(), AGORA);
  await mudarReserva(ctx, confirmada.id, "confirmada");
  const vespera = new Date("2027-03-04T14:00:00Z"); // 11h da véspera
  await rodarLembretes(enviar, ligada, { agora: AGORA });
  assert.equal(n, 0);
  await Promise.all(
    [1, 2].map(() => rodarLembretes(enviar, ligada, { agora: vespera })),
  );
  assert.equal(n, 1);
});

test("número que avisa: só atendimento da unidade, nunca o particular", async () => {
  const [a, b] = [await cenario(), await cenario()];
  const doAtendimento = await numeroDeAtendimento(a.pagina);
  const particular = await numeroDeAtendimento(a.pagina, {
    privateToUserId: a.ctx.usuario.id,
  });
  const alheio = await numeroDeAtendimento(b.pagina);
  const { numeros } = await listarNumeros(a.ctx);
  assert.deepEqual(
    numeros.map((x) => x.id),
    [doAtendimento],
  );
  for (const id of [particular, alheio])
    await assert.rejects(escolherNumero(a.ctx, id), /não pode enviar/);
  await escolherNumero(a.ctx, doAtendimento);
  assert.equal((await listarNumeros(a.ctx)).escolhido, doAtendimento);
  const canal = { ...a.pagina, canalId: doAtendimento };
  assert.equal(await numeroAindaServe(canal), true);
  await db.avChannelAccount.update({
    where: { id: doAtendimento },
    data: { privateToUserId: a.ctx.usuario.id },
  });
  assert.equal(await numeroAindaServe(canal), false);
  await escolherNumero(a.ctx, null);
});

test("candidatura: currículo privado, abertura registrada e exclusão de verdade", async () => {
  const { ctx, pagina } = await cenario();
  const dados = {
    nome: "Pessoa Fictícia",
    telefone: "(84) 99000-5678",
    cargos: ["Atendente"],
    turnos: ["Noite"],
    lojaId: "nao-existe",
    consentimento: true,
  };
  const pdf = new TextEncoder().encode("%PDF-1.4 fictício");
  await assert.rejects(
    receberCandidatura(pagina, { ...dados, consentimento: false }, pdf),
    /autorizar/,
  );
  await assert.rejects(
    receberCandidatura(
      pagina,
      dados,
      new TextEncoder().encode("MZ executável"),
    ),
    /PDF ou Word/,
  );
  await receberCandidatura(pagina, dados, pdf);
  const { lista, totais } = await listarCandidaturas(ctx);
  assert.deepEqual(totais, { nova: 1 });
  const [c] = lista;
  assert.equal(c.lojaId, null);
  assert.equal(c.consentimento, "Autorizo o uso na seleção.");
  const arquivo = await db.arquivo.findUniqueOrThrow({
    where: { id: c.curriculoId! },
  });
  const noDisco = path.join(pasta, arquivo.caminho);
  assert.ok(existsSync(noDisco));

  const outra = await cenario();
  assert.equal(await abrirCurriculo(outra.ctx, c.id), null);
  const aberto = await abrirCurriculo(ctx, c.id);
  assert.equal(aberto?.nome, "curriculo-Pessoa-Ficticia.pdf");
  assert.equal(
    await db.auditoria.count({ where: { entidadeId: c.id, acao: "ACESSOU" } }),
    1,
  );
  await mudarCandidatura(ctx, c.id, "entrevista");
  await assert.rejects(mudarCandidatura(ctx, c.id, "x"), /inválida/);
  await assert.rejects(excluirCandidatura(outra.ctx, c.id), /não encontrada/);
  await excluirCandidatura(ctx, c.id);
  assert.equal(existsSync(noDisco), false);
  assert.equal(await db.arquivo.count({ where: { id: arquivo.id } }), 0);
  assert.equal((await listarCandidaturas(ctx)).lista.length, 0);
});
