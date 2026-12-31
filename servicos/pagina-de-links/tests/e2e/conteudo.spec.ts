import fs from "node:fs";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { BASE, HORA } from "./apoio";

const PASTA = "tests/.saida/dados-3101";
const SENHA = "senha-de-teste-123";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
let serie = 0;
const origem = () => ({
  "x-forwarded-for": `10.5.${Math.floor(Math.random() * 250)}.${++serie % 250}`,
});
const publicada = () =>
  fs.existsSync(`${PASTA}/configuracao.json`)
    ? (JSON.parse(fs.readFileSync(`${PASTA}/configuracao.json`, "utf8")) as {
        revisao: number;
        por: string;
        cfg: {
          marca: { nome: string; logo?: string };
          lojas: { id: string; nome: string }[];
        };
      })
    : null;

/** Cada teste parte do conteúdo de partida e devolve o site como encontrou. */
function limpar() {
  for (const f of [
    "configuracao.json",
    "versoes.json",
    "rascunho.json",
    "reservas.json",
  ])
    fs.rmSync(`${PASTA}/${f}`, { force: true });
  fs.rmSync(`${PASTA}/midia`, { recursive: true, force: true });
}
test.beforeEach(limpar);
test.afterEach(limpar);

async function entrar(page: Page, usuario = "gerente") {
  await page.setExtraHTTPHeaders(origem());
  await page.goto(`${BASE}/painel/entrar`);
  await page.getByLabel("Usuário").fill(usuario);
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/entrar"));
}
const secao = (page: Page, nome: string) =>
  page.locator(`form[data-secao="${nome}"]`);
async function abrirSecao(page: Page, id: string) {
  await page.goto(`${BASE}/painel/conteudo`);
  await page.locator(`#${id} > summary`).click();
}
/** Salva a seção no rascunho. Nada vai ao ar. */
const salvar = (page: Page, nome: string) =>
  secao(page, nome).getByRole("button", { name: "Salvar no rascunho" }).click();
/** Põe o rascunho no ar. */
async function publicarRascunho(page: Page) {
  await page
    .locator(".painel-rascunho")
    .getByRole("button", { name: "Publicar" })
    .click();
  await expect(page.locator(".painel-ok")).toHaveText(
    "Publicado. O site já mostra a versão nova.",
  );
}
/** Salva a seção e publica em seguida. */
async function publicar(page: Page, nome: string) {
  await salvar(page, nome);
  await expect(page.locator(".painel-ok")).toHaveText(
    "Salvo no rascunho. Ainda não está no ar.",
  );
  await publicarRascunho(page);
}
async function site(page: Page, iso = HORA.aberto) {
  await page.clock.install({ time: new Date(iso) });
  await page.goto(`${BASE}/links?agora=${encodeURIComponent(iso)}`);
  await page.locator(".lojas").waitFor();
}
const horarioLivre = async (
  request: APIRequestContext,
  hora: string,
  ambiente = "Varanda",
) => {
  const r = await request.get(
    `${BASE}/api/reservas/disponibilidade?loja=centro&data=2026-12-29&pessoas=4&ambiente=${ambiente}&agora=${encodeURIComponent("2026-12-28T10:00:00-03:00")}`,
  );
  return (
    (await r.json()).horarios as { hora: string; disponivel: boolean }[]
  ).find((h) => h.hora === hora)!.disponivel;
};

test.describe("quem pode editar", () => {
  test("sem o papel de conteúdo, nem a tela nem a rota de publicação respondem", async ({
    page,
    request,
  }) => {
    const corpo = {
      multipart: { secao: "marca", revisao: "0", nome: "Invadido" },
      headers: { origin: BASE },
    };
    expect(
      (await request.post(`${BASE}/api/painel/conteudo`, corpo)).status(),
    ).toBe(401);
    await entrar(page, "recepcao");
    await page.goto(`${BASE}/painel/conteudo`);
    await expect(page).toHaveURL(/\/painel\/reservas$/);
    expect(
      (await page.request.post(`${BASE}/api/painel/conteudo`, corpo)).status(),
    ).toBe(403);
    expect(
      (
        await page.request.post(`${BASE}/api/painel/midia`, {
          multipart: {
            imagem: { name: "a.png", mimeType: "image/png", buffer: PNG },
          },
          headers: { origin: BASE },
        })
      ).status(),
    ).toBe(403);
    expect(publicada()).toBeNull();
  });

  test("pedido vindo de outro site é recusado, mesmo com a sessão certa", async ({
    page,
  }) => {
    await entrar(page);
    const r = await page.request.post(`${BASE}/api/painel/conteudo`, {
      multipart: {
        secao: "marca",
        revisao: "0",
        nome: "Outro Site",
        fundo: "#000000",
        fundoEscuro: "#000000",
        destaque: "#ffffff",
      },
      headers: { origin: "https://site-malicioso.example" },
    });
    expect(r.status()).toBe(403);
    expect(publicada()).toBeNull();
  });
});

test.describe("marca, cores e versões", () => {
  test("mudar o nome e a cor vale na hora no site; restaurar volta ao conteúdo de partida", async ({
    page,
  }) => {
    await entrar(page);
    await abrirSecao(page, "marca");
    await expect(page.getByTestId("estado")).toContainText(
      "o conteúdo de partida, ainda sem edições pelo painel",
    );
    const f = secao(page, "marca");
    await f.getByLabel("Nome", { exact: true }).fill("Vitaliano Teste");
    await f.getByLabel("Cor de destaque").fill("#00aa55");
    await publicar(page, "marca");
    await expect(page.locator(".painel-ok")).toContainText("Publicado.");
    await expect(page.getByTestId("estado")).toContainText(
      "revisão 1, publicada por gerente",
    );
    expect(publicada()).toMatchObject({
      revisao: 1,
      por: "gerente",
      cfg: { marca: { nome: "Vitaliano Teste" } },
    });

    await site(page);
    await expect(page.locator(".marca")).toContainText("Vitaliano Teste");
    expect(
      await page
        .locator(".barra a")
        .evaluate((el) => getComputedStyle(el).backgroundColor),
    ).toBe("rgb(0, 170, 85)");

    // restaura o conteúdo de partida, guardado antes da primeira publicação
    await page.goto(`${BASE}/painel/conteudo`);
    await page.locator("#versoes > summary").click();
    const partida = page.locator('[data-versao="0"]');
    await expect(partida).toContainText("Conteúdo de partida");
    await partida.getByRole("button", { name: "Carregar no rascunho" }).click();
    await expect(page.locator(".painel-ok")).toHaveText(
      "Versão carregada no rascunho. Confira a prévia e publique.",
    );
    await publicarRascunho(page);
    await expect(page.getByTestId("estado")).toContainText("revisão 2");
    await expect(page.locator("[data-versao]")).toHaveCount(2);
    await site(page);
    await expect(page.locator(".marca")).toContainText("PIZZARIA EXEMPLO");
    const trilha = fs
      .readFileSync(`${PASTA}/auditoria.jsonl`, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l))
      .slice(-4);
    expect(trilha.map((a) => [a.usuario, a.acao, a.alvo])).toEqual([
      ["gerente", "conteudo.rascunho", "marca"],
      ["gerente", "conteudo.publicar", "revisão 1"],
      ["gerente", "conteudo.rascunho", "versão 0"],
      ["gerente", "conteudo.publicar", "revisão 2"],
    ]);
  });

  test("valor recusado: mostra o erro, mantém o que foi digitado e não publica nada", async ({
    page,
  }) => {
    await entrar(page);
    await abrirSecao(page, "marca");
    const f = secao(page, "marca");
    await f.getByLabel("Nome", { exact: true }).fill("Nome Que Não Vai");
    await f.getByLabel("Logo").fill("javascript:alert(1)");
    await f.getByLabel("Perfil do Instagram").fill("/perfil-relativo");
    await salvar(page, "marca");
    const erros = f.locator(".painel-erros li");
    await expect(erros).toHaveCount(2);
    await expect(erros.nth(0)).toContainText("Logo: o endereço precisa");
    await expect(erros.nth(1)).toContainText("Instagram: o endereço precisa");
    await expect(f.getByLabel("Nome", { exact: true })).toHaveValue(
      "Nome Que Não Vai",
    );
    await expect(f.getByLabel("Logo")).toHaveValue("javascript:alert(1)");
    expect(publicada()).toBeNull();
    await site(page);
    await expect(page.locator(".marca")).toContainText("PIZZARIA EXEMPLO");
  });

  test("duas pessoas editando: a segunda é avisada e não sobrescreve a primeira", async ({
    page,
    context,
  }) => {
    await entrar(page);
    await abrirSecao(page, "marca");
    const outra = await context.newPage();
    await outra.goto(`${BASE}/painel/conteudo`);
    await outra.locator("#marca > summary").click();
    await secao(page, "marca")
      .getByLabel("Nome", { exact: true })
      .fill("Primeira Pessoa");
    await publicar(page, "marca");
    await expect(page.locator(".painel-ok")).toBeVisible();
    await secao(outra, "marca")
      .getByLabel("Nome", { exact: true })
      .fill("Segunda Pessoa");
    await salvar(outra, "marca");
    await expect(secao(outra, "marca").locator(".painel-erros")).toContainText(
      "Outra pessoa alterou o conteúdo enquanto você editava",
    );
    expect(publicada()!.cfg.marca.nome).toBe("Primeira Pessoa");
  });
});

test.describe("lojas", () => {
  test("horário novo muda o status no site; horário ilegível aponta o dia", async ({
    page,
  }) => {
    const tercaMeioDia = "2026-12-29T12:00:00-03:00";
    await site(page, tercaMeioDia);
    await expect(page.locator(".loja .status").first()).toHaveText(
      /Delivery abre/,
    );
    await entrar(page);
    await page.goto(`${BASE}/painel/conteudo/loja/centro`);
    const terca = page.locator("fieldset.painel-item", {
      has: page.locator("legend", { hasText: /^terça$/ }),
    });
    await expect(terca.getByLabel("Salão")).toHaveValue("17:00-00:00");
    await terca.getByLabel("Salão").fill("à noite");
    await salvar(page, "loja");
    await expect(secao(page, "loja").locator(".painel-erros")).toContainText(
      'Horário de salão de terça: não entendi "à noite"',
    );
    await terca.getByLabel("Salão").fill("11h às 14h e 18h às 23h");
    await publicar(page, "loja");
    await expect(page.locator(".painel-ok")).toContainText("Publicado.");
    await expect(terca.getByLabel("Salão")).toHaveValue(
      "11:00-14:00, 18:00-23:00",
    );
    await site(page, tercaMeioDia);
    await expect(page.locator(".loja .status").first()).toHaveText(
      "Aberto agora",
    );
    await expect(page.locator(".loja .horas").first()).toContainText(
      "salão das 11h00 às 14h00 e das 18h00 às 23h00",
    );
  });

  test("pausa manual fecha a loja no site na hora, com a mensagem", async ({
    page,
  }) => {
    await entrar(page);
    await page.goto(`${BASE}/painel/conteudo/loja/centro`);
    await page.getByLabel("Loja em pausa agora").check();
    await page.getByLabel("Mensagem para o cliente").fill("Voltamos às 21h");
    await publicar(page, "loja");
    await expect(page.locator(".painel-ok")).toBeVisible();
    await site(page);
    const centro = page.locator('.loja[data-loja="centro"]');
    await expect(centro.locator(".status")).toHaveText("Fechado agora");
    await centro.locator(".loja-topo").click();
    await expect(centro.locator(".horas")).toContainText("Voltamos às 21h");
    // as outras lojas seguem abertas
    await expect(page.locator('.loja[data-loja="jardim"] .status')).toHaveText(
      "Aberto agora",
    );
    await page.goto(`${BASE}/painel/conteudo`);
    await page.locator("#lojas > summary").click();
    await expect(page.locator('[data-loja="centro"]')).toContainText(
      "em pausa",
    );
  });

  test("data especial fecha só aquela loja naquele dia", async ({ page }) => {
    await entrar(page);
    await page.goto(`${BASE}/painel/conteudo/loja/jardim`);
    const nova = page.locator('[data-linha="datas.0"]');
    await nova.getByLabel("Data").fill("2026-12-29");
    await nova.getByLabel("Mensagem").fill("Manutenção");
    await publicar(page, "loja");
    await expect(page.locator(".painel-ok")).toBeVisible();
    await site(page);
    await expect(page.locator('.loja[data-loja="jardim"] .status')).toHaveText(
      "Fechado hoje",
    );
    await expect(page.locator('.loja[data-loja="centro"] .status')).toHaveText(
      "Aberto agora",
    );
  });

  test("mesa nova aumenta a capacidade de reserva; mesa removida diminui", async ({
    page,
    request,
  }) => {
    const reservar = (telefone: string) =>
      request.post(`${BASE}/api/reservas`, {
        headers: origem(),
        data: {
          lojaId: "centro",
          data: "2026-12-29",
          hora: "19:00",
          pessoas: 4,
          ambiente: "Varanda",
          nome: "Cliente de Teste",
          telefone,
          aceite: true,
          agora: "2026-12-28T10:00:00-03:00",
        },
      });
    expect((await reservar("84911110001")).status()).toBe(201);
    expect(await horarioLivre(request, "19:00")).toBe(false); // só há uma mesa na varanda

    await entrar(page);
    await page.goto(`${BASE}/painel/conteudo/loja/centro`);
    const nova = page.locator('[data-linha="mesas.4"]');
    await nova.getByLabel("Nome").fill("V2");
    await nova.getByLabel("Lugares").fill("4");
    await nova.getByLabel("Ambiente").fill("Varanda");
    await publicar(page, "loja");
    await expect(page.locator(".painel-ok")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Mesas (5)" }),
    ).toBeVisible();
    expect(await horarioLivre(request, "19:00")).toBe(true);
    expect((await reservar("84911110002")).status()).toBe(201);
    expect(await horarioLivre(request, "19:00")).toBe(false);

    // união com mesa que não existe é recusada
    await page
      .locator('[data-linha="mesas.4"]')
      .getByLabel("Junta com")
      .fill("V9");
    await salvar(page, "loja");
    await expect(secao(page, "loja").locator(".painel-erros")).toContainText(
      'não existe a mesa "V9" para juntar',
    );
    // remover a mesa nova
    await page
      .locator('[data-linha="mesas.4"]')
      .getByLabel("Junta com")
      .fill("");
    await page
      .locator('[data-linha="mesas.4"]')
      .getByLabel("Remover este item")
      .check();
    await publicar(page, "loja");
    await expect(
      page.getByRole("heading", { name: "Mesas (4)" }),
    ).toBeVisible();
  });

  test("criar, reordenar e remover loja", async ({ page }) => {
    await entrar(page);
    await abrirSecao(page, "lojas");
    await secao(page, "lojaNova")
      .getByLabel("Nome da nova loja")
      .fill("Praia Nova");
    await secao(page, "lojaNova")
      .getByRole("button", { name: "Criar loja" })
      .click();
    await expect(page).toHaveURL(/salvo=lojaNova$/);
    await expect(page.locator(".painel-ok")).toHaveText(
      "Salvo no rascunho. Ainda não está no ar.",
    );
    const ids = () =>
      page
        .locator("#lojas [data-loja]")
        .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.loja));
    expect(await ids()).toEqual([
      "centro",
      "jardim",
      "vila",
      "casa",
      "praia-nova",
    ]);
    await page
      .locator('[data-loja="praia-nova"]')
      .getByRole("button", { name: "↑" })
      .click();
    await expect(page).toHaveURL(/salvo=lojaOrdem$/);
    await expect(page.locator(".painel-ok")).toHaveText(
      "Salvo no rascunho. Ainda não está no ar.",
    );
    await expect(page.locator(".painel-mudancas li")).toHaveText([
      "Loja nova: Praia Nova",
    ]);
    expect(await ids()).toEqual([
      "centro",
      "jardim",
      "vila",
      "praia-nova",
      "casa",
    ]);
    await publicarRascunho(page);
    await site(page);
    await expect(page.locator(".loja .nome b")).toHaveText([
      "Centro",
      "Jardim das Flores",
      "Vila Nova",
      "Praia Nova",
      "Casa Grande",
    ]);
    // loja sem horário nem canais aparece fechada e sem botões
    const praia = page.locator('.loja[data-loja="praia-nova"]');
    await expect(praia.locator(".status")).toHaveText("Fechado");
    await praia.locator(".loja-topo").click();
    await expect(praia.locator(".acao")).toHaveCount(0);

    await page.goto(`${BASE}/painel/conteudo/loja/praia-nova`);
    await page.locator("details.painel-secao > summary").click();
    await secao(page, "lojaRemover")
      .getByRole("button", { name: "Remover loja" })
      .click();
    await expect(
      secao(page, "lojaRemover").locator(".painel-erros"),
    ).toContainText("Marque a caixa");
    await secao(page, "lojaRemover").getByRole("checkbox").check();
    await secao(page, "lojaRemover")
      .getByRole("button", { name: "Remover loja" })
      .click();
    await expect(page).toHaveURL(/\/painel\/conteudo\?salvo=lojaRemover$/);
    await expect(page.locator(".painel-mudancas li")).toHaveText([
      "Loja removida: Praia Nova",
    ]);
    await publicarRascunho(page);
    expect(publicada()!.cfg.lojas.map((l) => l.id)).toEqual([
      "centro",
      "jardim",
      "vila",
      "casa",
    ]);
    expect(
      (
        await page.request.get(`${BASE}/painel/conteudo/loja/praia-nova`)
      ).status(),
    ).toBe(404);
  });
});

test.describe("listas e imagens", () => {
  test("avaliação nova aparece no site; removida some", async ({ page }) => {
    await entrar(page);
    await abrirSecao(page, "avaliacoes");
    const nova = page.locator('[data-linha="avaliacoes.9"]');
    await nova.getByLabel("Nome").fill("Cliente Novo");
    await nova.getByLabel("Loja").selectOption("vila");
    await nova.getByLabel("Estrelas").selectOption("5");
    await nova.getByLabel("Texto").fill("Avaliação incluída pelo painel.");
    await page
      .locator('[data-linha="avaliacoes.0"]')
      .getByLabel("Remover este item")
      .check();
    await publicar(page, "avaliacoes");
    await expect(page.locator(".painel-ok")).toContainText("Publicado.");
    await site(page);
    await expect(page.locator(".falam")).toContainText(
      "Avaliação incluída pelo painel.",
    );
    await expect(page.locator(".coment .quem b")).not.toContainText([
      "Cliente A",
    ]);
    await expect(page.locator(".coment")).toHaveCount(8);
  });

  test("dia fechado para todas as lojas e fala nova do mascote", async ({
    page,
  }) => {
    await entrar(page);
    await abrirSecao(page, "apoio");
    await secao(page, "apoio")
      .getByLabel("Dias em que todas as lojas fecham")
      .fill("2026-12-29\n2026-12-31\n2027-01-01");
    await publicar(page, "apoio");
    await expect(page.locator(".painel-ok")).toBeVisible();
    await page.locator("#mascote > summary").click();
    const fala = page.locator('[data-linha="mensagens.0"]');
    await fala.getByLabel("Fala").fill("Olá! Bem-vindo à {marca}.");
    await publicar(page, "mascote");
    await expect(page.locator(".painel-ok")).toContainText("Publicado.");
    await site(page);
    await expect(page.locator(".loja .status")).toHaveText([
      "Fechado hoje",
      "Fechado hoje",
      "Fechado hoje",
      "Fechado hoje",
    ]);
    await page.clock.runFor(1600);
    await expect(page.locator(".mascote-balao")).toHaveText(
      "Olá! Bem-vindo à PIZZARIA EXEMPLO.",
    );
  });

  test("marcador inexistente na fala do mascote é recusado", async ({
    page,
  }) => {
    await entrar(page);
    await abrirSecao(page, "mascote");
    await page
      .locator('[data-linha="mensagens.0"]')
      .getByLabel("Fala")
      .fill("Oi, {cliente}!");
    await salvar(page, "mascote");
    await expect(secao(page, "mascote").locator(".painel-erros")).toContainText(
      "não existe o marcador {cliente}",
    );
    expect(publicada()).toBeNull();
  });

  test("imagem enviada vira logo do site; arquivo falso e SVG são recusados", async ({
    page,
    request,
  }) => {
    await entrar(page);
    await abrirSecao(page, "imagens");
    const envio = page.locator('#imagens form[data-secao="imagem"]').first();
    await envio.getByLabel("Arquivo").setInputFiles({
      name: "../../logo final.png",
      mimeType: "image/png",
      buffer: PNG,
    });
    await envio.getByRole("button", { name: "Enviar imagem" }).click();
    await expect(page.locator(".painel-ok")).toHaveText("Imagens atualizadas.");
    await page.locator("#imagens > summary").click({ trial: true });
    const item = page.locator("[data-midia]");
    await expect(item).toHaveCount(1);
    const caminho = (await item.locator("code").textContent())!;
    expect(caminho).toMatch(/^\/midia\/[0-9a-f-]{36}\.png$/);

    const img = await request.get(`${BASE}${caminho}`);
    expect(img.status()).toBe(200);
    expect(img.headers()["content-type"]).toBe("image/png");
    expect(img.headers()["cache-control"]).toContain("immutable");
    expect(img.headers()["x-content-type-options"]).toBe("nosniff");
    expect((await img.body()).equals(PNG)).toBe(true);

    await page.locator("#marca > summary").click();
    await secao(page, "marca").getByLabel("Logo").fill(caminho);
    await publicar(page, "marca");
    await expect(page.locator(".painel-ok")).toBeVisible();
    await site(page);
    await expect(page.locator(".logo img")).toHaveAttribute("src", caminho);

    // conteúdo que não é imagem, mesmo com nome e tipo de imagem
    const enviar = (name: string, mimeType: string, buffer: Buffer) =>
      page.request.post(`${BASE}/api/painel/midia`, {
        multipart: { imagem: { name, mimeType, buffer } },
        headers: { origin: BASE },
      });
    const falso = await enviar(
      "foto.png",
      "image/png",
      Buffer.from("<script>alert(1)</script>"),
    );
    expect(falso.status()).toBe(422);
    expect((await falso.json()).erros[0]).toBe(
      "Envie a imagem em JPG, PNG ou WebP.",
    );
    const svg = await enviar(
      "a.svg",
      "image/svg+xml",
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    );
    expect(svg.status()).toBe(422);
    const grande = await enviar(
      "grande.png",
      "image/png",
      Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 + 100_000)]),
    );
    expect(grande.status()).toBe(413);
    expect(fs.readdirSync(`${PASTA}/midia`)).toHaveLength(1);
    // nomes que não são nossos não saem da pasta
    for (const nome of ["..%2Fconfiguracao.json", "configuracao.json", "x.png"])
      expect((await request.get(`${BASE}/midia/${nome}`)).status()).toBe(404);

    await page.goto(`${BASE}/painel/conteudo`);
    await page.locator("#imagens > summary").click();
    await page
      .locator("[data-midia]")
      .getByRole("button", { name: "Apagar" })
      .click();
    await expect(page.locator("[data-midia]")).toHaveCount(0);
    expect((await request.get(`${BASE}${caminho}`)).status()).toBe(404);
  });
});

test.describe("rascunho e prévia", () => {
  test("o rascunho não aparece para o público; a prévia só abre para quem está no painel", async ({
    page,
    browser,
  }) => {
    await entrar(page);
    await abrirSecao(page, "marca");
    await expect(page.getByTestId("rascunho")).toContainText(
      "Sem mudanças pendentes",
    );
    const f = secao(page, "marca");
    await f.getByLabel("Nome", { exact: true }).fill("Marca em Rascunho");
    await f.getByLabel("Cor de fundo").fill("#003322");
    await salvar(page, "marca");
    await expect(page.locator(".painel-ok")).toHaveText(
      "Salvo no rascunho. Ainda não está no ar.",
    );
    await expect(page.getByTestId("rascunho")).toContainText(
      "Há um rascunho que ainda não está no ar. Salvo por gerente",
    );
    await expect(page.locator(".painel-mudancas li")).toHaveText([
      "Marca e cores",
    ]);
    // o formulário já mostra o rascunho, para continuar editando
    await page.locator("#marca > summary").click({ trial: true });
    await expect(
      secao(page, "marca").getByLabel("Nome", { exact: true }),
    ).toHaveValue("Marca em Rascunho");
    expect(publicada()).toBeNull();

    // quem não está logado: com ou sem o parâmetro, vê o que está no ar
    const visitante = await (await browser.newContext()).newPage();
    for (const url of ["/links", "/links?previa=1", "/reservas?previa=1"]) {
      await visitante.goto(`${BASE}${url}`);
      await expect(visitante.locator(".marca")).toContainText(
        "PIZZARIA EXEMPLO",
      );
      await expect(visitante.getByTestId("previa")).toHaveCount(0);
    }
    await visitante.context().close();

    // quem está no painel: a prévia mostra o rascunho, com aviso e as cores novas
    const [previa] = await Promise.all([
      page.waitForEvent("popup"),
      page.getByRole("link", { name: "Ver a prévia" }).click(),
    ]);
    await previa.waitForLoadState();
    await expect(previa).toHaveURL(/\/links\?previa=1$/);
    await expect(previa.getByTestId("previa")).toContainText(
      "Prévia do rascunho. Ainda não está no ar.",
    );
    await expect(previa.locator(".marca")).toContainText("Marca em Rascunho");
    expect(
      await previa.evaluate(
        () => getComputedStyle(document.body).backgroundColor,
      ),
    ).toBe("rgb(0, 51, 34)");
    // sem o parâmetro, a mesma pessoa vê o site como o público vê
    await previa.goto(`${BASE}/links`);
    await expect(previa.locator(".marca")).toContainText("PIZZARIA EXEMPLO");
    await expect(previa.getByTestId("previa")).toHaveCount(0);
    await previa.close();

    await publicarRascunho(page);
    await expect(page.getByTestId("rascunho")).toContainText(
      "Sem mudanças pendentes",
    );
    await site(page);
    await expect(page.locator(".marca")).toContainText("Marca em Rascunho");
  });

  test("descartar o rascunho devolve o painel ao que está no ar", async ({
    page,
  }) => {
    await entrar(page);
    await page.goto(`${BASE}/painel/conteudo/loja/centro`);
    await page.getByLabel("Região ou bairro").fill("Bairro do Rascunho");
    await salvar(page, "loja");
    await expect(page.locator(".painel-mudancas li")).toHaveText([
      "Loja Centro",
    ]);
    await page
      .locator(".painel-rascunho")
      .getByRole("button", { name: "Descartar rascunho" })
      .click();
    await expect(page).toHaveURL(/\/painel\/conteudo\?salvo=descartar$/);
    await expect(page.locator(".painel-ok")).toHaveText(
      "Rascunho descartado. O site continua como estava.",
    );
    await expect(page.getByTestId("rascunho")).toContainText(
      "Sem mudanças pendentes",
    );
    await page.goto(`${BASE}/painel/conteudo/loja/centro`);
    await expect(page.getByLabel("Região ou bairro")).toHaveValue("Zona Norte");
    expect(publicada()).toBeNull();
    expect(fs.existsSync(`${PASTA}/rascunho.json`)).toBe(false);
  });

  test("várias mudanças se acumulam no rascunho e entram no ar juntas", async ({
    page,
  }) => {
    await entrar(page);
    await abrirSecao(page, "marca");
    await secao(page, "marca").getByLabel("Slogan").fill("Slogan do rascunho");
    await salvar(page, "marca");
    await expect(page.locator(".painel-ok")).toBeVisible();
    await page.goto(`${BASE}/painel/conteudo/loja/vila`);
    await page.getByLabel("Loja em pausa agora").check();
    await salvar(page, "loja");
    await expect(page.locator(".painel-mudancas li")).toHaveText([
      "Marca e cores",
      "Loja Vila Nova",
    ]);
    await site(page);
    await expect(page.locator(".marca > small")).toHaveText(
      "Marca fictícia para os testes",
    );
    await expect(page.locator('.loja[data-loja="vila"] .status')).toHaveText(
      "Aberto agora",
    );
    await page.goto(`${BASE}/painel/conteudo`);
    await publicarRascunho(page);
    expect(publicada()!.revisao).toBe(1); // uma publicação só, com as duas mudanças
    await site(page);
    await expect(page.locator(".marca > small")).toHaveText(
      "Slogan do rascunho",
    );
    await expect(page.locator('.loja[data-loja="vila"] .status')).toHaveText(
      "Fechado agora",
    );
  });

  test("na prévia nada é enviado: reserva e candidatura mostram o fluxo, mas param no envio", async ({
    page,
  }) => {
    await entrar(page);
    await abrirSecao(page, "vagas");
    await secao(page, "vagas")
      .getByLabel("Reservas: título")
      .fill("Reserva em Prévia");
    await salvar(page, "vagas");
    await expect(page.locator(".painel-ok")).toBeVisible();
    let envios = 0;
    page.on("request", (r) => {
      if (
        r.method() === "POST" &&
        /\/api\/(reservas|candidaturas|sugestoes|eventos)/.test(r.url())
      )
        envios++;
    });
    const agora = "2026-12-28T10:00:00-03:00";
    await page.clock.install({ time: new Date(agora) });
    await page.goto(
      `${BASE}/reservas?previa=1&agora=${encodeURIComponent(agora)}`,
    );
    await expect(page.getByTestId("previa")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Reserva em Prévia",
    );
    await page.getByRole("button", { name: /^Centro/ }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "ter, 29/12", exact: true }).click();
    await page.getByRole("button", { name: "19h00", exact: true }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByLabel("Nome completo").fill("Teste de Prévia");
    await page.getByLabel("WhatsApp").fill("84999990000");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByLabel("Li e concordo com os combinados acima.").check();
    await page.getByRole("button", { name: "Reservar" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Esta é uma prévia: nenhuma reserva é feita.",
    );
    expect(fs.existsSync(`${PASTA}/reservas.json`)).toBe(false);

    const antes = fs.existsSync(`${PASTA}/candidaturas.jsonl`)
      ? fs.readFileSync(`${PASTA}/candidaturas.jsonl`, "utf8").length
      : 0;
    await page.goto(`${BASE}/trabalhe?previa=1`);
    await expect(page.getByTestId("previa")).toBeVisible();
    await page.getByLabel("Nome completo").fill("Teste de Prévia");
    await page.getByRole("button", { name: "Enviar candidatura" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Esta é uma prévia: nenhuma candidatura é enviada.",
    );
    const depois = fs.existsSync(`${PASTA}/candidaturas.jsonl`)
      ? fs.readFileSync(`${PASTA}/candidaturas.jsonl`, "utf8").length
      : 0;
    expect(depois).toBe(antes);
    expect(envios).toBe(0);
  });

  test("os horários da prévia seguem as mesas do rascunho; os do site, as publicadas", async ({
    page,
    request,
  }) => {
    await entrar(page);
    await page.goto(`${BASE}/painel/conteudo/loja/centro`);
    // tira a única mesa da varanda, só no rascunho
    await page
      .locator('[data-linha="mesas.3"]')
      .getByLabel("Remover este item")
      .check();
    await salvar(page, "loja");
    await expect(page.locator(".painel-ok")).toBeVisible();
    const q = `loja=centro&data=2026-12-29&pessoas=4&ambiente=Varanda&agora=${encodeURIComponent("2026-12-28T10:00:00-03:00")}`;
    const livres = async (r: Promise<import("@playwright/test").APIResponse>) =>
      ((await (await r).json()).horarios as { disponivel: boolean }[]).filter(
        (h) => h.disponivel,
      ).length;
    // público, com ou sem o parâmetro: a varanda continua disponível
    expect(
      await livres(request.get(`${BASE}/api/reservas/disponibilidade?${q}`)),
    ).toBeGreaterThan(0);
    expect(
      await livres(
        request.get(`${BASE}/api/reservas/disponibilidade?${q}&previa=1`),
      ),
    ).toBeGreaterThan(0);
    // painel em prévia: sem mesa na varanda, nenhum horário
    expect(
      await livres(
        page.request.get(`${BASE}/api/reservas/disponibilidade?${q}&previa=1`),
      ),
    ).toBe(0);
  });

  test("não dá para publicar sem rascunho, nem um rascunho feito sobre conteúdo que já mudou", async ({
    page,
  }) => {
    await entrar(page);
    const post = (campos: Record<string, string>) =>
      page.request.post(`${BASE}/api/painel/conteudo`, {
        multipart: campos,
        headers: { origin: BASE },
      });
    const semRascunho = await post({ secao: "publicar", revisao: "0.0" });
    expect(semRascunho.status()).toBe(422);
    expect((await semRascunho.json()).erros[0]).toBe(
      "Não há mudanças para publicar.",
    );
    expect((await post({ secao: "publicar", revisao: "zero" })).status()).toBe(
      400,
    );
    // rascunho salvo; a tela que ainda mostra o estado anterior não consegue publicar
    await abrirSecao(page, "marca");
    await secao(page, "marca").getByLabel("Slogan").fill("Novo slogan");
    await salvar(page, "marca");
    await expect(page.locator(".painel-ok")).toBeVisible();
    const velho = await post({ secao: "publicar", revisao: "0.0" });
    expect(velho.status()).toBe(422);
    expect((await velho.json()).erros[0]).toContain("Outra pessoa alterou");
    expect(publicada()).toBeNull();
    // rascunho igual ao que está no ar não vira publicação
    await page.goto(`${BASE}/painel/conteudo`);
    await page.locator("#marca > summary").click();
    await secao(page, "marca")
      .getByLabel("Slogan")
      .fill("Marca fictícia para os testes");
    await salvar(page, "marca");
    await expect(page.locator(".painel-rascunho")).toContainText(
      "O rascunho está igual ao que já está no ar.",
    );
    await page
      .locator(".painel-rascunho")
      .getByRole("button", { name: "Publicar" })
      .click();
    await expect(page.locator(".painel-rascunho .painel-erros")).toContainText(
      "O rascunho está igual ao que já está no ar.",
    );
    expect(publicada()).toBeNull();
  });
});
