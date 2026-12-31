import { expect, test } from "@playwright/test";
import { abrir, DEMO, HORA } from "./apoio";

/** Configuração de demonstração do Vitaliano: uma loja, sem contatos nem avaliações cadastrados. */
test.describe("configuração de demonstração", () => {
  test("avisa que é demonstração e não é indexável", async ({ page }) => {
    await abrir(page, HORA.aberto, "", DEMO);
    await expect(page.locator(".demo")).toHaveText(
      "Conteúdo de demonstração. Não representa dados reais.",
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    await expect(page.locator(".loja")).toHaveCount(1);
  });

  test("sem dados cadastrados, as seções não aparecem vazias: simplesmente não existem", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto, "", DEMO);
    await expect(page.locator(".falam")).toHaveCount(0);
    await expect(page.locator(".galeria")).toHaveCount(0);
    await expect(page.locator(".geral")).toHaveCount(0);
    await expect(page.locator(".nota")).toHaveCount(0);
    await expect(page.locator("#mascote")).toHaveCount(0); // sem WhatsApp nem SAC, o mascote não teria para onde levar
    await expect(page.locator(".vivo-faixa, .vivo-quadro")).toHaveCount(0);
    await expect(page.locator(".redes a")).toHaveCount(0);
  });

  test('reserva sem link aparece como "Em breve" e não é clicável', async ({
    page,
  }) => {
    await abrir(page, HORA.aberto, "", DEMO);
    const r = page.locator(".apoio-item[aria-disabled]");
    await expect(r).toContainText("Reserve sua mesa");
    await expect(r.locator("em")).toHaveText("Em breve");
    expect(await r.evaluate((el) => el.tagName)).toBe("DIV");
    await expect(page.locator(".apoio a")).toHaveCount(0);
  });

  test("a loja só mostra as ações que têm destino", async ({ page }) => {
    await abrir(page, HORA.aberto, "", DEMO);
    await expect(page.locator(".acao")).toHaveText(["Pedir"]);
    await expect(page.locator(".horas")).toHaveText("Hoje das 18h00 às 23h00");
  });

  test("tema próprio aplicado por variáveis", async ({ page }) => {
    await abrir(page, HORA.aberto, "", DEMO);
    expect(
      await page.evaluate(
        () => getComputedStyle(document.body).backgroundColor,
      ),
    ).toBe("rgb(43, 20, 16)");
    expect(
      await page
        .locator(".barra a")
        .evaluate((el) => getComputedStyle(el).backgroundColor),
    ).toBe("rgb(242, 178, 51)");
  });
});
