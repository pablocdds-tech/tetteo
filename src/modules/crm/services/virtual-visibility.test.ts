import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * Um número particular vaza no dia em que alguém escreve uma consulta nova e
 * esquece o filtro. Este teste lê os serviços e cobra: quem autoriza uma pessoa
 * e lê conta, conversa ou mensagem precisa usar `visibleAccount`.
 */
const DISPENSADOS: Record<string, string> = {
  // Roda por linha de comando, com o responsável do próprio número.
  "virtual-greeting-probe.ts": "diagnóstico administrativo, sem rota pública",
  // Chave e custo do modelo valem para a loja: não devolve número nem conversa.
  "virtual-model.ts": "configuração da unidade, sem conteúdo de atendimento",
};
test("todo serviço que lê atendimento em nome de alguém respeita o número particular", () => {
  const pasta = join(process.cwd(), "src/modules/crm/services");
  const conferidos: string[] = [];
  for (const arquivo of readdirSync(pasta)) {
    if (
      !/^virtual-.*\.ts$/.test(arquivo) ||
      /\.(test|integracao)\./.test(arquivo)
    )
      continue;
    const texto = readFileSync(join(pasta, arquivo), "utf8");
    const emNomeDeAlguem = /\b(?:authorizeVirtual|virtualAccess)\(/.test(texto);
    const leAtendimento =
      /\b(?:db|tx)\.av(?:ChannelAccount|Conversation|Message|Escalation)\b/.test(
        texto,
      );
    if (!emNomeDeAlguem || !leAtendimento || arquivo in DISPENSADOS) continue;
    conferidos.push(arquivo);
    assert.match(
      texto,
      /visibleAccount\(/,
      `${arquivo} lê o atendimento sem conferir se o número é particular.`,
    );
  }
  assert.ok(conferidos.length >= 9, conferidos.join(", "));
});
