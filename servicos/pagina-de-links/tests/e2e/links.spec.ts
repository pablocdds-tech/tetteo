import { expect, test } from "@playwright/test";
import { abrir, BASE, HORA, lerRegistros, loja } from "./apoio";

test.describe("navegação inicial", () => {
  test("cabeçalho, nota geral pesada e ordem das seções", async ({ page }) => {
    await abrir(page, HORA.aberto);
    await expect(page).toHaveTitle(/PIZZARIA EXEMPLO/);
    await expect(page.locator(".geral")).toHaveText(
      "4,9 · 6.761 avaliações no Google",
    );
    await expect(page.locator(".demo")).toHaveCount(0);
    const ordem = await page.evaluate(() =>
      [
        ".topo",
        ".heroi",
        "#lojas",
        ".lojas",
        ".apoio",
        ".falam",
        ".galeria",
      ].map((s) => document.querySelector(s)!.getBoundingClientRect().top),
    );
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    await expect(page.locator(".loja .nome b")).toHaveText([
      "Centro",
      "Jardim das Flores",
      "Vila Nova",
      "Casa Grande",
    ]);
  });

  for (const [w, h] of [
    [320, 568],
    [360, 800],
    [390, 844],
    [430, 932],
    [768, 1024],
    [932, 430],
    [1280, 720],
    [1920, 1080],
  ]) {
    test(`sem rolagem horizontal em ${w}x${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await abrir(page, HORA.antes);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const tela = await page.locator(".tela").boundingBox();
      expect(tela!.width).toBeLessThanOrEqual(430);
    });
  }

  test("âncora: a chamada do herói e a barra levam à seção de lojas", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await page.locator(".heroi .chamada").click();
    await expect(page).toHaveURL(/#lojas$/);
    await expect(page.locator("#lojas")).toBeInViewport();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.locator(".barra a").click();
    await expect(page.locator("#lojas")).toBeInViewport();
  });

  test("acesso direto com #lojas já abre na seção (diferença intencional: a referência não rola)", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto, "#lojas");
    await expect(page.locator("#lojas")).toBeInViewport();
  });

  test("atualizar a página volta ao estado inicial; o botão voltar sai da âncora", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await loja(page, "Vila Nova").locator(".loja-topo").click();
    await page.reload();
    await page.locator(".lojas").waitFor();
    await expect(loja(page, "Vila Nova").locator(".loja-topo")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(loja(page, "Centro").locator(".loja-topo")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await page.locator(".barra a").click();
    await page.goBack();
    await expect(page).not.toHaveURL(/#lojas$/);
  });
});

test.describe("funcionamento das lojas", () => {
  const casos: [string, string, string, boolean][] = [
    ["antes", "Centro", "Delivery abre às 16h45", false],
    ["soDelivery", "Centro", "Só delivery agora", true],
    ["aberto", "Centro", "Aberto agora", true],
    ["madrugada", "Centro", "Só delivery agora", true],
    ["madrugada", "Vila Nova", "Delivery abre às 16h45", false],
    ["fechou", "Centro", "Delivery abre às 16h45", false],
    ["diaFechado", "Centro", "Fechado hoje", false],
  ];
  for (const [hora, nome, texto, aberto] of casos) {
    test(`${hora}: ${nome} mostra "${texto}"`, async ({ page }) => {
      await abrir(page, HORA[hora as keyof typeof HORA]);
      const st = loja(page, nome).locator(".status");
      await expect(st)
        .toHaveText(texto.replace("abre às", "abreàs"), { useInnerText: false })
        .catch(async () =>
          expect((await st.innerText()).replace(/\n/g, " ")).toBe(texto),
        );
      await expect(st).toHaveClass(aberto ? /aberto/ : /fechado/);
    });
  }

  test("abre sozinha a primeira loja em funcionamento; com tudo fechado, nenhuma", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await expect(page.locator('.loja-topo[aria-expanded="true"]')).toHaveCount(
      1,
    );
    await expect(loja(page, "Centro").locator(".loja-topo")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await abrir(page, HORA.antes);
    await expect(page.locator('.loja-topo[aria-expanded="true"]')).toHaveCount(
      0,
    );
  });

  test("madrugada: a primeira aberta deixa de ser a que já fechou", async ({
    page,
  }) => {
    await abrir(page, HORA.madrugada);
    await expect(loja(page, "Centro").locator(".loja-topo")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  test("linha de horários e aviso de fechamentos no cartão aberto", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await expect(loja(page, "Centro").locator(".horas")).toHaveText(
      "Hoje: salão das 17h00 às 00h00 · delivery das 16h45 às 01h00Fechamos em 31/12 e 01/01",
    );
    await abrir(page, HORA.diaFechado);
    await loja(page, "Centro").locator(".loja-topo").click();
    await expect(loja(page, "Centro").locator(".horas")).toContainText(
      "Fechado hoje · Voltamos sáb às 16h45",
    );
  });

  test("o status muda sozinho quando a hora passa, sem recarregar", async ({
    page,
  }) => {
    await abrir(page, "2026-12-29T16:44:00-03:00");
    await expect(loja(page, "Centro").locator(".status")).toHaveClass(
      /fechado/,
    );
    await page.clock.runFor(61_000);
    await expect(loja(page, "Centro").locator(".status")).toHaveText(
      "Só delivery agora",
    );
  });
});

test.describe("cartão da loja", () => {
  test("expandir, recolher e várias abertas ao mesmo tempo", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    const centro = loja(page, "Centro"),
      jardim = loja(page, "Jardim das Flores"),
      casa = loja(page, "Casa Grande");
    await jardim.locator(".loja-topo").click();
    await expect(jardim.locator(".acoes")).toBeVisible();
    await expect(centro.locator(".acoes")).toBeVisible(); // abrir outra não fecha a primeira
    await casa.locator(".loja-topo").click();
    await expect(page.locator('.loja-topo[aria-expanded="true"]')).toHaveCount(
      3,
    );
    await centro.locator(".loja-topo").click();
    await expect(centro.locator(".loja-topo")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(centro.locator(".acoes")).toBeHidden();
    await expect(centro).toHaveAttribute("data-aberta", "false");
  });

  test("a altura anima ao abrir (280 ms) e a seta gira", async ({ page }) => {
    await abrir(page, HORA.antes);
    const c = loja(page, "Centro");
    const antes = (await c.boundingBox())!.height;
    await c.locator(".loja-topo").click();
    const anim = await c.evaluate((el) =>
      el.getAnimations().map((a) => ({
        d: a.effect!.getTiming().duration as number,
        e: a.effect!.getTiming().easing,
      })),
    );
    expect(anim).toEqual([{ d: 280, e: "cubic-bezier(0.2, 0.8, 0.2, 1)" }]);
    await c.evaluate((el) =>
      Promise.all(el.getAnimations().map((a) => a.finished)),
    );
    expect((await c.boundingBox())!.height).toBeGreaterThan(antes + 100);
    expect(
      await c.locator(".seta").evaluate((el) => getComputedStyle(el).transform),
    ).not.toBe("none");
  });

  test("com movimento reduzido, abre na hora, sem animação", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await abrir(page, HORA.antes);
    const c = loja(page, "Centro");
    await c.locator(".loja-topo").click();
    expect(await c.evaluate((el) => el.getAnimations().length)).toBe(0);
    await expect(c.locator(".acoes")).toBeVisible();
    expect(
      await page
        .locator(".mascote-botao")
        .evaluate((el) => getComputedStyle(el).animationName),
    ).toBe("none");
  });

  test("teclado: Enter e Espaço alternam o cartão, com foco visível", async ({
    page,
  }) => {
    await abrir(page, HORA.antes);
    const topo = loja(page, "Centro").locator(".loja-topo");
    await topo.focus();
    expect(await topo.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe(
      "solid",
    );
    await page.keyboard.press("Enter");
    await expect(topo).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Space");
    await expect(topo).toHaveAttribute("aria-expanded", "false");
  });

  test("ações: destino próprio de cada loja, em nova aba, e WhatsApp com mensagem", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    const acoes = loja(page, "Centro").locator(".acao");
    await expect(acoes).toHaveText(["Pedir", "Como chegar", "WhatsApp"]);
    await expect(acoes.nth(0)).toHaveAttribute(
      "href",
      "https://pedido.example.com/centro",
    );
    await expect(acoes.nth(1)).toHaveAttribute(
      "href",
      "https://mapa.example.com/centro",
    );
    await expect(acoes.nth(2)).toHaveAttribute(
      "href",
      "https://wa.me/5584900000001?text=Ol%C3%A1!%20Vim%20pela%20p%C3%A1gina%20de%20links.",
    );
    for (const i of [0, 1, 2]) {
      await expect(acoes.nth(i)).toHaveAttribute("target", "_blank");
      await expect(acoes.nth(i)).toHaveAttribute("rel", "noopener");
    }
    const alvos = await acoes.evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect().height),
    );
    for (const a of alvos) expect(a).toBeGreaterThanOrEqual(44);
  });

  test("selo e serviços da loja em destaque", async ({ page }) => {
    await abrir(page, HORA.aberto);
    const casa = loja(page, "Casa Grande");
    await expect(casa).toHaveClass(/destaque/);
    await expect(casa.locator(".selo")).toHaveText("Flagship");
    await casa.locator(".loja-topo").click();
    await expect(casa.locator(".servicos li")).toHaveCount(6);
  });
});

test.describe("indicadores", () => {
  test("loja aberta e expandida: quadro com três tempos, rotulado como demonstração", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    const q = loja(page, "Centro").getByTestId("vivo-quadro");
    await expect(q.locator(".vivo-tit")).toHaveText(
      "Demonstraçãovalores configurados",
    );
    await expect(q.locator(".vivo-grade b")).toHaveText([
      "8 min",
      "10 min",
      "~21 min",
    ]);
    await expect(q.locator(".vivo-rodape")).toHaveText(
      "Último pedido pronto em 1 min",
    );
    await expect(loja(page, "Centro").getByTestId("vivo-faixa")).toHaveCount(0);
  });

  test("loja recolhida com dados mostra a faixa; sem dados, nada", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await expect(
      loja(page, "Casa Grande").getByTestId("vivo-faixa"),
    ).toHaveText("Último pedido pronto em 7 min");
    await expect(
      loja(page, "Jardim das Flores").locator(".vivo-faixa, .vivo-quadro"),
    ).toHaveCount(0);
    await loja(page, "Jardim das Flores").locator(".loja-topo").click();
    await expect(
      loja(page, "Jardim das Flores").locator(".vivo-faixa, .vivo-quadro"),
    ).toHaveCount(0);
  });

  test("ao recolher, o quadro dá lugar à faixa", async ({ page }) => {
    await abrir(page, HORA.aberto);
    const c = loja(page, "Centro");
    await c.locator(".loja-topo").click();
    await expect(c.getByTestId("vivo-faixa")).toBeVisible();
    await expect(c.getByTestId("vivo-quadro")).toBeHidden();
  });

  test("loja fechada não mostra indicadores, mesmo havendo dados", async ({
    page,
  }) => {
    await abrir(page, HORA.antes);
    await loja(page, "Centro").locator(".loja-topo").click();
    await expect(page.locator(".vivo-faixa, .vivo-quadro")).toHaveCount(0);
  });

  test("atualização periódica: valores novos entram sem recarregar", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await page.route("**/api/metricas", (r) =>
      r.fulfill({
        json: {
          lojas: {
            centro: {
              mostrar: true,
              natureza: "demonstracao",
              cozinhaMin: 15,
              ultimoMin: 12,
            },
          },
        },
      }),
    );
    await page.clock.runFor(21_000);
    const q = loja(page, "Centro").getByTestId("vivo-quadro");
    await expect(q.locator(".vivo-grade b")).toHaveText(["15 min"]);
    await expect(
      loja(page, "Casa Grande").getByTestId("vivo-faixa"),
    ).toHaveCount(0);
  });

  test("falha na integração: os números somem, a página continua", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await expect(loja(page, "Centro").getByTestId("vivo-quadro")).toBeVisible();
    await page.route("**/api/metricas", (r) =>
      r.fulfill({ status: 503, json: { erro: "indisponivel" } }),
    );
    await page.clock.runFor(21_000);
    await expect(page.locator(".vivo-faixa, .vivo-quadro")).toHaveCount(0);
    await expect(loja(page, "Centro").locator(".acao.pedir")).toBeVisible();
  });

  test("dados marcados como não confiáveis pela fonte não aparecem", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await page.route("**/api/metricas", (r) =>
      r.fulfill({
        json: {
          lojas: { centro: { mostrar: false, motivo: "amostra_insuficiente" } },
        },
      }),
    );
    await page.clock.runFor(21_000);
    await expect(page.locator(".vivo-faixa, .vivo-quadro")).toHaveCount(0);
  });
});

test.describe("mascote", () => {
  test("fala sozinho 1,5 s depois de abrir e cala 4,5 s depois", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await expect(page.locator("#mascote")).not.toHaveClass(/falando/);
    await page.clock.runFor(1500);
    await expect(page.locator("#mascote")).toHaveClass(/falando/);
    await expect(page.locator(".mascote-balao")).toHaveText(
      "Oi! Precisa de ajuda? Toque em mim que eu chamo a loja.",
    );
    await page.clock.runFor(4600);
    await expect(page.locator("#mascote")).not.toHaveClass(/falando/);
  });

  test("abrir uma loja faz o mascote contar a história dela, uma vez por loja", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await page.clock.runFor(7000);
    await loja(page, "Jardim das Flores").locator(".loja-topo").click();
    await expect(page.locator(".mascote-balao")).toHaveText(
      "Jardim das Flores: desde 2021 servindo Zona Leste!",
    );
    await page.clock.runFor(5000);
    await loja(page, "Jardim das Flores").locator(".loja-topo").click();
    await loja(page, "Jardim das Flores").locator(".loja-topo").click();
    await expect(page.locator("#mascote")).not.toHaveClass(/falando/);
    await loja(page, "Casa Grande").locator(".loja-topo").click();
    await expect(page.locator(".mascote-balao")).toHaveText(
      "Casa Grande: nossa flagship, aberta em 2026, com espaço kids, massas e chopp!",
    );
  });

  test("fala da seção de avaliações quando ela aparece na tela", async ({
    page,
  }) => {
    await abrir(page, HORA.antes);
    await page.clock.runFor(7000);
    await page.locator(".falam").scrollIntoViewIfNeeded();
    await page.evaluate(() =>
      document.querySelector(".falam")!.scrollIntoView({ block: "center" }),
    );
    await expect
      .poll(async () => {
        await page.clock.runFor(500);
        return page.locator(".mascote-balao").textContent();
      })
      .toBe("Nota 4,9 em mais de 6 mil avaliações. Que orgulho!");
  });

  test("menu: lojas com status, SAC por último; Esc e clique fora fecham", async ({
    page,
  }) => {
    await abrir(page, HORA.madrugada);
    const botao = page.locator(".mascote-botao");
    await expect(page.locator(".mascote-menu")).toBeHidden();
    await botao.click({ force: true });
    await expect(botao).toHaveAttribute("aria-expanded", "true");
    const itens = page.locator(".mascote-menu a");
    await expect(itens).toHaveCount(5);
    await expect(itens.nth(0)).toHaveText("CentroSó delivery agora");
    await expect(itens.nth(2)).toHaveText("Vila NovaDelivery abre às 16h45");
    await expect(itens.nth(4)).toHaveText(
      "Fale com o SACReclamações, sugestões e elogios",
    );
    await expect(itens.nth(4)).toHaveAttribute(
      "href",
      "https://wa.me/5584900000999",
    );
    await expect(itens.nth(0).locator("small")).toHaveClass("ab");
    await page.keyboard.press("Escape");
    await expect(botao).toHaveAttribute("aria-expanded", "false");
    await expect(botao).toBeFocused();
    await botao.click({ force: true });
    await page.locator(".topo").click();
    await expect(botao).toHaveAttribute("aria-expanded", "false");
  });

  test("com o menu aberto o mascote não fala; tocar no balão abre o menu", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await page.clock.runFor(1500);
    await page.locator(".mascote-balao").click({ force: true });
    await expect(page.locator("#mascote")).toHaveClass(/menu/);
    await expect(page.locator("#mascote")).not.toHaveClass(/falando/);
    await loja(page, "Vila Nova").locator(".loja-topo").dispatchEvent("click");
    await expect(page.locator("#mascote")).not.toHaveClass(/falando/);
  });

  test("posição: acima da barra fixa, sem cobri-la", async ({ page }) => {
    await abrir(page, HORA.aberto);
    const m = (await page.locator(".mascote-botao").boundingBox())!;
    const b = (await page.locator(".barra").boundingBox())!;
    expect(m.width).toBeCloseTo(64, 0);
    expect(m.y + m.height).toBeLessThanOrEqual(b.y + 4);
    const vp = page.viewportSize()!;
    expect(Math.round(vp.width - (m.x + m.width))).toBe(
      vp.width <= 430 ? 14 : Math.round(vp.width / 2 - 201),
    );
  });
});

test.describe("sugestões", () => {
  test("abrir esconde o mascote e a barra, para não cobrir o botão de enviar", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await page.locator("#sugestao > button").click();
    await expect(page.locator("#sug-nome")).toBeVisible();
    await expect(page.locator("#mascote")).toBeHidden();
    await expect(page.locator(".barra")).toBeHidden();
    await expect(page.locator("#sug-nome")).toHaveAttribute("maxlength", "60");
    await expect(page.locator("#sug-texto")).toHaveAttribute(
      "maxlength",
      "600",
    );
    await page.locator("#sugestao > button").click();
    await expect(page.locator("#mascote")).toBeVisible();
  });

  test("validação: vazio, só nome curto, só texto curto", async ({ page }) => {
    await abrir(page, HORA.aberto);
    let pedidos = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/sugestoes")) pedidos++;
    });
    await page.locator("#sugestao > button").click();
    const enviar = page.locator("#sugestao form > button");
    await enviar.click();
    await expect(page.locator("#sugestao .aviso")).toHaveText(
      "Escreva o seu nome e a sugestão.",
    );
    await expect(page.locator("#sug-nome")).toBeFocused();
    await expect(page.locator("#sug-nome")).toHaveClass(/erro/);
    await page.locator("#sug-nome").fill("Ana");
    await page.locator("#sug-texto").fill("oi");
    await enviar.click();
    await expect(page.locator("#sugestao .aviso")).toHaveText(
      "Escreva a sua sugestão.",
    );
    await expect(page.locator("#sug-texto")).toBeFocused();
    expect(pedidos).toBe(0);
  });

  test("envio grava o registro com status e agradece pelo primeiro nome", async ({
    page,
  }) => {
    const antes = lerRegistros("sugestoes").length;
    await abrir(page, HORA.aberto);
    await page.locator("#sugestao > button").click();
    const marca = `Sugestão de teste ${test.info().project.name} ${Date.now()}`;
    await page.locator("#sug-nome").fill("Ana Maria Teste");
    await page.locator("#sug-texto").fill(marca);
    await page.locator("#sugestao form > button").click();
    await expect(page.locator("#sugestao .ok")).toHaveText(
      "Valeu, Ana! Sua sugestão chegou pra gente.",
    );
    const regs = lerRegistros("sugestoes");
    expect(regs.length).toBe(antes + 1);
    expect(regs.at(-1)).toMatchObject({
      nome: "Ana Maria Teste",
      texto: marca,
      status: "nova",
      resposta: null,
    });
  });

  test("campo-isca preenchido (robô): responde normalmente e não grava", async ({
    page,
  }) => {
    const antes = lerRegistros("sugestoes").length;
    await abrir(page, HORA.aberto);
    await page.locator("#sugestao > button").click();
    await page.locator("#sug-nome").fill("Robô");
    await page.locator("#sug-texto").fill("Propaganda automática");
    await page
      .locator("#sug-site")
      .evaluate((el: HTMLInputElement) => (el.value = "http://spam"));
    await page.locator("#sugestao form > button").click();
    await expect(page.locator("#sugestao .ok")).toBeVisible();
    expect(lerRegistros("sugestoes").length).toBe(antes);
  });

  test("servidor fora do ar: avisa e libera o botão para tentar de novo", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await page.route("**/api/sugestoes", (r) =>
      r.fulfill({ status: 500, body: "" }),
    );
    await page.locator("#sugestao > button").click();
    await page.locator("#sug-nome").fill("Ana");
    await page.locator("#sug-texto").fill("Uma ideia boa");
    await page.locator("#sugestao form > button").click();
    await expect(page.locator("#sugestao .aviso")).toHaveText(
      "Não foi agora. Confira a internet e tente de novo.",
    );
    await expect(page.locator("#sugestao form > button")).toBeEnabled();
    await expect(page.locator("#sugestao form > button")).toHaveText(
      "Enviar sugestão",
    );
  });

  test("modo de prévia: o fluxo aparece inteiro, mas nada é enviado nem gravado", async ({
    page,
  }) => {
    const antes = lerRegistros("sugestoes").length;
    let pedidos = 0;
    page.on("request", (r) => {
      if (/\/api\/(sugestoes|eventos)/.test(r.url())) pedidos++;
    });
    await abrir(page, HORA.aberto, "&previa=1");
    await page.locator("#sugestao > button").click();
    await page.locator("#sug-nome").fill("Ana");
    await page.locator("#sug-texto").fill("Sugestão em modo de prévia");
    await page.locator("#sugestao form > button").click();
    await expect(page.locator("#sugestao .ok")).toBeVisible();
    expect(pedidos).toBe(0);
    expect(lerRegistros("sugestoes").length).toBe(antes);
  });

  test("o servidor valida de novo, sem confiar na tela", async ({
    request,
  }) => {
    const r = await request.post(`${BASE}/api/sugestoes`, {
      data: { nome: "A", texto: "x" },
    });
    expect(r.status()).toBe(422);
    expect((await r.json()).mensagem).toBe("Escreva o seu nome e a sugestão.");
    expect(
      (
        await request.post(`${BASE}/api/sugestoes`, {
          data: "não é json",
          headers: { "Content-Type": "application/json" },
        })
      ).status(),
    ).toBe(400);
  });
});

test.describe("avaliações", () => {
  test("só positivas, uma de cada loja primeiro, com loja e data", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    const c = page.locator(".coment");
    await expect(c).toHaveCount(8);
    await expect(page.locator(".coment .quem b")).toHaveText([
      "Cliente A",
      "Cliente B",
      "Cliente C",
      "Cliente D",
      "Cliente E",
      "Cliente F",
      "Cliente G",
      "Cliente H",
    ]);
    await expect(c.first().locator(".quem")).toHaveText(
      "Cliente A · Centro28/12/2026",
    );
    await expect(page.locator(".falam")).not.toContainText("Negativa");
  });

  test('"Ler tudo" só no comentário cortado; expande e recolhe', async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await expect(page.locator(".coment .mais:not([hidden])")).toHaveCount(1);
    const longo = page.locator(".coment").nth(1);
    const antes = (await longo.locator("q").boundingBox())!.height;
    await longo.locator(".mais").click();
    await expect(longo.locator(".mais")).toHaveText("Ler menos");
    expect((await longo.locator("q").boundingBox())!.height).toBeGreaterThan(
      antes,
    );
    await longo.locator(".mais").click();
    await expect(longo.locator(".mais")).toHaveText("Ler tudo");
  });

  test("setas avançam, voltam e dão a volta nas pontas", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" }); // rolagem instantânea, para medir sem esperar
    await abrir(page, HORA.aberto);
    const pos = () =>
      page.locator(".cartoes").evaluate((t) => ({
        x: Math.round(t.scrollLeft),
        fim: t.scrollWidth - t.clientWidth,
      }));
    expect((await pos()).x).toBe(0);
    await page.getByRole("button", { name: "Próximo" }).click();
    await expect.poll(async () => (await pos()).x).toBeGreaterThan(100);
    await page.getByRole("button", { name: "Anterior" }).click();
    await expect.poll(async () => (await pos()).x).toBe(0);
    await page.getByRole("button", { name: "Anterior" }).click();
    await expect
      .poll(async () => {
        const p = await pos();
        return p.fim - p.x;
      })
      .toBeLessThanOrEqual(4);
    await page.getByRole("button", { name: "Próximo" }).click();
    await expect.poll(async () => (await pos()).x).toBe(0);
  });

  test("não há reprodução automática: parado, o carrossel não anda", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    await page.clock.runFor(60_000);
    expect(await page.locator(".cartoes").evaluate((t) => t.scrollLeft)).toBe(
      0,
    );
  });
});

test.describe("instagram e apoio", () => {
  test("cinco posts: o primeiro largo, os outros quadrados, cada um abre o post", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    const posts = page.locator(".grade a");
    await expect(posts).toHaveCount(5);
    const caixas = await posts.evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return [Math.round(r.width), Math.round(r.height)];
      }),
    );
    expect(caixas[0][0] / caixas[0][1]).toBeCloseTo(1.6, 1);
    for (const [w, h] of caixas.slice(1)) expect(w).toBe(h);
    await expect(posts.first()).toHaveAttribute(
      "href",
      "https://www.instagram.com/p/exemplo1/",
    );
    await expect(posts.first()).toHaveAttribute("target", "_blank");
    await expect(posts.first()).toHaveAttribute(
      "aria-label",
      "Post fictício 1",
    );
  });

  test("trabalhe e reserva levam às páginas próprias, na mesma aba", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    const itens = page.locator(".apoio > a.apoio-item");
    await expect(itens).toHaveCount(2);
    await expect(itens.nth(0)).toHaveAttribute("href", "/trabalhe");
    await expect(itens.nth(1)).toHaveAttribute("href", "/reservas");
    expect(await itens.nth(1).getAttribute("target")).toBeNull();
    await expect(page.locator(".redes a")).toHaveAttribute(
      "href",
      "https://instagram.com/exemplo",
    );
    await itens.nth(1).click();
    await expect(page).toHaveURL(/\/reservas$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Reserve sua mesa",
    );
  });
});

test.describe("origem e eventos", () => {
  test("registra visita e clique em pedir com origem, loja e botão; clique não é venda", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(HORA.aberto) });
    await page.goto(
      `${BASE}/links?o=panfleto&utm_source=ig&utm_campaign=verao&fbclid=abc&agora=${encodeURIComponent(HORA.aberto)}`,
    );
    await page.locator(".lojas").waitFor();
    await page
      .locator(".acao.pedir")
      .first()
      .evaluate((a) => a.addEventListener("click", (e) => e.preventDefault()));
    await page.locator(".acao.pedir").first().click();
    await expect
      .poll(
        () =>
          lerRegistros("eventos").filter(
            (e) => e.origem === "panfleto" && e.evento === "order_click",
          ).length,
      )
      .toBeGreaterThan(0);
    const evs = lerRegistros("eventos").filter((e) => e.origem === "panfleto");
    expect(
      evs.some((e) => e.evento === "page_view" && e.campanha === "verao"),
    ).toBe(true);
    const clique = evs.find((e) => e.evento === "order_click")!;
    expect(clique).toMatchObject({
      loja: "Centro",
      secao: "lojas",
      botao: "pedir",
    });
    expect(Object.keys(clique)).not.toContain("ip");
    expect(
      evs.some((e) => /convert|venda|purchase/.test(String(e.evento))),
    ).toBe(false);
  });

  test("parâmetros de campanha não mudam o conteúdo da página", async ({
    page,
  }) => {
    await abrir(page, HORA.aberto);
    const a = await page.locator("main").innerText();
    await abrir(
      page,
      HORA.aberto,
      "&utm_source=ig&utm_medium=bio&utm_campaign=x&utm_content=y&utm_term=z&fbclid=1&gclid=2",
    );
    expect(await page.locator("main").innerText()).toBe(a);
  });

  test("o servidor recusa evento desconhecido", async ({ request }) => {
    expect(
      (
        await request.post(`${BASE}/api/eventos`, {
          data: { evento: "compra_realizada" },
        })
      ).status(),
    ).toBe(422);
  });

  test("relógio de teste só altera a hora, nunca o conteúdo; valor inválido é ignorado", async ({
    page,
  }) => {
    await page.goto(`${BASE}/links?agora=banana`);
    await expect(page.locator(".loja")).toHaveCount(4);
  });
});
