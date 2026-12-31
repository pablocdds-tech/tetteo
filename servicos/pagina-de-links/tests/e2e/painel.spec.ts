import fs from "node:fs";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { BASE, DEMO } from "./apoio";

const PASTA = "tests/.saida/dados-3101";
const AGORA = "2026-12-28T10:00:00-03:00";
const DIA = "2026-12-29";
const SENHA = "senha-de-teste-123";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const q = `data=${DIA}&agora=${encodeURIComponent(AGORA)}`;

let serie = 0;
const origem = () => ({
  "x-forwarded-for": `10.7.${Math.floor(Math.random() * 250)}.${++serie % 250}`,
});
const lerJson = (nome: string) =>
  fs.existsSync(`${PASTA}/${nome}.json`)
    ? (JSON.parse(fs.readFileSync(`${PASTA}/${nome}.json`, "utf8")) as Record<
        string,
        unknown
      >[])
    : [];
const lerLinhas = (nome: string) =>
  fs.existsSync(`${PASTA}/${nome}.jsonl`)
    ? fs
        .readFileSync(`${PASTA}/${nome}.jsonl`, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>)
    : [];

async function entrar(page: Page, usuario = "gerente", senha = SENHA) {
  await page.setExtraHTTPHeaders(origem());
  await page.goto(`${BASE}/painel/entrar`);
  await page.getByLabel("Usuário").fill(usuario);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  // espera o login terminar: ou saiu da tela de entrada, ou voltou com erro
  await page.waitForURL(
    (u) => !u.pathname.endsWith("/entrar") || u.search !== "",
  );
}

const reservar = async (request: APIRequestContext, extra: object = {}) =>
  (
    await (
      await request.post(`${BASE}/api/reservas`, {
        headers: origem(),
        data: {
          lojaId: "centro",
          data: DIA,
          hora: "19:00",
          pessoas: 4,
          ambiente: "Varanda",
          nome: "Maria da Silva Teste",
          telefone: "84999991111",
          observacoes: "Aniversário surpresa",
          aceite: true,
          agora: AGORA,
          ...extra,
        },
      })
    ).json()
  ).reserva as { codigo: string };

const horario = async (request: APIRequestContext, hora: string) => {
  const r = await request.get(
    `${BASE}/api/reservas/disponibilidade?loja=centro&data=${DIA}&pessoas=4&ambiente=Varanda&agora=${encodeURIComponent(AGORA)}`,
  );
  return (
    (await r.json()).horarios as {
      hora: string;
      disponivel: boolean;
      motivo?: string;
    }[]
  ).find((h) => h.hora === hora)!;
};

test.beforeEach(() => {
  fs.rmSync(`${PASTA}/reservas.json`, { force: true });
  fs.rmSync(`${PASTA}/bloqueios.json`, { force: true });
});

test.describe("acesso ao painel", () => {
  test("sem sessão, tudo leva ao login e o currículo responde 401", async ({
    page,
    request,
  }) => {
    for (const rota of ["", "/reservas", "/candidaturas", "/sugestoes"]) {
      await page.goto(`${BASE}/painel${rota}`);
      await expect(page).toHaveURL(/\/painel\/entrar$/);
    }
    await expect(page.locator(".painel-topo")).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    const r = await request.get(
      `${BASE}/painel/curriculo/00000000-0000-0000-0000-000000000000`,
    );
    expect(r.status()).toBe(401);
  });

  test("senha errada e usuário inexistente dão a mesma mensagem", async ({
    page,
  }) => {
    await entrar(page, "gerente", "senha-errada-000");
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Usuário ou senha incorretos.",
    );
    await entrar(page, "ninguem", SENHA);
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Usuário ou senha incorretos.",
    );
    await expect(page).toHaveURL(/\/painel\/entrar\?erro=dados$/);
  });

  test("login certo abre o painel com cookie protegido; sair encerra a sessão", async ({
    page,
    context,
  }) => {
    await entrar(page);
    await expect(page).toHaveURL(/\/painel\/reservas$/);
    await expect(page.locator(".painel-topo nav a")).toHaveText([
      "Reservas",
      "Candidaturas",
      "Sugestões",
      "Conteúdo",
    ]);
    const cookie = (await context.cookies()).find(
      (c) => c.name === "painel_sessao",
    )!;
    expect(cookie).toMatchObject({
      httpOnly: true,
      sameSite: "Strict",
      secure: true,
    });
    // já logado, a tela de login manda para dentro
    await page.goto(`${BASE}/painel/entrar`);
    await expect(page).toHaveURL(/\/painel\/reservas$/);
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/painel\/entrar$/);
    await page.goto(`${BASE}/painel/reservas`);
    await expect(page).toHaveURL(/\/painel\/entrar$/);
  });

  test("cookie adulterado ou assinado com outro segredo não vale", async ({
    page,
    context,
  }) => {
    await entrar(page);
    const cookie = (await context.cookies()).find(
      (c) => c.name === "painel_sessao",
    )!;
    const [corpo, assinatura] = cookie.value.split(".");
    const forjado = Buffer.from(
      JSON.stringify({
        usuario: "gerente",
        papeis: ["reservas", "candidaturas", "sugestoes"],
        expira: Date.now() + 9e9,
      }),
    ).toString("base64url");
    for (const valor of [
      `${forjado}.${assinatura}`,
      `${corpo}.${"A".repeat(assinatura.length)}`,
      corpo,
      "lixo",
    ]) {
      await context.clearCookies();
      await context.addCookies([{ ...cookie, value: valor }]);
      await page.goto(`${BASE}/painel/reservas`);
      await expect(page).toHaveURL(/\/painel\/entrar$/);
    }
  });

  test("papel limitado: a recepção só vê reservas e não baixa currículo", async ({
    page,
  }) => {
    await entrar(page, "recepcao");
    await expect(page.locator(".painel-topo nav a")).toHaveText(["Reservas"]);
    for (const rota of ["candidaturas", "sugestoes", "conteudo"]) {
      await page.goto(`${BASE}/painel/${rota}`);
      await expect(page).toHaveURL(/\/painel\/reservas$/);
    }
    const r = await page.request.get(
      `${BASE}/painel/curriculo/00000000-0000-0000-0000-000000000000`,
    );
    expect(r.status()).toBe(403);
  });

  test("freio de tentativas: depois de 5 erros para o mesmo usuário, bloqueia", async ({
    page,
  }) => {
    const usuario = `teste-${Date.now()}-${test.info().project.name}`.slice(
      0,
      40,
    );
    for (let i = 0; i < 5; i++) {
      await entrar(page, usuario, "errada-errada");
      await expect(page.locator(".aviso-erro")).toHaveText(
        "Usuário ou senha incorretos.",
      );
    }
    await entrar(page, usuario, "errada-errada");
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Muitas tentativas. Espere alguns minutos e tente de novo.",
    );
  });

  test("sem configuração, o painel fica desligado", async ({ page }) => {
    await page.goto(`${DEMO}/painel`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Painel desligado",
    );
    await page.goto(`${DEMO}/painel/entrar`);
    await expect(page.getByLabel("Senha")).toHaveCount(0);
    await page.goto(`${DEMO}/painel/candidaturas`);
    await expect(page.locator("[data-candidatura]")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Painel desligado",
    );
  });
});

test.describe("reservas no painel", () => {
  test("confirmar, marcar falta e corrigir: cada passo muda o registro e o que o cliente vê", async ({
    page,
    request,
  }) => {
    const { codigo } = await reservar(request);
    await entrar(page);
    await page.goto(`${BASE}/painel/reservas?${q}`);
    await expect(page.getByTestId("resumo-do-dia")).toHaveText(
      "terça, 29/12/2026 · 1 reserva ativa · 4 pessoas",
    );
    const cartao = page.locator(`[data-reserva="${codigo}"]`);
    await expect(cartao).toContainText("Maria da Silva Teste");
    await expect(cartao).toContainText(
      "4 pessoas · Centro · Varanda · mesa V1",
    );
    await expect(cartao).toContainText("(84) 99999-1111");
    await expect(cartao).toContainText("Aniversário surpresa");
    await expect(cartao.locator(".status")).toHaveText(
      "Recebida, aguardando confirmação",
    );
    await expect(cartao.locator(".painel-acoes button")).toHaveText([
      "Confirmar",
      "Cancelar",
    ]);
    // a ação principal e a secundária têm estilos diferentes
    await expect(cartao.getByRole("button", { name: "Cancelar" })).toHaveClass(
      "botao secundario",
    );
    await expect(cartao.getByRole("button", { name: "Confirmar" })).toHaveClass(
      "botao",
    );
    const zap = await cartao
      .getByRole("link", { name: "Avisar no WhatsApp" })
      .getAttribute("href");
    expect(zap).toContain("wa.me/5584999991111");
    expect(decodeURIComponent(zap!)).toContain(
      `Sua reserva ${codigo} para 29/12 às 19h00, 4 pessoas, está confirmada.`,
    );

    await cartao.getByRole("button", { name: "Confirmar" }).click();
    await expect(page).toHaveURL(/\/painel\/reservas\?data=2026-12-29$/);
    await expect(cartao.locator(".status")).toHaveText("Confirmada");
    const consulta = await request.post(`${BASE}/api/reservas/consulta`, {
      headers: origem(),
      data: { codigo, finalTelefone: "1111", agora: AGORA },
    });
    expect((await consulta.json()).reserva.status).toBe("confirmada");
    await expect(cartao.locator(".painel-acoes button")).toHaveText([
      "Compareceu",
      "Não veio",
      "Cancelar",
    ]);

    // falta libera a mesa para outra pessoa
    expect((await horario(request, "19:00")).disponivel).toBe(false);
    await cartao.getByRole("button", { name: "Não veio" }).click();
    await expect(cartao.locator(".status")).toHaveText("Não compareceu");
    expect((await horario(request, "19:00")).disponivel).toBe(true);
    await expect(page.getByTestId("resumo-do-dia")).toContainText(
      "0 reservas ativas · 0 pessoas",
    );

    // toque errado: corrige para compareceu
    await cartao.getByRole("button", { name: "Compareceu" }).click();
    await expect(cartao.locator(".status")).toHaveText("Concluída");
    const [r] = lerJson("reservas");
    expect(r.status).toBe("compareceu");
    expect((r.historico as { evento: string }[]).map((h) => h.evento)).toEqual([
      "solicitada pelo site",
      "confirmada por gerente",
      "nao_compareceu por gerente",
      "compareceu por gerente",
    ]);
    await cartao.locator("summary").click();
    await expect(cartao.locator(".painel-historico li")).toHaveCount(4);
  });

  test("cancelada pela loja não tem mais ações e libera o horário", async ({
    page,
    request,
  }) => {
    const { codigo } = await reservar(request);
    await entrar(page, "recepcao");
    await page.goto(`${BASE}/painel/reservas?${q}`);
    const cartao = page.locator(`[data-reserva="${codigo}"]`);
    await cartao.getByRole("button", { name: "Cancelar" }).click();
    await expect(cartao.locator(".status")).toHaveText("Cancelada");
    await expect(cartao.locator(".painel-acoes button")).toHaveCount(0);
    await expect(
      cartao.getByRole("link", { name: "Avisar no WhatsApp" }),
    ).toHaveCount(0);
    expect((await horario(request, "19:00")).disponivel).toBe(true);
    expect(lerLinhas("auditoria").at(-1)).toMatchObject({
      usuario: "recepcao",
      acao: "reserva.status",
      alvo: codigo,
      detalhe: "solicitada → cancelada",
    });
  });

  test("filtro por dia e por unidade; dia sem reserva avisa", async ({
    page,
    request,
  }) => {
    await reservar(request);
    await reservar(request, {
      lojaId: "casa",
      ambiente: undefined,
      telefone: "84988882222",
      nome: "Carlos Outro Teste",
    });
    await entrar(page);
    await page.goto(`${BASE}/painel/reservas?${q}`);
    await expect(page.locator("[data-reserva]")).toHaveCount(2);
    await page.getByLabel("Unidade").first().selectOption("casa");
    await page.getByRole("button", { name: "Ver" }).click();
    await expect(page.locator("[data-reserva]")).toHaveCount(1);
    await expect(page.locator("[data-reserva]")).toContainText(
      "Carlos Outro Teste",
    );
    await page.getByRole("link", { name: "Dia seguinte" }).click();
    await expect(page).toHaveURL(/data=2026-12-30&loja=casa$/);
    await expect(page.locator("main")).toContainText(
      "Nenhuma reserva neste dia.",
    );
  });

  test("bloquear e liberar horário muda na hora o que o site oferece", async ({
    page,
    request,
  }) => {
    await entrar(page);
    await page.goto(`${BASE}/painel/reservas?${q}`);
    const form = page.locator(".painel-bloqueio");
    // início sem fim é recusado
    await form.getByLabel("Início").fill("19:00");
    await form.getByRole("button", { name: "Bloquear" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Informe o início e o fim, ou deixe os dois vazios para bloquear o dia inteiro.",
    );
    expect(lerJson("bloqueios")).toHaveLength(0);
    // de volta ao relógio do teste: fora dele o dia 29 já passou e o campo de data o recusa
    await page.goto(`${BASE}/painel/reservas?${q}`);

    await form.getByLabel("Início").fill("19:00");
    await form.getByLabel("Fim").fill("20:00");
    await form.getByLabel("Motivo (só para a equipe)").fill("Evento fechado");
    await form.getByRole("button", { name: "Bloquear" }).click();
    await expect(page).toHaveURL(/\/painel\/reservas\?data=2026-12-29$/);
    // a lista mostra os bloqueios de hoje em diante; volta ao relógio do teste
    await page.goto(`${BASE}/painel/reservas?${q}`);
    const item = page.locator("[data-bloqueio]");
    await expect(item).toContainText("29/12/2026 · 19h00 às 20h00");
    await expect(item).toContainText("Centro · Evento fechado · por gerente");
    expect(await horario(request, "19:00")).toMatchObject({
      disponivel: false,
      motivo: "bloqueado",
    });
    expect((await horario(request, "18:00")).motivo).toBe("bloqueado"); // ocuparia até 19h30
    expect((await horario(request, "20:00")).disponivel).toBe(true);
    // o motivo é da equipe: não aparece na resposta pública
    const publico = await request.get(
      `${BASE}/api/reservas/disponibilidade?loja=centro&data=${DIA}&pessoas=4&agora=${encodeURIComponent(AGORA)}`,
    );
    expect(await publico.text()).not.toContain("Evento fechado");
    // e o site recusa quem tentar reservar no horário bloqueado
    const tentativa = await request.post(`${BASE}/api/reservas`, {
      headers: origem(),
      data: {
        lojaId: "centro",
        data: DIA,
        hora: "19:00",
        pessoas: 2,
        nome: "Tentativa Teste",
        telefone: "84977770000",
        aceite: true,
        agora: AGORA,
      },
    });
    expect(tentativa.status()).toBe(409);

    await item.getByRole("button", { name: "Liberar" }).click();
    await expect(page).toHaveURL(/\/painel\/reservas\?data=2026-12-29$/);
    await page.goto(`${BASE}/painel/reservas?${q}`);
    await expect(page.locator("[data-bloqueio]")).toHaveCount(0);
    expect((await horario(request, "19:00")).disponivel).toBe(true);
  });
});

test.describe("candidaturas e sugestões no painel", () => {
  const candidatar = (request: APIRequestContext, nome: string) =>
    request.post(`${BASE}/api/candidaturas`, {
      headers: origem(),
      multipart: {
        nome,
        telefone: "84988887777",
        cargos: "Pizzaiolo",
        turnos: "Noite",
        experiencia: "Forno a lenha",
        consentimento: "sim",
        curriculo: {
          name: "cv.pdf",
          mimeType: "application/pdf",
          buffer: PDF,
        },
      },
    });

  test("ler, mudar a situação, baixar o currículo e excluir de vez", async ({
    page,
    request,
  }) => {
    const nome = `Joana Painel ${test.info().project.name} ${Date.now()}`;
    expect((await candidatar(request, nome)).status()).toBe(201);
    const registro = lerLinhas("candidaturas").find((c) => c.nome === nome)!;
    const id = registro.id as string;
    await entrar(page);
    await page.goto(`${BASE}/painel/candidaturas`);
    const cartao = page.locator(`[data-candidatura="${id}"]`);
    await expect(cartao).toContainText(nome);
    await expect(cartao).toContainText("Pizzaiolo · Noite");
    await expect(cartao).toContainText("Experiência: Forno a lenha");
    await expect(cartao).toContainText("Autorizou o uso dos dados em");
    await expect(cartao.locator(".status")).toHaveText("Nova");

    await cartao.locator("select").selectOption("entrevista");
    await cartao.getByRole("button", { name: "Salvar" }).click();
    await expect(cartao.locator(".status")).toHaveText("Entrevista");
    await page.getByRole("link", { name: /^Entrevista \(/ }).click();
    await expect(page).toHaveURL(/status=entrevista$/);
    await expect(cartao).toBeVisible();
    await page.getByRole("link", { name: /^Recusada \(/ }).click();
    await expect(cartao).toHaveCount(0);
    await page.goto(`${BASE}/painel/candidaturas`);

    const baixado = await page.request.get(`${BASE}/painel/curriculo/${id}`);
    expect(baixado.status()).toBe(200);
    expect(baixado.headers()["content-type"]).toBe("application/pdf");
    expect(baixado.headers()["content-disposition"]).toMatch(
      /^attachment; filename="curriculo-Joana-Painel-[\w-]+\.pdf"$/,
    );
    expect(baixado.headers()["cache-control"]).toContain("no-store");
    expect((await baixado.body()).equals(PDF)).toBe(true);
    // sem sessão, o mesmo endereço não entrega nada
    expect((await request.get(`${BASE}/painel/curriculo/${id}`)).status()).toBe(
      401,
    );

    // excluir exige marcar a caixa
    await cartao.locator("summary").click();
    await cartao.getByRole("button", { name: "Excluir" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Marque a caixa para confirmar a exclusão.",
    );
    expect(lerLinhas("candidaturas").some((c) => c.id === id)).toBe(true);
    await cartao.locator("summary").click();
    await cartao.getByRole("checkbox").check();
    await cartao.getByRole("button", { name: "Excluir" }).click();
    await expect(cartao).toHaveCount(0);
    expect(lerLinhas("candidaturas").some((c) => c.id === id)).toBe(false);
    expect(fs.existsSync(`${PASTA}/curriculos/${id}.pdf`)).toBe(false);
    expect(
      (await page.request.get(`${BASE}/painel/curriculo/${id}`)).status(),
    ).toBe(404);

    const trilha = lerLinhas("auditoria").filter((a) => a.alvo === id);
    expect(trilha.map((a) => a.acao)).toEqual([
      "candidatura.status",
      "candidatura.curriculo",
      "candidatura.excluir",
    ]);
    expect(trilha.every((a) => a.usuario === "gerente")).toBe(true);
    expect(
      lerLinhas("auditoria").some(
        (a) => a.acao === "acesso" && a.alvo === "candidaturas",
      ),
    ).toBe(true);
  });

  test("candidatura recebida enquanto a loja edita outra não se perde", async ({
    page,
    request,
  }) => {
    const base = `Simultanea ${test.info().project.name} ${Date.now()}`;
    await candidatar(request, `${base} A`);
    const id = lerLinhas("candidaturas").find((c) => c.nome === `${base} A`)!
      .id as string;
    await entrar(page);
    await page.goto(`${BASE}/painel/candidaturas`);
    const cartao = page.locator(`[data-candidatura="${id}"]`);
    await cartao.locator("select").selectOption("em_analise");
    await Promise.all([
      cartao.getByRole("button", { name: "Salvar" }).click(),
      candidatar(request, `${base} B`),
      candidatar(request, `${base} C`),
    ]);
    await expect(cartao.locator(".status")).toHaveText("Em análise");
    const nomes = lerLinhas("candidaturas").map((c) => c.nome);
    for (const s of ["A", "B", "C"]) expect(nomes).toContain(`${base} ${s}`);
  });

  test("sugestões: ler, anotar e marcar como lida", async ({
    page,
    request,
  }) => {
    const texto = `Sugestão para o painel ${test.info().project.name} ${Date.now()}`;
    await request.post(`${BASE}/api/sugestoes`, {
      headers: origem(),
      data: { nome: "Cliente do Painel", texto },
    });
    const id = lerLinhas("sugestoes").find((s) => s.texto === texto)!
      .id as string;
    await entrar(page);
    await page.goto(`${BASE}/painel/sugestoes`);
    const cartao = page.locator(`[data-sugestao="${id}"]`);
    await expect(cartao).toContainText(texto);
    await expect(cartao.locator(".status")).toHaveText("Nova");
    await cartao.getByLabel("Anotação da equipe").fill("Levar para a reunião");
    await cartao.getByRole("button", { name: "Salvar" }).click();
    await expect(cartao.locator(".status")).toHaveText("Lida");
    await expect(cartao.getByLabel("Anotação da equipe")).toHaveValue(
      "Levar para a reunião",
    );
    expect(lerLinhas("sugestoes").find((s) => s.id === id)).toMatchObject({
      status: "lida",
      resposta: "Levar para a reunião",
    });
  });

  test("conteúdo enviado pelo público aparece como texto, nunca como código", async ({
    page,
    request,
  }) => {
    const texto = `<img src=x onerror="window.__xss=1"> ${Date.now()}`;
    await request.post(`${BASE}/api/sugestoes`, {
      headers: origem(),
      data: { nome: "<b>Negrito</b>", texto },
    });
    await entrar(page);
    await page.goto(`${BASE}/painel/sugestoes`);
    await expect(page.locator("main")).toContainText(texto);
    expect(await page.evaluate(() => "__xss" in window)).toBe(false);
    await expect(page.locator(".painel-lista img")).toHaveCount(0);
  });
});
