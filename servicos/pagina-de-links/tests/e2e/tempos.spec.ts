import fs from "node:fs";
import http from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { BASE } from "./apoio";

/** Cardápio Web de mentira: devolve os pedidos que o teste mandar. Nenhuma consulta real. */
const PASTA = "tests/.saida/dados-3101";
type Pedido = Record<string, unknown>;
let pedidos: Pedido[] = [];
let resposta = 200;
let chaves: (string | undefined)[] = [];
let caminhos: string[] = [];
let servidor: http.Server;

test.beforeAll(async () => {
  servidor = http.createServer((req, res) => {
    chaves.push(req.headers["x-api-key"] as string | undefined);
    caminhos.push(`${req.method} ${(req.url ?? "").split("?")[0]}`);
    res.writeHead(resposta, { "Content-Type": "application/json" });
    res.end(JSON.stringify(resposta === 200 ? pedidos : { error: "x" }));
  });
  await new Promise<void>((ok) => servidor.listen(3191, "127.0.0.1", ok));
  // Pedidos deixados por uma rodada interrompida saem da conta antes de começar.
  const arquivo = `${PASTA}/pedidos.json`;
  if (fs.existsSync(arquivo)) {
    const sobras = JSON.parse(fs.readFileSync(arquivo, "utf8")) as {
      id: string;
    }[];
    pedidos = sobras.map((p) => ({
      ...novo("canceled", 1, 1),
      id: Number(p.id),
    }));
    await new Promise((ok) => setTimeout(ok, 1800));
  }
});
test.afterAll(async () => {
  servidor.closeAllConnections();
  await new Promise((ok) => servidor.close(ok));
});
const limpar = () => {
  for (const f of ["configuracao.json", "versoes.json", "rascunho.json"])
    fs.rmSync(`${PASTA}/${f}`, { force: true });
  chaves = [];
  caminhos = [];
  resposta = 200;
};
test.beforeEach(limpar);
test.afterEach(limpar);

const ha = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
let serie = Math.floor(Math.random() * 1e6) * 100;
const novo = (status: string, criado: number, mudou: number): Pedido => ({
  id: ++serie,
  status,
  order_type: "delivery",
  created_at: ha(criado),
  updated_at: ha(mudou),
  customer: { name: "Cliente Secreto", phone: "84999990000" },
});
async function entrar(page: Page) {
  await page.setExtraHTTPHeaders({
    "x-forwarded-for": `10.9.${serie % 250}.${Math.floor(Math.random() * 250)}`,
  });
  await page.goto(`${BASE}/painel/entrar`);
  await page.getByLabel("Usuário").fill("gerente");
  await page.getByLabel("Senha").fill("senha-de-teste-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/entrar"));
}
async function publicar(page: Page, baixa: boolean) {
  await page.goto(`${BASE}/painel/conteudo`);
  await page.locator("#indicadores > summary").click();
  const f = page.locator('form[data-secao="indicadores"]');
  await f.getByLabel("Mostrar os tempos medidos na página").check();
  await f.getByLabel(/A baixa do pedido é dada/).setChecked(baixa);
  await f.getByRole("button", { name: "Salvar no rascunho" }).click();
  await expect(page.locator(".painel-mudancas li")).toHaveText([
    "Tempos ao vivo",
  ]);
  await page
    .locator(".painel-rascunho")
    .getByRole("button", { name: "Publicar" })
    .click();
  await expect(page.locator(".painel-ok")).toContainText("Publicado.");
}
const metricas = async (page: Page) =>
  (await (await page.request.get(`${BASE}/api/metricas`)).json()).lojas.centro;

test("tempos medidos nos pedidos: do Cardápio Web até a página, com a confirmação da baixa", async ({
  page,
}) => {
  // três pedidos passam por saiu e depois por entregue
  pedidos = [
    novo("released", 40, 24),
    novo("released", 45, 29),
    novo("released", 50, 34),
  ];
  await expect
    .poll(() => caminhos.length, { timeout: 8000 })
    .toBeGreaterThan(1);
  await page.waitForTimeout(1600);
  pedidos = pedidos.map((p, i) => ({
    ...p,
    status: "closed",
    updated_at: ha([4, 9, 14][i]),
  }));
  await entrar(page);
  await expect
    .poll(
      async () => {
        await page.goto(`${BASE}/painel/conteudo`);
        return page.getByTestId("medicao").textContent();
      },
      { timeout: 8000 },
    )
    .toBe(
      "Medido agora (última hora): cozinha 16 min, entrega 20 min, na casa do cliente 36 min.",
    );

  // sem confirmar a baixa: o público vê só a cozinha
  await publicar(page, false);
  let m = await metricas(page);
  expect([m.natureza, m.cozinhaMin, m.entregaMin, m.casaMin]).toEqual([
    "medido",
    16,
    undefined,
    undefined,
  ]);
  // confirmada: os três tempos
  await publicar(page, true);
  m = await metricas(page);
  expect([m.cozinhaMin, m.entregaMin, m.casaMin]).toEqual([16, 20, 36]);

  // só leitura, com a chave no cabeçalho; nada do cliente fica guardado nem sai
  expect(new Set(caminhos)).toEqual(new Set(["GET /api/partner/v1/orders"]));
  expect(new Set(chaves)).toEqual(new Set(["chave-cw-de-teste"]));
  const guardado = fs.readFileSync(`${PASTA}/pedidos.json`, "utf8");
  expect(guardado + JSON.stringify(m)).not.toMatch(/Secreto|99999/);

  // na tela, com a loja aberta
  await page.clock.setFixedTime(new Date("2026-12-26T20:00:00-03:00"));
  await page.goto(`${BASE}/links`);
  await expect(page.getByTestId("vivo-faixa").first()).toContainText(
    "Último pedido pronto em 16 min",
  );
  const quadro = page.getByTestId("vivo-quadro").first();
  if (!(await quadro.isVisible()))
    await page.getByTestId("vivo-faixa").first().click();
  await expect(quadro).toContainText("Ao vivo agora");
  await expect(quadro).toContainText("Na sua casa");
  await expect(quadro).toContainText("~36 min");
  // cancelados saem da conta (e não atrapalham o próximo teste)
  pedidos = pedidos.map((p) => ({ ...p, status: "canceled" }));
  await expect
    .poll(async () => (await metricas(page)).mostrar, { timeout: 8000 })
    .toBe(false);
});

test("chave recusada: o painel explica", async ({ page }) => {
  resposta = 401;
  await page.waitForTimeout(1600);
  await entrar(page);
  await page.goto(`${BASE}/painel/conteudo`);
  await expect(page.getByTestId("medicao")).toHaveText(
    "Medição com problema: O Cardápio Web recusou a chave.",
  );
});
