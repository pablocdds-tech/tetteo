import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";

import {
  corrigirItem,
  justificarItem,
  obterConferencia,
  pedirRecontagem,
} from "./conferencia";
import { criarContagem, fecharContagem } from "./contagens";
import {
  enviarContagem,
  obterFolha,
  registrarItem,
  type EscritaDoItem,
} from "./folha";
import { transferir } from "./movimentos";

/**
 * O FLUXO DA CONTAGEM, contra um banco de verdade.
 *
 * As regras puras têm seus testes ao lado de cada uma. Aqui está o que só o
 * banco prova: duas pessoas ao mesmo tempo, a mesma requisição duas vezes, a
 * transação que aplica o saldo, e a permissão conferida no servidor.
 */

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.pathname.includes("_test"),
  "Somente banco local exclusivo de testes.",
);
after(() => db.$disconnect());

async function cenario() {
  const tag = randomUUID();
  const org = await db.organizacao.create({
    data: { nome: "Contagem fictícia", slug: tag },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja A", codigo: "A" },
  });
  const pessoa = async (nome: string, permissoes: string[]) => {
    const usuario = await db.usuario.create({
      data: { nome, email: `${randomUUID()}@example.test` },
    });
    const ctx: ContextoSessao = {
      organizacao: org,
      usuario: { ...usuario, avatarUrl: null },
      unidadeAtiva: unidade,
      unidadesVisiveis: [unidade],
      permissoes: new Set(permissoes),
      ehDiretor: permissoes.includes("*"),
      podeVerRedeInteira: false,
    };
    return ctx;
  };
  const ana = await pessoa("Ana", ["estoque.ver", "estoque.contar"]);
  const bia = await pessoa("Bia", ["estoque.ver", "estoque.contar"]);
  const gerente = await pessoa("Gerente", [
    "estoque.ver",
    "estoque.contar",
    "estoque.conferir",
    "estoque.custos",
  ]);

  const camara = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Câmara fria" },
  });
  const bancada = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Bancada" },
  });

  const insumo = async (
    nome: string,
    unidadeMedida: "KG" | "UN",
    custo: string,
    saldo: string | null,
  ) => {
    const i = await db.insumo.create({
      data: { organizacaoId: org.id, nome, unidadeMedida, custoMedio: custo },
    });
    if (saldo !== null) {
      await db.posicaoEstoque.create({
        data: {
          unidadeId: unidade.id,
          localId: camara.id,
          insumoId: i.id,
          quantidade: saldo,
        },
      });
    }
    return i;
  };
  const mussarela = await insumo("Mussarela", "KG", "34", "48");
  const refrigerante = await insumo("Refrigerante", "UN", "3", "29");
  const calabresa = await insumo("Calabresa", "KG", "20", "5");
  const semCusto = await insumo("Sem custo", "KG", "0", "10");
  const fardo = await db.embalagemCompra.create({
    data: { insumoId: refrigerante.id, nome: "Fardo c/ 12", fator: "12" },
  });

  const saldo = async (insumoId: string, localId = camara.id) =>
    String(
      (
        await db.posicaoEstoque.findUniqueOrThrow({
          where: { localId_insumoId: { localId, insumoId } },
        })
      ).quantidade,
    );

  const abrir = (ctx: ContextoSessao, regras = {}) =>
    criarContagem(ctx, {
      referencia: new Date(),
      descricao: "",
      categorias: [],
      localId: camara.id,
      regras: {
        cega: true,
        responsavelId: null,
        conferenteId: null,
        prazoEm: null,
        toleranciaBps: null,
        toleranciaCentavos: null,
        ...regras,
      },
    });

  return {
    org,
    unidade,
    ana,
    bia,
    gerente,
    camara,
    bancada,
    mussarela,
    refrigerante,
    calabresa,
    semCusto,
    fardo,
    saldo,
    abrir,
  };
}

let sequencia = 0;
function escrita(
  insumoId: string,
  quantidade: number | null,
  extra: Partial<EscritaDoItem> = {},
): EscritaDoItem {
  return {
    insumoId,
    chave: `chave-de-teste-${++sequencia}-${randomUUID()}`,
    base: { milesimos: null, marcacao: null },
    acao: "CONTAR",
    parcelas:
      quantidade === null
        ? []
        : [{ apresentacaoId: null, milesimos: Math.round(quantidade * 1000) }],
    aConfirmar: false,
    avariadoMilesimos: null,
    observacao: null,
    forcar: false,
    ...extra,
  };
}

const ajustes = (contagemId: string) =>
  db.movimentoEstoque.count({ where: { contagemId, tipo: "AJUSTE" } });

// ---------------------------------------------------------------------------

test("01/02/03 zero é contagem, em branco não é — e a parcial não zera o resto", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);

  // Calabresa: acabou (zero explícito). Mussarela: contada. O resto: em branco.
  await registrarItem(c.ana, contagem.id, escrita(c.calabresa.id, null));
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  const resumo = await enviarContagem(c.ana, contagem.id);

  assert.equal(resumo.contados, 2);
  assert.equal(resumo.zerados, 1);
  assert.equal(resumo.naoContados, 2);

  await fecharContagem(c.gerente, contagem.id);

  assert.equal(await c.saldo(c.calabresa.id), "0", "zero contado zera o saldo");
  assert.equal(await c.saldo(c.mussarela.id), "42");
  // Os não contados ficam exatamente como estavam.
  assert.equal(await c.saldo(c.refrigerante.id), "29");
  assert.equal(await c.saldo(c.semCusto.id), "10");
  assert.equal(await ajustes(contagem.id), 2);

  const itens = await db.contagemItem.findMany({
    where: { contagemId: contagem.id, quantidade: null },
  });
  assert.equal(
    itens.length,
    2,
    "em branco continua em branco depois de aprovada",
  );
});

test("04/40 contagem interrompida retoma de onde parou, em outra sessão", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(
    c.ana,
    contagem.id,
    escrita(c.refrigerante.id, null, {
      parcelas: [
        { apresentacaoId: c.fardo.id, milesimos: 2000 },
        { apresentacaoId: null, milesimos: 5000 },
      ],
      observacao: "um fardo amassado",
    }),
  );

  // "Outra sessão": a folha é lida do zero, sem nada em memória.
  const folha = await obterFolha(c.ana, contagem.id);
  const item = folha!.itens.find((i) => i.insumoId === c.refrigerante.id)!;
  assert.equal(item.milesimos, 29_000, "2 × 12 + 5");
  assert.equal(item.observacao, "um fardo amassado");
  assert.deepEqual(
    item.parcelas.map((p) => [p.rotulo, p.milesimos]),
    [
      ["Fardo c/ 12", 2000],
      ["un", 5000],
    ],
  );
  assert.equal(
    folha!.itens.filter((i) => i.milesimos === null).length,
    3,
    "o que faltava contar continua faltando",
  );
});

test("05 perda de conexão: a mesma escrita reenviada grava uma vez só", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  const mesma = escrita(c.mussarela.id, 42);

  const primeira = await registrarItem(c.ana, contagem.id, mesma);
  // O aparelho não recebeu a resposta e manda de novo, com a mesma chave.
  const segunda = await registrarItem(c.ana, contagem.id, mesma);

  assert.equal(primeira.situacao, "GRAVADO");
  assert.equal(segunda.situacao, "REPETIDO");
  assert.equal(
    await db.contagemLancamento.count({
      where: { item: { contagemId: contagem.id } },
    }),
    1,
    "a memória da conversão não dobrou",
  );
});

test("06 dois funcionários no mesmo item: o segundo vê o número do primeiro", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);

  // As duas abriram a folha com a mussarela em branco.
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  const daBia = await registrarItem(
    c.bia,
    contagem.id,
    escrita(c.mussarela.id, 40),
  );

  assert.equal(daBia.situacao, "CONFLITO");
  assert.ok(daBia.situacao === "CONFLITO");
  assert.equal(daBia.item.milesimos, 42_000, "nada foi sobrescrito");
  assert.equal(daBia.item.contadoPor, "Ana");

  // Chegar ao mesmo número não é conflito.
  const igual = await registrarItem(
    c.bia,
    contagem.id,
    escrita(c.mussarela.id, 42),
  );
  assert.notEqual(igual.situacao, "CONFLITO");

  // A Bia decide manter o dela — e aí vale.
  const forcada = await registrarItem(
    c.bia,
    contagem.id,
    escrita(c.mussarela.id, 40, {
      forcar: true,
      base: { milesimos: 42_000, marcacao: null },
    }),
  );
  assert.equal(forcada.situacao, "GRAVADO");
});

test("06 dois funcionários em itens diferentes, ao mesmo tempo, não se atrapalham", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);

  const resultados = await Promise.all([
    registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42)),
    registrarItem(c.bia, contagem.id, escrita(c.calabresa.id, 4)),
    registrarItem(c.ana, contagem.id, escrita(c.refrigerante.id, 29)),
  ]);
  assert.deepEqual(
    resultados.map((r) => r.situacao),
    ["GRAVADO", "GRAVADO", "GRAVADO"],
  );
});

test("07 recontagem: só os itens pedidos voltam, e a primeira resposta fica guardada", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  await registrarItem(c.ana, contagem.id, escrita(c.calabresa.id, 5));
  await enviarContagem(c.ana, contagem.id);

  await pedirRecontagem(c.gerente, contagem.id, [
    { insumoId: c.mussarela.id, motivo: "confira a peça aberta" },
  ]);

  // Enquanto aguarda recontagem, não dá para aprovar.
  await assert.rejects(fecharContagem(c.gerente, contagem.id), /recontagem/);

  // A calabresa não foi pedida: continua travada.
  const travada = await registrarItem(
    c.ana,
    contagem.id,
    escrita(c.calabresa.id, 3, { base: { milesimos: 5000, marcacao: null } }),
  );
  assert.equal(travada.situacao, "RECUSADO");

  // Enviar sem recontar é recusado.
  await assert.rejects(enviarContagem(c.ana, contagem.id), /recontar/);

  await registrarItem(
    c.ana,
    contagem.id,
    escrita(c.mussarela.id, 47.5, {
      base: { milesimos: 42_000, marcacao: null },
    }),
  );
  await enviarContagem(c.ana, contagem.id);

  const item = await db.contagemItem.findFirstOrThrow({
    where: { contagemId: contagem.id, insumoId: c.mussarela.id },
  });
  assert.equal(String(item.quantidade), "47.5");
  assert.equal(
    String(item.quantidadeOriginal),
    "42",
    "a primeira contagem não se perde",
  );
  assert.equal(item.recontar, false);

  await fecharContagem(c.gerente, contagem.id);
  assert.equal(await c.saldo(c.mussarela.id), "47.5");
});

test("08 aprovação duplicada gera um ajuste só", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  // Enviar duas vezes também é enviar uma.
  await Promise.all([
    enviarContagem(c.ana, contagem.id),
    enviarContagem(c.ana, contagem.id),
  ]);

  await Promise.all([
    fecharContagem(c.gerente, contagem.id),
    fecharContagem(c.gerente, contagem.id),
    fecharContagem(c.gerente, contagem.id),
  ]);

  assert.equal(await ajustes(contagem.id), 1);
  assert.equal(await c.saldo(c.mussarela.id), "42");
  const movimento = await db.movimentoEstoque.findFirstOrThrow({
    where: { contagemId: contagem.id, tipo: "AJUSTE" },
  });
  assert.equal(String(movimento.quantidade), "6");
  assert.match(movimento.motivo ?? "", /^Faltou 6/);
});

test("34/35 divergência negativa e positiva, em reais, na ordem do dinheiro", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42)); // −6 kg × 34
  await registrarItem(c.ana, contagem.id, escrita(c.calabresa.id, 6)); // +1 kg × 20
  await registrarItem(c.ana, contagem.id, escrita(c.refrigerante.id, 29)); // bate
  await enviarContagem(c.ana, contagem.id);

  const conferencia = (await obterConferencia(c.gerente, contagem.id))!;
  const linha = (nome: string) =>
    conferencia.linhas.find((l) => l.nome === nome)!;

  assert.equal(linha("Mussarela").impactoCentavos, -20_400);
  assert.equal(linha("Calabresa").impactoCentavos, 2000);
  assert.equal(linha("Refrigerante").diferencaMilesimos, 0);
  assert.equal(conferencia.resumo.valorFaltando, 20_400);
  assert.equal(conferencia.resumo.valorSobrando, 2000);
  assert.equal(
    conferencia.linhas[0].nome,
    "Sem custo",
    "não contado vem antes",
  );
  assert.equal(
    conferencia.linhas[1].nome,
    "Mussarela",
    "depois, o maior dinheiro",
  );
});

test("33 produto sem custo: a divergência aparece, o valor não vira zero", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.semCusto.id, 7));
  await enviarContagem(c.ana, contagem.id);

  const conferencia = (await obterConferencia(c.gerente, contagem.id))!;
  const linha = conferencia.linhas.find((l) => l.nome === "Sem custo")!;
  assert.equal(linha.diferencaMilesimos, -3000);
  assert.equal(linha.impactoCentavos, null);
  assert.ok(linha.motivos.includes("SEM_CUSTO"));
  assert.equal(conferencia.resumo.semCusto, 1);
});

test("tolerância: fora dela só aprova com justificativa, e a regra vale no servidor", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana, { toleranciaBps: 500 });
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42)); // −12,5%
  await registrarItem(c.ana, contagem.id, escrita(c.refrigerante.id, 28)); // −3,4%
  await enviarContagem(c.ana, contagem.id);

  await assert.rejects(
    fecharContagem(c.gerente, contagem.id),
    /fora da tolerância/,
  );
  assert.equal(await c.saldo(c.mussarela.id), "48", "nada foi aplicado");

  await justificarItem(
    c.gerente,
    contagem.id,
    c.mussarela.id,
    "Consumo do fim de semana ainda sem baixa",
  );
  await fecharContagem(c.gerente, contagem.id);
  assert.equal(await c.saldo(c.mussarela.id), "42");
  assert.equal(await c.saldo(c.refrigerante.id), "28");
});

test("corrigir guarda o número original, exige o porquê e deixa rastro", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 24));
  await enviarContagem(c.ana, contagem.id);

  await assert.rejects(
    corrigirItem(c.gerente, contagem.id, c.mussarela.id, 42_000, "ok"),
    /Escreva/,
  );
  await corrigirItem(
    c.gerente,
    contagem.id,
    c.mussarela.id,
    42_000,
    "Digitou 24, a balança marcava 42",
  );
  await corrigirItem(
    c.gerente,
    contagem.id,
    c.mussarela.id,
    43_000,
    "Conferido de novo com a peça aberta",
  );

  const item = await db.contagemItem.findFirstOrThrow({
    where: { contagemId: contagem.id, insumoId: c.mussarela.id },
  });
  assert.equal(String(item.quantidade), "43");
  assert.equal(
    String(item.quantidadeOriginal),
    "24",
    "o original é o de quem contou",
  );
  assert.equal(item.corrigidoPorId, c.gerente.usuario.id);
  assert.equal(
    await db.auditoria.count({
      where: { entidade: "ContagemItem", entidadeId: item.id },
    }),
    2,
  );
});

test("não localizado não vira zero sozinho — só se quem confere mandar", async () => {
  const c = await cenario();
  const a = await c.abrir(c.ana);
  await registrarItem(
    c.ana,
    a.id,
    escrita(c.calabresa.id, null, { acao: "NAO_LOCALIZADO" }),
  );
  await enviarContagem(c.ana, a.id);
  await fecharContagem(c.gerente, a.id);
  assert.equal(await c.saldo(c.calabresa.id), "5", "sem decisão, o saldo fica");

  const b = await criarContagem(c.ana, {
    referencia: new Date(Date.now() + 1000),
    descricao: "",
    categorias: [],
    localId: c.camara.id,
  });
  await registrarItem(
    c.ana,
    b.id,
    escrita(c.calabresa.id, null, { acao: "NAO_LOCALIZADO" }),
  );
  await enviarContagem(c.ana, b.id);
  await fecharContagem(c.gerente, b.id, {
    naoLocalizadosComoZero: [c.calabresa.id],
  });
  assert.equal(await c.saldo(c.calabresa.id), "0");
});

test("avariado sai como perda, e não como sumiço", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  // Havia 5 kg: 4 bons e 1 estourado. Não falta nada.
  await registrarItem(
    c.ana,
    contagem.id,
    escrita(c.calabresa.id, 4, { avariadoMilesimos: 1000 }),
  );
  await enviarContagem(c.ana, contagem.id);
  await fecharContagem(c.gerente, contagem.id);

  assert.equal(await ajustes(contagem.id), 0);
  const perda = await db.movimentoEstoque.findFirstOrThrow({
    where: { contagemId: contagem.id, tipo: "PERDA" },
  });
  assert.equal(String(perda.quantidade), "1");
  assert.equal(await c.saldo(c.calabresa.id), "4");
});

test("movimento depois do corte não é apagado: aplica só a diferença", async () => {
  const c = await cenario();
  const contagem = await criarContagem(c.ana, {
    referencia: new Date(Date.now() - 3_600_000), // contou há uma hora
    descricao: "",
    categorias: [],
    localId: c.camara.id,
  });
  // No corte havia 48; contaram 42 (faltam 6).
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  await enviarContagem(c.ana, contagem.id);

  // Depois da contagem, 8 kg desceram da câmara para a bancada.
  await transferir(c.gerente, {
    insumoId: c.mussarela.id,
    localId: c.camara.id,
    localDestinoId: c.bancada.id,
    quantidade: 8,
    motivo: null,
  });
  assert.equal(await c.saldo(c.mussarela.id), "40");

  const conferencia = (await obterConferencia(c.gerente, contagem.id))!;
  const linha = conferencia.linhas.find((l) => l.nome === "Mussarela")!;
  assert.equal(linha.esperadoMilesimos, 48_000, "o esperado é o do corte");
  assert.equal(linha.movimentosDepoisDoCorte, 1);

  await fecharContagem(c.gerente, contagem.id);
  // 40 de agora − 6 que a contagem achou faltando = 34, e não 42.
  assert.equal(await c.saldo(c.mussarela.id), "34");
  assert.equal(await c.saldo(c.mussarela.id, c.bancada.id), "8");
});

test("20/29 o mesmo insumo em dois lugares: cada contagem mexe só no seu", async () => {
  const c = await cenario();
  await db.posicaoEstoque.create({
    data: {
      unidadeId: c.unidade.id,
      localId: c.bancada.id,
      insumoId: c.mussarela.id,
      quantidade: "8",
    },
  });
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 30));
  await enviarContagem(c.ana, contagem.id);
  await fecharContagem(c.gerente, contagem.id);

  assert.equal(await c.saldo(c.mussarela.id), "30");
  assert.equal(
    await c.saldo(c.mussarela.id, c.bancada.id),
    "8",
    "a bancada não foi contada",
  );
});

test("contagem antiga não é aplicada por cima de uma mais nova", async () => {
  const c = await cenario();
  const antiga = await criarContagem(c.ana, {
    referencia: new Date(Date.now() - 86_400_000),
    descricao: "",
    categorias: [],
    localId: c.camara.id,
  });
  await registrarItem(c.ana, antiga.id, escrita(c.mussarela.id, 10));
  await enviarContagem(c.ana, antiga.id);

  const nova = await c.abrir(c.ana);
  await registrarItem(c.ana, nova.id, escrita(c.mussarela.id, 45));
  await enviarContagem(c.ana, nova.id);
  await fecharContagem(c.gerente, nova.id);

  await assert.rejects(fecharContagem(c.gerente, antiga.id), /mais nova/);
  assert.equal(await c.saldo(c.mussarela.id), "45");
});

test("26 permissões: quem conta não aprova, não corrige e não recebe custo", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  await enviarContagem(c.ana, contagem.id);

  await assert.rejects(fecharContagem(c.ana, contagem.id), /permissão/);
  await assert.rejects(
    corrigirItem(
      c.ana,
      contagem.id,
      c.mussarela.id,
      1000,
      "tentativa indevida",
    ),
    /permissão/,
  );
  await assert.rejects(
    pedirRecontagem(c.ana, contagem.id, [
      { insumoId: c.mussarela.id, motivo: "" },
    ]),
    /permissão/,
  );

  // A folha de quem conta não carrega saldo (é cega) nem custo.
  const folha = JSON.stringify(await obterFolha(c.ana, contagem.id));
  // Procura a CHAVE, não a palavra: um dos insumos se chama "Sem custo".
  assert.ok(
    !/"[a-zA-Z]*custo[a-zA-Z]*":/i.test(folha),
    "nenhum campo de custo na folha",
  );
  assert.ok(
    !folha.includes("48000"),
    "o saldo do sistema não vaza na contagem cega",
  );

  // Enviada, a conferência não abre para quem só conta: nela está o esperado.
  await assert.rejects(obterConferencia(c.ana, contagem.id), /permissão/);

  // Aprovada, abre — e para quem não vê custos vem sem dinheiro nenhum.
  await fecharContagem(c.gerente, contagem.id);
  const semCustos = (await obterConferencia(c.ana, contagem.id))!;
  assert.equal(semCustos.podeVerCustos, false);
  assert.equal(semCustos.podeVerValores, false);
  assert.ok(
    semCustos.linhas.every(
      (l) => l.impactoCentavos === null && l.custoExato === null,
    ),
  );
  assert.equal(semCustos.resumo.valorFaltando, 0);

  // Outra organização não enxerga a contagem.
  const intruso: ContextoSessao = {
    ...c.gerente,
    organizacao: { id: randomUUID(), nome: "Outra" },
  };
  await assert.rejects(fecharContagem(intruso, contagem.id), /permissão/);
});

test("a recontagem continua cega: o esperado não sai antes da aprovação", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  await enviarContagem(c.ana, contagem.id);

  // ENVIADA: nem a conferência, nem o número 48 na folha.
  await assert.rejects(obterConferencia(c.ana, contagem.id), /permissão/);
  assert.ok(
    !JSON.stringify(await obterFolha(c.ana, contagem.id)).includes("48000"),
  );

  await pedirRecontagem(c.gerente, contagem.id, [
    { insumoId: c.mussarela.id, motivo: "" },
  ]);

  // RECONTAGEM: é aqui que ver o esperado estragaria a conta.
  await assert.rejects(obterConferencia(c.bia, contagem.id), /permissão/);
  assert.ok(
    !JSON.stringify(await obterFolha(c.ana, contagem.id)).includes("48000"),
  );

  // Quem confere continua vendo tudo.
  const doGerente = (await obterConferencia(c.gerente, contagem.id))!;
  const linha = doGerente.linhas.find((l) => l.insumoId === c.mussarela.id)!;
  assert.equal(linha.esperadoMilesimos, 48_000);
});

test("quem confere sem ver custos recebe o impacto em R$, e não o custo unitário", async () => {
  const c = await cenario();
  const conferente: ContextoSessao = {
    ...c.gerente,
    permissoes: new Set(["estoque.ver", "estoque.contar", "estoque.conferir"]),
  };
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  await enviarContagem(c.ana, contagem.id);

  const conferencia = (await obterConferencia(conferente, contagem.id))!;
  assert.equal(conferencia.podeVerCustos, false);
  assert.equal(conferencia.podeVerValores, true);
  const linha = conferencia.linhas.find((l) => l.insumoId === c.mussarela.id)!;
  // Faltaram 6 kg a R$ 34.
  assert.equal(linha.impactoCentavos, -20_400);
  assert.equal(conferencia.resumo.valorFaltando, 20_400);
  assert.ok(conferencia.linhas.every((l) => l.custoExato === null));
});

test("aprovar a própria contagem pede o motivo, e ele fica no histórico", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.gerente);
  await registrarItem(c.gerente, contagem.id, escrita(c.mussarela.id, 42));
  await enviarContagem(c.gerente, contagem.id);

  assert.equal(
    (await obterConferencia(c.gerente, contagem.id))!.contouEAprova,
    true,
  );
  await assert.rejects(
    fecharContagem(c.gerente, contagem.id),
    /própria contagem/,
  );
  await assert.rejects(
    fecharContagem(c.gerente, contagem.id, { motivoDaPropriaContagem: "  " }),
    /própria contagem/,
  );
  assert.equal(await c.saldo(c.mussarela.id), "48", "nada foi aplicado");

  await fecharContagem(c.gerente, contagem.id, {
    motivoDaPropriaContagem: "Sozinho no turno de domingo",
  });
  assert.equal(await c.saldo(c.mussarela.id), "42");
  // Repetida sem motivo, continua sendo a mesma aprovação.
  await fecharContagem(c.gerente, contagem.id);
  assert.equal(await ajustes(contagem.id), 1);

  const { historico } = (await obterConferencia(c.gerente, contagem.id))!;
  assert.ok(
    historico.some(
      (e) =>
        e.oQue === "Aprovou a própria contagem: Sozinho no turno de domingo",
    ),
  );
});

test("recontar um item e aprovar também é aprovar a própria contagem", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  await registrarItem(c.ana, contagem.id, escrita(c.calabresa.id, 5));
  await enviarContagem(c.ana, contagem.id);
  assert.equal(
    (await obterConferencia(c.gerente, contagem.id))!.contouEAprova,
    false,
  );

  await pedirRecontagem(c.gerente, contagem.id, [
    { insumoId: c.mussarela.id, motivo: "" },
  ]);
  await registrarItem(
    c.gerente,
    contagem.id,
    escrita(c.mussarela.id, 47, {
      base: { milesimos: 42_000, marcacao: null },
    }),
  );
  // Quem reenvia é a Ana: o que conta é o item que o gerente contou.
  await enviarContagem(c.ana, contagem.id);

  await assert.rejects(
    fecharContagem(c.gerente, contagem.id),
    /própria contagem/,
  );
  await fecharContagem(c.gerente, contagem.id, {
    motivoDaPropriaContagem: "Recontei a mussarela com a Ana",
  });
  assert.equal(await c.saldo(c.mussarela.id), "47");
});

test("recontagem que confirma o MESMO número vale como recontada", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(c.ana, contagem.id, escrita(c.mussarela.id, 42));
  await enviarContagem(c.ana, contagem.id);
  await pedirRecontagem(c.gerente, contagem.id, [
    { insumoId: c.mussarela.id, motivo: "" },
  ]);

  // Recontou e deu os mesmos 42 kg: a escrita acontece, e o envio aceita.
  const igual = await registrarItem(
    c.ana,
    contagem.id,
    escrita(c.mussarela.id, 42, {
      base: { milesimos: 42_000, marcacao: null },
    }),
  );
  assert.equal(igual.situacao, "GRAVADO");
  await enviarContagem(c.ana, contagem.id);

  const depois = await db.contagem.findUniqueOrThrow({
    where: { id: contagem.id },
  });
  assert.equal(depois.status, "ENVIADA");
});

test("a memória da conversão usa o fator congelado, não o de hoje", async () => {
  const c = await cenario();
  const contagem = await c.abrir(c.ana);
  await registrarItem(
    c.ana,
    contagem.id,
    escrita(c.refrigerante.id, null, {
      parcelas: [{ apresentacaoId: c.fardo.id, milesimos: 2000 }],
    }),
  );
  await enviarContagem(c.ana, contagem.id);

  // Depois da contagem, o fardo passa a ter 10.
  await db.embalagemCompra.update({
    where: { id: c.fardo.id },
    data: { fator: "10" },
  });

  const conferencia = (await obterConferencia(c.gerente, contagem.id))!;
  const linha = conferencia.linhas.find((l) => l.nome === "Refrigerante")!;
  assert.equal(linha.contadoMilesimos, 24_000);
  assert.equal(linha.memoria, "2 × Fardo c/ 12 = 24 un");
});
