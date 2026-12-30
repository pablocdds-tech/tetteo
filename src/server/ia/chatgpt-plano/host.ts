import { randomUUID } from "node:crypto";

import { db } from "@/server/db";

/**
 * O IDENTIFICADOR DE MÁQUINA DO SERVIDOR (`ext_agent_host_id`).
 *
 * A OpenAI pede um identificador estável e opaco por máquina, escolhido antes
 * do primeiro login. Este é o da VPS: nasce uma vez e nunca muda. Não é
 * credencial e não identifica pessoa.
 *
 * `ON CONFLICT DO NOTHING` em vez de `upsert`: duas réplicas subindo juntas,
 * numa publicação, precisam terminar com o MESMO valor, sem erro.
 */

const ID = "servidor";

export async function hostDoServidor(): Promise<string> {
  const novo = `urn:uuid:${randomUUID()}`;
  await db.$executeRaw`
    INSERT INTO "duke_host" ("id", "hostId")
    VALUES (${ID}, ${novo})
    ON CONFLICT ("id") DO NOTHING`;
  const linha = await db.dukeHost.findUniqueOrThrow({ where: { id: ID } });
  return linha.hostId;
}
