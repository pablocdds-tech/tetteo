import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import {
  aplicarSecao,
  escreverIntervalos,
  lerHora,
  lerIntervalos,
  linhas,
  resumoDasMudancas,
  validarConfiguracao,
  type Campos,
} from "./conteudo";
import { conteudoInicial } from "./inicial";
import type { ConfiguracaoDoSite, Loja } from "./types";

const ler = (f: string) =>
  JSON.parse(fs.readFileSync(f, "utf8")) as ConfiguracaoDoSite;
const EXEMPLO = "src/modules/links/pagina/exemplos/site.teste.json";
const base = () => ler(EXEMPLO);

/** Os campos que o formulário da loja mandaria para deixar a loja como está. */
function camposDaLoja(l: Loja): Campos {
  const c: Campos = {
    id: l.id,
    nome: l.nome,
    regiao: l.regiao ?? "",
    foto: l.foto ?? "",
    selo: l.selo ?? "",
    inauguracao: String(l.inauguracao ?? ""),
    servicos: l.servicos.join("\n"),
    nota: String(l.nota ?? ""),
    avaliacoes: String(l.avaliacoes ?? ""),
    fusoHorario: l.fusoHorario,
    "canais.pedido.url": l.canais.pedido?.url ?? "",
    "canais.pedido.tipo": l.canais.pedido?.tipo ?? "outro",
    "canais.mapa": l.canais.mapa ?? "",
    "canais.whatsapp.numero": l.canais.whatsapp?.numero ?? "",
    "canais.whatsapp.mensagem": l.canais.whatsapp?.mensagem ?? "",
  };
  for (const h of l.horarios)
    for (const s of ["salao", "delivery", "retirada"] as const)
      c[`horarios.${h.dia}.${s}`] = escreverIntervalos(h[s]);
  if (l.reservas) {
    c["reservas.ativa"] = l.reservas.ativa ? "sim" : "";
    l.reservas.mesas.forEach((m, i) => {
      c[`mesas.${i}.id`] = m.id;
      c[`mesas.${i}.lugares`] = String(m.lugares);
      c[`mesas.${i}.ambiente`] = m.ambiente ?? "";
      c[`mesas.${i}.juntaCom`] = (m.juntaCom ?? []).join(", ");
    });
  }
  return c;
}
const erros = (r: ReturnType<typeof aplicarSecao>) => (r.ok ? [] : r.erros);
const novo = (r: ReturnType<typeof aplicarSecao>) => {
  assert.equal(r.ok, true, JSON.stringify(erros(r)));
  return (r as { cfg: ConfiguracaoDoSite }).cfg;
};

describe("leitura de horários", () => {
  it("aceita os jeitos comuns de escrever", () => {
    assert.equal(lerHora("18"), "18:00");
    assert.equal(lerHora("18h"), "18:00");
    assert.equal(lerHora("18h30"), "18:30");
    assert.equal(lerHora("9:05"), "09:05");
    assert.equal(lerHora("24:00"), null);
    assert.equal(lerHora("18:7"), null);
    assert.equal(lerHora("noite"), null);
  });
  it("um ou vários intervalos; vazio é 'não funciona'", () => {
    assert.deepEqual(lerIntervalos("18:00-23:00"), [
      { abre: "18:00", fecha: "23:00" },
    ]);
    assert.deepEqual(lerIntervalos("11h às 14h e 18h às 23h30"), [
      { abre: "11:00", fecha: "14:00" },
      { abre: "18:00", fecha: "23:30" },
    ]);
    assert.deepEqual(lerIntervalos("17:00 - 00:00, 16:45–01:00"), [
      { abre: "17:00", fecha: "00:00" },
      { abre: "16:45", fecha: "01:00" },
    ]);
    assert.deepEqual(lerIntervalos("  "), []);
  });
  it("o que não dá para ler devolve null, nunca um horário inventado", () => {
    assert.equal(lerIntervalos("de noite"), null);
    assert.equal(lerIntervalos("18:00"), null);
    assert.equal(lerIntervalos("18:00-18:00"), null);
    assert.equal(lerIntervalos("18:00-25:00"), null);
  });
});

describe("linhas de formulário", () => {
  it("junta por índice, ignora as vazias e as marcadas para remover", () => {
    const c: Campos = {
      "mesas.0.id": "M1",
      "mesas.0.lugares": "4",
      "mesas.1.id": "M2",
      "mesas.1.remover": "sim",
      "mesas.2.id": " ",
      "mesas.2.lugares": "",
      "mesas.10.id": "M9",
      "outras.0.id": "X",
      "mesas.x.id": "ruim",
    };
    assert.deepEqual(linhas(c, "mesas"), [
      { id: "M1", lugares: "4" },
      { id: "M9" },
    ]);
  });
});

describe("linhas em branco com seletor no valor padrão", () => {
  it("não viram item: data especial e fala do mascote", () => {
    assert.deepEqual(
      linhas({ "datas.0.tipo": "fechado", "datas.0.data": "" }, "datas", [
        "tipo",
      ]),
      [],
    );
    assert.deepEqual(
      linhas(
        { "m.0.gatilho": "inicio", "m.0.secao": "", "m.0.texto": " " },
        "m",
        ["gatilho", "secao"],
      ),
      [],
    );
    assert.equal(
      linhas(
        { "datas.0.tipo": "fechado", "datas.0.mensagem": "Reforma" },
        "datas",
        ["tipo"],
      ).length,
      1,
    );
  });
  it("o formulário da loja com as três linhas de data em branco publica sem erro", () => {
    const c = camposDaLoja(base().lojas[0]);
    for (const i of [0, 1, 2])
      Object.assign(c, {
        [`datas.${i}.tipo`]: "fechado",
        [`datas.${i}.data`]: "",
        [`datas.${i}.mensagem`]: "",
      });
    assert.equal(aplicarSecao(base(), "loja", c).ok, true);
  });
  it("o formulário do mascote com linhas em branco publica sem erro", () => {
    const cfg = base();
    const c: Campos = { nome: cfg.mascote.nome };
    cfg.mascote.mensagens.forEach((m, i) =>
      Object.assign(c, {
        [`mensagens.${i}.id`]: m.id,
        [`mensagens.${i}.texto`]: m.texto,
        [`mensagens.${i}.gatilho`]: m.gatilho,
        [`mensagens.${i}.secao`]: m.secao ?? "",
        [`mensagens.${i}.prioridade`]: String(m.prioridade ?? ""),
      }),
    );
    Object.assign(c, {
      "mensagens.20.gatilho": "inicio",
      "mensagens.20.secao": "",
      "mensagens.20.texto": "",
      "mensagens.20.id": "",
    });
    const r = aplicarSecao(cfg, "mascote", c);
    assert.equal(r.ok, true);
    assert.equal(
      (r as { cfg: ConfiguracaoDoSite }).cfg.mascote.mensagens.length,
      cfg.mascote.mensagens.length,
    );
  });
});

describe("configurações que já existem passam na validação", () => {
  it("a página completa de exemplo", () =>
    assert.deepEqual(validarConfiguracao(base()), []));
  it("o ponto de partida de uma unidade nova", () =>
    assert.deepEqual(
      validarConfiguracao(conteudoInicial("Rede fictícia", "Loja fictícia")),
      [],
    ));
});

describe("marca e tema", () => {
  const campos = (extra: Campos = {}): Campos => ({
    nome: "Vitaliano",
    slogan: "Pizzaria",
    logo: "/midia/logo.webp",
    fundo: "#8c2f1b",
    fundoEscuro: "#2b1410",
    destaque: "#f2b233",
    instagram: "https://instagram.com/exemplo",
    barraFixa: "sim",
    ...extra,
  });
  it("salva e desliga o aviso de demonstração quando a caixa não vem marcada", () => {
    const cfg = novo(aplicarSecao(base(), "marca", campos()));
    assert.equal(cfg.marca.nome, "Vitaliano");
    assert.equal(cfg.tema.destaque, "#f2b233");
    assert.equal(cfg.barraFixa, true);
    assert.equal(cfg.demonstracao, false);
  });
  it("recusa link perigoso, cor fora do formato e nome vazio", () => {
    assert.match(
      erros(
        aplicarSecao(base(), "marca", campos({ logo: "javascript:alert(1)" })),
      )[0],
      /^Logo/,
    );
    assert.match(
      erros(aplicarSecao(base(), "marca", campos({ instagram: "/perfil" })))[0],
      /^Instagram/,
    );
    assert.match(
      erros(aplicarSecao(base(), "marca", campos({ destaque: "laranja" })))[0],
      /#rrggbb/,
    );
    assert.match(
      erros(aplicarSecao(base(), "marca", campos({ nome: "" })))[0],
      /obrigatório/,
    );
    assert.match(
      erros(
        aplicarSecao(base(), "marca", campos({ logo: "//evil.example/x.png" })),
      )[0],
      /^Logo/,
    );
  });
});

describe("loja", () => {
  const centro = () => base().lojas[0];
  it("reenviar o formulário sem mexer não muda a loja", () => {
    const antes = base();
    const depois = novo(aplicarSecao(antes, "loja", camposDaLoja(centro())));
    // compara como fica gravado em JSON: campo vazio não é gravado
    const json = (v: unknown) => JSON.parse(JSON.stringify(v));
    assert.deepEqual(json(depois.lojas[0]), json(antes.lojas[0]));
  });
  it("horário novo, dia sem expediente e vários turnos", () => {
    const c = camposDaLoja(centro());
    c["horarios.1.salao"] = "";
    c["horarios.1.delivery"] = "";
    c["horarios.2.salao"] = "11h às 14h e 18h às 23h";
    const l = novo(aplicarSecao(base(), "loja", c)).lojas[0];
    assert.equal(
      l.horarios.some((h) => h.dia === 1),
      false,
    );
    assert.equal(l.horarios.find((h) => h.dia === 2)!.salao!.length, 2);
  });
  it("horário ilegível ou sobreposto aponta o dia e o serviço", () => {
    const c = camposDaLoja(centro());
    c["horarios.3.salao"] = "à noite";
    assert.match(
      erros(aplicarSecao(base(), "loja", c))[0],
      /salão de quarta: não entendi "à noite"/,
    );
    const d = camposDaLoja(centro());
    d["horarios.3.salao"] = "18:00-23:00, 22:00-23:30";
    assert.match(
      erros(aplicarSecao(base(), "loja", d))[0],
      /quarta, salão: os intervalos se sobrepõem/,
    );
  });
  it("pausa manual, data especial e canais", () => {
    const c = camposDaLoja(centro());
    Object.assign(c, {
      "pausa.ativa": "sim",
      "pausa.mensagem": "Voltamos às 20h",
      "datas.0.data": "2026-12-24",
      "datas.0.tipo": "horario",
      "datas.0.salao": "11:00-15:00",
      "datas.0.mensagem": "Almoço de Natal",
      "datas.1.data": "2026-12-25",
      "datas.1.tipo": "fechado",
      "canais.whatsapp.numero": "(84) 99999-0000",
    });
    const l = novo(aplicarSecao(base(), "loja", c)).lojas[0];
    assert.deepEqual(l.pausa, {
      ativa: true,
      ate: undefined,
      mensagem: "Voltamos às 20h",
    });
    assert.equal(l.datasEspeciais!.length, 2);
    assert.deepEqual(l.datasEspeciais![0].salao, [
      { abre: "11:00", fecha: "15:00" },
    ]);
    assert.equal(l.canais.whatsapp!.numero, "84999990000");
  });
  it("recusa data repetida, data impossível, link de pedido relativo e WhatsApp curto", () => {
    const com = (extra: Campos) =>
      erros(
        aplicarSecao(base(), "loja", { ...camposDaLoja(centro()), ...extra }),
      ).join(" | ");
    assert.match(
      com({ "datas.0.data": "2026-12-24", "datas.1.data": "2026-12-24" }),
      /data especial repetida/,
    );
    assert.match(
      com({ "datas.0.data": "2026-02-30" }),
      /data especial inválida/,
    );
    assert.match(
      com({ "datas.0.data": "2026-12-24", "datas.0.tipo": "horario" }),
      /sem horário/,
    );
    assert.match(com({ "canais.pedido.url": "/pedido" }), /link de pedido/);
    assert.match(
      com({ "canais.pedido.url": "data:text/html,x" }),
      /link de pedido/,
    );
    assert.match(com({ "canais.whatsapp.numero": "9999" }), /WhatsApp com DDD/);
    assert.match(com({ nota: "7" }), /nota vai de 1 a 5/);
    assert.match(com({ fusoHorario: "Marte/Olimpo" }), /fuso horário/);
  });
  it("mesas: lugares, repetição e união com mesa que não existe", () => {
    const com = (extra: Campos) =>
      erros(
        aplicarSecao(base(), "loja", { ...camposDaLoja(centro()), ...extra }),
      ).join(" | ");
    assert.match(com({ "mesas.0.lugares": "0" }), /lugares de 1 a 50/);
    assert.match(com({ "mesas.1.id": "S1" }), /mesa repetida \(S1\)/);
    assert.match(com({ "mesas.1.juntaCom": "S9" }), /não existe a mesa "S9"/);
    assert.match(com({ "mesas.0.id": "mesa um" }), /nome de mesa inválido/);
    const semMesas: Campos = { ...camposDaLoja(centro()) };
    for (const k of Object.keys(semMesas))
      if (k.startsWith("mesas.")) delete semMesas[k];
    assert.match(
      erros(aplicarSecao(base(), "loja", semMesas)).join(),
      /cadastre ao menos uma mesa/,
    );
  });
  it("as regras de reserva que a tela não mostra (bloqueios do arquivo) são preservadas", () => {
    const cfg = base();
    const casa = cfg.lojas.find((l) => l.id === "casa")!;
    const depois = novo(aplicarSecao(cfg, "loja", camposDaLoja(casa)));
    assert.deepEqual(
      depois.lojas.find((l) => l.id === "casa")!.reservas!.bloqueios,
      casa.reservas!.bloqueios,
    );
  });
});

describe("lojas: criar, ordenar e remover", () => {
  it("cria com identificador próprio, sem repetir", () => {
    let cfg = novo(aplicarSecao(base(), "lojaNova", { nome: "Centro" }));
    assert.equal(cfg.lojas.at(-1)!.id, "centro-2");
    cfg = novo(aplicarSecao(cfg, "lojaNova", { nome: "São José / Zona Sul" }));
    assert.equal(cfg.lojas.at(-1)!.id, "sao-jose-zona-sul");
    assert.equal(
      erros(aplicarSecao(base(), "lojaNova", { nome: " " }))[0],
      "Dê um nome à nova loja.",
    );
  });
  it("sobe, desce e não passa das pontas", () => {
    const cfg = novo(
      aplicarSecao(base(), "lojaOrdem", { id: "jardim", sentido: "subir" }),
    );
    assert.deepEqual(cfg.lojas.map((l) => l.id).slice(0, 2), [
      "jardim",
      "centro",
    ]);
    assert.equal(
      aplicarSecao(base(), "lojaOrdem", { id: "centro", sentido: "subir" }).ok,
      false,
    );
    assert.equal(
      aplicarSecao(base(), "lojaOrdem", { id: "casa", sentido: "descer" }).ok,
      false,
    );
  });
  it("remover exige confirmação e solta as avaliações daquela loja", () => {
    assert.equal(aplicarSecao(base(), "lojaRemover", { id: "vila" }).ok, false);
    const cfg = novo(
      aplicarSecao(base(), "lojaRemover", { id: "vila", confirmo: "sim" }),
    );
    assert.equal(
      cfg.lojas.some((l) => l.id === "vila"),
      false,
    );
    assert.equal(
      cfg.avaliacoes.some((a) => a.lojaId === "vila"),
      false,
    );
  });
});

describe("listas e textos", () => {
  it("avaliações: guarda a ordem da tela e recusa loja desconhecida e nota fora de 1 a 5", () => {
    const cfg = novo(
      aplicarSecao(base(), "avaliacoes", {
        "avaliacoes.0.autor": "Ana",
        "avaliacoes.0.texto": "Muito bom",
        "avaliacoes.0.nota": "5",
        "avaliacoes.0.lojaId": "centro",
        "avaliacoes.1.autor": "Bia",
        "avaliacoes.1.texto": "Ótimo",
        "avaliacoes.2.autor": "Sai",
        "avaliacoes.2.texto": "x",
        "avaliacoes.2.remover": "sim",
      }),
    );
    assert.deepEqual(
      cfg.avaliacoes.map((a) => a.autor),
      ["Ana", "Bia"],
    );
    assert.ok(
      cfg.avaliacoes[0].atualizadoEm! > cfg.avaliacoes[1].atualizadoEm!,
    );
    assert.notEqual(cfg.avaliacoes[0].id, cfg.avaliacoes[1].id);
    const ruim = erros(
      aplicarSecao(base(), "avaliacoes", {
        "avaliacoes.0.autor": "Ana",
        "avaliacoes.0.texto": "x",
        "avaliacoes.0.lojaId": "marte",
        "avaliacoes.0.nota": "9",
      }),
    ).join(" | ");
    assert.match(ruim, /loja desconhecida/);
    assert.match(ruim, /nota vai de 1 a 5/);
  });
  it("Instagram: só link do instagram.com e imagem segura", () => {
    const ok = aplicarSecao(base(), "instagram", {
      "instagram.0.imagem": "/midia/a.webp",
      "instagram.0.link": "https://www.instagram.com/p/abc/",
    });
    assert.equal(novo(ok).instagram.length, 1);
    const ruim = erros(
      aplicarSecao(base(), "instagram", {
        "instagram.0.imagem": "javascript:x",
        "instagram.0.link": "https://evil.example/p",
      }),
    ).join(" | ");
    assert.match(ruim, /imagem/);
    assert.match(ruim, /instagram\.com/);
  });
  it("mascote: marcador que não existe e seção sem parte da página são recusados", () => {
    const ruim = erros(
      aplicarSecao(base(), "mascote", {
        nome: "Zé",
        "mensagens.0.texto": "Oi {cliente}",
        "mensagens.0.gatilho": "inicio",
        "mensagens.1.texto": "Veja",
        "mensagens.1.gatilho": "secao",
      }),
    ).join(" | ");
    assert.match(ruim, /não existe o marcador \{cliente\}/);
    assert.match(ruim, /escolha a parte da página/);
    const cfg = novo(
      aplicarSecao(base(), "mascote", {
        nome: "Zé",
        "mensagens.0.texto": "Oi! São {qtd_lojas} casas.",
        "mensagens.0.gatilho": "secao",
        "mensagens.0.secao": "lojas",
        "mensagens.0.prioridade": "3",
      }),
    );
    assert.deepEqual(cfg.mascote.mensagens[0], {
      id: "m-oi-sao-qtd-lojas-casas",
      texto: "Oi! São {qtd_lojas} casas.",
      gatilho: "secao",
      secao: "lojas",
      prioridade: 3,
    });
  });
  it("apoio e dias fechados: datas ordenadas, sem repetição; data impossível é recusada", () => {
    const c: Campos = {
      "reserva.titulo": "Reserve",
      "reserva.link": "/reservas",
      "sugestoes.titulo": "Sugira",
      "sugestoes.mostrar": "sim",
      diasFechados: "2027-01-01\n2026-12-31\n2026-12-31\n",
    };
    const cfg = novo(aplicarSecao(base(), "apoio", c));
    assert.deepEqual(cfg.diasFechados, ["2026-12-31", "2027-01-01"]);
    assert.equal(cfg.apoio.trabalhe, undefined);
    assert.equal(cfg.apoio.sac, undefined);
    assert.match(
      erros(
        aplicarSecao(base(), "apoio", { ...c, diasFechados: "31/12/2026" }),
      )[0],
      /não é uma data/,
    );
    assert.match(
      erros(
        aplicarSecao(base(), "apoio", {
          ...c,
          "reserva.link": "javascript:void(0)",
        }),
      )[0],
      /Reserve sua mesa: link/,
    );
  });
  it("mês ou dia que não existe vira recado, não erro", () => {
    for (const data of ["2027-13-01", "2027-02-30", "2027-00-10"]) {
      const cfg = { ...base(), diasFechados: [data] };
      assert.ok(
        validarConfiguracao(cfg).some((e) => e.includes(data)),
        data,
      );
    }
  });
  it("vagas: ativa sem cargo e sem texto de autorização é recusada", () => {
    const ruim = erros(
      aplicarSecao(base(), "vagas", {
        ativa: "sim",
        titulo: "Vagas",
        cargos: "",
        turnos: "Noite",
        consentimento: "ok",
        "reservas.titulo": "Reserve",
      }),
    ).join(" | ");
    assert.match(ruim, /ao menos um cargo/);
    assert.match(ruim, /texto de autorização/);
  });
  it("seção desconhecida não altera nada", () => {
    assert.deepEqual(aplicarSecao(base(), "segredos", {}), {
      ok: false,
      erros: ["Seção desconhecida."],
    });
  });
  it("a configuração de entrada nunca é modificada", () => {
    const antes = base();
    const copia = structuredClone(antes);
    aplicarSecao(antes, "marca", {
      nome: "Outro",
      fundo: "#000000",
      fundoEscuro: "#000000",
      destaque: "#ffffff",
    });
    aplicarSecao(antes, "lojaRemover", { id: "vila", confirmo: "sim" });
    assert.deepEqual(antes, copia);
  });
});

describe("resumo do rascunho", () => {
  it("os mesmos campos em outra ordem não são mudança", () => {
    const c = base();
    const virado = Object.fromEntries(
      Object.entries(c)
        .reverse()
        .map(([k, v]) => [
          k,
          k === "tema" ? Object.fromEntries(Object.entries(v).reverse()) : v,
        ]),
    ) as ConfiguracaoDoSite;
    assert.deepEqual(resumoDasMudancas(c, virado), []);
  });
  it("sem mudança, lista vazia", () =>
    assert.deepEqual(resumoDasMudancas(base(), base()), []));
  it("aponta cada parte que mudou, pelo nome que aparece no painel", () => {
    const r = base();
    r.marca.nome = "Outro";
    r.textos.chamada = "Peça já";
    r.lojas[0].regiao = "Centro histórico";
    r.lojas = [r.lojas[1], r.lojas[0], r.lojas[3]];
    r.lojas.push({ ...structuredClone(r.lojas[0]), id: "nova", nome: "Praia" });
    r.diasFechados = [];
    r.mascote.nome = "Zé";
    assert.deepEqual(resumoDasMudancas(base(), r), [
      "Marca e cores",
      "Banner e títulos",
      "Loja Centro",
      "Loja nova: Praia",
      "Loja removida: Vila Nova",
      "Ordem das lojas",
      "Dias fechados",
      "Mascote",
    ]);
  });
  it("remover uma loja, sem mexer nas outras, não conta como mudança de ordem", () => {
    const r = base();
    r.lojas = r.lojas.filter((l) => l.id !== "jardim");
    assert.deepEqual(resumoDasMudancas(base(), r), [
      "Loja removida: Jardim das Flores",
    ]);
  });
});
