// Estados da referência em 430x932 com relógio simulado e interações (sem enviar nada).
import fs from "node:fs";
import {
  load,
  chromePath,
} from "/root/.claude/skills/website-mapper/scripts/_tools.mjs";
const { chromium } = await load("@playwright/test");
const URL_REF =
  process.env.REF_URL || "https://grupoiphome.com.br/links?o=site";
const OUT = process.env.OUT || "docs/screenshots/reference/mobile/estados";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ["--no-sandbox"],
});
const log = [];
async function abrir(nome, iso, url = URL_REF, vp = [430, 932]) {
  const ctx = await browser.newContext({
    viewport: { width: vp[0], height: vp[1] },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
    timezoneId: "America/Fortaleza",
  });
  const page = await ctx.newPage();
  if (iso) await page.clock.install({ time: new Date(iso) });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForSelector(".lojas");
  await page.waitForLoadState("networkidle").catch(() => {});
  if (iso) await page.clock.runFor(800);
  else await page.waitForTimeout(800);
  return {
    ctx,
    page,
    shot: async (s, full = true) => {
      await page.screenshot({
        path: `${OUT}/${nome}${s ? "-" + s : ""}.png`,
        fullPage: full,
        animations: "disabled",
      });
    },
  };
}
const lojas = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("details.loja")].map((d) => ({
      nome: d.querySelector(".nome b").textContent,
      open: d.open,
      status: d.querySelector(".status").innerText.replace(/\n/g, " "),
      classe: d.querySelector(".status").className,
      pill: d.querySelector(".cz-linha")?.innerText || null,
      trilha:
        d.querySelector(".cz-trilha")?.innerText.replace(/\n+/g, " | ") || null,
      horas: d.querySelector(".horas").innerText.replace(/\n/g, " / "),
      acoes: [...d.querySelectorAll(".acao")].map(
        (a) =>
          a.textContent.trim() +
          "→" +
          new URL(a.href).host +
          (a.target ? " [" + a.target + "]" : ""),
      ),
    })),
  );

// Relógio simulado em America/Fortaleza (UTC-3). 29/12/2026 é terça, dia normal.
const CENARIOS = {
  "aberto-20h": "2026-12-29T23:00:00Z",
  "antes-de-abrir-15h": "2026-12-29T18:00:00Z",
  "so-delivery-16h50": "2026-12-29T19:50:00Z",
  "so-delivery-00h30": "2026-12-30T03:30:00Z",
  "apos-fechar-01h30": "2026-12-30T04:30:00Z",
  "vespera-de-fechado-23h": "2026-12-31T02:00:00Z",
  "fechado-hoje-31-12": "2026-12-31T15:00:00Z",
};
for (const [nome, iso] of Object.entries(CENARIOS)) {
  const { ctx, page, shot } = await abrir(nome, iso);
  await page.clock.runFor(1500);
  await shot("");
  log.push({
    cenario: nome,
    relogio: iso,
    lojas: await lojas(page),
    barra: await page.locator(".barra").count(),
    falando: await page.evaluate(
      () => document.querySelector("#fom-balao")?.textContent,
    ),
  });
  await ctx.close();
}
// Interações com hora real simulada "aberto"
{
  const { ctx, page, shot } = await abrir("interacoes", CENARIOS["aberto-20h"]);
  const st = async (rot) =>
    log.push({
      passo: rot,
      abertas: await page.evaluate(() =>
        [...document.querySelectorAll("details.loja")]
          .filter((d) => d.open)
          .map((d) => d.querySelector(".nome b").textContent),
      ),
      scrollY: await page.evaluate(() => Math.round(scrollY)),
      balao: await page.evaluate(() => {
        const w = document.querySelector("#fominha");
        return w.classList.contains("falando")
          ? document.querySelector("#fom-balao").textContent
          : null;
      }),
    });
  await page.clock.runFor(1600);
  await st("após 1,6 s (fala inicial)");
  await shot("fala-inicial", false);
  await page.clock.runFor(5000);
  await st("após 6,6 s (balão some)");
  const s = (n) => page.locator("details.loja summary").nth(n);
  for (const [i, rot] of [
    [1, "abre 2ª loja"],
    [0, "clica na 1ª (já aberta?)"],
    [2, "abre 3ª"],
    [3, "abre última"],
    [3, "fecha a última"],
  ]) {
    await s(i).click();
    await page.clock.runFor(700);
    await st(rot);
  }
  await shot("varias-abertas");
  await page.locator(".fom-btn").click({ force: true });
  await page.clock.runFor(400);
  await st("menu do mascote aberto");
  await shot("mascote-menu", false);
  log.push({
    menuMascote: await page.evaluate(() =>
      [...document.querySelectorAll("#fom-menu a")].map(
        (a) => a.innerText.replace(/\n/g, " · ") + "→" + new URL(a.href).host,
      ),
    ),
  });
  await page.keyboard.press("Escape");
  await page.clock.runFor(300);
  log.push({
    escFechaMenu: await page.evaluate(
      () => !document.querySelector("#fominha").classList.contains("menu"),
    ),
  });
  await page.locator(".fom-btn").click({ force: true });
  await page.clock.runFor(300);
  await page.locator("h2#lojas").click();
  await page.clock.runFor(300);
  log.push({
    cliqueForaFechaMenu: await page.evaluate(
      () => !document.querySelector("#fominha").classList.contains("menu"),
    ),
  });
  await page.locator(".sug summary").click();
  await page.clock.runFor(900);
  await shot("sugestao-aberta", false);
  log.push({
    sugestao: await page.evaluate(() => ({
      mascoteVisivel: getComputedStyle(document.querySelector("#fominha"))
        .display,
      barraVisivel: getComputedStyle(document.querySelector(".barra")).display,
      campos: [...document.querySelectorAll(".sug input,.sug textarea")].map(
        (e) => e.id + " max=" + e.maxLength,
      ),
    })),
  });
  await page.locator(".sug button[type=submit]").click();
  await page.clock.runFor(200); // vazio: só validação local, nada é enviado
  log.push({
    sugestaoVazia: await page.evaluate(
      () => document.querySelector("#sug-aviso").textContent,
    ),
  });
  await shot("sugestao-erro", false);
  await page.locator(".sug summary").click();
  await page.clock.runFor(300);
  await page.locator(".falam").scrollIntoViewIfNeeded();
  await page.clock.runFor(1200);
  await st("seção de avaliações visível");
  const car = () =>
    page.evaluate(() => {
      const t = document.querySelector(".cartoes");
      return {
        scrollLeft: Math.round(t.scrollLeft),
        max: t.scrollWidth - t.clientWidth,
        cartoes: t.children.length,
        larguraCartao: t.children[0].getBoundingClientRect().width,
        lerTudo: [...t.querySelectorAll(".mais")].filter((b) => !b.hidden)
          .length,
      };
    });
  log.push({ carrossel: await car() });
  await page.locator('.setas button[data-dir="1"]').click();
  await page.waitForTimeout(900);
  log.push({ proximo: await car() });
  await page.locator('.setas button[data-dir="-1"]').click();
  await page.waitForTimeout(900);
  await page.locator('.setas button[data-dir="-1"]').click();
  await page.waitForTimeout(1200);
  log.push({ anteriorNoInicioVaiAoFim: await car() });
  const mais = page.locator(".mais:not([hidden])").first();
  if (await mais.count()) {
    await mais.scrollIntoViewIfNeeded();
    await mais.click();
    log.push({ lerTudo: await mais.textContent() });
    await shot("ler-tudo", false);
  }
  await page.locator(".galeria").scrollIntoViewIfNeeded();
  await page.clock.runFor(1200);
  await st("seção Instagram visível");
  log.push({
    instagram: await page.evaluate(() =>
      [...document.querySelectorAll(".grade a")].map((a) => ({
        w: Math.round(a.getBoundingClientRect().width),
        h: Math.round(a.getBoundingClientRect().height),
        host: new URL(a.href).host,
        target: a.target,
      })),
    ),
  });
  await page.evaluate(() => scrollTo(0, 0));
  await page.clock.runFor(1000);
  await st("volta ao topo");
  await ctx.close();
}
// Parâmetros de URL e âncora
for (const [nome, url] of [
  ["sem-parametro", "https://grupoiphome.com.br/links"],
  ["ancora-lojas", "https://grupoiphome.com.br/links?o=site#lojas"],
  [
    "utm",
    "https://grupoiphome.com.br/links?utm_source=ig&utm_campaign=x&fbclid=1&gclid=2",
  ],
]) {
  const { ctx, page, shot } = await abrir(nome, CENARIOS["aberto-20h"], url);
  await page.clock.runFor(1000);
  await shot("", false);
  log.push({
    url,
    scrollY: await page.evaluate(() => Math.round(scrollY)),
    origem: await page.evaluate(() => window._origem),
    html: await page.evaluate(
      () =>
        document.querySelector("#app").innerHTML.replace(/\s+/g, " ").length,
    ),
  });
  await ctx.close();
}
await browser.close();
fs.writeFileSync(
  "docs/discovery/raw/estados.json",
  JSON.stringify(log, null, 1),
);
console.log(JSON.stringify(log, null, 0).replace(/\},\{/g, "},\n{"));
