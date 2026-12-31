import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  notaGeral,
  ordenarAvaliacoes,
  notaBr,
  milharBr,
  dataBr,
} from "./avaliacoes";
import {
  destinoDoPedido,
  listar,
  servicosExclusivos,
  whatsappDaPagina,
} from "./lojas";
import {
  apresentarMetricas,
  calcularMetricas,
  type PedidoEvento,
} from "./metricas";
import { escolherMensagem, preencher } from "./mascote";
import { origemDoTrafego } from "./origem";
import { validarSugestao } from "./sugestao";
import { linkWhatsapp, urlSegura } from "./url";
import type { Loja, MensagemMascote } from "./types";

describe("nota geral", () => {
  it("média pesada pelo número de avaliações (valores observados na referência)", () => {
    const g = notaGeral([
      { nota: 4.9, avaliacoes: 1657 },
      { nota: 4.9, avaliacoes: 3341 },
      { nota: 4.8, avaliacoes: 606 },
      { nota: 4.9, avaliacoes: 1157 },
    ]);
    assert.deepEqual(g, { media: 4.9, total: 6761 });
    assert.equal(notaBr(g!.media), "4,9");
    assert.equal(milharBr(g!.total), "6.761");
  });
  it("sem avaliações: não mostra nota", () =>
    assert.equal(notaGeral([{ nota: 0, avaliacoes: 0 }, {}]), null));
});

describe("avaliações", () => {
  const avs = [
    {
      id: "1",
      lojaId: "b",
      autor: "A",
      nota: 5,
      texto: "ok",
      atualizadoEm: "2026-01-03",
    },
    {
      id: "2",
      lojaId: "a",
      autor: "B",
      nota: 5,
      texto: "ok",
      atualizadoEm: "2026-01-01",
    },
    {
      id: "3",
      lojaId: "b",
      autor: "C",
      nota: 3,
      texto: "ruim",
      atualizadoEm: "2026-01-05",
    },
    {
      id: "4",
      lojaId: "b",
      autor: "D",
      nota: 4,
      texto: "bom",
      atualizadoEm: "2026-01-02",
    },
    { id: "5", lojaId: "a", autor: "E", nota: 5, texto: "  " },
  ];
  it("só positivas com texto, uma de cada loja primeiro na ordem das lojas", () => {
    assert.deepEqual(
      ordenarAvaliacoes(avs, [{ id: "a" }, { id: "b" }]).map((a) => a.id),
      ["2", "1", "4"],
    );
  });
  it("data no formato brasileiro", () =>
    assert.equal(dataBr("2026-12-30T20:37:24Z"), "30/12/2026"));
});

describe("lojas", () => {
  const l = (id: string, servicos: string[]) => ({ id, servicos }) as Loja;
  it("serviços exclusivos de uma loja", () => {
    const lojas = [l("a", ["Pizza"]), l("b", ["Pizza", "Chopp", "Vinhos"])];
    assert.deepEqual(servicosExclusivos(lojas, lojas[1]), ["Chopp", "Vinhos"]);
    assert.equal(listar(["a", "b", "c"]), "a, b e c");
  });
});

describe("indicadores ao vivo", () => {
  const agora = new Date("2026-12-29T23:00:00Z");
  const ha = (min: number) =>
    new Date(agora.getTime() - min * 60000).toISOString();
  const pedido = (
    id: string,
    prontoHa: number,
    cozinha: number,
    extra: Partial<PedidoEvento> = {},
  ): PedidoEvento => ({
    id,
    tipo: "delivery",
    criadoEm: ha(prontoHa + cozinha + 1),
    aceitoEm: ha(prontoHa + cozinha),
    prontoEm: ha(prontoHa),
    saiuEm: ha(prontoHa - 2),
    entregueEm: ha(prontoHa - 12),
    ...extra,
  });
  it("média móvel da última hora, com último pedido", () => {
    const m = calcularMetricas(
      [
        pedido("1", 20, 8),
        pedido("2", 30, 10),
        pedido("3", 40, 6),
        pedido("4", 90, 50),
      ],
      agora,
    );
    assert.equal(m.mostrar, true);
    assert.equal(m.cozinhaMin, 8);
    assert.equal(m.ultimoMin, 8);
    assert.equal(m.amostra, 3);
    assert.equal(m.entregaMin, 10);
    assert.equal(m.casaMin, 21);
  });
  it("ignora cancelados, agendados, retirada e salão", () => {
    const m = calcularMetricas(
      [
        pedido("1", 5, 8, { cancelado: true }),
        pedido("2", 6, 8, { agendado: true }),
        pedido("3", 7, 8, { tipo: "retirada" }),
        pedido("4", 8, 8, { tipo: "salao" }),
      ],
      agora,
    );
    assert.deepEqual(m, { mostrar: false, motivo: "sem_dados" });
  });
  it("amostra insuficiente: não mostra", () => {
    assert.equal(
      calcularMetricas([pedido("1", 5, 8), pedido("2", 6, 9)], agora).motivo,
      "amostra_insuficiente",
    );
  });
  it("dados atrasados (nada pronto nem entregue há 30 min): não mostra", () => {
    assert.equal(
      calcularMetricas(
        [pedido("1", 43, 8), pedido("2", 45, 9), pedido("3", 50, 9)],
        agora,
      ).motivo,
      "dados_atrasados",
    );
  });
  it("cozinha parada há mais de 30 min some, sem esconder as entregas recentes", () => {
    const m = calcularMetricas(
      [pedido("1", 31, 8), pedido("2", 35, 9), pedido("3", 40, 9)],
      agora,
    );
    assert.equal(m.mostrar, true);
    assert.equal(m.cozinhaMin, undefined);
    assert.equal(m.ultimoMin, undefined);
    assert.equal(m.entregaMin, 10);
    assert.equal(m.casaMin, 22);
  });
  it("tempos discrepantes e negativos ficam fora da média", () => {
    const m = calcularMetricas(
      [
        pedido("1", 5, 8),
        pedido("2", 6, 8),
        pedido("3", 7, 8),
        pedido("4", 8, 400),
        pedido("5", 9, -5),
      ],
      agora,
    );
    assert.equal(m.cozinhaMin, 8);
    assert.equal(m.amostra, 3);
  });
  it("sem entregador ou sem conclusão: mostra cozinha, omite entrega e casa", () => {
    const sem = { saiuEm: undefined, entregueEm: undefined };
    const m = calcularMetricas(
      [pedido("1", 5, 8, sem), pedido("2", 6, 8, sem), pedido("3", 7, 8, sem)],
      agora,
    );
    assert.equal(m.cozinhaMin, 8);
    assert.equal(m.entregaMin, undefined);
    assert.equal(m.casaMin, undefined);
  });
  it("pedido com horário no futuro não entra", () => {
    assert.equal(calcularMetricas([pedido("1", -5, 8)], agora).mostrar, false);
  });
  it("acima da meta: 'a todo vapor', sem números", () => {
    const m = calcularMetricas(
      [pedido("1", 5, 30), pedido("2", 6, 30), pedido("3", 7, 30)],
      agora,
      { metaCozinhaMin: 20 },
    );
    assert.equal(m.todoVapor, true);
    assert.deepEqual(apresentarMetricas(m, true), {
      faixa: "Cozinha a todo vapor agora",
      quadro: null,
    });
  });
  it("apresentação: nada com loja fechada ou sem dados; três colunas quando há tudo", () => {
    const m = {
      mostrar: true,
      cozinhaMin: 8,
      entregaMin: 10,
      casaMin: 21,
      ultimoMin: 1,
      janela: "hora" as const,
    };
    assert.deepEqual(apresentarMetricas(m, false), {
      faixa: null,
      quadro: null,
    });
    assert.deepEqual(apresentarMetricas({ mostrar: false }, true), {
      faixa: null,
      quadro: null,
    });
    assert.deepEqual(apresentarMetricas(undefined, true), {
      faixa: null,
      quadro: null,
    });
    const v = apresentarMetricas(m, true);
    assert.equal(v.faixa, "Último pedido pronto em");
    assert.equal(v.faixaValor, "1 min");
    assert.equal(v.quadro!.titulo, "Ao vivo agora");
    assert.equal(v.quadro!.legenda, "média da última hora");
    assert.deepEqual(
      v.quadro!.colunas.map((c) => c.valor),
      ["8 min", "10 min", "~21 min"],
    );
  });
  it("sem último pedido: faixa usa a média; previsão nunca se chama 'ao vivo'", () => {
    const v = apresentarMetricas(
      { mostrar: true, cozinhaMin: 12, natureza: "previsao" },
      true,
    );
    assert.equal(v.faixa, "Saindo da cozinha em");
    assert.equal(v.quadro!.titulo, "Previsão da casa");
    assert.equal(v.quadro!.colunas.length, 1);
    assert.equal(v.quadro!.rodape, undefined);
  });
});

describe("mascote", () => {
  const msgs: MensagemMascote[] = [
    { id: "oi", texto: "Oi!", gatilho: "inicio" },
    { id: "lojas", texto: "São {qtd} casas", gatilho: "secao", secao: "lojas" },
    { id: "loja", texto: "{loja}: desde {ano}", gatilho: "loja_aberta" },
    {
      id: "noite",
      texto: "Boa noite",
      gatilho: "inicio",
      prioridade: 5,
      horario: { de: "22:00", ate: "02:00" },
    },
    {
      id: "natal",
      texto: "Feliz Natal",
      gatilho: "inicio",
      prioridade: 9,
      dataInicio: "2026-12-24",
      dataFim: "2026-12-25",
    },
  ];
  const ctx = (extra: object) => ({
    agora: new Date("2026-12-29T20:00:00-03:00"),
    fuso: "America/Fortaleza",
    historico: {},
    gatilho: "inicio" as const,
    ...extra,
  });
  it("escolhe por gatilho, prioridade, horário e período", () => {
    assert.equal(escolherMensagem(msgs, ctx({}))!.texto, "Oi!");
    assert.equal(
      escolherMensagem(
        msgs,
        ctx({ agora: new Date("2026-12-29T23:00:00-03:00") }),
      )!.texto,
      "Boa noite",
    );
    assert.equal(
      escolherMensagem(
        msgs,
        ctx({ agora: new Date("2026-12-24T12:00:00-03:00") }),
      )!.texto,
      "Feliz Natal",
    );
  });
  it("uma vez por visita; a de loja, uma vez por loja", () => {
    assert.equal(escolherMensagem(msgs, ctx({ historico: { oi: 1 } })), null);
    const c = (lojaId: string, historico = {}) =>
      ctx({
        gatilho: "loja_aberta",
        lojaId,
        historico,
        variaveis: { loja: lojaId, ano: 2020 },
      });
    assert.equal(escolherMensagem(msgs, c("a"))!.id, "loja:a");
    assert.equal(escolherMensagem(msgs, c("a", { "loja:a": 1 })), null);
    assert.equal(
      escolherMensagem(msgs, c("b", { "loja:a": 1 }))!.texto,
      "b: desde 2020",
    );
  });
  it("mensagem com marcador sem valor não é dita", () => {
    assert.equal(preencher("{loja}: desde {ano}", { loja: "A" }), null);
    assert.equal(
      escolherMensagem(msgs, ctx({ gatilho: "secao", secao: "lojas" })),
      null,
    );
  });
  it("repetição só depois do intervalo mínimo", () => {
    const m: MensagemMascote[] = [
      { id: "x", texto: "x", gatilho: "inicio", repeticaoMinMs: 60000 },
    ];
    const t = new Date("2026-12-29T20:00:00-03:00").getTime();
    assert.equal(
      escolherMensagem(m, ctx({ historico: { x: t - 30000 } })),
      null,
    );
    assert.equal(
      escolherMensagem(m, ctx({ historico: { x: t - 90000 } }))!.texto,
      "x",
    );
  });
});

describe("origem do tráfego", () => {
  it("'o' vence utm_source; sem os dois, o referenciador; sem nada, direto", () => {
    assert.equal(
      origemDoTrafego("https://x.com/links?o=site&utm_source=ig").origem,
      "site",
    );
    assert.equal(
      origemDoTrafego(
        "https://x.com/links?utm_source=ig&utm_campaign=c&fbclid=1",
      ).origem,
      "ig",
    );
    assert.equal(
      origemDoTrafego(
        "https://x.com/links?utm_source=ig&utm_campaign=c&fbclid=1",
      ).clique,
      "fbclid",
    );
    assert.equal(
      origemDoTrafego("https://x.com/links", "https://www.google.com/").origem,
      "google.com",
    );
    assert.equal(origemDoTrafego("https://x.com/links").origem, "direto");
    assert.equal(
      origemDoTrafego("https://x.com/links?o=" + "a".repeat(80)).origem.length,
      40,
    );
  });
});

describe("sugestão e links", () => {
  it("validação igual à observada", () => {
    assert.equal(
      validarSugestao({ nome: "", texto: "" })!.mensagem,
      "Escreva o seu nome e a sugestão.",
    );
    assert.equal(
      validarSugestao({ nome: "A", texto: "Uma ideia boa" })!.mensagem,
      "Escreva o seu nome.",
    );
    assert.equal(
      validarSugestao({ nome: "Ana", texto: "oi" })!.mensagem,
      "Escreva a sua sugestão.",
    );
    assert.equal(
      validarSugestao({ nome: "Ana", texto: "Uma ideia boa" }),
      null,
    );
  });
  it("só http(s); WhatsApp com 55 e mensagem codificada", () => {
    assert.equal(urlSegura("javascript:alert(1)"), "");
    assert.equal(urlSegura("//evil.com", true), "");
    assert.equal(urlSegura("#lojas", true), "#lojas");
    assert.equal(urlSegura("https://a.com/x"), "https://a.com/x");
    assert.equal(
      linkWhatsapp("(84) 99999-0000", "Olá, tudo bem?"),
      "https://wa.me/5584999990000?text=Ol%C3%A1%2C%20tudo%20bem%3F",
    );
    assert.equal(linkWhatsapp("123"), "");
  });
});

describe("destino do Pedir agora", () => {
  const com = (url?: string) =>
    ({ canais: { pedido: url ? { tipo: "outro", url } : undefined } }) as Loja;
  it("uma loja: direto para o pedido", () => {
    assert.equal(
      destinoDoPedido([com("https://example.com/cardapio")]),
      "https://example.com/cardapio",
    );
  });
  it("várias lojas, ou sem link válido: para a lista de lojas", () => {
    const l = com("https://example.com/");
    for (const lojas of [[l, l], [com()], [com("javascript:alert(1)")], []])
      assert.equal(destinoDoPedido(lojas), "#lojas");
  });
});

describe("Falar no WhatsApp", () => {
  const com = (numero?: string) =>
    ({ canais: { whatsapp: numero ? { numero } : undefined } }) as Loja;
  it("uma loja com número: abre a conversa", () => {
    assert.equal(
      whatsappDaPagina([com("(84) 99000-0000")]),
      "https://wa.me/5584990000000",
    );
  });
  it("sem número ou com várias lojas: sem botão no alto", () => {
    const l = com("84990000000");
    for (const lojas of [[com()], [l, l], []])
      assert.equal(whatsappDaPagina(lojas), "");
  });
});
