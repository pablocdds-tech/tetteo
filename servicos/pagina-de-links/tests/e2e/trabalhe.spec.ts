import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { BASE } from "./apoio";

const PASTA = "tests/.saida/dados-3101";
const ler = () =>
  fs.existsSync(`${PASTA}/candidaturas.jsonl`)
    ? fs
        .readFileSync(`${PASTA}/candidaturas.jsonl`, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>)
    : [];
const origem = () => ({
  "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
});
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

async function abrir(page: Page) {
  await page.setExtraHTTPHeaders(origem());
  await page.goto(`${BASE}/trabalhe`);
}
async function preencher(page: Page, nome: string) {
  await page.getByLabel("Nome completo").fill(nome);
  await page.getByLabel("WhatsApp").pressSequentially("84988887777");
  await page.getByText("Pizzaiolo", { exact: true }).click();
  await page.getByText("Noite", { exact: true }).click();
}

test.describe("trabalhe conosco", () => {
  test("pede só o necessário: sem CPF, data de nascimento ou CEP", async ({
    page,
  }) => {
    await abrir(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Trabalhe com a gente",
    );
    const nomes = await page
      .locator("form [name]")
      .evaluateAll((els) => [
        ...new Set(els.map((e) => (e as HTMLInputElement).name)),
      ]);
    expect(nomes.sort()).toEqual([
      "bairro",
      "cargos",
      "consentimento",
      "curriculo",
      "email",
      "experiencia",
      "fimDeSemana",
      "lojaId",
      "motivo",
      "nome",
      "site",
      "telefone",
      "transporte",
      "turnos",
    ]);
    await expect(page.locator('input[name="cargos"]')).toHaveCount(3);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

  test("validação na tela, campo a campo, sem enviar nada", async ({
    page,
  }) => {
    await abrir(page);
    let pedidos = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/candidaturas")) pedidos++;
    });
    const enviar = page.getByRole("button", { name: "Enviar candidatura" });
    const aviso = page.locator(".aviso-erro");
    await enviar.click();
    await expect(aviso).toHaveText("Escreva o seu nome completo.");
    await expect(page.getByLabel("Nome completo")).toBeFocused();
    await page.getByLabel("Nome completo").fill("João Souza Teste");
    await enviar.click();
    await expect(aviso).toHaveText("Confira o WhatsApp, com DDD.");
    await page.getByLabel("WhatsApp").pressSequentially("84988887777");
    await expect(page.getByLabel("WhatsApp")).toHaveValue("(84) 98888-7777");
    await enviar.click();
    await expect(aviso).toHaveText("Escolha pelo menos um cargo.");
    await page.getByText("Atendente", { exact: true }).click();
    await enviar.click();
    await expect(aviso).toHaveText("Escolha pelo menos um turno.");
    await page.getByText("Tarde", { exact: true }).click();
    await enviar.click();
    await expect(aviso).toHaveText(
      "Para enviar, é preciso autorizar o uso dos seus dados na seleção.",
    );
    expect(pedidos).toBe(0);
  });

  test("envio completo com currículo: grava o registro, o consentimento e o arquivo em pasta privada", async ({
    page,
    request,
  }) => {
    const antes = ler().length;
    const nome = `Joana Teste ${test.info().project.name} ${Date.now()}`;
    await abrir(page);
    await preencher(page, nome);
    await page.getByLabel("E-mail (opcional)").fill("joana@example.com");
    await page.getByLabel("Em qual unidade? (opcional)").selectOption("jardim");
    await page
      .locator('fieldset[data-campo="fimDeSemana"]')
      .getByText("Sim")
      .click();
    await page
      .locator('fieldset[data-campo="transporte"]')
      .getByText("Não")
      .click();
    await page
      .getByLabel(/experiência mais importante/)
      .fill("Dois anos em forno a lenha.");
    await page
      .getByLabel(/Currículo em PDF ou Word/)
      .setInputFiles({
        name: "../../meu curriculo.pdf",
        mimeType: "application/pdf",
        buffer: PDF,
      });
    await page.getByText("Autorizo o uso dos meus dados").click();
    await page.getByRole("button", { name: "Enviar candidatura" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Candidatura enviada!",
    );
    await expect(page.getByRole("status")).toContainText("Obrigado, Joana.");
    const regs = ler();
    expect(regs).toHaveLength(antes + 1);
    const r = regs.at(-1)!;
    expect(r).toMatchObject({
      nome,
      telefone: "84988887777",
      email: "joana@example.com",
      cargos: ["Pizzaiolo"],
      turnos: ["Noite"],
      lojaId: "jardim",
      fimDeSemana: true,
      transporte: false,
      experiencia: "Dois anos em forno a lenha.",
      status: "nova",
    });
    const c = r.consentimento as { aceitoEm: string; texto: string };
    expect(c.texto).toContain("Autorizo o uso dos meus dados");
    expect(Number.isNaN(Date.parse(c.aceitoEm))).toBe(false);
    // o arquivo guardado leva o nosso nome, não o enviado, e fica dentro da pasta de dados
    expect(r.curriculo).toBe(`curriculos/${r.id}.pdf`);
    expect(fs.readFileSync(`${PASTA}/${r.curriculo}`).equals(PDF)).toBe(true);
    // nada disso é servido ao público
    for (const u of [
      `/${r.curriculo}`,
      `/api/candidaturas`,
      `/candidaturas.jsonl`,
      `/.dados/candidaturas.jsonl`,
    ]) {
      expect([404, 405]).toContain((await request.get(`${BASE}${u}`)).status());
    }
  });

  test("envio sem currículo também vale", async ({ page }) => {
    const antes = ler().length;
    await abrir(page);
    await preencher(page, "Pedro Sem Curriculo");
    await page.getByText("Autorizo o uso dos meus dados").click();
    await page.getByRole("button", { name: "Enviar candidatura" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Candidatura enviada!",
    );
    expect(ler()).toHaveLength(antes + 1);
    expect(ler().at(-1)!.curriculo).toBeUndefined();
  });

  test("arquivo que não é PDF nem Word é recusado, mesmo com nome de PDF", async ({
    page,
  }) => {
    const antes = ler().length;
    await abrir(page);
    await preencher(page, "Arquivo Falso Teste");
    await page
      .getByLabel(/Currículo em PDF ou Word/)
      .setInputFiles({
        name: "curriculo.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("<script>alert(1)</script>"),
      });
    await page.getByText("Autorizo o uso dos meus dados").click();
    await page.getByRole("button", { name: "Enviar candidatura" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Envie o currículo em PDF ou Word.",
    );
    await expect(
      page.getByRole("button", { name: "Enviar candidatura" }),
    ).toBeEnabled();
    expect(ler()).toHaveLength(antes);
  });

  test("currículo acima de 5 MB é barrado antes de enviar", async ({
    page,
  }) => {
    await abrir(page);
    await preencher(page, "Arquivo Grande Teste");
    await page
      .getByLabel(/Currículo em PDF ou Word/)
      .setInputFiles({
        name: "grande.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024 + 10)]),
      });
    await page.getByText("Autorizo o uso dos meus dados").click();
    await page.getByRole("button", { name: "Enviar candidatura" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "O currículo passa de 5 MB.",
    );
  });

  test("o servidor confere de novo: cargo inexistente, sem consentimento, robô e arquivo grande", async ({
    request,
  }) => {
    const antes = ler().length;
    const enviar = (
      campos: Record<
        string,
        string | { name: string; mimeType: string; buffer: Buffer }
      >,
    ) =>
      request.post(`${BASE}/api/candidaturas`, {
        multipart: {
          nome: "Servidor Teste",
          telefone: "84988887777",
          cargos: "Pizzaiolo",
          turnos: "Noite",
          consentimento: "sim",
          ...campos,
        },
        headers: origem(),
      });
    expect((await enviar({ cargos: "Astronauta" })).status()).toBe(422);
    expect((await enviar({ consentimento: "" })).status()).toBe(422);
    expect((await enviar({ telefone: "1" })).status()).toBe(422);
    expect((await enviar({ email: "sem-arroba" })).status()).toBe(422);
    expect(
      (
        await enviar({
          curriculo: {
            name: "a.pdf",
            mimeType: "application/pdf",
            buffer: Buffer.concat([
              PDF,
              Buffer.alloc(5 * 1024 * 1024 + 100_000),
            ]),
          },
        })
      ).status(),
    ).toBe(413);
    const robo = await enviar({ site: "http://spam" });
    expect(robo.status()).toBe(200);
    expect(ler()).toHaveLength(antes);
    // unidade inexistente é ignorada, não gravada
    expect((await enviar({ lojaId: "../../etc" })).status()).toBe(201);
    expect(ler().at(-1)!.lojaId).toBeUndefined();
  });

  test("freio: no máximo 3 candidaturas por hora do mesmo endereço", async ({
    request,
  }) => {
    const h = {
      "x-forwarded-for": `172.20.${Math.floor(Math.random() * 250)}.7`,
    };
    const st = [];
    for (let i = 0; i < 4; i++)
      st.push(
        (
          await request.post(`${BASE}/api/candidaturas`, {
            multipart: {
              nome: "Repetido Teste",
              telefone: "84988887777",
              cargos: "Pizzaiolo",
              turnos: "Noite",
              consentimento: "sim",
            },
            headers: h,
          })
        ).status(),
      );
    expect(st).toEqual([201, 201, 201, 429]);
  });
});
