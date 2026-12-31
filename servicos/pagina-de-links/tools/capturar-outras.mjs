import fs from "node:fs";
import {
  load,
  chromePath,
} from "/root/.claude/skills/website-mapper/scripts/_tools.mjs";
const { chromium } = await load("@playwright/test");
const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ["--no-sandbox"],
});
const out = {};
for (const [nome, url] of [
  ["reservas", "https://grupoiphome.com.br/reservas"],
  ["trabalhe", "https://grupoiphome.com.br/trabalhe"],
  ["home", "https://grupoiphome.com.br/"],
]) {
  const ctx = await browser.newContext({
    viewport: { width: 430, height: 932 },
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
    timezoneId: "America/Fortaleza",
  });
  const page = await ctx.newPage();
  const reqs = new Set();
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (/api|rest|rpc/.test(u.pathname))
      reqs.add(r.method() + " " + u.host + u.pathname);
  });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(2500);
  await page.screenshot({
    path: `docs/screenshots/reference/mobile/${nome}-430x932.png`,
    fullPage: true,
    animations: "disabled",
  });
  out[nome] = await page.evaluate(() => {
    const vis = (e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const sel =
      location.hash === "#trabalhe" || location.pathname === "/"
        ? document.querySelector("#trabalhe") || document.body
        : document.body;
    return {
      urlFinal: location.href,
      titulo: document.title,
      altura: document.documentElement.scrollHeight,
      secoes: [
        ...document.querySelectorAll(
          "section[id],[id][class*=sec],main > *[id]",
        ),
      ]
        .map((s) => s.id)
        .slice(0, 40),
      titulos: [...document.querySelectorAll("h1,h2,h3")]
        .filter(vis)
        .map((h) => h.tagName + " " + h.innerText.trim().slice(0, 70))
        .slice(0, 40),
      campos: [...sel.querySelectorAll("input,select,textarea")]
        .map((e) => ({
          tag: e.tagName,
          type: e.type,
          id: e.id || e.name,
          visivel: vis(e),
          required: e.required,
          max: e.maxLength > 0 ? e.maxLength : undefined,
          accept: e.accept || undefined,
          placeholder: e.placeholder || undefined,
          opcoes:
            e.tagName === "SELECT"
              ? [...e.options].map((o) => o.text).slice(0, 12)
              : undefined,
          rotulo: (e.labels && e.labels[0]
            ? e.labels[0].innerText
            : e.getAttribute("aria-label") || ""
          ).slice(0, 60),
        }))
        .slice(0, 60),
      botoes: [...sel.querySelectorAll("button,a.btn,[role=button]")]
        .filter(vis)
        .map((b) => b.innerText.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 40),
      linksExternos: [
        ...new Set(
          [...document.querySelectorAll("a[href^=http]")].map(
            (a) => new URL(a.href).host,
          ),
        ),
      ],
    };
  });
  out[nome].chamadas = [...reqs];
  await ctx.close();
}
await browser.close();
fs.writeFileSync(
  "docs/discovery/raw/outras-paginas.json",
  JSON.stringify(out, null, 1),
);
console.log(JSON.stringify(out, null, 0).slice(0, 9000));
