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
    servidor(3101, { SITE_CONFIG: "tests/fixtures/site.teste.json" }),
    servidor(3102, {}),
  ],
});
