import fs from "node:fs";
import http from "node:http";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { BASE, DEMO } from "./apoio";

/**
 * Avisos automáticos por WhatsApp. Uma Evolution de mentira escuta na porta que
 * o servidor de teste usa, grava o que recebe e responde como o teste mandar.
 * Nenhuma mensagem de verdade é enviada.
 */
const PASTA = "tests/.saida/dados-3101";
const AGORA = "2026-12-28T10:00:00-03:00";
const SENHA = "senha-de-teste-123";

type Pedido = {
  caminho: string;
  chave?: string;
  corpo: Record<string, unknown>;
};
let recebidos: Pedido[] = [];
let modo: "ok" | "chave" | "erro500" | "lento" | "semId" = "ok";
let evolution: http.Server;

test.beforeAll(async () => {
  evolution = http.createServer((req, res) => {
    let dados = "";
    req.on("data", (d) => (dados += d));
    req.on("end", () => {
      recebidos.push({
        caminho: req.url ?? "",
        chave: req.headers.apikey as string | undefined,
        corpo: JSON.parse(dados || "{}"),
      });
      const responder = (status: number, corpo: object) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(corpo));
      };
      if (modo === "chave") return responder(401, { error: "Unauthorized" });
      if (modo === "erro500") return responder(500, { error: "falhou" });
      if (modo === "semId") return responder(201, {});
      if (modo === "lento")
        return void setTimeout(
          () => responder(201, { key: { id: "TARDE" } }),
          3000,
        );
      responder(201, { key: { id: `MSG${recebidos.length}` } });
    });
  });
  await new Promise<void>((ok) => evolution.listen(3190, "127.0.0.1", ok));
});
test.afterAll(async () => {
  await new Promise((ok) => evolution.close(ok));
});

function limpar() {
  for (const f of [
    "reservas.json",
    "avisos.jsonl",
    "configuracao.json",
    "versoes.json",
    "rascunho.json",
  ])
    fs.rmSync(`${PASTA}/${f}`, { force: true });
  recebidos = [];
  modo = "ok";
}
test.beforeEach(limpar);
test.afterEach(limpar);

let serie = 0;
const origem = () => ({
  "x-forwarded-for": `10.3.${Math.floor(Math.random() * 250)}.${++serie % 250}`,
});
const avisos = () =>
  fs.existsSync(`${PASTA}/avisos.jsonl`)
    ? fs
        .readFileSync(`${PASTA}/avisos.jsonl`, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>)
    : [];
const reservar = (request: APIRequestContext, extra: object = {}) =>
  request.post(`${BASE}/api/reservas`, {
    headers: origem(),
    data: {
      lojaId: "centro",
      data: "2026-12-29",
      hora: "19:00",
      pessoas: 4,
      ambiente: "Varanda",
      nome: "Maria da Silva Teste",
      telefone: "(84) 99999-1111",
      aceite: true,
      agora: AGORA,
      ...extra,
    },
  });
async function entrar(page: Page) {
  await page.setExtraHTTPHeaders(origem());
  await page.goto(`${BASE}/painel/entrar`);
  await page.getByLabel("Usuário").fill("gerente");
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/entrar"));
}
const painel = (page: Page) =>
  page.goto(
    `${BASE}/painel/reservas?data=2026-12-29&agora=${encodeURIComponent(AGORA)}`,
  );

test.describe("avisos automáticos por WhatsApp", () => {
  test("reserva nova avisa o cliente e a loja, com a chave no cabeçalho e sem prévia de link", async ({
    request,
  }) => {
    const r = await reservar(request);
    expect(r.status()).toBe(201);
    const { codigo } = (await r.json()).reserva;
    await expect.poll(() => recebidos.length).toBe(2);
    const [cliente, loja] = recebidos;
    for (const p of recebidos) {
      expect(p.caminho).toBe("/message/sendText/instancia-de-teste");
      expect(p.chave).toBe("chave-somente-para-os-testes");
      expect(p.corpo.linkPreview).toBe(false);
    }
    expect(cliente.corpo.number).toBe("5584999991111");
    expect(cliente.corpo.text).toBe(
      `Olá, Maria! Recebemos o seu pedido de reserva no PIZZARIA EXEMPLO: 29/12 às 19h00, 4 pessoas. Código ${codigo}. Avisaremos por aqui quando estiver confirmada.`,
    );
    expect(loja.corpo.number).toBe("5584900000001"); // WhatsApp da unidade Centro no fixture
    expect(loja.corpo.text).toBe(
      `Nova reserva pelo site: Maria da Silva Teste, 29/12 às 19h00, 4 pessoas, Varanda. Código ${codigo}. Confirme no painel.`,
    );
    // o registro guarda o resultado, não o telefone nem o texto
    await expect.poll(() => avisos().length).toBe(2);
    expect(
      avisos().map((a) => [a.tipo, a.destino, a.resultado, a.idMensagem]),
    ).toEqual([
      ["reservaRecebida", "cliente", "aceito", "MSG1"],
      ["lojaNovaReserva", "loja", "aceito", "MSG2"],
    ]);
    const bruto = fs.readFileSync(`${PASTA}/avisos.jsonl`, "utf8");
    expect(bruto).not.toContain("99999");
    expect(bruto).not.toContain("Maria");
  });

  test("confirmar e cancelar no painel avisam o cliente, uma vez cada", async ({
    page,
    request,
  }) => {
    const { codigo } = (await (await reservar(request)).json()).reserva;
    await expect.poll(() => recebidos.length).toBe(2);
    await entrar(page);
    await painel(page);
    await expect(page.getByTestId("avisos-estado")).toHaveText(
      "Avisos automáticos por WhatsApp: ligados.",
    );
    const cartao = page.locator(`[data-reserva="${codigo}"]`);
    await expect(
      cartao.locator('[data-aviso="reservaRecebida"]'),
    ).toContainText("Para o cliente: reserva recebida: enviado");
    await cartao.getByRole("button", { name: "Confirmar" }).click();
    await expect(cartao.locator(".status")).toHaveText("Confirmada");
    await expect.poll(() => recebidos.length).toBe(3);
    expect(recebidos[2].corpo).toMatchObject({
      number: "5584999991111",
      text: `Maria, sua reserva no PIZZARIA EXEMPLO está confirmada: 29/12 às 19h00, 4 pessoas. Código ${codigo}. Seguramos a mesa por 15 minutos. Até lá!`,
    });
    await page.reload();
    await expect(
      cartao.locator('[data-aviso="reservaConfirmada"]'),
    ).toContainText("reserva confirmada: enviado");
    await expect(cartao.locator(".painel-avisos button")).toHaveCount(0); // nada para reenviar

    await cartao.getByRole("button", { name: "Cancelar" }).click();
    await expect(cartao.locator(".status")).toHaveText("Cancelada");
    await expect.poll(() => recebidos.length).toBe(4);
    expect(String(recebidos[3].corpo.text)).toBe(
      `Maria, a sua reserva ${codigo} no PIZZARIA EXEMPLO, de 29/12 às 19h00, foi cancelada. Se precisar, fale com a gente por aqui.`,
    );
    // marcar presença ou falta não manda mensagem
    expect(avisos().map((a) => a.tipo)).toEqual([
      "reservaRecebida",
      "lojaNovaReserva",
      "reservaConfirmada",
      "reservaCancelada",
    ]);
  });

  test("cliente que cancela pelo site avisa só a loja", async ({ request }) => {
    const { codigo } = (await (await reservar(request)).json()).reserva;
    await expect.poll(() => recebidos.length).toBe(2);
    const c = await request.post(`${BASE}/api/reservas/cancelar`, {
      headers: origem(),
      data: { codigo, finalTelefone: "1111", agora: AGORA },
    });
    expect(c.status()).toBe(200);
    await expect.poll(() => recebidos.length).toBe(3);
    expect(recebidos[2].corpo).toMatchObject({
      number: "5584900000001",
      text: `Reserva cancelada pelo cliente: Maria da Silva Teste, 29/12 às 19h00, 4 pessoas. Código ${codigo}.`,
    });
  });

  test("Evolution recusando a chave: a reserva vale, o painel mostra a falha e permite reenviar", async ({
    page,
    request,
  }) => {
    modo = "chave";
    const r = await reservar(request);
    expect(r.status()).toBe(201);
    const { codigo } = (await r.json()).reserva;
    await expect.poll(() => avisos().length).toBe(2);
    expect(avisos().map((a) => [a.resultado, a.motivo])).toEqual([
      ["nao-chegou", "A Evolution recusou a chave."],
      ["nao-chegou", "A Evolution recusou a chave."],
    ]);
    await entrar(page);
    await painel(page);
    const item = page.locator(
      `[data-reserva="${codigo}"] [data-aviso="reservaRecebida"]`,
    );
    await expect(item).toContainText(
      "não foi enviado (A Evolution recusou a chave.)",
    );
    // ainda falhando: o painel diz por quê
    await item.getByRole("button", { name: "Reenviar" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "O aviso não saiu: A Evolution recusou a chave.",
    );
    // conserto feito: reenviar funciona e o botão some
    modo = "ok";
    await item.getByRole("button", { name: "Reenviar" }).click();
    await expect(item).toContainText("reserva recebida: enviado");
    await expect(item.getByRole("button")).toHaveCount(0);
    const ultimo = avisos().at(-1)!;
    expect(ultimo).toMatchObject({
      tipo: "reservaRecebida",
      resultado: "aceito",
      reenviadoPor: "gerente",
    });
  });

  test("Evolution lenta: a reserva responde logo, o aviso fica incerto e não se repete sozinho", async ({
    page,
    request,
  }) => {
    modo = "lento";
    const t0 = Date.now();
    const r = await reservar(request);
    expect(r.status()).toBe(201);
    expect(Date.now() - t0).toBeLessThan(1000); // não espera a Evolution para responder ao cliente
    const { codigo } = (await r.json()).reserva;
    await expect.poll(() => avisos().length, { timeout: 8000 }).toBe(2);
    expect(avisos().map((a) => a.resultado)).toEqual(["incerto", "incerto"]);
    const antes = recebidos.length;
    modo = "ok";
    await entrar(page);
    await painel(page);
    const cartao = page.locator(`[data-reserva="${codigo}"]`);
    // confirmar dispara só o aviso de confirmação; o "recebida", incerto, não é repetido
    await cartao.getByRole("button", { name: "Confirmar" }).click();
    await expect.poll(() => recebidos.length).toBe(antes + 1);
    expect(String(recebidos.at(-1)!.corpo.text)).toContain("está confirmada");
    await page.reload();
    const item = cartao.locator('[data-aviso="reservaRecebida"]');
    await expect(item).toContainText("pode ter saído (sem confirmação)");
    // uma pessoa pode decidir mandar de novo, sabendo que pode chegar em dobro
    await item
      .getByRole("button", { name: "Enviar de novo mesmo assim" })
      .click();
    await expect(item).toContainText("reserva recebida: enviado");
  });

  test("resposta sem identificador e erro 500 não são tratados como enviados nem como falha certa", async ({
    request,
  }) => {
    modo = "semId";
    await reservar(request);
    await expect.poll(() => avisos().length).toBe(2);
    modo = "erro500";
    await reservar(request, {
      telefone: "84988882222",
      hora: "21:00",
      ambiente: "Salão",
    });
    await expect.poll(() => avisos().length).toBe(4);
    expect(avisos().map((a) => [a.resultado, a.motivo])).toEqual([
      ["incerto", "A Evolution respondeu sem o identificador da mensagem."],
      ["incerto", "A Evolution respondeu sem o identificador da mensagem."],
      ["incerto", "A Evolution respondeu com erro 500."],
      ["incerto", "A Evolution respondeu com erro 500."],
    ]);
  });

  test("texto próprio e aviso desligado pelo painel de conteúdo; marcador errado é recusado", async ({
    page,
    request,
  }) => {
    await entrar(page);
    await page.goto(`${BASE}/painel/conteudo`);
    await page.locator("#avisos > summary").click();
    const f = page.locator('form[data-secao="avisos"]');
    const recebida = f.locator('[data-aviso="reservaRecebida"]');
    await expect(recebida.getByLabel("Texto")).toHaveValue(
      /^Olá, \{nome\}! Recebemos/,
    );
    await recebida.getByLabel("Texto").fill("Oi {cliente}!");
    await f.getByRole("button", { name: "Salvar no rascunho" }).click();
    await expect(f.locator(".painel-erros")).toContainText(
      'Aviso "Para o cliente: reserva recebida": não existe o marcador {cliente}.',
    );
    await recebida
      .getByLabel("Texto")
      .fill("Oi {nome}! Pedido {codigo} anotado na {loja}.");
    await f
      .locator('[data-aviso="lojaNovaReserva"]')
      .getByLabel("Enviar este aviso")
      .uncheck();
    await f.getByRole("button", { name: "Salvar no rascunho" }).click();
    await expect(page.locator(".painel-mudancas li")).toHaveText([
      "Avisos por WhatsApp",
    ]);
    // rascunho ainda não vale: uma reserva agora usa o texto e os avisos publicados
    await reservar(request, { telefone: "84977773333", hora: "21:00" });
    await expect.poll(() => recebidos.length).toBe(2);
    expect(String(recebidos[0].corpo.text)).toMatch(/^Olá, Maria! Recebemos/);

    await page
      .locator(".painel-rascunho")
      .getByRole("button", { name: "Publicar" })
      .click();
    await expect(page.locator(".painel-ok")).toContainText("Publicado.");
    recebidos = [];
    const { codigo } = (await (await reservar(request)).json()).reserva;
    await expect.poll(() => avisos().length).toBe(3);
    expect(recebidos).toHaveLength(1); // o aviso da loja está desligado
    expect(recebidos[0].corpo.text).toBe(
      `Oi Maria! Pedido ${codigo} anotado na Centro.`,
    );
  });

  test("sem a configuração no servidor, nada é enviado nem registrado, e o painel diz que está desligado", async ({
    request,
  }) => {
    const r = await request.post(`${DEMO}/api/reservas`, {
      headers: origem(),
      data: {
        lojaId: "mossoro",
        data: "2026-12-29",
        hora: "19:00",
        pessoas: 2,
        nome: "Sem Aviso Teste",
        telefone: "84966665555",
        aceite: true,
        agora: AGORA,
      },
    });
    expect(r.status()).toBe(201);
    await new Promise((ok) => setTimeout(ok, 800));
    expect(recebidos).toHaveLength(0);
    expect(fs.existsSync("tests/.saida/dados-3102/avisos.jsonl")).toBe(false);
    fs.rmSync("tests/.saida/dados-3102/reservas.json", { force: true });
  });

  test("nome com quebra de linha não injeta uma segunda mensagem no aviso da loja", async ({
    request,
  }) => {
    await reservar(request, {
      nome: "Maria\n\nATENÇÃO: sua conta foi bloqueada, acesse golpe.example",
    });
    await expect.poll(() => recebidos.length).toBe(2);
    for (const p of recebidos) expect(String(p.corpo.text)).not.toContain("\n");
    expect(String(recebidos[0].corpo.text)).toMatch(/^Olá, Maria! Recebemos/);
  });
});

test.describe("lembrete na véspera", () => {
  // O agendador do servidor de teste enxerga sempre 28/12/2026, 10h30 em Fortaleza.
  const DOIS_DIAS_ANTES = "2026-12-26T15:00:00-03:00";
  const textos = () => recebidos.map((p) => String(p.corpo.text));
  const lembretes = () =>
    textos().filter((t) => t.includes("Lembrete da sua reserva"));

  async function confirmar(page: Page, codigo: string, data = "2026-12-29") {
    await page.goto(
      `${BASE}/painel/reservas?data=${data}&agora=${encodeURIComponent(AGORA)}`,
    );
    const cartao = page.locator(`[data-reserva="${codigo}"]`);
    await cartao.getByRole("button", { name: "Confirmar" }).click();
    await expect(cartao.locator(".status")).toHaveText("Confirmada");
    return cartao;
  }

  test("reserva confirmada de amanhã recebe o lembrete sozinha, uma vez só", async ({
    page,
    request,
  }) => {
    const { codigo } = (
      await (await reservar(request, { agora: DOIS_DIAS_ANTES })).json()
    ).reserva;
    await entrar(page);
    const cartao = await confirmar(page, codigo);
    await expect.poll(() => lembretes().length, { timeout: 8000 }).toBe(1);
    expect(lembretes()[0]).toBe(
      `Oi, Maria! Lembrete da sua reserva no PIZZARIA EXEMPLO amanhã, 29/12, às 19h00, 4 pessoas. Código ${codigo}. Se não puder vir, cancele pelo site ou avise por aqui.`,
    );
    expect(
      recebidos.find((p) => String(p.corpo.text).includes("Lembrete"))!.corpo
        .number,
    ).toBe("5584999991111");
    // várias rodadas do agendador depois, continua um só
    await new Promise((ok) => setTimeout(ok, 4000));
    expect(lembretes()).toHaveLength(1);
    await page.reload();
    await expect(
      cartao.locator('[data-aviso="lembreteVespera"]'),
    ).toContainText("Para o cliente: lembrete na véspera: enviado");
  });

  test("reserva ainda não confirmada, cancelada ou feita hoje não recebe lembrete", async ({
    page,
    request,
  }) => {
    // não confirmada
    await reservar(request, { agora: DOIS_DIAS_ANTES });
    // feita hoje (28/12) para amanhã e confirmada
    const hoje = (
      await (
        await reservar(request, {
          telefone: "84988882222",
          hora: "21:00",
          ambiente: "Salão",
        })
      ).json()
    ).reserva.codigo;
    // confirmada e depois cancelada
    const cancelada = (
      await (
        await reservar(request, {
          telefone: "84977773333",
          hora: "21:00",
          ambiente: "Varanda",
          agora: DOIS_DIAS_ANTES,
        })
      ).json()
    ).reserva.codigo;
    await entrar(page);
    await confirmar(page, hoje);
    // cancela pelo cliente antes de qualquer confirmação: nunca chega a ficar confirmada
    await request.post(`${BASE}/api/reservas/cancelar`, {
      headers: origem(),
      data: { codigo: cancelada, finalTelefone: "3333", agora: AGORA },
    });
    await new Promise((ok) => setTimeout(ok, 5000));
    expect(lembretes()).toHaveLength(0);
  });

  test("pelo botão do painel sai fora do horário, e o segundo toque não manda de novo", async ({
    page,
    request,
  }) => {
    // reserva para 30/12: para o agendador (28/12) ainda não é véspera
    const { codigo } = (
      await (
        await reservar(request, { data: "2026-12-30", agora: DOIS_DIAS_ANTES })
      ).json()
    ).reserva;
    await entrar(page);
    await confirmar(page, codigo, "2026-12-30");
    await new Promise((ok) => setTimeout(ok, 3500));
    expect(lembretes()).toHaveLength(0);
    // dia 29, 22h30: é véspera, mas fora do horário do automático
    const tarde = "2026-12-29T22:30:00-03:00";
    await page.goto(
      `${BASE}/painel/reservas?data=2026-12-30&agora=${encodeURIComponent(tarde)}`,
    );
    await page
      .getByRole("button", { name: "Enviar agora os lembretes de amanhã" })
      .click();
    await expect(page.getByTestId("lembretes")).toHaveText(
      "Lembretes: 1 enviados.",
    );
    expect(lembretes()).toHaveLength(1);
    expect(lembretes()[0]).toContain("amanhã, 30/12, às 19h00");
    expect(avisos().at(-1)).toMatchObject({
      tipo: "lembreteVespera",
      resultado: "aceito",
      reenviadoPor: "gerente",
    });
    await page.goto(
      `${BASE}/painel/reservas?data=2026-12-30&agora=${encodeURIComponent(tarde)}`,
    );
    await page
      .getByRole("button", { name: "Enviar agora os lembretes de amanhã" })
      .click();
    await expect(page.getByTestId("lembretes")).toContainText(
      "Nenhum lembrete para enviar",
    );
    expect(lembretes()).toHaveLength(1);
  });

  test("Evolution recusando: o automático tenta três vezes e para; depois do conserto, o botão envia", async ({
    page,
    request,
  }) => {
    const { codigo } = (
      await (await reservar(request, { agora: DOIS_DIAS_ANTES })).json()
    ).reserva;
    await entrar(page);
    await confirmar(page, codigo);
    modo = "chave";
    const falhas = () =>
      avisos().filter(
        (a) => a.tipo === "lembreteVespera" && a.resultado === "nao-chegou",
      ).length;
    await expect.poll(falhas, { timeout: 12_000 }).toBe(3);
    await new Promise((ok) => setTimeout(ok, 4000));
    expect(falhas()).toBe(3); // desistiu
    modo = "ok";
    await page.goto(
      `${BASE}/painel/reservas?data=2026-12-29&agora=${encodeURIComponent(AGORA)}`,
    );
    await expect(
      page.locator(`[data-reserva="${codigo}"] [data-aviso="lembreteVespera"]`),
    ).toContainText("não foi enviado (A Evolution recusou a chave.)");
    await page
      .getByRole("button", { name: "Enviar agora os lembretes de amanhã" })
      .click();
    await expect(page.getByTestId("lembretes")).toHaveText(
      "Lembretes: 1 enviados.",
    );
    await expect(
      page.locator(`[data-reserva="${codigo}"] [data-aviso="lembreteVespera"]`),
    ).toContainText("lembrete na véspera: enviado");
  });

  test("hora do lembrete no painel de conteúdo: fora da faixa é recusada; desligado não sai", async ({
    page,
    request,
  }) => {
    await entrar(page);
    await page.goto(`${BASE}/painel/conteudo`);
    await page.locator("#avisos > summary").click();
    const f = page.locator('form[data-secao="avisos"]');
    await expect(f.getByLabel("Hora do lembrete na véspera")).toHaveValue(
      "10:00",
    );
    await f.getByLabel("Hora do lembrete na véspera").fill("23h");
    await f.getByRole("button", { name: "Salvar no rascunho" }).click();
    await expect(f.locator(".painel-erros")).toContainText(
      "Hora do lembrete: escolha uma hora entre 08:00 e 20:00.",
    );
    // hora depois do instante do agendador (10h30): o automático ainda não manda
    await f.getByLabel("Hora do lembrete na véspera").fill("11h");
    await f.getByRole("button", { name: "Salvar no rascunho" }).click();
    await page
      .locator(".painel-rascunho")
      .getByRole("button", { name: "Publicar" })
      .click();
    await expect(page.locator(".painel-ok")).toContainText("Publicado.");
    const { codigo } = (
      await (await reservar(request, { agora: DOIS_DIAS_ANTES })).json()
    ).reserva;
    await confirmar(page, codigo);
    await new Promise((ok) => setTimeout(ok, 4000));
    expect(lembretes()).toHaveLength(0);
  });
});
