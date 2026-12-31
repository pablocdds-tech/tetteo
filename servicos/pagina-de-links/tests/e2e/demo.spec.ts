import { expect, test } from "@playwright/test";
import { abrir, DEMO, HORA } from "./apoio";

/** Configuração de demonstração do Vitaliano: uma loja, sem avaliações cadastradas. */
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
    await expect(page.locator(".vivo-faixa, .vivo-quadro")).toHaveCount(0);
    await expect(page.locator(".redes a")).toHaveCount(0);
  });

  test("com uma loja só, a chamada do banner e a da barra vão direto para o cardápio", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto, "", DEMO);
    for (const alvo of [".heroi .chamada:not(.conversar)", ".barra a"]) {
      const link = page.locator(alvo);
      await expect(link).toHaveAttribute(
        "href",
        "https://www.vitalianopizzaria.com.br/",
      );
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener");
    }
  });

  test("Falar no WhatsApp aparece no banner e abre a conversa com a loja", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto, "", DEMO);
    const zap = page.getByRole("link", { name: "Falar no WhatsApp" });
    await expect(zap).toBeInViewport();
    await expect(zap).toHaveAttribute("href", "https://wa.me/5584981747166");
    await expect(zap).toHaveAttribute("rel", "noopener");
  });

  test("reserva e trabalhe apontam para as páginas próprias", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto, "", DEMO);
    await expect(page.locator(".apoio > a.apoio-item")).toHaveCount(2);
    await expect(page.locator(".apoio-item[aria-disabled]")).toHaveCount(0);
  });

  test("as 30 mesas de exemplo vêm da configuração e permitem reservar", async ({
    page,
    request,
  }) => {
    const r = await request.get(
      `${DEMO}/api/reservas/disponibilidade?loja=mossoro&data=2026-12-30&pessoas=8&agora=${encodeURIComponent(HORA.aberto)}`,
    );
    const { horarios } = await r.json();
    expect(horarios.length).toBeGreaterThan(0);
    expect(horarios.every((h: { disponivel: boolean }) => h.disponivel)).toBe(
      true,
    );
    await page.goto(`${DEMO}/reservas`);
    await expect(page.locator(".demo")).toBeVisible();
    // uma loja só: o fluxo pula a escolha de unidade
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(
      "Quantas pessoas vêm?",
    );
  });

  test("a loja só mostra as ações que têm destino", async ({ page }) => {
    await abrir(page, HORA.aberto, "", DEMO);
    await expect(page.locator(".acao")).toHaveText(["Pedir", "WhatsApp"]);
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
