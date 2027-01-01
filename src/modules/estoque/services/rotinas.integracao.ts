import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";

import { esquemaRotina } from "../schemas/contagem";

import {
  criarRotina,
  executarRotina,
  listarPessoasDaUnidade,
  listarRotinas,
  prazoDeHoje,
} from "./rotinas";

/**
 * AS REGRAS DA ROTINA, contra um banco de verdade: o que a rotina diz tem de
 * chegar, congelado, à contagem que ela abre.
 */

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.pathname.includes("_test"),
  "Somente banco local exclusivo de testes.",
);
after(() => db.$disconnect());

async function cenario() {
  const org = await db.organizacao.create({
    data: { nome: "Rotinas fictícias", slug: randomUUID() },
  });
  const unidade = await db.unidade.create({
    data: {
      organizacaoId: org.id,
      nome: "Loja A",
      codigo: "A",
      fusoHorario: "America/Fortaleza",
    },
  });
  const papel = await db.papel.create({
    data: { organizacaoId: org.id, nome: `Equipe ${randomUUID()}` },
  });
  const pessoa = async (nome: string, comAcesso = true) => {
    const usuario = await db.usuario.create({
      data: { nome, email: `${randomUUID()}@example.test` },
    });
    if (comAcesso) {
      await db.acesso.create({
        data: {
          usuarioId: usuario.id,
          organizacaoId: org.id,
          unidadeId: unidade.id,
          papelId: papel.id,
        },
      });
    }
    return usuario;
  };
  const ana = await pessoa("Ana");
  const bia = await pessoa("Bia");
  const deFora = await pessoa("De fora", false);

  const ctx: ContextoSessao = {
    organizacao: org,
    usuario: { ...ana, avatarUrl: null },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade],
    permissoes: new Set(["estoque.ver", "estoque.contar"]),
    ehDiretor: false,
    podeVerRedeInteira: false,
  };

  const camara = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Câmara fria" },
  });
  const insumo = async (nome: string) => {
    const i = await db.insumo.create({
      data: { organizacaoId: org.id, nome, unidadeMedida: "KG" },
    });
    await db.posicaoEstoque.create({
      data: {
        unidadeId: unidade.id,
        localId: camara.id,
        insumoId: i.id,
        quantidade: "1",
      },
    });
    return i;
  };
  const mussarela = await insumo("Mussarela");
  const calabresa = await insumo("Calabresa");
  await insumo("Tomate");

  return { ctx, ana, bia, deFora, camara, mussarela, calabresa };
}

const base = {
  recorrencia: "DIARIA" as const,
  diaDaSemana: null,
  diaDoMes: null,
  horario: null,
  categorias: [],
};

test("a rotina passa responsável, conferente, prazo, tolerância e produtos para a contagem", async () => {
  const c = await cenario();

  const pessoas = await listarPessoasDaUnidade(c.ctx);
  assert.deepEqual(
    pessoas.map((p) => p.nome),
    ["Ana", "Bia"],
    "só quem tem acesso à unidade",
  );

  const rotina = await criarRotina(c.ctx, {
    ...base,
    nome: "Críticos do dia",
    localId: c.camara.id,
    responsavelId: c.ana.id,
    conferenteId: c.bia.id,
    horarioLimite: "10:00",
    obrigatoria: true,
    cega: false,
    toleranciaPercentual: 5,
    toleranciaValor: 20,
    insumoIds: [c.mussarela.id, c.calabresa.id],
  });
  assert.equal(rotina.toleranciaBps, 500);
  assert.equal(rotina.toleranciaCentavos, 2_000);

  const [naLista] = await listarRotinas(c.ctx);
  assert.equal(naLista.responsavel, "Ana");
  assert.equal(naLista.conferente, "Bia");
  assert.equal(naLista.horarioLimite, "10:00");
  assert.equal(naLista.produtosEscolhidos, 2);

  const aberta = await executarRotina(c.ctx, rotina.id);
  const contagem = await db.contagem.findUniqueOrThrow({
    where: { id: aberta.id },
    include: { itens: true },
  });
  assert.equal(contagem.cega, false);
  assert.equal(contagem.responsavelId, c.ana.id);
  assert.equal(contagem.conferenteId, c.bia.id);
  assert.equal(contagem.toleranciaBps, 500);
  assert.equal(contagem.toleranciaCentavos, 2_000);
  // A folha é exatamente os produtos escolhidos — o tomate da câmara fica fora.
  assert.deepEqual(
    contagem.itens.map((i) => i.insumoId).sort(),
    [c.mussarela.id, c.calabresa.id].sort(),
  );
  // 10:00 em Fortaleza (UTC−3) são 13:00 UTC, no dia de hoje de lá.
  assert.ok(contagem.prazoEm);
  assert.equal(contagem.prazoEm.toISOString().slice(11, 16), "13:00");
  assert.ok(Math.abs(contagem.prazoEm.getTime() - Date.now()) < 24 * 3_600_000);

  // "Contar agora" duas vezes devolve a mesma contagem.
  assert.equal((await executarRotina(c.ctx, rotina.id)).id, aberta.id);
});

test("rotina sem regras continua como sempre: cega, obrigatória, sem tolerância, folha do lugar", async () => {
  const c = await cenario();
  const rotina = await criarRotina(c.ctx, {
    ...base,
    nome: "Câmara completa",
    localId: c.camara.id,
  });
  assert.equal(rotina.cega, true);
  assert.equal(rotina.obrigatoria, true);
  assert.equal(rotina.toleranciaBps, null);

  const aberta = await executarRotina(c.ctx, rotina.id);
  const contagem = await db.contagem.findUniqueOrThrow({
    where: { id: aberta.id },
    include: { itens: true },
  });
  assert.equal(contagem.cega, true);
  assert.equal(contagem.prazoEm, null);
  assert.equal(contagem.toleranciaBps, null);
  assert.equal(contagem.itens.length, 3);
});

test("pessoa sem acesso à unidade e produto de outra organização são recusados", async () => {
  const c = await cenario();
  const outra = await cenario();

  await assert.rejects(
    criarRotina(c.ctx, {
      ...base,
      nome: "Com gente de fora",
      localId: null,
      responsavelId: c.deFora.id,
    }),
    /não tem acesso a esta unidade/,
  );
  await assert.rejects(
    criarRotina(c.ctx, {
      ...base,
      nome: "A mesma pessoa",
      localId: null,
      responsavelId: c.ana.id,
      conferenteId: c.ana.id,
    }),
    /outra pessoa/,
  );
  await assert.rejects(
    criarRotina(c.ctx, {
      ...base,
      nome: "Produto alheio",
      localId: null,
      insumoIds: [outra.mussarela.id],
    }),
    /não existe mais/,
  );
});

test("o prazo é 'hoje no horário limite' no relógio da loja, não no do servidor", () => {
  // 01:30 UTC de 5/jan ainda são 22:30 de 4/jan em Fortaleza.
  const agora = new Date("2027-01-05T01:30:00Z");
  assert.equal(
    prazoDeHoje("10:00", "America/Fortaleza", agora)?.toISOString(),
    "2027-01-04T13:00:00.000Z",
  );
  assert.equal(
    prazoDeHoje("23:30", "America/Sao_Paulo", agora)?.toISOString(),
    "2027-01-05T02:30:00.000Z",
  );
  assert.equal(prazoDeHoje(null, "America/Fortaleza", agora), null);
});

test("o formulário: tolerância vazia é 'sem limite', zero é limite, e conferir a si mesmo é erro", () => {
  const ler = (extra: Record<string, unknown>) =>
    esquemaRotina.safeParse({
      nome: "Praça",
      recorrencia: "DIARIA",
      horario: "",
      localId: "",
      ...extra,
    });

  const simples = ler({});
  assert.ok(simples.success);
  assert.equal(simples.data.toleranciaPercentual, null);
  assert.equal(simples.data.cega, true);
  assert.equal(simples.data.obrigatoria, true);
  assert.deepEqual(simples.data.insumoIds, []);

  const comRegras = ler({
    toleranciaPercentual: "2,5",
    toleranciaValor: "0",
    horarioLimite: "10:00",
    cega: false,
  });
  assert.ok(comRegras.success);
  assert.equal(comRegras.data.toleranciaPercentual, 2.5);
  assert.equal(comRegras.data.toleranciaValor, 0);
  assert.equal(comRegras.data.cega, false);

  assert.equal(ler({ toleranciaPercentual: "abc" }).success, false);
  assert.equal(ler({ toleranciaPercentual: "150" }).success, false);
  assert.equal(ler({ horarioLimite: "25:00" }).success, false);
  assert.equal(ler({ responsavelId: "u1", conferenteId: "u1" }).success, false);
});
