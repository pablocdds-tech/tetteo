// Converte os dados capturados da referência para o formato próprio, SÓ para a comparação visual local.
// A saída fica em docs/discovery/raw (fora do git): tem marca, textos e avaliações de terceiros.
import fs from "node:fs";
const r = JSON.parse(
  fs.readFileSync("docs/discovery/raw/respostas.json", "utf8"),
);
const cfg = Object.fromEntries(
  r["/rest/v1/links_config"].map((c) => [c.chave, c.valor || {}]),
);
const g = r["/api/google/vitrine"];
const norm = (t) =>
  String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const demo = JSON.parse(
  fs.readFileSync("tests/fixtures/site.teste.json", "utf8"),
);
const lojasRef = r["/rest/v1/links_lojas"].filter((l) => l.ativo !== false);
const lojas = lojasRef.map((l) => {
  const gl = g?.lojas?.find((x) => norm(x.nome).includes(norm(l.nome)));
  return {
    id: l.id,
    nome: l.nome,
    regiao: l.bairro,
    foto: "/demo/foto.svg",
    selo: l.selo || undefined,
    inauguracao: l.inauguracao,
    servicos: l.servicos || [],
    nota: gl?.nota ? Math.round(gl.nota * 10) / 10 : l.nota,
    avaliacoes: gl?.total || l.avaliacoes,
    fusoHorario: "America/Fortaleza",
    chaveMetricas: norm(l.nome).trim().replace(/\s+/g, "-"),
    horarios: l.horarios.map((h) => ({
      dia: h.dia,
      salao: [{ abre: h.abre, fecha: h.fecha }],
      delivery: [
        { abre: h.delivery_abre || h.abre, fecha: h.delivery_fecha || h.fecha },
      ],
    })),
    // destinos neutros: a comparação é visual, os links da referência não são usados
    canais: {
      pedido: { tipo: "outro", url: "https://pedido.example.com/" },
      mapa: "https://mapa.example.com/",
      whatsapp: { numero: "84900000001" },
    },
  };
});
const avaliacoes = [];
[0, 1].forEach((rodada) =>
  lojasRef.forEach((l, i) => {
    const gl = g?.lojas?.find((x) => norm(x.nome).includes(norm(l.nome)));
    const d = gl?.destaques?.[rodada];
    if (d?.texto?.trim())
      avaliacoes.push({
        id: `g${rodada}-${i}`,
        lojaId: l.id,
        autor: d.nome || "Cliente",
        nota: 5,
        texto: d.texto,
        data: d.em,
        atualizadoEm: `${9 - rodada}${99 - i}`,
      });
  }),
);
const painel = r["/api/painel/vitrine"]?.lojas || {};
const valores = Object.fromEntries(
  Object.entries(painel)
    .filter(([, v]) => v.mostrar)
    .map(([k, v]) => [
      k,
      {
        cozinhaMin: v.cozinhaMin,
        entregaMin: v.entregaMin,
        casaMin: v.casaMin,
        ultimoMin: v.ultimoMin,
        janela: v.media === "dia" ? "dia" : "hora",
        natureza: "medido",
      },
    ]),
);
const c = cfg.cabecalho,
  a = cfg.apoio;
const out = {
  ...demo,
  demonstracao: false,
  marca: { nome: c.titulo, slogan: c.subtitulo, logo: "/demo/foto.svg" },
  tema: {
    fundo: cfg.aparencia.fundo,
    fundoEscuro: cfg.aparencia.fundo_escuro,
    destaque: cfg.aparencia.botao,
  },
  heroi: {
    foto: "/demo/foto.svg",
    titulo: c.heroi_titulo,
    destaque: c.heroi_destaque,
    frase: c.heroi_frase,
  },
  textos: {
    chamada: c.cta,
    tituloLojas: c.titulo_lojas,
    tituloAvaliacoes: c.titulo_avaliacoes,
    subAvaliacoes: c.sub_avaliacoes,
    tituloInstagram: "Direto do nosso Instagram",
  },
  redes: { instagram: "https://instagram.com/exemplo" },
  apoio: {
    trabalhe: {
      titulo: a.trabalhe_titulo,
      sub: a.trabalhe_sub,
      link: "https://vagas.example.com",
    },
    reserva: {
      titulo: a.reserva_titulo,
      sub: a.reserva_sub,
      link: "https://reservas.example.com",
    },
    sugestoes: {
      mostrar: true,
      titulo: "Mande sua sugestão",
      sub: `Conte o que você gostaria de ver no ${c.titulo}`,
    },
    sac: {
      titulo: a.sac_titulo,
      sub: a.sac_sub,
      link: "https://wa.me/5584900000999",
    },
  },
  diasFechados: cfg.dias_fechados?.datas || [],
  lojas,
  avaliacoes,
  metricas: { fonte: "demonstracao", intervaloMs: 20000, valores },
};
fs.writeFileSync(
  "docs/discovery/raw/site.referencia.json",
  JSON.stringify(out, null, 1),
);
console.log(
  "lojas",
  lojas.length,
  "avaliacoes",
  avaliacoes.length,
  "metricas",
  Object.keys(valores).join(","),
);
