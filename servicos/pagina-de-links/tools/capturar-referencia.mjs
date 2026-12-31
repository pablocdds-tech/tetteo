// Captura a página de referência em todos os viewports e grava os dados que ela carrega.
// Uso: node tools/capturar-referencia.mjs   (precisa de ~/.website-mapper/tools)
import fs from "node:fs";
import {
  load,
  chromePath,
} from "/root/.claude/skills/website-mapper/scripts/_tools.mjs";
const { chromium } = await load("@playwright/test");
const URL_REF =
  process.env.REF_URL || "https://grupoiphome.com.br/links?o=site";
export const VIEWPORTS = [
  [320, 568],
  [360, 800],
  [375, 812],
  [390, 844],
  [393, 852],
  [412, 915],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
];
const grupo = (w) => (w < 768 ? "mobile" : w < 1280 ? "tablet" : "desktop");
const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ["--no-sandbox"],
});
const falhas = new Set(),
  respostas = {};
const resumo = [];
for (const [w, h] of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    isMobile: w < 768,
    hasTouch: w < 768,
    locale: "pt-BR",
    timezoneId: "America/Fortaleza",
  });
  const page = await ctx.newPage();
  page.on("requestfailed", (r) => falhas.add(new URL(r.url()).host));
  page.on("response", async (r) => {
    const u = r.url();
    if (/rest\/v1\/links_|\/api\//.test(u) && r.request().method() === "GET") {
      try {
        respostas[u.replace(/^https:\/\/[^/]+/, "").split("?")[0]] =
          await r.json();
      } catch {}
    }
  });
  await page.goto(URL_REF, { waitUntil: "load" });
  await page.waitForSelector(".lojas", { timeout: 20000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(6500); // deixa o balão do mascote aparecer e sumir
  const dims = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
    iw: innerWidth,
  }));
  const file = `docs/screenshots/reference/${grupo(w)}/links-${w}x${h}.png`;
  await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
  await page.screenshot({
    path: file.replace(".png", "-dobra.png"),
    animations: "disabled",
  });
  resumo.push({
    viewport: `${w}x${h}`,
    alturaPagina: dims.sh,
    overflowHorizontal: dims.sw > dims.iw,
    arquivo: file,
  });
  await ctx.close();
}
await browser.close();
fs.mkdirSync("docs/discovery/raw", { recursive: true });
fs.writeFileSync(
  "docs/discovery/raw/respostas.json",
  JSON.stringify(respostas, null, 1),
);
console.log(
  JSON.stringify(
    { resumo, hostsComFalha: [...falhas], respostas: Object.keys(respostas) },
    null,
    1,
  ),
);
