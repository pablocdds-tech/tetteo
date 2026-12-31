import { scryptSync } from "node:crypto";
import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Usa um Chromium já instalado na máquina, quando existir; senão o do Playwright.
const local =
  process.env.CHROME_PATH ||
  (existsSync("/opt/pw-browsers/chromium")
    ? "/opt/pw-browsers/chromium"
    : undefined);
const launchOptions = {
  executablePath: local,
  args: process.getuid?.() === 0 ? ["--no-sandbox"] : [],
};
// Usuários do painel só para os testes: senha conhecida, hash gerado aqui.
const usuarioDeTeste = (usuario: string, papeis: string[]) => {
  const sal = Buffer.alloc(16, usuario);
  return {
    usuario,
    papeis,
    hash: `scrypt$${sal.toString("hex")}$${scryptSync("senha-de-teste-123", sal, 64).toString("hex")}`,
  };
};
const PAINEL = {
  PAINEL_SEGREDO: "segredo-somente-para-os-testes-automatizados-0001",
  PAINEL_USUARIOS: JSON.stringify([
    usuarioDeTeste("gerente", [
      "reservas",
      "candidaturas",
      "sugestoes",
      "conteudo",
    ]),
    usuarioDeTeste("recepcao", ["reservas"]),
  ]),
};
const servidor = (porta: number, env: Record<string, string>) => ({
  command: `npx next start -p ${porta}`,
  url: `http://localhost:${porta}/links`,
  reuseExistingServer: false,
  timeout: 60_000,
  env: {
    DATA_DIR: `tests/.saida/dados-${porta}`,
    RELOGIO_DE_TESTE: "1",
    ...env,
  },
});

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "tests/.saida/resultados",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    testIdAttribute: "data-teste",
    locale: "pt-BR",
    timezoneId: "America/Fortaleza",
    launchOptions,
  },
  projects: [
    {
      name: "celular",
      use: { ...devices["Pixel 7"], viewport: { width: 430, height: 932 } },
    },
    {
      name: "computador",
      use: { viewport: { width: 1440, height: 900 } },
      testIgnore: /demo\.spec/,
    },
  ],
  webServer: [
    servidor(3101, {
      SITE_CONFIG: "tests/fixtures/site.teste.json",
      ...PAINEL,
      // Evolution de mentira, que o teste dos avisos sobe nesta porta. Nos outros
      // testes ela não existe: o envio falha na hora e a reserva segue normalmente.
      WHATSAPP_EVOLUTION_URL: "http://127.0.0.1:3190",
      WHATSAPP_EVOLUTION_INSTANCIA: "instancia-de-teste",
      WHATSAPP_EVOLUTION_CHAVE: "chave-somente-para-os-testes",
      WHATSAPP_PRAZO_MS: "1200",
      // Cardápio Web de mentira, que o teste dos tempos ao vivo sobe nesta porta.
      CARDAPIOWEB_URL: "http://127.0.0.1:3191",
      CARDAPIOWEB_CHAVE: "chave-cw-de-teste",
      CARDAPIOWEB_INTERVALO_MS: "700",
      // Agendador dos lembretes: roda a cada 1,5 s e enxerga sempre o mesmo instante,
      // 28/12/2026 às 10h30 em Fortaleza (dentro do horário de envio).
      LEMBRETES_INTERVALO_MS: "1500",
      RELOGIO_FIXO_DO_AGENDADOR: "2026-12-28T10:30:00-03:00",
    }),
    servidor(3102, {}),
  ],
});
