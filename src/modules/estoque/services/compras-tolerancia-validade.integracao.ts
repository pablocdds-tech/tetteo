import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";

import { MOTIVOS_PADRAO } from "../schemas/perdas";

import { obterConferencia } from "./conferencia";
import { criarContagem, fecharContagem } from "./contagens";
import { enviarContagem, registrarItem, type EscritaDoItem } from "./folha";
import { lembretesDeQuemOlha } from "./lembretes";
import {
  definirMotivoAtivo,
  listarMotivos,
  motivosParaRegistrar,
  salvarMotivo,
} from "./motivos-de-perda";
import { registrarSaida } from "./movimentos";
import {
  adicionarItem,
  cancelarNota,
  criarNota,
  lancarNota,
  listarNotas,
  obterNota,
} from "./notas";
import {
  parametrosDeCompraDoInsumo,
  salvarParametrosDeCompra,
  sugestoesDeCompra,
} from "./sugestao-de-compra";
import {
  listarTolerancias,
  salvarTolerancia,
  toleranciaDoInsumo,
} from "./tolerancias";
import {
  baixarLote,
  listarValidades,
  registrarLote,
  resumoDeValidades,
} from "./validades";

/**
 * SUGESTÃO DE COMPRA, TOLERÂNCIA PRÓPRIA, MOTIVOS DE PERDA, VALIDADE,
 * LEMBRETES E O DINHEIRO DA NOTA — contra um banco de verdade.
 *
 * As contas puras têm testes ao lado de cada uma. Aqui está o que só o banco
 * prova: a permissão conferida no servidor, o isolamento entre lojas e
 * organizações, e a mesma régua na tela de conferência e na aprovação.
 */

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.pathname.includes("_test"),
  "Somente banco local exclusivo de testes.",
);
after(() => db.$disconnect());

const DIA = 86_400_000;

async function cenario() {
  const org = await db.organizacao.create({
    data: { nome: "Estoque fictício", slug: randomUUID() },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja A", codigo: "A" },
  });
  const outraLoja = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja B", codigo: "B" },
  });
  const pessoa = async (
    nome: string,
    permissoes: string[],
    loja = unidade,
  ): Promise<ContextoSessao> => {
    const usuario = await db.usuario.create({
      data: { nome, email: `${randomUUID()}@example.test` },
    });
    return {
      organizacao: org,
      usuario: { ...usuario, avatarUrl: null },
      unidadeAtiva: loja,
      unidadesVisiveis: [loja],
      permissoes: new Set(permissoes),
      ehDiretor: false,
      podeVerRedeInteira: false,
    };
  };
  const cozinha = await pessoa("Ana", ["estoque.ver", "estoque.contar"]);
  const soVe = await pessoa("Caio", ["estoque.ver"]);
  const estoquista = await pessoa("Edu", ["estoque.ver", "estoque.lancar"]);
  const gerente = await pessoa("Bia", [
    "estoque.ver",
    "estoque.contar",
    "estoque.conferir",
    "estoque.custos",
  ]);
  const naLojaB = await pessoa(
    "Dani",
    ["estoque.ver", "estoque.contar", "estoque.lancar", "estoque.custos"],
    outraLoja,
  );

  const camara = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Câmara fria" },
  });
  const insumo = async (
    nome: string,
    categoria: string | null,
    saldo: string | null,
    extra: { estoqueMinimo?: string; custo?: string } = {},
  ) => {
    const i = await db.insumo.create({
      data: {
        organizacaoId: org.id,
        nome,
        categoria,
        unidadeMedida: "KG",
        custoMedio: extra.custo ?? "30",
        custoUltimo: extra.custo ?? "30",
        estoqueMinimo: extra.estoqueMinimo ?? "0",
      },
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
  const saldo = async (insumoId: string) =>
    String(
      (
        await db.posicaoEstoque.findUniqueOrThrow({
          where: { localId_insumoId: { localId: camara.id, insumoId } },
        })
      ).quantidade,
    );

  return {
    org,
    unidade,
    outraLoja,
    camara,
    cozinha,
    soVe,
    estoquista,
    gerente,
    naLojaB,
    insumo,
    saldo,
  };
}

let sequencia = 0;
const escrita = (insumoId: string, quantidade: number): EscritaDoItem => ({
  insumoId,
  chave: `chave-de-teste-${++sequencia}-${randomUUID()}`,
  base: { milesimos: null, marcacao: null },
  acao: "CONTAR",
  parcelas: [
    { apresentacaoId: null, milesimos: Math.round(quantidade * 1000) },
  ],
  aConfirmar: false,
  avariadoMilesimos: null,
  observacao: null,
  forcar: false,
});

// ---------------------------------------------------------------------------
// SUGESTÃO DE COMPRA
// ---------------------------------------------------------------------------

test("sugestão: o consumo vem dos movimentos e das diferenças de contagem, com a memória", async () => {
  const c = await cenario();
  const agora = new Date();
  const mussarela = await c.insumo("Mussarela", "Queijos", "7.6");
  await db.embalagemCompra.create({
    data: {
      insumoId: mussarela.id,
      nome: "Caixa 25 kg",
      fator: "25",
      padrao: true,
    },
  });
  const parado = await c.insumo("Orégano", "Secos", "2");
  const nuncaContado = await c.insumo("Trufa", null, null);

  // 89,6 kg em 28 dias = 3,2 kg/dia: 60 de saída, 40 que faltaram em
  // contagem, 10,4 que sobraram (abatem), e uma entrada que NÃO é consumo.
  const movimento = (
    tipo: "PERDA" | "CONSUMO_INTERNO" | "AJUSTE" | "ENTRADA" | "TRANSFERENCIA",
    quantidade: string,
    diasAtras: number,
    motivo: string | null = null,
  ) =>
    db.movimentoEstoque.create({
      data: {
        unidadeId: c.unidade.id,
        insumoId: mussarela.id,
        localId: c.camara.id,
        tipo,
        quantidade,
        motivo,
        ocorridoEm: new Date(agora.getTime() - diasAtras * DIA),
      },
    });
  await movimento("ENTRADA", "500", 40);
  await movimento("CONSUMO_INTERNO", "60", 10);
  await movimento("AJUSTE", "40", 5, "Faltou 40 em relação ao sistema");
  await movimento("AJUSTE", "10.4", 3, "Sobrou 10,4 em relação ao sistema");
  await movimento("ENTRADA", "100", 2);
  await movimento("TRANSFERENCIA", "30", 2);
  // Fora da janela de 28 dias: não entra.
  await movimento("PERDA", "999", 35);

  const { linhas, resumo, janelaDias } = await sugestoesDeCompra(c.gerente, {
    agora,
  });
  assert.equal(janelaDias, 28);
  const linha = linhas.find((l) => l.insumoId === mussarela.id)!;
  assert.equal(linha.situacao, "COMPRAR");
  assert.equal(linha.consumoDiarioMilesimos, 3_200);
  assert.equal(linha.diasMedidos, 28);
  assert.equal(linha.faltaMilesimos, 21_200);
  assert.equal(linha.embalagens, 1);
  assert.equal(linha.compraMilesimos, 25_000);
  assert.equal(
    linha.memoria,
    "consome 3,2 kg/dia × (2 dias de entrega + 7 de cobertura) − 7,6 kg em estoque = 21,2 kg → 1 × Caixa 25 kg = 25 kg",
  );
  // Quem vê custos recebe o custo para estimar; quem não vê, não recebe.
  assert.equal(linha.custoUnitarioExato, 300_000);
  const semCustos = await sugestoesDeCompra(c.cozinha, { agora });
  assert.ok(semCustos.linhas.every((l) => l.custoUnitarioExato === null));

  // Sem consumo medido: "sem histórico", nunca zero como fato.
  const doParado = linhas.find((l) => l.insumoId === parado.id)!;
  assert.equal(doParado.situacao, "SEM_HISTORICO");
  assert.equal(doParado.compraMilesimos, null);
  assert.equal(doParado.consumoDiarioMilesimos, null);
  const daTrufa = linhas.find((l) => l.insumoId === nuncaContado.id)!;
  assert.equal(daTrufa.situacao, "SEM_SALDO");
  assert.deepEqual(resumo, {
    comprar: 1,
    semHistorico: 1,
    semSaldo: 1,
    suficiente: 0,
  });
  // O que se compra vem primeiro.
  assert.equal(linhas[0].insumoId, mussarela.id);

  // Janela de 7 dias: só o que aconteceu nela (40 − 10,4 = 29,6 kg).
  const curta = await sugestoesDeCompra(c.gerente, { agora, janelaDias: 7 });
  assert.equal(
    curta.linhas.find((l) => l.insumoId === mussarela.id)!
      .consumoDiarioMilesimos,
    Math.round(29_600 / 7),
  );
  // Janela que não existe cai no padrão.
  assert.equal(
    (await sugestoesDeCompra(c.gerente, { agora, janelaDias: 999 })).janelaDias,
    28,
  );
});

test("sugestão: prazo e cobertura por insumo valem só na loja, e exigem permissão", async () => {
  const c = await cenario();
  const agora = new Date();
  const farinha = await c.insumo("Farinha", "Secos", "10");
  await registrarSaida(c.cozinha, {
    insumoId: farinha.id,
    localId: c.camara.id,
    tipo: "CONSUMO_INTERNO",
    quantidade: 5,
    motivo: "Uso do dia",
    ocorridoEm: agora,
  });

  await assert.rejects(
    salvarParametrosDeCompra(c.cozinha, farinha.id, {
      prazoEntregaDias: 5,
      coberturaDias: 10,
    }),
    /permissão|prazo de entrega/i,
  );
  await assert.rejects(
    salvarParametrosDeCompra(c.estoquista, farinha.id, {
      prazoEntregaDias: -1,
      coberturaDias: 10,
    }),
    /0 a 365/,
  );
  // Insumo de outra organização não é aceito.
  const fora = await cenario();
  const alheio = await fora.insumo("Alheio", null, "1");
  await assert.rejects(
    salvarParametrosDeCompra(c.estoquista, alheio.id, {
      prazoEntregaDias: 1,
      coberturaDias: 1,
    }),
    /não encontrado/,
  );

  await salvarParametrosDeCompra(c.estoquista, farinha.id, {
    prazoEntregaDias: 5,
    coberturaDias: null,
  });
  assert.deepEqual(await parametrosDeCompraDoInsumo(c.gerente, farinha.id), {
    prazoEntregaDias: 5,
    coberturaDias: null,
  });
  const linha = (await sugestoesDeCompra(c.gerente, { agora })).linhas.find(
    (l) => l.insumoId === farinha.id,
  )!;
  assert.equal(linha.prazoEntregaDias, 5);
  assert.equal(linha.coberturaDias, 7);
  assert.deepEqual(linha.parametrosProprios, { prazo: true, cobertura: false });
  // O primeiro movimento é de agora: a média é de 1 dia, e a tela avisa.
  assert.equal(linha.diasMedidos, 1);
  assert.match(linha.avisos.join(" "), /só 1 dia/);
  // 5 kg/dia × (5 + 7) − 5 kg = 55 kg
  assert.equal(linha.faltaMilesimos, 55_000);

  // A outra loja não herda o parâmetro nem o saldo.
  const naB = (await sugestoesDeCompra(c.naLojaB, { agora })).linhas.find(
    (l) => l.insumoId === farinha.id,
  )!;
  assert.equal(naB.prazoEntregaDias, 2);
  assert.equal(naB.situacao, "SEM_SALDO");

  // Os dois em branco apagam a linha.
  await salvarParametrosDeCompra(c.estoquista, farinha.id, {
    prazoEntregaDias: null,
    coberturaDias: null,
  });
  assert.equal(
    await db.parametroDeCompra.count({ where: { insumoId: farinha.id } }),
    0,
  );
});

// ---------------------------------------------------------------------------
// TOLERÂNCIA POR INSUMO E POR CATEGORIA
// ---------------------------------------------------------------------------

test("tolerância: insumo > categoria > contagem, igual na conferência e na aprovação", async () => {
  const c = await cenario();
  const file = await c.insumo("Filé", "Carnes", "10");
  const mussarela = await c.insumo("Mussarela", "Queijos", "10");
  const farinha = await c.insumo("Farinha", "Secos", "10");

  // Só quem confere cadastra.
  await assert.rejects(
    salvarTolerancia(
      c.cozinha,
      { insumoId: file.id },
      { quantidade: "0,1", percentual: "", valor: "" },
    ),
    /permissão|tolerâncias/i,
  );
  await assert.rejects(
    salvarTolerancia(
      c.gerente,
      { categoria: "Não existe" },
      { quantidade: "", percentual: "5", valor: "" },
    ),
    /Categoria não encontrada/,
  );

  await salvarTolerancia(
    c.gerente,
    { insumoId: file.id },
    { quantidade: "0,1", percentual: "", valor: "" },
  );
  // A categoria casa sem diferença de maiúscula.
  await salvarTolerancia(
    c.gerente,
    { categoria: "queijos" },
    { quantidade: "", percentual: "10", valor: "" },
  );

  const cadastro = await listarTolerancias(c.cozinha);
  assert.deepEqual(
    cadastro.categorias.map((x) => [x.categoria, x.tolerancia?.bps ?? null]),
    [
      ["Carnes", null],
      ["Queijos", 1_000],
      ["Secos", null],
    ],
  );
  assert.deepEqual(
    cadastro.insumos.map((i) => [i.nome, i.tolerancia.milesimos]),
    [["Filé", 100]],
  );
  assert.deepEqual(await toleranciaDoInsumo(c.cozinha, mussarela.id), {
    propria: null,
    daCategoria: { bps: 1_000, centavos: null, milesimos: null },
  });

  // Contagem com 5% de tolerância. Todos faltando 0,8 kg de 10 kg = 8%.
  const contagem = await criarContagem(c.cozinha, {
    referencia: new Date(),
    descricao: "",
    categorias: [],
    localId: c.camara.id,
    regras: {
      cega: true,
      responsavelId: null,
      conferenteId: null,
      prazoEm: null,
      toleranciaBps: 500,
      toleranciaCentavos: null,
    },
  });
  for (const insumo of [file, mussarela, farinha]) {
    await registrarItem(c.cozinha, contagem.id, escrita(insumo.id, 9.2));
  }
  await enviarContagem(c.cozinha, contagem.id);

  // A TELA: filé fora (0,1 kg do insumo), mussarela dentro (10% da
  // categoria), farinha fora (5% da contagem).
  const conferencia = (await obterConferencia(c.gerente, contagem.id))!;
  const por = Object.fromEntries(conferencia.linhas.map((l) => [l.nome, l]));
  assert.equal(por["Filé"].origemDaTolerancia, "INSUMO");
  assert.equal(por["Filé"].pedeDecisao, true);
  assert.equal(por["Mussarela"].origemDaTolerancia, "CATEGORIA");
  assert.equal(por["Mussarela"].pedeDecisao, false);
  assert.equal(por["Farinha"].origemDaTolerancia, "CONTAGEM");
  assert.equal(por["Farinha"].pedeDecisao, true);
  assert.equal(conferencia.resumo.pedemDecisao, 2);

  // O SERVIDOR: a mesma régua recusa a aprovação.
  await assert.rejects(
    fecharContagem(c.gerente, contagem.id),
    /2 itens estão fora da tolerância/,
  );
  assert.equal(await c.saldo(file.id), "10", "nada foi aplicado");

  // Alargar a régua do insumo e a da categoria de Secos destrava — sem
  // justificar nada: prova que o servidor lê o cadastro, não só a contagem.
  await salvarTolerancia(
    c.gerente,
    { insumoId: file.id },
    { quantidade: "1", percentual: "", valor: "" },
  );
  await salvarTolerancia(
    c.gerente,
    { categoria: "Secos" },
    { quantidade: "", percentual: "", valor: "30" },
  );
  await fecharContagem(c.gerente, contagem.id);
  assert.equal(await c.saldo(file.id), "9.2");
  assert.equal(await c.saldo(farinha.id), "9.2");

  // Os três campos vazios apagam a regra.
  await salvarTolerancia(
    c.gerente,
    { insumoId: file.id },
    { quantidade: "", percentual: "", valor: "" },
  );
  assert.equal((await toleranciaDoInsumo(c.gerente, file.id))!.propria, null);
});

test("tolerância: contagem sem régua e insumo com régua — só ele trava", async () => {
  const c = await cenario();
  const file = await c.insumo("Filé", "Carnes", "10");
  const farinha = await c.insumo("Farinha", "Secos", "10");
  await salvarTolerancia(
    c.gerente,
    { insumoId: file.id },
    { quantidade: "", percentual: "2", valor: "" },
  );

  const abrir = () =>
    criarContagem(c.cozinha, {
      referencia: new Date(),
      descricao: "",
      categorias: [],
      localId: c.camara.id,
    });

  // Farinha muito fora e sem régua nenhuma: aprova como sempre aprovou.
  const soFarinha = await abrir();
  await registrarItem(c.cozinha, soFarinha.id, escrita(farinha.id, 4));
  await enviarContagem(c.cozinha, soFarinha.id);
  await fecharContagem(c.gerente, soFarinha.id);
  assert.equal(await c.saldo(farinha.id), "4");

  const comFile = await abrir();
  await registrarItem(c.cozinha, comFile.id, escrita(file.id, 9));
  await enviarContagem(c.cozinha, comFile.id);
  await assert.rejects(
    fecharContagem(c.gerente, comFile.id),
    /Um item está fora da tolerância/,
  );

  // A régua é da ORGANIZAÇÃO: outra organização não a enxerga.
  const fora = await cenario();
  assert.deepEqual((await listarTolerancias(fora.gerente)).insumos, []);
});

// ---------------------------------------------------------------------------
// MOTIVOS DE PERDA
// ---------------------------------------------------------------------------

test("motivos de perda: padrão até alguém cadastrar; a primeira mudança adota o padrão", async () => {
  const c = await cenario();

  assert.deepEqual(await motivosParaRegistrar(c.cozinha), MOTIVOS_PADRAO);
  assert.equal((await listarMotivos(c.cozinha)).personalizado, false);

  // Só quem confere cadastra.
  await assert.rejects(
    salvarMotivo(c.cozinha, {
      nome: "Massa passou do ponto",
      exigeObservacao: false,
      ordem: 5,
    }),
    /permissão|motivos de perda/i,
  );
  await assert.rejects(
    salvarMotivo(c.gerente, {
      nome: "Erro: cozinha",
      exigeObservacao: false,
      ordem: 5,
    }),
    /dois-pontos/,
  );

  await salvarMotivo(c.gerente, {
    nome: "Massa passou do ponto",
    exigeObservacao: false,
    ordem: 5,
  });
  const depois = await motivosParaRegistrar(c.cozinha);
  assert.equal(depois.length, MOTIVOS_PADRAO.length + 1);
  assert.equal(depois[0].nome, "Massa passou do ponto", "a ordem manda");
  assert.ok(
    depois.some((m) => m.nome === "Validade"),
    "nenhum padrão se perdeu",
  );
  assert.equal((await listarMotivos(c.cozinha)).personalizado, true);

  // Nome repetido, mesmo com outra caixa, é recusado.
  await assert.rejects(
    salvarMotivo(c.gerente, {
      nome: "validade",
      exigeObservacao: false,
      ordem: 1,
    }),
    /Já existe/,
  );

  // Renomear um padrão (achado pelo nome) e desativar outro.
  await salvarMotivo(c.gerente, {
    nomeAtual: "Desperdício",
    nome: "Sobra de produção",
    exigeObservacao: true,
    ordem: 80,
  });
  await definirMotivoAtivo(
    c.gerente,
    { id: null, nome: "Armazenamento" },
    false,
  );
  const nomes = (await motivosParaRegistrar(c.cozinha)).map((m) => m.nome);
  assert.ok(!nomes.includes("Desperdício"));
  assert.ok(!nomes.includes("Armazenamento"));
  assert.ok(
    (await motivosParaRegistrar(c.cozinha)).find(
      (m) => m.nome === "Sobra de produção",
    )!.exigeObservacao,
  );
  // O desativado continua no cadastro, para poder voltar.
  assert.equal(
    (await listarMotivos(c.gerente)).motivos.find(
      (m) => m.nome === "Armazenamento",
    )!.ativo,
    false,
  );

  // A perda antiga, gravada com o nome que não existe mais, continua legível.
  const tomate = await c.insumo("Tomate", null, "10");
  await db.movimentoEstoque.create({
    data: {
      unidadeId: c.unidade.id,
      insumoId: tomate.id,
      localId: c.camara.id,
      tipo: "PERDA",
      quantidade: "1",
      motivo: "Desperdício: caiu a caixa",
    },
  });
  const antiga = await db.movimentoEstoque.findFirstOrThrow({
    where: { insumoId: tomate.id },
  });
  assert.equal(antiga.motivo, "Desperdício: caiu a caixa");

  // Outra organização continua no padrão.
  const fora = await cenario();
  assert.deepEqual(await motivosParaRegistrar(fora.cozinha), MOTIVOS_PADRAO);
});

test("motivos de perda: o último ativo não pode ser desativado", async () => {
  const c = await cenario();
  for (const motivo of MOTIVOS_PADRAO.slice(1)) {
    await definirMotivoAtivo(c.gerente, { id: null, nome: motivo.nome }, false);
  }
  assert.equal((await motivosParaRegistrar(c.cozinha)).length, 1);
  await assert.rejects(
    definirMotivoAtivo(
      c.gerente,
      { id: null, nome: MOTIVOS_PADRAO[0].nome },
      false,
    ),
    /último motivo ativo/,
  );
  // Reativar funciona.
  await definirMotivoAtivo(c.gerente, { id: null, nome: "Outro" }, true);
  assert.equal((await motivosParaRegistrar(c.cozinha)).length, 2);
});

// ---------------------------------------------------------------------------
// VALIDADE
// ---------------------------------------------------------------------------

/** Uma data a N dias de hoje, no formato do campo. */
const emDias = (dias: number) =>
  new Date(Date.now() + dias * DIA).toISOString().slice(0, 10);

test("validade: o item da nota vira lote ao lançar, e cancelar a nota dá baixa nele", async () => {
  const c = await cenario();
  const mussarela = await c.insumo("Mussarela", "Queijos", "0");
  const tomate = await c.insumo("Tomate", null, "0");

  const { id: notaId } = await criarNota(c.estoquista, {
    fornecedor: "Laticínios Fictícios",
    numero: "123",
    serie: "1",
    recebidaEm: new Date(),
    localDestinoId: c.camara.id,
    observacao: "",
  });
  await adicionarItem(c.estoquista, notaId, {
    insumoId: mussarela.id,
    quantidadeNota: 2,
    embalagemNome: undefined,
    fatorConversao: 3,
    valorTotal: 180,
    salvarEmbalagem: false,
    venceEm: emDias(3),
  });
  // Sem data informada: nenhum lote.
  await adicionarItem(c.estoquista, notaId, {
    insumoId: tomate.id,
    quantidadeNota: 5,
    embalagemNome: undefined,
    fatorConversao: 1,
    valorTotal: 30,
    salvarEmbalagem: false,
  });

  // Rascunho ainda não é estoque: não há lote.
  assert.equal((await listarValidades(c.cozinha)).vencendo.length, 0);

  await lancarNota(c.estoquista, notaId);
  const validades = await listarValidades(c.gerente);
  assert.equal(validades.vencendo.length, 1);
  const lote = validades.vencendo[0];
  assert.equal(lote.insumo, "Mussarela");
  assert.equal(lote.milesimos, 6_000, "na unidade-base: 2 × 3 kg");
  assert.equal(lote.local, "Câmara fria");
  assert.equal(lote.venceEm, emDias(3));
  assert.equal(lote.nota?.numero, "123");
  assert.equal(lote.nota?.fornecedor, "Laticínios Fictícios");
  assert.ok(lote.valorCentavos! > 0);
  // Quem não vê custos não recebe o valor do lote.
  const daCozinha = await listarValidades(c.cozinha);
  assert.equal(daCozinha.vencendo[0].valorCentavos, null);
  assert.equal(daCozinha.valorVencendo, null);

  // A outra loja não vê o lote.
  assert.equal((await listarValidades(c.naLojaB)).vencendo.length, 0);

  await cancelarNota(c.estoquista, notaId);
  assert.equal((await listarValidades(c.gerente)).vencendo.length, 0);
  const baixado = await db.loteDeValidade.findFirstOrThrow({
    where: { notaId },
  });
  assert.ok(baixado.baixadoEm);
  assert.equal(baixado.motivoBaixa, "Nota de entrada cancelada");
});

test("validade: anotar à mão, classificar e dar baixa sem mexer no estoque", async () => {
  const c = await cenario();
  const iogurte = await c.insumo("Iogurte", "Laticínios", "12");

  // Quem só vê não anota.
  await assert.rejects(
    registrarLote(c.soVe, {
      insumoId: iogurte.id,
      localId: null,
      milesimos: 1_000,
      venceEm: emDias(2),
      observacao: null,
    }),
    /permissão|validades/i,
  );
  await assert.rejects(
    registrarLote(c.cozinha, {
      insumoId: iogurte.id,
      localId: null,
      milesimos: 1_000,
      venceEm: "2027-02-31",
      observacao: null,
    }),
    /data de vencimento/,
  );
  // Lugar de outra loja não é aceito.
  const lugarDaB = await db.localEstoque.create({
    data: { unidadeId: c.outraLoja.id, nome: "Depósito B" },
  });
  await assert.rejects(
    registrarLote(c.cozinha, {
      insumoId: iogurte.id,
      localId: lugarDaB.id,
      milesimos: 1_000,
      venceEm: emDias(2),
      observacao: null,
    }),
    /Lugar de estoque não encontrado/,
  );

  const lote = (dias: number, milesimos: number) =>
    registrarLote(c.cozinha, {
      insumoId: iogurte.id,
      localId: c.camara.id,
      milesimos,
      venceEm: emDias(dias),
      observacao: null,
    });
  const vencido = await lote(-5, 2_000);
  await lote(2, 3_000);
  await lote(40, 4_000);

  const validades = await listarValidades(c.gerente);
  assert.deepEqual(
    [
      validades.vencidos.length,
      validades.vencendo.length,
      validades.depois.length,
    ],
    [1, 1, 1],
  );
  assert.equal(validades.vencidos[0].validade.situacao, "VENCIDO");
  // 2 kg a R$ 30.
  assert.equal(validades.valorVencido, 6_000);

  const resumo = await resumoDeValidades(c.cozinha);
  assert.deepEqual(
    [resumo.vencidos, resumo.vencendo, resumo.depois],
    [1, 1, 1],
  );
  assert.equal(resumo.itens.length, 2, "só os urgentes");
  assert.equal(resumo.itens[0].vencido, true, "vencido primeiro");

  // Dar baixa só marca o lote: o saldo fica como estava.
  await assert.rejects(
    baixarLote(c.soVe, vencido.id, "DESCARTADO"),
    /permissão|validades/i,
  );
  // De outra loja, o lote não existe.
  await assert.rejects(
    baixarLote(c.naLojaB, vencido.id, "DESCARTADO"),
    /Lote não encontrado/,
  );
  assert.deepEqual(await baixarLote(c.cozinha, vencido.id, "DESCARTADO"), {
    repetida: false,
  });
  assert.deepEqual(await baixarLote(c.cozinha, vencido.id, "USADO"), {
    repetida: true,
  });
  assert.equal(await c.saldo(iogurte.id), "12", "a baixa não mexe no estoque");
  assert.equal(
    await db.movimentoEstoque.count({ where: { insumoId: iogurte.id } }),
    0,
    "nem cria movimento",
  );
  const gravado = await db.loteDeValidade.findUniqueOrThrow({
    where: { id: vencido.id },
  });
  assert.equal(
    gravado.motivoBaixa,
    "Descartado",
    "o segundo toque não reescreve",
  );
  assert.equal((await listarValidades(c.gerente)).vencidos.length, 0);
});

// ---------------------------------------------------------------------------
// LEMBRETES DE ROTINA
// ---------------------------------------------------------------------------

test("lembretes: a rotina atrasada aparece para quem conta e para quem confere", async () => {
  const c = await cenario();
  // O fuso da loja decide o dia; um instante fixo ao meio-dia de Fortaleza.
  await db.unidade.update({
    where: { id: c.unidade.id },
    data: { fusoHorario: "America/Fortaleza" },
  });
  const rotina = await db.rotinaDeContagem.create({
    data: {
      unidadeId: c.unidade.id,
      nome: "Contagem da praça",
      recorrencia: "DIARIA",
      localId: c.camara.id,
      horarioLimite: "10:00",
      responsavelId: c.cozinha.usuario.id,
      conferenteId: c.gerente.usuario.id,
    },
  });
  const as = (hora: string) => new Date(`2027-01-10T${hora}:00-03:00`);

  assert.deepEqual(await lembretesDeQuemOlha(c.cozinha, as("08:00")), []);

  const perto = await lembretesDeQuemOlha(c.cozinha, as("09:30"));
  assert.equal(perto.length, 1);
  assert.equal(perto[0].situacao, "PERTO_DO_LIMITE");
  // Perto do limite é só para quem conta.
  assert.deepEqual(await lembretesDeQuemOlha(c.gerente, as("09:30")), []);

  const [daCozinha] = await lembretesDeQuemOlha(c.cozinha, as("12:00"));
  assert.equal(daCozinha.situacao, "ATRASADA");
  assert.equal(daCozinha.papel, "RESPONSAVEL");
  const [doGerente] = await lembretesDeQuemOlha(c.gerente, as("12:00"));
  assert.equal(doGerente.papel, "CONFERENTE");
  assert.match(doGerente.texto, /Quem conta: Ana/);

  // Quem só vê o estoque, e quem está em outra loja, não é lembrado.
  assert.deepEqual(await lembretesDeQuemOlha(c.soVe, as("12:00")), []);
  assert.deepEqual(await lembretesDeQuemOlha(c.naLojaB, as("12:00")), []);

  // Contagem enviada naquele dia: quem conta fez a parte dele.
  await db.contagem.create({
    data: {
      unidadeId: c.unidade.id,
      referencia: as("09:40"),
      rotinaId: rotina.id,
      localId: c.camara.id,
      status: "ENVIADA",
      enviadaEm: as("09:50"),
    },
  });
  assert.deepEqual(await lembretesDeQuemOlha(c.cozinha, as("12:00")), []);
  assert.deepEqual(await lembretesDeQuemOlha(c.gerente, as("12:00")), []);
  // No dia seguinte a cobrança volta.
  assert.equal(
    (
      await lembretesDeQuemOlha(
        c.cozinha,
        new Date("2027-01-11T11:00:00-03:00"),
      )
    ).length,
    1,
  );
});

// ---------------------------------------------------------------------------
// O DINHEIRO DA NOTA
// ---------------------------------------------------------------------------

test("entradas: valores da nota só saem do servidor para quem tem custos ou lança", async () => {
  const c = await cenario();
  const mussarela = await c.insumo("Mussarela", "Queijos", "0");
  const { id: notaId } = await criarNota(c.estoquista, {
    fornecedor: "Laticínios Fictícios",
    numero: "77",
    serie: "1",
    recebidaEm: new Date(),
    localDestinoId: c.camara.id,
    observacao: "",
  });
  await adicionarItem(c.estoquista, notaId, {
    insumoId: mussarela.id,
    quantidadeNota: 10,
    embalagemNome: undefined,
    fatorConversao: 1,
    valorTotal: 340,
    salvarEmbalagem: false,
  });
  await lancarNota(c.estoquista, notaId);

  // A COZINHA (só ver e contar) e quem só vê: nenhum valor, em lugar nenhum.
  for (const semDinheiro of [c.cozinha, c.soVe]) {
    const lista = await listarNotas(semDinheiro);
    assert.equal(lista.length, 1);
    assert.equal(lista[0].valorTotal, null);
    assert.equal(lista[0].totalItens, 1, "o que chegou continua à vista");

    const nota = (await obterNota(semDinheiro, notaId))!;
    assert.equal(nota.podeVerValores, false);
    assert.equal(nota.valorTotal, null);
    assert.equal(nota.itens[0].valorUnitario, null);
    assert.equal(nota.itens[0].valorTotal, null);
    assert.equal(String(nota.itens[0].quantidade), "10", "a quantidade sim");
    // Nem escondido em outro campo do objeto.
    assert.ok(!JSON.stringify(nota).includes("340"));
    assert.ok(!JSON.stringify(lista).includes("340"));
  }

  // Quem LANÇA (sem `estoque.custos`) vê: está com o papel na mão.
  const doEstoquista = (await obterNota(c.estoquista, notaId))!;
  assert.equal(doEstoquista.podeVerValores, true);
  assert.equal(String(doEstoquista.valorTotal), "340");
  assert.equal(String(doEstoquista.itens[0].valorUnitario), "34");
  assert.equal(String((await listarNotas(c.estoquista))[0].valorTotal), "340");

  // Quem tem `estoque.custos` (sem lançar) também.
  const doGerente = (await obterNota(c.gerente, notaId))!;
  assert.equal(String(doGerente.itens[0].valorTotal), "340");
  assert.equal(String((await listarNotas(c.gerente))[0].valorTotal), "340");
});
