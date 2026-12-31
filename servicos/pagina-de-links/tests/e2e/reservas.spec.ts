import fs from "node:fs";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { BASE } from "./apoio";

/** Segunda, 28/12/2026, 10h em Fortaleza. 31/12 e 01/01 são dias fechados no fixture. */
const AGORA = "2026-12-28T10:00:00-03:00";
const DIA = "2026-12-29";
const ARQ = "tests/.saida/dados-3101/reservas.json";
const ler = () =>
  fs.existsSync(ARQ)
    ? (JSON.parse(fs.readFileSync(ARQ, "utf8")) as Record<string, unknown>[])
    : [];
let serie = 0;
/** Cada teste vem de um endereço diferente, para o freio por origem não misturar os casos. */
const origem = () => ({
  "x-forwarded-for": `10.0.${Math.floor(Math.random() * 250)}.${++serie % 250}`,
});

const corpo = (extra: object = {}) => ({
  lojaId: "centro",
  data: DIA,
  hora: "19:00",
  pessoas: 2,
  nome: "Maria da Silva Teste",
  telefone: "(84) 99999-1111",
  aceite: true,
  agora: AGORA,
  ...extra,
});
const criar = (request: APIRequestContext, extra: object = {}) =>
  request.post(`${BASE}/api/reservas`, {
    data: corpo(extra),
    headers: origem(),
  });
const horarios = async (request: APIRequestContext, q: string) =>
  (
    await (
      await request.get(
        `${BASE}/api/reservas/disponibilidade?${q}&agora=${encodeURIComponent(AGORA)}`,
      )
    ).json()
  ).horarios as { hora: string; disponivel: boolean; motivo?: string }[];

async function abrir(page: Page) {
  await page.setExtraHTTPHeaders(origem());
  await page.clock.install({ time: new Date(AGORA) });
  await page.goto(`${BASE}/reservas?agora=${encodeURIComponent(AGORA)}`);
}
async function ateHorario(
  page: Page,
  unidade = "Centro",
  mais = 0,
  dia = "ter, 29/12",
) {
  await abrir(page);
  await page.getByRole("button", { name: new RegExp(`^${unidade}`) }).click();
  for (let i = 0; i < mais; i++)
    await page.getByRole("button", { name: "Uma pessoa a mais" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: dia, exact: true }).click();
  await expect(
    page
      .getByRole("group", { name: "Horários" })
      .or(page.locator(".fluxo .apoio-texto")),
  ).toBeVisible();
}

test.beforeEach(() => fs.rmSync(ARQ, { force: true }));

test.describe("reserva pelo site", () => {
  test("fluxo completo: unidade, pessoas, dia, horário, dados, combinados e código", async ({
    page,
  }) => {
    await abrir(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Reserve sua mesa",
    );
    // só as unidades que aceitam reserva
    await expect(page.locator(".opcoes.largas .opcao")).toHaveText([
      /^Centro/,
      /^Casa Grande/,
    ]);
    await page.getByRole("button", { name: /^Centro/ }).click();
    await expect(page.locator("output")).toHaveText("2");
    await page.getByRole("button", { name: "Uma pessoa a mais" }).click();
    await page.getByRole("button", { name: "Uma pessoa a mais" }).click();
    await expect(page.locator("output")).toHaveText("4");
    await page.getByRole("button", { name: "Continuar" }).click();
    // dia fechado não é clicável
    await expect(
      page.getByRole("button", { name: "qui, 31/12 (sem reservas)" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "sex, 01/01 (sem reservas)" }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "ter, 29/12", exact: true }).click();
    await expect(
      page
        .getByRole("group", { name: "Onde preferem ficar" })
        .locator(".opcao"),
    ).toHaveText(["Tanto faz", "Salão", "Varanda"]);
    const grupo = page.getByRole("group", { name: "Horários" });
    await expect(grupo.locator(".opcao")).toHaveText([
      "17h00",
      "17h30",
      "18h00",
      "18h30",
      "19h00",
      "19h30",
      "20h00",
      "20h30",
      "21h00",
      "21h30",
      "22h00",
      "22h30",
    ]);
    await expect(
      page.getByRole("button", { name: "Continuar" }),
    ).toBeDisabled();
    await grupo.getByRole("button", { name: "19h00" }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    // dados: validação na tela
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Escreva o seu nome completo.",
    );
    await page.getByLabel("Nome completo").fill("Maria da Silva Teste");
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Confira o WhatsApp, com DDD.",
    );
    await page.getByLabel("WhatsApp").pressSequentially("84999991111");
    await expect(page.getByLabel("WhatsApp")).toHaveValue("(84) 99999-1111");
    await page
      .getByLabel("Qual a ocasião? (opcional)")
      .selectOption("Aniversário");
    await page.getByRole("button", { name: "Continuar" }).click();
    // combinados: resumo e aceite obrigatório
    await expect(page.locator(".resumo dd")).toHaveText([
      "Centro",
      "ter, 29/12",
      "19h00",
      "4",
    ]);
    await expect(page.locator(".combinados li")).toHaveText([
      /15 minutos/,
      /até 1h30/,
      /mudar de tamanho/,
    ]);
    await page.getByRole("button", { name: "Reservar" }).click();
    await expect(page.locator(".aviso-erro")).toHaveText(
      "É preciso aceitar os combinados.",
    );
    expect(ler()).toHaveLength(0);
    await page.getByLabel("Li e concordo com os combinados acima.").check();
    await page.getByRole("button", { name: "Reservar" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Recebemos, Maria!",
    );
    const codigo = (await page.getByTestId("codigo").textContent())!;
    expect(codigo).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    await expect(page.getByTestId("status")).toHaveText(
      "Situação: Recebida, aguardando confirmação",
    );
    const zap = await page
      .getByRole("link", { name: "Confirmar pelo WhatsApp" })
      .getAttribute("href");
    expect(decodeURIComponent(zap!)).toContain(
      `reserva ${codigo} para 29/12 às 19h00, 4 pessoas`,
    );
    expect(zap).toContain("wa.me/5584900000001");
    const [r] = ler();
    expect(r).toMatchObject({
      codigo,
      lojaId: "centro",
      data: DIA,
      hora: "19:00",
      pessoas: 4,
      mesas: ["S2"],
      nome: "Maria da Silva Teste",
      telefone: "84999991111",
      motivo: "Aniversário",
      status: "solicitada",
    });
    expect((r.historico as unknown[]).length).toBe(1);
  });

  test("horário lotado aparece riscado e não pode ser escolhido; o outro ambiente segue livre", async ({
    page,
    request,
  }) => {
    expect(
      (await criar(request, { pessoas: 4, ambiente: "Varanda" })).status(),
    ).toBe(201);
    await ateHorario(page, "Centro", 2);
    await page.getByRole("button", { name: "Varanda" }).click();
    await expect(
      page.getByRole("button", { name: "19h00 lotado" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "20h30 lotado" }),
    ).toBeDisabled(); // 19h + 1h30 + 15 min de folga
    await expect(
      page.getByRole("button", { name: "21h00", exact: true }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Salão" }).click();
    await expect(
      page.getByRole("button", { name: "19h00", exact: true }),
    ).toBeEnabled();
  });

  test("grupo maior que a mesa junta mesas vizinhas; sem mesas que bastem, lota", async ({
    request,
  }) => {
    const r = await criar(request, { pessoas: 7, telefone: "84988880001" });
    expect(r.status()).toBe(201);
    expect(ler()[0].mesas).toEqual(["S2", "S3"]);
    const h = await horarios(request, `loja=centro&data=${DIA}&pessoas=6`);
    expect(h.find((x) => x.hora === "19:00")).toMatchObject({
      disponivel: false,
      motivo: "lotado",
    });
    expect(h.find((x) => x.hora === "21:00")!.disponivel).toBe(true);
  });

  test("a última mesa não é reservada duas vezes, mesmo com pedidos ao mesmo tempo", async ({
    request,
  }) => {
    // Casa Grande tem duas mesas de 6: de cinco pedidos simultâneos, só dois entram.
    const respostas = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        criar(request, {
          lojaId: "casa",
          pessoas: 6,
          telefone: `8498888000${n}`,
        }),
      ),
    );
    expect(respostas.map((r) => r.status()).sort()).toEqual([
      201, 201, 409, 409, 409,
    ]);
    const gravadas = ler();
    expect(gravadas).toHaveLength(2);
    expect(new Set(gravadas.flatMap((r) => r.mesas as string[])).size).toBe(2);
  });

  test("grupo acima do limite é encaminhado para a loja, sem seguir no site", async ({
    page,
  }) => {
    await abrir(page);
    await page.getByRole("button", { name: /^Centro/ }).click();
    for (let i = 0; i < 7; i++)
      await page.getByRole("button", { name: "Uma pessoa a mais" }).click();
    await expect(page.locator("output")).toHaveText("9");
    await expect(page.locator("p[role=status]")).toContainText(
      "Para grupos acima de 8 pessoas",
    );
    await expect(page.getByRole("button", { name: "Continuar" })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("link", { name: "Combinar pelo WhatsApp" }),
    ).toHaveAttribute("href", /wa\.me\/5584900000001\?text=/);
    await expect(
      page.getByRole("button", { name: "Uma pessoa a mais" }),
    ).toBeDisabled();
  });

  test("dia bloqueado pela loja: nenhum horário e aviso para escolher outro dia", async ({
    page,
  }) => {
    await ateHorario(page, "Casa Grande", 0, "qua, 30/12");
    await expect(page.locator(".fluxo .apoio-texto")).toContainText(
      "Não há horário livre nesse dia para 2 pessoas",
    );
    await expect(
      page.getByRole("button", { name: "Continuar" }),
    ).toBeDisabled();
  });

  test("horário que lota enquanto a pessoa preenche: volta para a escolha com aviso", async ({
    page,
    request,
  }) => {
    await ateHorario(page, "Casa Grande", 3); // 5 pessoas
    await page.getByRole("button", { name: "19h00", exact: true }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByLabel("Nome completo").fill("Carlos Teste");
    await page.getByLabel("WhatsApp").fill("84977776666");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByLabel("Li e concordo com os combinados acima.").check();
    // enquanto isso, outras duas pessoas pegam as duas mesas
    for (const n of [1, 2])
      expect(
        (
          await criar(request, {
            lojaId: "casa",
            pessoas: 6,
            telefone: `8496666000${n}`,
          })
        ).status(),
      ).toBe(201);
    await page.getByRole("button", { name: "Reservar" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Que horas vocês chegam?",
    );
    await expect(page.locator(".aviso-erro")).toHaveText(
      "Esse horário acabou de lotar. Escolha outro.",
    );
    await expect(
      page.getByRole("button", { name: "19h00 lotado" }),
    ).toBeDisabled();
    expect(ler()).toHaveLength(2);
  });

  test("acompanhar pelo código e cancelar libera a mesa", async ({
    page,
    request,
  }) => {
    const criada = await (
      await criar(request, {
        pessoas: 4,
        ambiente: "Varanda",
        telefone: "84955554444",
      })
    ).json();
    const codigo = criada.reserva.codigo as string;
    await abrir(page);
    await page
      .getByRole("button", { name: "Acompanhar minha reserva" })
      .click();
    await expect(page.getByRole("button", { name: "Buscar" })).toBeDisabled();
    await page.getByLabel("Código da reserva").fill(codigo.toLowerCase());
    await page.getByLabel("4 últimos números do WhatsApp").fill("0000");
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(page.locator(".aviso-erro")).toContainText(
      "Não encontramos essa reserva",
    );
    await page.getByLabel("4 últimos números do WhatsApp").fill("4444");
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(page.getByTestId("codigo")).toHaveText(codigo);
    await expect(page.locator(".resumo dd")).toHaveText([
      "Centro",
      "ter, 29/12",
      "19h00",
      "4",
      "Varanda",
    ]);
    await page.getByRole("button", { name: "Cancelar reserva" }).click();
    await page.getByRole("button", { name: "Manter a reserva" }).click();
    expect(ler()[0].status).toBe("solicitada");
    await page.getByRole("button", { name: "Cancelar reserva" }).click();
    await page.getByRole("button", { name: "Sim, cancelar" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Reserva cancelada",
    );
    await expect(
      page.getByRole("button", { name: "Cancelar reserva" }),
    ).toHaveCount(0);
    const [r] = ler();
    expect(r.status).toBe("cancelada");
    expect((r.historico as { evento: string }[]).map((h) => h.evento)).toEqual([
      "solicitada pelo site",
      "cancelada pelo cliente",
    ]);
    const h = await horarios(
      request,
      `loja=centro&data=${DIA}&pessoas=4&ambiente=Varanda`,
    );
    expect(h.find((x) => x.hora === "19:00")!.disponivel).toBe(true);
  });

  test("teclado: o foco vai para o título de cada etapa", async ({ page }) => {
    await abrir(page);
    await page.getByRole("button", { name: /^Centro/ }).click();
    await expect(page.locator("#passo-titulo")).toBeFocused();
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.locator("#passo-titulo")).toHaveText("Qual dia?");
    await expect(page.locator("#passo-titulo")).toBeFocused();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
});

test.describe("regras no servidor", () => {
  test("recusa o que a tela não deixaria passar", async ({ request }) => {
    const status = async (extra: object) =>
      (await criar(request, extra)).status();
    expect(await status({ nome: "Ma" })).toBe(422);
    expect(await status({ telefone: "123" })).toBe(422);
    expect(await status({ pessoas: 9 })).toBe(422);
    expect(await status({ pessoas: "muitas" })).toBe(422);
    expect(await status({ aceite: "sim" })).toBe(422);
    expect(await status({ lojaId: "vila" })).toBe(422); // unidade sem reservas
    expect(await status({ lojaId: "nao-existe" })).toBe(422);
    expect(await status({ data: "2026-12-31" })).toBe(409); // dia fechado: horário inexistente
    expect(await status({ data: "2026-12-27" })).toBe(409); // já passou
    expect(await status({ hora: "03:00" })).toBe(409);
    expect(await status({ ambiente: "Terraço" })).toBe(422);
    expect(await status({ site: "http://spam" })).toBe(400);
    expect(
      (
        await request.post(`${BASE}/api/reservas`, {
          data: [1, 2],
          headers: origem(),
        })
      ).status(),
    ).toBe(400);
    expect(ler()).toHaveLength(0);
  });

  test("antecedência mínima no mesmo dia e antecedência máxima", async ({
    request,
  }) => {
    const q = (data: string, agora: string) =>
      request
        .get(
          `${BASE}/api/reservas/disponibilidade?loja=centro&data=${data}&pessoas=2&agora=${encodeURIComponent(agora)}`,
        )
        .then((r) => r.json());
    const hoje = (await q("2026-12-28", "2026-12-28T18:40:00-03:00"))
      .horarios as { hora: string; disponivel: boolean; motivo?: string }[];
    expect(hoje.find((h) => h.hora === "18:30")!.motivo).toBe("passou");
    expect(hoje.find((h) => h.hora === "19:30")!.motivo).toBe("antecedencia");
    expect(hoje.find((h) => h.hora === "20:00")!.disponivel).toBe(true);
    const longe = (await q("2027-01-08", AGORA)).horarios as {
      disponivel: boolean;
    }[];
    expect(longe.some((h) => h.disponivel)).toBe(false);
  });

  test("o mesmo WhatsApp não segura dois horários no mesmo dia", async ({
    request,
  }) => {
    expect((await criar(request)).status()).toBe(201);
    const r = await criar(request, { hora: "21:30" });
    expect(r.status()).toBe(422);
    expect((await r.json()).mensagem).toContain(
      "Já existe uma reserva com este WhatsApp",
    );
  });

  test("consulta não vaza telefone, sobrenome nem observações; só o código não basta", async ({
    request,
  }) => {
    const { reserva } = await (
      await criar(request, { observacoes: "festa surpresa" })
    ).json();
    const semTelefone = await request.post(`${BASE}/api/reservas/consulta`, {
      data: { codigo: reserva.codigo },
      headers: origem(),
    });
    expect(semTelefone.status()).toBe(404);
    const ok = await request.post(`${BASE}/api/reservas/consulta`, {
      data: { codigo: reserva.codigo, finalTelefone: "1111", agora: AGORA },
      headers: origem(),
    });
    const texto = await ok.text();
    expect(ok.status()).toBe(200);
    expect(texto).not.toContain("99999");
    expect(texto).not.toContain("Silva");
    expect(texto).not.toContain("surpresa");
    expect(JSON.parse(texto)).toMatchObject({
      podeCancelar: true,
      reserva: { primeiroNome: "Maria", status: "solicitada" },
    });
    // não existe rota para listar reservas
    expect((await request.get(`${BASE}/api/reservas`)).status()).toBe(405);
  });

  test("depois do horário, o cliente não cancela mais pelo site", async ({
    request,
  }) => {
    const { reserva } = await (await criar(request)).json();
    const r = await request.post(`${BASE}/api/reservas/cancelar`, {
      data: {
        codigo: reserva.codigo,
        finalTelefone: "1111",
        agora: "2026-12-29T19:30:00-03:00",
      },
      headers: origem(),
    });
    expect(r.status()).toBe(409);
    expect(ler()[0].status).toBe("solicitada");
  });

  test("freio contra tentativas em série do mesmo endereço", async ({
    request,
  }) => {
    const h = {
      "x-forwarded-for": `172.16.${Math.floor(Math.random() * 250)}.9`,
    };
    const codigos = [];
    for (let i = 0; i < 7; i++)
      codigos.push(
        (
          await request.post(`${BASE}/api/reservas`, {
            data: corpo({ nome: "x" }),
            headers: h,
          })
        ).status(),
      );
    expect(codigos.slice(0, 5)).toEqual([422, 422, 422, 422, 422]);
    expect(codigos.slice(5)).toEqual([429, 429]);
  });
});
