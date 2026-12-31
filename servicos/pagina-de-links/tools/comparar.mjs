// Comparação visual referência × implementação, nas mesmas condições.
// Pré-requisito: implementação no ar (IMPL_URL) com SITE_CONFIG=docs/discovery/raw/site.referencia.json,
// RELOGIO_DE_TESTE=1 e COMPARACAO_VISUAL=1.
// Uso: node tools/comparar.mjs [rodada]
import fs from "node:fs";
import {
  load,
  chromePath,
} from "/root/.claude/skills/website-mapper/scripts/_tools.mjs";
const { chromium } = await load("@playwright/test");
const sharp = await load("sharp");
const pixelmatch = await load("pixelmatch");
const RODADA = process.argv[2] || "r1";
const REF = "https://grupoiphome.com.br/links?o=site";
const IMPL = process.env.IMPL_URL || "http://localhost:3100/links?o=site";
const VIEWPORTS = (
  process.env.VIEWPORTS ||
  "320x568,360x800,375x812,390x844,393x852,412x915,430x932,768x1024,1024x768,1280x720,1366x768,1440x900,1920x1080"
)
  .split(",")
  .map((v) => v.split("x").map(Number));
const CENARIOS = {
  aberto: "2026-12-29T23:00:00Z",
  "antes-de-abrir": "2026-12-29T18:00:00Z",
  "fechado-hoje": "2026-12-31T15:00:00Z",
};
const cap = JSON.parse(
  fs.readFileSync("docs/discovery/raw/respostas.json", "utf8"),
);
// Regiões excluídas (identidade visual e mídia de terceiros): pintadas de cinza nos dois lados.
const MASCARA = `
  .logo, .foto, .grade a, .heroi img { background: #777 !important; background-image: none !important; }
  .logo > *, .fom-btn svg, .mascote-botao svg { visibility: hidden !important; }
  .heroi img { object-position: -9999px 0 !important; }
  .demo { display: none !important; }
  *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
  .fom-balao, .mascote-balao { opacity: 0 !important; }`;
const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ["--no-sandbox"],
});
async function capturar(lado, url, w, h, iso, arquivo) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    isMobile: w < 768,
    hasTouch: w < 768,
    locale: "pt-BR",
    timezoneId: "America/Fortaleza",
  });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(iso) });
  if (lado === "ref") {
    // Repete as respostas já capturadas: mesmo conteúdo dos dois lados e nenhuma carga extra no site de origem.
    await page.route(/supabase\.co\/rest\/v1\/(links_\w+)/, (r) => {
      const k =
        "/rest/v1/" +
        r
          .request()
          .url()
          .match(/rest\/v1\/(links_\w+)/)[1];
      return cap[k] ? r.fulfill({ json: cap[k] }) : r.continue();
    });
    await page.route(/\/api\/(google|painel)\/vitrine/, (r) => {
      const k = new URL(r.request().url()).pathname;
      return cap[k] ? r.fulfill({ json: cap[k] }) : r.continue();
    });
    await page.route(
      /cdninstagram|cloudflareinsights|rpc\/links_registrar/,
      (r) => r.abort(),
    );
  }
  await page.goto(
    lado === "ref" ? url : `${url}&agora=${encodeURIComponent(iso)}`,
    { waitUntil: "load" },
  );
  await page.waitForSelector(".lojas");
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(1000);
  await page.addStyleTag({ content: MASCARA });
  await page.clock.runFor(300);
  const geo = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const r = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return {
        x: +b.x.toFixed(1),
        y: +(b.y + scrollY).toFixed(1),
        w: +b.width.toFixed(1),
        h: +b.height.toFixed(1),
      };
    };
    const lojas = [...document.querySelectorAll(".loja")];
    return {
      pagina: {
        w: document.documentElement.scrollWidth,
        h: document.documentElement.scrollHeight,
      },
      overflowX: document.documentElement.scrollWidth > innerWidth,
      topo: r(q(".topo")),
      heroi: r(q(".heroi")),
      chamada: r(q(".heroi a")),
      tituloLojas: r(q("#lojas")),
      loja1: r(lojas[0]),
      loja2: r(lojas[1]),
      loja3: r(lojas[2]),
      loja4: r(lojas[3]),
      status1: r(lojas[0]?.querySelector(".status")),
      quadro: r(q(".cz-trilha, .vivo-quadro")),
      acoes: r(q(".acoes")),
      apoio: r(q(".apoio")),
      sugestao: r(q(".sug")),
      avaliacoes: r(q(".falam")),
      cartoes: r(q(".cartoes")),
      comentario1: r(q(".coment")),
      instagram: r(q(".galeria")),
      grade1: r(q(".grade a")),
      barra: r(q(".barra")),
      barraBotao: r(q(".barra a")),
      mascote: r(q(".fom-btn, .mascote-botao")),
    };
  });
  await page.screenshot({
    path: arquivo,
    fullPage: true,
    animations: "disabled",
  });
  await ctx.close();
  return geo;
}
const ler = async (f) => {
  const { data, info } = await sharp(f)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
};
const completar = (i, w, h) =>
  i.w === w && i.h === h
    ? i.data
    : sharp(i.data, { raw: { width: i.w, height: i.h, channels: 4 } })
        .extend({
          top: 0,
          left: 0,
          right: w - i.w,
          bottom: h - i.h,
          background: { r: 255, g: 0, b: 255, alpha: 1 },
        })
        .raw()
        .toBuffer();
const resultados = [];
for (const [nome, iso] of Object.entries(CENARIOS)) {
  for (const [w, h] of nome === "aberto"
    ? VIEWPORTS
    : VIEWPORTS.filter((v) => v[0] === 430)) {
    const dir = `docs/screenshots/comparisons/${RODADA}/${nome}-${w}x${h}`;
    fs.mkdirSync(dir, { recursive: true });
    const gRef = await capturar("ref", REF, w, h, iso, `${dir}/reference.png`);
    const gImp = await capturar(
      "impl",
      IMPL,
      w,
      h,
      iso,
      `${dir}/implementation.png`,
    );
    const a = await ler(`${dir}/reference.png`),
      b = await ler(`${dir}/implementation.png`);
    const W = Math.max(a.w, b.w),
      H = Math.max(a.h, b.h);
    const diff = Buffer.alloc(W * H * 4);
    const n = pixelmatch(
      await completar(a, W, H),
      await completar(b, W, H),
      diff,
      W,
      H,
      { threshold: 0.1 },
    );
    await sharp(diff, { raw: { width: W, height: H, channels: 4 } })
      .png()
      .toFile(`${dir}/difference.png`);
    const escala = Math.min(1, 1400 / H); // lado a lado: referência | implementação | diferença
    const partes = await Promise.all(
      ["reference", "implementation", "difference"].map((f) =>
        sharp(`${dir}/${f}.png`)
          .resize({ height: Math.round(H * escala) })
          .png()
          .toBuffer({ resolveWithObject: true }),
      ),
    );
    const larg = partes.reduce((s, p) => s + p.info.width + 8, 8);
    let x = 8;
    await sharp({
      create: {
        width: larg,
        height: Math.round(H * escala) + 16,
        channels: 4,
        background: "#222",
      },
    })
      .composite(
        partes.map((p) => {
          const c = { input: p.data, left: x, top: 8 };
          x += p.info.width + 8;
          return c;
        }),
      )
      .png()
      .toFile(`${dir}/comparison.png`);
    const faixas = [];
    for (let y0 = 0; y0 < H; y0 += 50) {
      let c = 0;
      const y1 = Math.min(y0 + 50, H);
      for (let y = y0; y < y1; y++)
        for (let xx = 0; xx < W; xx++) {
          const i = (y * W + xx) * 4;
          if (diff[i] === 255 && diff[i + 1] === 0 && diff[i + 2] === 0) c++;
        }
      if (c)
        faixas.push({ y: y0, pct: +((100 * c) / (W * (y1 - y0))).toFixed(1) });
    }
    const geoDelta = {};
    for (const k of Object.keys(gRef)) {
      const p = gRef[k],
        q = gImp[k];
      if (p && q && typeof p === "object" && "x" in p) {
        const d = {
          dx: +(q.x - p.x).toFixed(1),
          dy: +(q.y - p.y).toFixed(1),
          dw: +(q.w - p.w).toFixed(1),
          dh: +(q.h - p.h).toFixed(1),
        };
        if (Object.values(d).some((v) => Math.abs(v) > 0.05)) geoDelta[k] = d;
      } else if (!!p !== !!q)
        geoDelta[k] = p ? "falta na implementação" : "sobra na implementação";
    }
    resultados.push({
      cenario: nome,
      viewport: `${w}x${h}`,
      referencia: `${a.w}x${a.h}`,
      implementacao: `${b.w}x${b.h}`,
      pixelsDiferentes: n,
      divergenciaPct: +((100 * n) / (W * H)).toFixed(3),
      overflowX: { ref: gRef.overflowX, impl: gImp.overflowX },
      geometria: geoDelta,
      pioresFaixas: faixas.sort((p, q) => q.pct - p.pct).slice(0, 4),
    });
    console.log(
      nome,
      `${w}x${h}`,
      resultados.at(-1).divergenciaPct + "%",
      `ref ${a.w}x${a.h} impl ${b.w}x${b.h}`,
      JSON.stringify(geoDelta).slice(0, 400),
    );
  }
}
await browser.close();
fs.writeFileSync(
  `docs/screenshots/comparisons/${RODADA}/relatorio.json`,
  JSON.stringify(resultados, null, 1),
);
