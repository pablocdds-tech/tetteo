# Duke — marco 1: login, cofre, renovação e motor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ligar a assinatura do ChatGPT do Pablo ao Tetteo pelo login oficial da OpenAI: login no computador dele, credencial cifrada no banco do servidor, renovação automática com uma renovação por vez e uma chamada real ao modelo provada por comando.

**Architecture:** Tudo o que fala com a OpenAI mora em `src/server/ia/chatgpt-plano/`, em módulos pequenos: funções puras (login, tokens, ID token, cofre, motor) e dois que tocam o banco (conexão e renovação). O login roda no computador por um script (`scripts/chatgpt-plano/duke.ts`) que reaproveita essas funções puras; a credencial entra no servidor por `POST /api/duke/conexao/importar`, que só aceita chamada de dentro do contêiner. O motor já nasce atrás do contrato `Motor` de `src/server/agente/tipos.ts`, que o ciclo do marco 2 vai usar.

**Tech Stack:** Next.js 16 (App Router), TypeScript, Prisma 7 + PostgreSQL, Zod 4, `node:test` com `tsx`, SDK oficial `openai` 7.82.1 (única dependência nova), `node:crypto` para PKCE, JWT e AES-256-GCM.

**Desenho:** `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md` (§5, §6, §12, §14, §15, §16).

## Os cinco planos da fase 1

| Marco | Plano                                                    | Estado         |
| ----- | -------------------------------------------------------- | -------------- |
| 1     | Login, cofre, renovação e motor provado por comando      | **este plano** |
| 2     | O ciclo e as cinco ferramentas                           | a escrever     |
| 3     | O canal por texto: JB, pareamento, entrada, fila e saída | a escrever     |
| 4     | Foto e áudio                                             | a escrever     |
| 5     | A tela, o modelo de ameaças completo e a prova           | a escrever     |

Cada plano seguinte é escrito quando o anterior termina, com o que ele provou na API real.

## Global Constraints

- Nenhuma chave de API paga da OpenAI. Nenhum motor reserva. Erro de limite ou de acesso para com aviso; nunca troca de caminho.
- Endereços fixos: autorização `https://auth.openai.com/api/accounts/authorize`; tokens `https://auth.openai.com/api/accounts/oauth/token`; descoberta `https://auth.openai.com/.well-known/openid-configuration`; recurso `https://api.openai.com/v1`.
- Primeiro login com `client_id=dynamic_agent_client` e `agent_name_hint=Tetteo`. O `client_id` guardado é sempre o emitido, nunca `dynamic_agent_client`.
- Escopos, nesta ordem: `openid profile email offline_access resource.invoke chatgpt.tokens.use.direct`.
- Retorno do login em `http://127.0.0.1:<porta>/auth/callback`. Nunca `localhost`.
- Chamada ao modelo: `store: false` e `stream: true`. Nunca enviar `background`, `conversation`, `max_output_tokens`, `max_tool_calls`, `metadata`, `moderation`, `multi_agent`, `prompt`, `prompt_cache_retention`, `safety_identifier`, `temperature`, `top_logprobs`, `top_p`, `truncation`, `user`, `previous_response_id` nem item de papel `system`. Nunca enviar áudio ou vídeo.
- SDK `openai` com `maxRetries: 0`.
- Token nunca aparece em código, Git, log, URL, navegador, auditoria, mensagem de erro ou saída de comando. O repositório é público.
- Cofre: AES-256-GCM; chave derivada de `DUKE_CREDENTIAL_KEY` ou, na falta, de `AUTH_SECRET` (mínimo 32 caracteres), com o rótulo `tetteo:duke-chatgpt:v1`; dado autenticado adicional `[organizacaoId, usuarioId, conexaoId]`.
- Renovação: quando o acesso está vencido ou a menos de 10 minutos de vencer, respeitando `earliest_refresh_at`; uma por vez, com trava do banco por conexão.
- Um Duke por organização, com um dono. Permissão `duke.usar`.
- Travas do linter: `src/server/**` só importa de `src/server/**` e `src/lib/**`. Um App só importa de si mesmo, de `core`, `design-system`, `lib` e `server`.
- Migração só aditiva. Produção usa apenas `prisma migrate deploy`.
- Testes automáticos nunca falam com a OpenAI. Testes com banco usam `DATABASE_URL_TESTE`, em `localhost`, com `_test` no nome.
- Mensagens ao usuário em português.
- Antes de publicar: `npm run check` e `npm run build` passam.

## Mapa de arquivos

| Arquivo                                                     | Responsabilidade                                                           |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| `prisma/schema/duke.prisma`                                 | Tabelas `DukeHost` e `DukeConexaoChatgpt`                                  |
| `prisma/schema/migrations/20261230090000_duke_conexao/`     | Migração aditiva                                                           |
| `src/server/ia/chatgpt-plano/constantes.ts`                 | Endereços, escopos e nomes fixos                                           |
| `src/server/ia/chatgpt-plano/autorizacao.ts`                | PKCE, endereço de autorização, conferência do retorno, identificador local |
| `src/server/ia/chatgpt-plano/tokens.ts`                     | Troca do código, renovação e revogação, com `fetch` injetável              |
| `src/server/ia/chatgpt-plano/id-token.ts`                   | Validação do ID token contra o JWKS; descoberta                            |
| `src/server/ia/chatgpt-plano/registro.ts`                   | O formato do registro de credencial (Zod) e a sua montagem                 |
| `src/server/ia/chatgpt-plano/cofre.ts`                      | Cifrar e decifrar                                                          |
| `src/server/ia/chatgpt-plano/host.ts`                       | O `ext_agent_host_id` do servidor                                          |
| `src/server/ia/chatgpt-plano/conexao.ts`                    | Gravar a importação, ler a conexão, escolher modelo                        |
| `src/server/ia/chatgpt-plano/renovacao.ts`                  | Token de acesso válido, com trava; manter a sessão viva                    |
| `src/server/ia/chatgpt-plano/relogio.ts`                    | O relógio de fundo da renovação                                            |
| `src/server/ia/chatgpt-plano/modelos.ts`                    | Lista de modelos da conta                                                  |
| `src/server/ia/chatgpt-plano/erros.ts`                      | O mapa de erros da rota do plano                                           |
| `src/server/ia/chatgpt-plano/motor.ts`                      | Corpo da chamada, leitura do fluxo, mapa de erros, motor                   |
| `src/server/ia/chatgpt-plano/segredo-de-importacao.ts`      | O segredo de importação, gerado a cada subida                              |
| `src/server/ia/chatgpt-plano/envio.ts`                      | O comando remoto que entrega a credencial dentro do contêiner              |
| `src/server/ia/chatgpt-plano/integracao/cenario.ts`         | Cenário dos testes com banco                                               |
| `src/server/ia/chatgpt-plano/integracao/chaves-de-teste.ts` | Par de chaves e assinatura de ID tokens de teste                           |
| `src/server/agente/tipos.ts`                                | Contratos `Motor`, `PedidoAoMotor`, `RespostaDoMotor`, `FalhaDoMotor`      |
| `src/modules/duke/permissoes.ts`                            | A permissão `duke.usar`                                                    |
| `src/modules/duke/services/importacao.ts`                   | Regras da importação: quem pode ser o dono                                 |
| `src/app/api/duke/conexao/importar/route.ts` e `receber.ts` | A rota e as suas travas                                                    |
| `src/proxy.ts`                                              | Exceção exata para a rota de importação                                    |
| `src/instrumentation.ts`                                    | Gera o segredo e liga o relógio na subida                                  |
| `scripts/chatgpt-plano/duke.ts`                             | Comandos `entrar`, `provar`, `enviar` e `situacao`                         |
| `docs/duke.md` e `docs/duke-threat-model.md`                | Operação e modelo de ameaças do marco 1                                    |

Comandos de teste usados no plano:

- Unidade, um arquivo: `npx tsx --test <arquivo>.test.ts`
- Com banco, um arquivo: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 <arquivo>.integracao.ts`

Todo commit termina com a linha `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

Antes de cada commit, rode `npx prettier --write` nos arquivos da task: o `npm run check` exige o formato do projeto.

---

### Task 1: Ambiente, dependência, tabelas e o identificador do servidor

**Files:**

- Modify: `package.json`, `package-lock.json`
- Create: `prisma/schema/duke.prisma`
- Create: `prisma/schema/migrations/20261230090000_duke_conexao/migration.sql`
- Create: `src/server/ia/chatgpt-plano/integracao/cenario.ts`
- Create: `src/server/ia/chatgpt-plano/host.ts`
- Test: `src/server/ia/chatgpt-plano/host.integracao.ts`

**Interfaces:**

- Consumes: `db` de `@/server/db`.
- Produces: `hostDoServidor(): Promise<string>`; `limparBanco(): Promise<void>`; `criarCenario(): Promise<{ org, centro, diretor, outroDiretor, caixa }>` (linhas do Prisma); modelos `db.dukeHost` e `db.dukeConexaoChatgpt`.

- [ ] **Step 1: Preparar a pasta de trabalho**

```bash
npm ci
cp "C:/Users/Lenovo/.codex/worktrees/notas-whatsapp/tetteo/.env.local" .env.local
git check-ignore .env.local
```

Expected: a última linha imprime `.env.local` (o arquivo é ignorado pelo Git). Se não imprimir, pare: o arquivo não pode ser versionado.

- [ ] **Step 2: Apontar os testes para um banco só desta pasta**

Outras conversas rodam testes que apagam tabelas. Um banco próprio evita colisão. O Postgres local precisa estar no ar e o banco precisa nascer em UTF-8: no Windows o padrão é WIN1252, e as migrações têm acentos.

```bash
node -e "
const fs=require('fs');let t=fs.readFileSync('.env.local','utf8');
t=t.replace(/^(DATABASE_URL_TESTE=\"?)([^\"\r\n]+)/m,(m,p,u)=>{const x=new URL(u);x.pathname='/tetteo_duke_test';return p+x.toString()});
fs.writeFileSync('.env.local',t);console.log('ok');"
node -e "
require('dotenv').config({path:'.env.local',quiet:true});
const {Client}=require('pg');
(async()=>{const u=new URL(process.env.DATABASE_URL_TESTE);const nome=u.pathname.slice(1);u.pathname='/postgres';
const c=new Client({connectionString:u.toString()});await c.connect();
const r=await c.query('select 1 from pg_database where datname=\$1',[nome]);
if(!r.rowCount) await c.query('create database '+nome+\" template template0 encoding 'UTF8' lc_collate 'C' lc_ctype 'C'\");
await c.end();console.log('banco de teste pronto:',nome)})()"
```

Expected: `ok` e depois `banco de teste pronto: tetteo_duke_test`.

- [ ] **Step 3: Instalar o SDK da OpenAI**

```bash
npm install --save-exact openai@7.82.1
```

Expected: `package.json` ganha `"openai": "7.82.1"` em `dependencies`.

- [ ] **Step 4: Escrever o schema**

Create `prisma/schema/duke.prisma`:

```prisma
// ===========================================================================
// APP: DUKE — o trainee do dono
//
// Marco 1: só a conexão com a assinatura do ChatGPT. As tabelas do canal, das
// conversas e do pareamento chegam nos marcos seguintes.
//
// Como nos outros Apps, nenhum `@relation` para Organizacao ou Usuario: o
// Kernel não conhece os Apps.
// ===========================================================================

enum SituacaoConexaoDuke {
  ATIVA
  PRECISA_ENTRAR
  DESCONECTADA
}

/// O `ext_agent_host_id` do servidor. Uma linha, de id "servidor".
///
/// A OpenAI pede um identificador estável por máquina, criado antes do
/// primeiro login. O do computador do dono fica no computador; este é o da
/// VPS, e nunca é sobrescrito pela importação.
model DukeHost {
  id       String   @id
  hostId   String
  criadoEm DateTime @default(now())

  @@map("duke_host")
}

/// A conexão com a assinatura do ChatGPT. Uma por organização, com um dono.
///
/// Os três tokens ficam CIFRADOS (AES-256-GCM), amarrados à organização, ao
/// usuário e a esta linha: copiado para outra linha, o token não decifra.
model DukeConexaoChatgpt {
  /// Gerado pelo código antes de gravar: o id entra na cifra.
  id            String @id
  organizacaoId String @unique
  usuarioId     String

  emissor  String
  sujeito  String
  email    String?
  /// O client_id EMITIDO pela OpenAI. Nunca "dynamic_agent_client".
  clientId String
  escopos  String[] @default([])

  accessTokenCifrado  String
  refreshTokenCifrado String
  idTokenCifrado      String?

  expiraEm         DateTime
  /// `earliest_refresh_at` da última resposta do servidor de tokens.
  renovarAPartirDe DateTime?
  /// Última renovação feita PELO SERVIDOR. Vazio logo depois da importação.
  renovadoEm       DateTime?

  /// O `slug` escolhido pelo dono. Sem modelo, o Duke não responde.
  modelo     String?
  situacao   SituacaoConexaoDuke @default(ATIVA)
  ultimoErro String?

  /// Quando o dono viu o aviso "você está usando o seu plano do ChatGPT".
  avisoVistoEm DateTime?

  criadoEm     DateTime @default(now())
  atualizadoEm DateTime @updatedAt

  @@index([usuarioId])
  @@map("duke_conexao_chatgpt")
}
```

- [ ] **Step 5: Escrever a migração**

Create `prisma/schema/migrations/20261230090000_duke_conexao/migration.sql`:

```sql
-- O Duke, marco 1: a conexão com a assinatura do ChatGPT do dono e o
-- identificador de máquina do servidor. Só acrescenta.

-- CreateEnum
CREATE TYPE "SituacaoConexaoDuke" AS ENUM ('ATIVA', 'PRECISA_ENTRAR', 'DESCONECTADA');

-- CreateTable
CREATE TABLE "duke_host" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "duke_host_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duke_conexao_chatgpt" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "emissor" TEXT NOT NULL,
    "sujeito" TEXT NOT NULL,
    "email" TEXT,
    "clientId" TEXT NOT NULL,
    "escopos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "accessTokenCifrado" TEXT NOT NULL,
    "refreshTokenCifrado" TEXT NOT NULL,
    "idTokenCifrado" TEXT,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "renovarAPartirDe" TIMESTAMP(3),
    "renovadoEm" TIMESTAMP(3),
    "modelo" TEXT,
    "situacao" "SituacaoConexaoDuke" NOT NULL DEFAULT 'ATIVA',
    "ultimoErro" TEXT,
    "avisoVistoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "duke_conexao_chatgpt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "duke_conexao_chatgpt_organizacaoId_key" ON "duke_conexao_chatgpt"("organizacaoId");

-- CreateIndex
CREATE INDEX "duke_conexao_chatgpt_usuarioId_idx" ON "duke_conexao_chatgpt"("usuarioId");
```

- [ ] **Step 6: Gerar o cliente e migrar o banco de teste**

```bash
npx prisma generate
node -e "require('dotenv').config({path:'.env.local',quiet:true}); process.env.DATABASE_URL=process.env.DATABASE_URL_TESTE; require('child_process').execSync('npx prisma migrate deploy',{stdio:'inherit',env:process.env})"
```

Expected: a lista de migrações aplicadas termina em `20261230090000_duke_conexao` e a mensagem final diz que todas foram aplicadas.

- [ ] **Step 7: Conferir que schema e migração dizem a mesma coisa**

```bash
node -e "require('dotenv').config({path:'.env.local',quiet:true}); process.env.DATABASE_URL=process.env.DATABASE_URL_TESTE; require('child_process').execSync('npx prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code',{stdio:'inherit',env:process.env})"
```

Expected: nenhuma linha da saída cita `duke`. O repositório já tem diferenças antigas em tabelas de outros módulos (restrições escritas à mão nas migrações); elas aparecem aqui e não são desta task. Se esta versão do Prisma recusar alguma opção, rode `npx prisma migrate diff --help` e use a forma equivalente "do banco configurado para o schema". Qualquer diferença listada é erro na migração do Step 5: corrija o SQL, recrie o banco de teste e repita o Step 6.

- [ ] **Step 8: Escrever o cenário dos testes com banco**

Create `src/server/ia/chatgpt-plano/integracao/cenario.ts`:

```ts
import { db } from "@/server/db";

/**
 * O CENÁRIO DOS TESTES COM BANCO DO DUKE — uma rede fictícia mínima: uma
 * loja, dois Diretores (têm `*`, na rede inteira) e um Caixa sem a permissão.
 *
 * `limparBanco` confere o nome do banco antes de apagar qualquer coisa, além
 * da trava de `scripts/ambiente-de-teste.ts`. (Repetido de outros cenários de
 * propósito: a camada `server` não importa de App nenhum.)
 */

export async function limparBanco(): Promise<void> {
  const [{ banco }] = await db.$queryRaw<
    { banco: string }[]
  >`SELECT current_database() AS banco`;
  if (!banco.includes("_test")) {
    throw new Error(
      `Recusado: limparBanco rodaria em "${banco}", que não é banco de teste.`,
    );
  }
  const tabelas = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tabelas.length === 0) return;
  await db.$executeRawUnsafe(
    `TRUNCATE ${tabelas.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

let sequencia = 0;

export async function criarCenario() {
  const marca = `${Date.now()}-${++sequencia}`;
  const org = await db.organizacao.create({
    data: { nome: "Rede Exemplo", slug: `rede-exemplo-${marca}` },
  });
  const centro = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja Exemplo Centro", codigo: "CEN" },
  });

  async function papel(nome: string, chaves: string[]) {
    return db.papel.create({
      data: {
        organizacaoId: org.id,
        nome,
        permissoes: { create: chaves.map((chave) => ({ chave })) },
      },
    });
  }
  async function pessoa(nome: string, papelId: string) {
    const usuario = await db.usuario.create({
      data: {
        nome,
        email: `${nome.toLowerCase()}.${marca}@exemplo.test`,
        status: "ATIVO",
      },
    });
    await db.acesso.create({
      data: {
        usuarioId: usuario.id,
        organizacaoId: org.id,
        unidadeId: null,
        papelId,
      },
    });
    return usuario;
  }

  const papelDiretor = await papel("Diretor", ["*"]);
  const diretor = await pessoa("Diretora", papelDiretor.id);
  const outroDiretor = await pessoa("Diretor2", papelDiretor.id);
  const caixa = await pessoa(
    "Caixa",
    (await papel("Caixa", ["financeiro.ver"])).id,
  );
  return { org, centro, diretor, outroDiretor, caixa };
}
```

- [ ] **Step 9: Escrever o teste que falha**

Create `src/server/ia/chatgpt-plano/host.integracao.ts`:

```ts
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";

import { hostDoServidor } from "./host";
import { limparBanco } from "./integracao/cenario";

beforeEach(async () => {
  await limparBanco();
});

after(async () => {
  await db.$disconnect();
});

describe("o identificador de máquina do servidor", () => {
  test("nasce uma vez, no formato urn:uuid, e não muda", async () => {
    const primeiro = await hostDoServidor();
    assert.match(
      primeiro,
      /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    assert.equal(await hostDoServidor(), primeiro);
    assert.equal(await db.dukeHost.count(), 1);
  });

  test("duas subidas ao mesmo tempo ficam com o mesmo identificador", async () => {
    const [a, b] = await Promise.all([hostDoServidor(), hostDoServidor()]);
    assert.equal(a, b);
    assert.equal(await db.dukeHost.count(), 1);
  });
});
```

- [ ] **Step 10: Rodar e ver falhar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/server/ia/chatgpt-plano/host.integracao.ts`
Expected: FAIL, com erro de módulo não encontrado para `./host`.

- [ ] **Step 11: Implementar**

Create `src/server/ia/chatgpt-plano/host.ts`:

```ts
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
```

- [ ] **Step 12: Rodar e ver passar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/server/ia/chatgpt-plano/host.integracao.ts`
Expected: PASS, 2 testes.

- [ ] **Step 13: Commit**

```bash
git add package.json package-lock.json prisma/schema/duke.prisma prisma/schema/migrations/20261230090000_duke_conexao src/server/ia/chatgpt-plano
git commit -m "feat(duke): tabelas da conexão com o ChatGPT e identificador do servidor" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 2: As regras do login — PKCE, endereço de autorização e conferência do retorno

**Files:**

- Create: `src/server/ia/chatgpt-plano/constantes.ts`
- Create: `src/server/ia/chatgpt-plano/autorizacao.ts`
- Test: `src/server/ia/chatgpt-plano/autorizacao.test.ts`

**Interfaces:**

- Consumes: nada.
- Produces:
  - `constantes.ts`: `EMISSOR`, `URL_AUTORIZACAO`, `URL_TOKEN`, `URL_DESCOBERTA`, `RECURSO`, `CLIENTE_DE_REGISTRO`, `NOME_DO_APP`, `ESCOPOS`, `ESCOPO_DO_PLANO`, `CAMINHO_DE_RETORNO`.
  - `autorizacao.ts`: `type Tentativa = { state: string; nonce: string; verificador: string; redirectUri: string; clientId: string }`; `novoHostId(): string`; `novaTentativa(porta: number, clientIdEmitido: string | null): Tentativa`; `desafioPkce(verificador: string): string`; `enderecoDeAutorizacao(t: Tentativa, o: { hostId: string; idTokenHint?: string; loginHint?: string }): string`; `type Retorno = { tipo: "ok"; code: string; clientId: string } | { tipo: "negado" } | { tipo: "erro"; motivo: string }`; `conferirRetorno(t: Tentativa, parametros: URLSearchParams): Retorno`.

- [ ] **Step 1: Escrever as constantes**

Create `src/server/ia/chatgpt-plano/constantes.ts`:

```ts
/**
 * OS ENDEREÇOS E NOMES FIXOS do login oficial da OpenAI ("Sign in with
 * ChatGPT", uso do plano). Vêm da documentação:
 * https://developers.openai.com/siwc/token-sharing-open-source
 *
 * Onde este arquivo e a documentação divergirem, vale a documentação.
 */

export const EMISSOR = "https://auth.openai.com";
export const URL_AUTORIZACAO = `${EMISSOR}/api/accounts/authorize`;
export const URL_TOKEN = `${EMISSOR}/api/accounts/oauth/token`;
export const URL_DESCOBERTA = `${EMISSOR}/.well-known/openid-configuration`;

/** O recurso para o qual o token vale — e a base da API de inferência. */
export const RECURSO = "https://api.openai.com/v1";

/** A porta de entrada do PRIMEIRO registro. Nunca é o client_id guardado. */
export const CLIENTE_DE_REGISTRO = "dynamic_agent_client";

/** O nome que aparece para o dono na tela de consentimento da OpenAI. */
export const NOME_DO_APP = "Tetteo";

export const ESCOPO_DO_PLANO = "chatgpt.tokens.use.direct";

export const ESCOPOS = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "resource.invoke",
  ESCOPO_DO_PLANO,
] as const;

/** Só a porta pode variar entre logins; esquema, host e caminho, não. */
export const CAMINHO_DE_RETORNO = "/auth/callback";
```

- [ ] **Step 2: Escrever o teste que falha**

Create `src/server/ia/chatgpt-plano/autorizacao.test.ts`:

```ts
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

import {
  conferirRetorno,
  desafioPkce,
  enderecoDeAutorizacao,
  novaTentativa,
  novoHostId,
} from "./autorizacao";

const HOST = "urn:uuid:11111111-1111-4111-8111-111111111111";

describe("o identificador da máquina", () => {
  it("é um urn:uuid versão 4", () => {
    assert.match(
      novoHostId(),
      /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe("a tentativa de login", () => {
  it("nasce com valores novos a cada vez e retorno em 127.0.0.1", () => {
    const a = novaTentativa(1455, null);
    const b = novaTentativa(1455, null);
    assert.notEqual(a.state, b.state);
    assert.notEqual(a.nonce, b.nonce);
    assert.notEqual(a.verificador, b.verificador);
    assert.equal(a.redirectUri, "http://127.0.0.1:1455/auth/callback");
    assert.equal(a.clientId, "dynamic_agent_client");
    assert.ok(a.verificador.length >= 43 && a.verificador.length <= 128);
  });

  it("no retorno de uma conta já registrada usa o client_id emitido", () => {
    assert.equal(novaTentativa(54321, "oaiapp_abc").clientId, "oaiapp_abc");
  });

  it("recusa porta fora da faixa", () => {
    assert.throws(() => novaTentativa(80, null), /porta/);
    assert.throws(() => novaTentativa(70000, null), /porta/);
  });
});

describe("o desafio PKCE", () => {
  it("é o SHA-256 do verificador em base64url sem preenchimento", () => {
    const esperado = createHash("sha256").update("abc").digest("base64url");
    assert.equal(desafioPkce("abc"), esperado);
    assert.ok(!desafioPkce("abc").includes("="));
  });
});

describe("o endereço de autorização", () => {
  it("no primeiro registro leva agent_name_hint e todos os campos", () => {
    const t = novaTentativa(1455, null);
    const url = new URL(enderecoDeAutorizacao(t, { hostId: HOST }));
    const p = url.searchParams;
    assert.equal(
      url.origin + url.pathname,
      "https://auth.openai.com/api/accounts/authorize",
    );
    assert.equal(p.get("response_type"), "code");
    assert.equal(p.get("client_id"), "dynamic_agent_client");
    assert.equal(p.get("agent_name_hint"), "Tetteo");
    assert.equal(p.get("ext_agent_host_id"), HOST);
    assert.equal(p.get("redirect_uri"), "http://127.0.0.1:1455/auth/callback");
    assert.equal(
      p.get("scope"),
      "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
    );
    assert.equal(p.get("resource"), "https://api.openai.com/v1");
    assert.equal(p.get("state"), t.state);
    assert.equal(p.get("nonce"), t.nonce);
    assert.equal(p.get("code_challenge"), desafioPkce(t.verificador));
    assert.equal(p.get("code_challenge_method"), "S256");
    assert.equal(p.get("id_token_hint"), null);
  });

  it("na reautorização omite agent_name_hint e leva as dicas", () => {
    const t = novaTentativa(1455, "oaiapp_abc");
    const p = new URL(
      enderecoDeAutorizacao(t, {
        hostId: HOST,
        idTokenHint: "token.de.id",
        loginHint: "dono@exemplo.test",
      }),
    ).searchParams;
    assert.equal(p.get("client_id"), "oaiapp_abc");
    assert.equal(p.get("agent_name_hint"), null);
    assert.equal(p.get("id_token_hint"), "token.de.id");
    assert.equal(p.get("login_hint"), "dono@exemplo.test");
  });
});

describe("a conferência do retorno", () => {
  const novo = novaTentativa(1455, null);
  const volta = (campos: Record<string, string>) =>
    conferirRetorno(novo, new URLSearchParams(campos));

  it("aceita o registro novo e devolve o client_id emitido", () => {
    assert.deepEqual(
      volta({ state: novo.state, code: "c1", client_id: "oaiapp_novo" }),
      { tipo: "ok", code: "c1", clientId: "oaiapp_novo" },
    );
  });

  it("state diferente é erro, antes de olhar qualquer outra coisa", () => {
    assert.equal(volta({ state: "outro", code: "c1" }).tipo, "erro");
    assert.equal(
      volta({ state: "outro", error: "access_denied" }).tipo,
      "erro",
    );
  });

  it("access_denied é 'negado', sem código para trocar", () => {
    assert.deepEqual(volta({ state: novo.state, error: "access_denied" }), {
      tipo: "negado",
    });
  });

  it("registro novo sem client_id emitido é registro incompleto", () => {
    assert.equal(volta({ state: novo.state, code: "c1" }).tipo, "erro");
    assert.equal(
      volta({
        state: novo.state,
        code: "c1",
        client_id: "dynamic_agent_client",
      }).tipo,
      "erro",
    );
  });

  it("na reautorização o client_id pode faltar, mas não pode mudar", () => {
    const t = novaTentativa(1455, "oaiapp_abc");
    assert.deepEqual(
      conferirRetorno(t, new URLSearchParams({ state: t.state, code: "c2" })),
      { tipo: "ok", code: "c2", clientId: "oaiapp_abc" },
    );
    assert.equal(
      conferirRetorno(
        t,
        new URLSearchParams({
          state: t.state,
          code: "c2",
          client_id: "oaiapp_outro",
        }),
      ).tipo,
      "erro",
    );
  });

  it("retorno sem código é erro", () => {
    assert.equal(
      volta({ state: novo.state, client_id: "oaiapp_novo" }).tipo,
      "erro",
    );
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/autorizacao.test.ts`
Expected: FAIL, com erro de módulo não encontrado para `./autorizacao`.

- [ ] **Step 4: Implementar**

Create `src/server/ia/chatgpt-plano/autorizacao.ts`:

```ts
import { createHash, randomBytes, randomUUID } from "node:crypto";

import {
  CAMINHO_DE_RETORNO,
  CLIENTE_DE_REGISTRO,
  ESCOPOS,
  NOME_DO_APP,
  RECURSO,
  URL_AUTORIZACAO,
} from "./constantes";

/**
 * AS REGRAS DO LOGIN — funções puras.
 *
 * Nada aqui abre navegador, escuta porta ou fala com a rede: isso é do script
 * do computador do dono. Aqui mora o que precisa estar CERTO e, por isso,
 * testado: o que vai no endereço, e o que se aceita de volta.
 */

/** Os valores de UMA tentativa. Novos a cada vez; guardados até o retorno. */
export type Tentativa = {
  state: string;
  nonce: string;
  verificador: string;
  redirectUri: string;
  /** `dynamic_agent_client` no primeiro registro; depois, o emitido. */
  clientId: string;
};

const aleatorio = (bytes: number) => randomBytes(bytes).toString("base64url");

/** Um identificador de máquina novo. Opaco: não é credencial nem identidade. */
export function novoHostId(): string {
  return `urn:uuid:${randomUUID()}`;
}

export function novaTentativa(
  porta: number,
  clientIdEmitido: string | null,
): Tentativa {
  if (!Number.isInteger(porta) || porta < 1024 || porta > 65535) {
    throw new Error("porta de retorno inválida");
  }
  return {
    state: aleatorio(32),
    nonce: aleatorio(32),
    // 48 bytes viram 64 caracteres: dentro dos 43 a 128 que o PKCE exige.
    verificador: aleatorio(48),
    // 127.0.0.1, nunca "localhost": a OpenAI compara o texto.
    redirectUri: `http://127.0.0.1:${porta}${CAMINHO_DE_RETORNO}`,
    clientId: clientIdEmitido ?? CLIENTE_DE_REGISTRO,
  };
}

export function desafioPkce(verificador: string): string {
  return createHash("sha256").update(verificador).digest("base64url");
}

export function enderecoDeAutorizacao(
  t: Tentativa,
  o: { hostId: string; idTokenHint?: string; loginHint?: string },
): string {
  const url = new URL(URL_AUTORIZACAO);
  const p = url.searchParams;
  p.set("response_type", "code");
  p.set("client_id", t.clientId);
  if (t.clientId === CLIENTE_DE_REGISTRO) {
    // Só no primeiro registro. Na reautorização a OpenAI pede para omitir.
    p.set("agent_name_hint", NOME_DO_APP);
  } else {
    if (o.idTokenHint) p.set("id_token_hint", o.idTokenHint);
    if (o.loginHint) p.set("login_hint", o.loginHint);
  }
  p.set("ext_agent_host_id", o.hostId);
  p.set("redirect_uri", t.redirectUri);
  p.set("scope", ESCOPOS.join(" "));
  p.set("resource", RECURSO);
  p.set("state", t.state);
  p.set("nonce", t.nonce);
  p.set("code_challenge", desafioPkce(t.verificador));
  p.set("code_challenge_method", "S256");
  return url.toString();
}

export type Retorno =
  | { tipo: "ok"; code: string; clientId: string }
  | { tipo: "negado" }
  | { tipo: "erro"; motivo: string };

/**
 * O que se aceita de volta. A ordem importa: o `state` vem primeiro, porque
 * sem ele nada do que chegou é desta tentativa — nem o "negado".
 */
export function conferirRetorno(
  t: Tentativa,
  parametros: URLSearchParams,
): Retorno {
  if (parametros.get("state") !== t.state) {
    return { tipo: "erro", motivo: "o state do retorno não confere" };
  }
  const erro = parametros.get("error");
  if (erro === "access_denied") return { tipo: "negado" };
  if (erro) {
    return { tipo: "erro", motivo: `a OpenAI devolveu ${erro.slice(0, 80)}` };
  }
  const code = parametros.get("code");
  if (!code) return { tipo: "erro", motivo: "o retorno veio sem código" };

  const devolvido = parametros.get("client_id");
  if (t.clientId === CLIENTE_DE_REGISTRO) {
    if (!devolvido || devolvido === CLIENTE_DE_REGISTRO) {
      return {
        tipo: "erro",
        motivo:
          "registro incompleto: a OpenAI não devolveu o client_id emitido",
      };
    }
    return { tipo: "ok", code, clientId: devolvido };
  }
  if (devolvido && devolvido !== t.clientId) {
    return { tipo: "erro", motivo: "o retorno trouxe outro client_id" };
  }
  return { tipo: "ok", code, clientId: t.clientId };
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/autorizacao.test.ts`
Expected: PASS, todos os testes.

- [ ] **Step 6: Commit**

```bash
git add src/server/ia/chatgpt-plano/constantes.ts src/server/ia/chatgpt-plano/autorizacao.ts src/server/ia/chatgpt-plano/autorizacao.test.ts
git commit -m "feat(duke): regras do login oficial (PKCE, endereço e retorno)" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 3: O servidor de tokens — troca do código, renovação e revogação

**Files:**

- Create: `src/server/ia/chatgpt-plano/tokens.ts`
- Test: `src/server/ia/chatgpt-plano/tokens.test.ts`

**Interfaces:**

- Consumes: `RECURSO`, `URL_TOKEN` de `./constantes`.
- Produces: `type RespostaDeTokens = { accessToken: string; refreshToken: string; idToken: string | null; expiraEmSegundos: number; escopos: string[]; renovarAPartirDe: Date | null }`; `class ErroDeTokens extends Error { readonly codigo: string; readonly definitivo: boolean }`; `trocarCodigo(d: { clientId: string; code: string; verificador: string; redirectUri: string }, buscar?: typeof fetch): Promise<RespostaDeTokens>`; `renovarTokens(d: { clientId: string; refreshToken: string }, buscar?: typeof fetch): Promise<RespostaDeTokens>`; `revogarSessao(d: { clientId: string; refreshToken: string; endereco: string }, buscar?: typeof fetch): Promise<boolean>`.

- [ ] **Step 1: Escrever o teste que falha**

Create `src/server/ia/chatgpt-plano/tokens.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ErroDeTokens,
  renovarTokens,
  revogarSessao,
  trocarCodigo,
} from "./tokens";

type Pedido = {
  url: string;
  metodo: string;
  tipo: string | null;
  corpo: URLSearchParams;
};

/** Um `fetch` de mentira que guarda o pedido e devolve o que mandarem. */
function buscarFalso(status: number, corpo: unknown) {
  const pedidos: Pedido[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    pedidos.push({
      url: String(url),
      metodo: init?.method ?? "GET",
      tipo: new Headers(init?.headers).get("content-type"),
      corpo: new URLSearchParams(String(init?.body ?? "")),
    });
    return new Response(corpo === null ? "" : JSON.stringify(corpo), {
      status,
    });
  }) as typeof fetch;
  return { buscar, pedidos };
}

const BOA = {
  access_token: "acesso-novo",
  refresh_token: "renovacao-nova",
  id_token: "id.token.novo",
  token_type: "Bearer",
  expires_in: 3600,
  scope:
    "chatgpt.tokens.use.direct email offline_access openid profile resource.invoke",
  earliest_refresh_at: "2026-12-30T12:50:00.000Z",
};

describe("a troca do código", () => {
  it("manda os campos certos, em formulário, sem client secret", async () => {
    const { buscar, pedidos } = buscarFalso(200, BOA);
    const r = await trocarCodigo(
      {
        clientId: "oaiapp_abc",
        code: "codigo",
        verificador: "verificador",
        redirectUri: "http://127.0.0.1:1455/auth/callback",
      },
      buscar,
    );
    const p = pedidos[0];
    assert.equal(p.url, "https://auth.openai.com/api/accounts/oauth/token");
    assert.equal(p.metodo, "POST");
    assert.equal(p.tipo, "application/x-www-form-urlencoded");
    assert.equal(p.corpo.get("grant_type"), "authorization_code");
    assert.equal(p.corpo.get("client_id"), "oaiapp_abc");
    assert.equal(p.corpo.get("code"), "codigo");
    assert.equal(p.corpo.get("code_verifier"), "verificador");
    assert.equal(
      p.corpo.get("redirect_uri"),
      "http://127.0.0.1:1455/auth/callback",
    );
    assert.equal(p.corpo.get("resource"), "https://api.openai.com/v1");
    assert.equal(p.corpo.get("client_secret"), null);

    assert.equal(r.accessToken, "acesso-novo");
    assert.equal(r.refreshToken, "renovacao-nova");
    assert.equal(r.idToken, "id.token.novo");
    assert.equal(r.expiraEmSegundos, 3600);
    assert.ok(r.escopos.includes("chatgpt.tokens.use.direct"));
    assert.equal(r.renovarAPartirDe?.toISOString(), "2026-12-30T12:50:00.000Z");
  });
});

describe("a renovação", () => {
  it("usa refresh_token, o client_id emitido e o recurso, sem scope", async () => {
    const { buscar, pedidos } = buscarFalso(200, {
      ...BOA,
      id_token: undefined,
    });
    const r = await renovarTokens(
      { clientId: "oaiapp_abc", refreshToken: "renovacao-velha" },
      buscar,
    );
    const corpo = pedidos[0].corpo;
    assert.equal(corpo.get("grant_type"), "refresh_token");
    assert.equal(corpo.get("client_id"), "oaiapp_abc");
    assert.equal(corpo.get("refresh_token"), "renovacao-velha");
    assert.equal(corpo.get("resource"), "https://api.openai.com/v1");
    assert.equal(corpo.get("scope"), null);
    assert.equal(r.idToken, null);
  });

  it("aceita earliest_refresh_at em segundos e ignora valor estranho", async () => {
    const emSegundos = await renovarTokens(
      { clientId: "c", refreshToken: "r" },
      buscarFalso(200, { ...BOA, earliest_refresh_at: 1798635000 }).buscar,
    );
    assert.equal(emSegundos.renovarAPartirDe?.getTime(), 1798635000 * 1000);
    const estranho = await renovarTokens(
      { clientId: "c", refreshToken: "r" },
      buscarFalso(200, { ...BOA, earliest_refresh_at: { x: 1 } }).buscar,
    );
    assert.equal(estranho.renovarAPartirDe, null);
  });

  for (const codigo of [
    "invalid_grant",
    "invalid_refresh_token",
    "token_expired",
    "refresh_token_expired",
    "refresh_token_invalidated",
    "refresh_token_reused",
    "invalid_client",
  ]) {
    it(`${codigo} é erro definitivo`, async () => {
      await assert.rejects(
        renovarTokens(
          { clientId: "c", refreshToken: "r" },
          buscarFalso(400, { error: codigo }).buscar,
        ),
        (e: unknown) =>
          e instanceof ErroDeTokens && e.definitivo && e.codigo === codigo,
      );
    });
  }

  it("5xx, rede caída e resposta sem campos NÃO são definitivos", async () => {
    await assert.rejects(
      renovarTokens(
        { clientId: "c", refreshToken: "r" },
        buscarFalso(503, null).buscar,
      ),
      (e: unknown) =>
        e instanceof ErroDeTokens && !e.definitivo && e.codigo === "http_503",
    );
    const semRede = (async () => {
      throw new Error("rede");
    }) as unknown as typeof fetch;
    await assert.rejects(
      renovarTokens({ clientId: "c", refreshToken: "r" }, semRede),
      (e: unknown) =>
        e instanceof ErroDeTokens &&
        !e.definitivo &&
        e.codigo === "indisponivel",
    );
    await assert.rejects(
      renovarTokens(
        { clientId: "c", refreshToken: "r" },
        buscarFalso(200, { access_token: "só isto" }).buscar,
      ),
      (e: unknown) =>
        e instanceof ErroDeTokens &&
        !e.definitivo &&
        e.codigo === "resposta_incompleta",
    );
  });

  it("a mensagem do erro nunca carrega token", async () => {
    try {
      await renovarTokens(
        { clientId: "c", refreshToken: "segredo-da-renovacao" },
        buscarFalso(400, { error: "invalid_grant" }).buscar,
      );
      assert.fail("deveria ter falhado");
    } catch (e) {
      assert.ok(!String((e as Error).message).includes("segredo-da-renovacao"));
    }
  });
});

describe("a revogação", () => {
  it("manda token, a dica do tipo e o client_id; 200 é sucesso", async () => {
    const { buscar, pedidos } = buscarFalso(200, null);
    const ok = await revogarSessao(
      {
        clientId: "oaiapp_abc",
        refreshToken: "renovacao",
        endereco: "https://auth.openai.com/oauth/revoke",
      },
      buscar,
    );
    assert.equal(ok, true);
    assert.equal(pedidos[0].url, "https://auth.openai.com/oauth/revoke");
    assert.equal(pedidos[0].corpo.get("token"), "renovacao");
    assert.equal(pedidos[0].corpo.get("token_type_hint"), "refresh_token");
    assert.equal(pedidos[0].corpo.get("client_id"), "oaiapp_abc");
  });

  it("qualquer outra coisa é 'não confirmada'", async () => {
    assert.equal(
      await revogarSessao(
        { clientId: "c", refreshToken: "r", endereco: "https://x.test/r" },
        buscarFalso(500, null).buscar,
      ),
      false,
    );
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/tokens.test.ts`
Expected: FAIL, com erro de módulo não encontrado para `./tokens`.

- [ ] **Step 3: Implementar**

Create `src/server/ia/chatgpt-plano/tokens.ts`:

```ts
import { RECURSO, URL_TOKEN } from "./constantes";

/**
 * O SERVIDOR DE TOKENS DA OPENAI — troca do código, renovação e revogação.
 *
 * O `fetch` entra por parâmetro: os testes passam um de mentira, e nenhum
 * teste fala com a OpenAI. Cliente público: não existe client secret.
 *
 * A regra deste arquivo: nenhuma mensagem de erro carrega token. O que sobe é
 * um código curto, e se ele é definitivo ou não.
 */

export type RespostaDeTokens = {
  accessToken: string;
  refreshToken: string;
  /** Vem na troca do código; na renovação pode faltar. */
  idToken: string | null;
  expiraEmSegundos: number;
  escopos: string[];
  /** `earliest_refresh_at`: antes disso, não adianta renovar. */
  renovarAPartirDe: Date | null;
};

/**
 * Definitivo = o token de renovação não serve mais: é preciso entrar de novo.
 * O resto (rede, 5xx, resposta truncada) é passageiro: a credencial fica.
 */
const DEFINITIVOS = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
  "invalid_client",
]);

export class ErroDeTokens extends Error {
  constructor(
    readonly codigo: string,
    readonly definitivo: boolean,
  ) {
    super(`servidor de tokens: ${codigo}`);
    this.name = "ErroDeTokens";
  }
}

type Buscar = typeof fetch;

const LIMITE_MS = 15_000;
const FORMULARIO = { "content-type": "application/x-www-form-urlencoded" };

function instante(valor: unknown): Date | null {
  if (typeof valor === "number" && Number.isFinite(valor) && valor > 0) {
    // Segundos ou milissegundos desde 1970: os dois aparecem em APIs OAuth.
    return new Date(valor > 1e12 ? valor : valor * 1000);
  }
  if (typeof valor === "string" && valor) {
    const data = new Date(valor);
    return Number.isFinite(data.getTime()) ? data : null;
  }
  return null;
}

async function pedir(
  campos: Record<string, string>,
  buscar: Buscar,
): Promise<RespostaDeTokens> {
  let resposta: Response;
  try {
    resposta = await buscar(URL_TOKEN, {
      method: "POST",
      headers: FORMULARIO,
      body: new URLSearchParams(campos).toString(),
      signal: AbortSignal.timeout(LIMITE_MS),
      redirect: "error",
    });
  } catch {
    throw new ErroDeTokens("indisponivel", false);
  }

  const corpo = (await resposta.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  if (!resposta.ok) {
    const codigo =
      typeof corpo?.error === "string"
        ? corpo.error.slice(0, 80)
        : `http_${resposta.status}`;
    throw new ErroDeTokens(codigo, DEFINITIVOS.has(codigo));
  }

  const acesso = corpo?.access_token;
  const renovacao = corpo?.refresh_token;
  const validade = corpo?.expires_in;
  if (
    typeof acesso !== "string" ||
    typeof renovacao !== "string" ||
    typeof validade !== "number"
  ) {
    throw new ErroDeTokens("resposta_incompleta", false);
  }

  return {
    accessToken: acesso,
    refreshToken: renovacao,
    idToken: typeof corpo?.id_token === "string" ? corpo.id_token : null,
    expiraEmSegundos: validade,
    escopos:
      typeof corpo?.scope === "string"
        ? corpo.scope.split(" ").filter(Boolean)
        : [],
    renovarAPartirDe: instante(corpo?.earliest_refresh_at),
  };
}

export function trocarCodigo(
  d: {
    clientId: string;
    code: string;
    verificador: string;
    redirectUri: string;
  },
  buscar: Buscar = fetch,
): Promise<RespostaDeTokens> {
  return pedir(
    {
      grant_type: "authorization_code",
      client_id: d.clientId,
      code: d.code,
      code_verifier: d.verificador,
      redirect_uri: d.redirectUri,
      resource: RECURSO,
    },
    buscar,
  );
}

/** Sem `scope`: omitir é o que mantém a concessão original. */
export function renovarTokens(
  d: { clientId: string; refreshToken: string },
  buscar: Buscar = fetch,
): Promise<RespostaDeTokens> {
  return pedir(
    {
      grant_type: "refresh_token",
      client_id: d.clientId,
      refresh_token: d.refreshToken,
      resource: RECURSO,
    },
    buscar,
  );
}

/**
 * Encerra a sessão renovável. `true` só com HTTP 200 — inclusive para token
 * que já não valia. Qualquer outra coisa é "revogação não confirmada".
 */
export async function revogarSessao(
  d: { clientId: string; refreshToken: string; endereco: string },
  buscar: Buscar = fetch,
): Promise<boolean> {
  try {
    const resposta = await buscar(d.endereco, {
      method: "POST",
      headers: FORMULARIO,
      body: new URLSearchParams({
        token: d.refreshToken,
        token_type_hint: "refresh_token",
        client_id: d.clientId,
      }).toString(),
      signal: AbortSignal.timeout(LIMITE_MS),
      redirect: "error",
    });
    return resposta.status === 200;
  } catch {
    return false;
  }
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/tokens.test.ts`
Expected: PASS, todos os testes.

- [ ] **Step 5: Commit**

```bash
git add src/server/ia/chatgpt-plano/tokens.ts src/server/ia/chatgpt-plano/tokens.test.ts
git commit -m "feat(duke): troca do código, renovação e revogação de tokens" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 4: A validação do ID token e a descoberta

**Files:**

- Create: `src/server/ia/chatgpt-plano/id-token.ts`
- Create: `src/server/ia/chatgpt-plano/integracao/chaves-de-teste.ts`
- Test: `src/server/ia/chatgpt-plano/id-token.test.ts`

**Interfaces:**

- Consumes: `EMISSOR`, `URL_DESCOBERTA` de `./constantes`.
- Produces:
  - `id-token.ts`: `type ChaveJwk`; `type Jwks = { keys: ChaveJwk[] }`; `type Identidade = { sujeito: string; email: string | null }`; `class IdTokenInvalido extends Error { readonly motivo: string }`; `validarIdToken(idToken: string, o: { jwks: Jwks; clientId: string; nonce?: string; agora?: Date }): Identidade`; `buscarDescoberta(buscar?: typeof fetch): Promise<{ jwksUri: string; enderecoDeRevogacao: string | null }>`; `buscarJwks(jwksUri: string, buscar?: typeof fetch): Promise<Jwks>`.
  - `chaves-de-teste.ts`: `KID`; `jwksDeTeste: Jwks`; `assinarIdToken(reivindicacoes?: Record<string, unknown>, cabecalho?: Record<string, unknown>): string` (padrões: `aud: "oaiapp_teste"`, `sub: "sujeito-de-teste"`, `email: "dono@exemplo.test"`, validade de 1 hora).

- [ ] **Step 1: Escrever as chaves de teste**

Create `src/server/ia/chatgpt-plano/integracao/chaves-de-teste.ts`:

```ts
import { createSign, generateKeyPairSync, type JsonWebKey } from "node:crypto";

import { EMISSOR } from "../constantes";
import type { Jwks } from "../id-token";

/**
 * CHAVES E ID TOKENS DE TESTE.
 *
 * Um par RSA gerado na hora, descartável: serve para assinar ID tokens de
 * mentira e provar que a validação aceita o certo e recusa o errado. Nenhum
 * teste fala com a OpenAI.
 */

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});

export const KID = "chave-de-teste";

export const jwksDeTeste: Jwks = {
  keys: [
    {
      ...(publicKey.export({ format: "jwk" }) as JsonWebKey),
      kid: KID,
      alg: "RS256",
    },
  ],
};

const b64 = (dados: unknown) =>
  Buffer.from(JSON.stringify(dados)).toString("base64url");

export function assinarIdToken(
  reivindicacoes: Record<string, unknown> = {},
  cabecalho: Record<string, unknown> = {},
): string {
  const agora = Math.floor(Date.now() / 1000);
  const corpo = {
    iss: EMISSOR,
    aud: "oaiapp_teste",
    sub: "sujeito-de-teste",
    email: "dono@exemplo.test",
    iat: agora,
    exp: agora + 3600,
    ...reivindicacoes,
  };
  const dados = `${b64({ alg: "RS256", typ: "JWT", kid: KID, ...cabecalho })}.${b64(corpo)}`;
  const assinatura = createSign("RSA-SHA256")
    .update(dados)
    .sign(privateKey)
    .toString("base64url");
  return `${dados}.${assinatura}`;
}
```

- [ ] **Step 2: Escrever o teste que falha**

Create `src/server/ia/chatgpt-plano/id-token.test.ts`:

```ts
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, type JsonWebKey } from "node:crypto";
import { describe, it } from "node:test";

import {
  IdTokenInvalido,
  buscarDescoberta,
  buscarJwks,
  validarIdToken,
} from "./id-token";
import { assinarIdToken, jwksDeTeste } from "./integracao/chaves-de-teste";

const opcoes = { jwks: jwksDeTeste, clientId: "oaiapp_teste" };

function recusa(token: string, motivo: string, extra: object = {}) {
  assert.throws(
    () => validarIdToken(token, { ...opcoes, ...extra }),
    (e: unknown) => e instanceof IdTokenInvalido && e.motivo === motivo,
  );
}

describe("a validação do ID token", () => {
  it("aceita o token certo e devolve sujeito e e-mail", () => {
    assert.deepEqual(validarIdToken(assinarIdToken(), opcoes), {
      sujeito: "sujeito-de-teste",
      email: "dono@exemplo.test",
    });
  });

  it("aceita audiência em lista e confere o nonce quando pedido", () => {
    const token = assinarIdToken({
      aud: ["outro", "oaiapp_teste"],
      nonce: "n-1",
    });
    assert.equal(
      validarIdToken(token, { ...opcoes, nonce: "n-1" }).sujeito,
      "sujeito-de-teste",
    );
    recusa(token, "nonce", { nonce: "n-2" });
  });

  it("recusa corpo adulterado", () => {
    const [cabecalho, , assinatura] = assinarIdToken().split(".");
    const corpoFalso = Buffer.from(
      JSON.stringify({
        iss: "https://auth.openai.com",
        aud: "oaiapp_teste",
        sub: "invasor",
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString("base64url");
    recusa(`${cabecalho}.${corpoFalso}.${assinatura}`, "assinatura");
  });

  it("recusa emissor, audiência e validade errados", () => {
    recusa(assinarIdToken({ iss: "https://outro.test" }), "emissor");
    recusa(assinarIdToken({ aud: "oaiapp_outro" }), "audiência");
    recusa(
      assinarIdToken({ exp: Math.floor(Date.now() / 1000) - 10 }),
      "vencido",
    );
    recusa(assinarIdToken({ sub: "" }), "sem sujeito");
  });

  it("recusa algoritmo 'none', chave desconhecida e formato quebrado", () => {
    recusa(assinarIdToken({}, { alg: "none" }), "algoritmo não aceito");
    recusa(assinarIdToken({}, { kid: "outra-chave" }), "chave desconhecida");
    recusa("não.é.um.token", "formato");
    recusa("abc", "formato");
  });

  it("aceita ES256", () => {
    const par = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const b64 = (d: unknown) =>
      Buffer.from(JSON.stringify(d)).toString("base64url");
    const dados = `${b64({ alg: "ES256", kid: "ec-1" })}.${b64({
      iss: "https://auth.openai.com",
      aud: "oaiapp_teste",
      sub: "sujeito-ec",
      exp: Math.floor(Date.now() / 1000) + 3600,
    })}`;
    const assinatura = sign("sha256", Buffer.from(dados), {
      key: par.privateKey,
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");
    const jwks = {
      keys: [
        {
          ...(par.publicKey.export({ format: "jwk" }) as JsonWebKey),
          kid: "ec-1",
        },
      ],
    };
    assert.deepEqual(
      validarIdToken(`${dados}.${assinatura}`, {
        jwks,
        clientId: "oaiapp_teste",
      }),
      { sujeito: "sujeito-ec", email: null },
    );
  });
});

describe("a descoberta", () => {
  const responder = (corpo: unknown, status = 200) =>
    (async () =>
      new Response(JSON.stringify(corpo), {
        status,
      })) as unknown as typeof fetch;

  it("devolve o endereço das chaves e o de revogação", async () => {
    assert.deepEqual(
      await buscarDescoberta(
        responder({
          issuer: "https://auth.openai.com",
          jwks_uri: "https://auth.openai.com/.well-known/jwks.json",
          revocation_endpoint: "https://auth.openai.com/oauth/revoke",
        }),
      ),
      {
        jwksUri: "https://auth.openai.com/.well-known/jwks.json",
        enderecoDeRevogacao: "https://auth.openai.com/oauth/revoke",
      },
    );
  });

  it("recusa emissor trocado, chaves fora de https e resposta ruim", async () => {
    await assert.rejects(
      buscarDescoberta(
        responder({
          issuer: "https://outro.test",
          jwks_uri: "https://x.test/k",
        }),
      ),
    );
    await assert.rejects(
      buscarDescoberta(
        responder({
          issuer: "https://auth.openai.com",
          jwks_uri: "http://auth.openai.com/k",
        }),
      ),
    );
    await assert.rejects(buscarDescoberta(responder({}, 500)));
  });

  it("as chaves precisam vir numa lista", async () => {
    assert.equal(
      (await buscarJwks("https://x.test/k", responder(jwksDeTeste))).keys
        .length,
      1,
    );
    await assert.rejects(
      buscarJwks("https://x.test/k", responder({ keys: 1 })),
    );
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/id-token.test.ts`
Expected: FAIL, com erro de módulo não encontrado para `./id-token`.

- [ ] **Step 4: Implementar**

Create `src/server/ia/chatgpt-plano/id-token.ts`:

```ts
import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

import { EMISSOR, URL_DESCOBERTA } from "./constantes";

/**
 * A VALIDAÇÃO DO ID TOKEN.
 *
 * Um ID token só vale depois de conferidos, nesta ordem: assinatura contra as
 * chaves publicadas pela OpenAI, emissor, audiência (o client_id EMITIDO),
 * validade e, quando há, o nonce da tentativa. Token válido não autoriza uso
 * do plano: isso é o escopo `chatgpt.tokens.use.direct`, conferido à parte.
 *
 * Sem biblioteca: `node:crypto` verifica RS256 e ES256, e quanto menos
 * dependência num código que decide identidade, melhor.
 */

export type ChaveJwk = JsonWebKey & { kid?: string; alg?: string };
export type Jwks = { keys: ChaveJwk[] };
export type Identidade = { sujeito: string; email: string | null };

export class IdTokenInvalido extends Error {
  constructor(readonly motivo: string) {
    super(`ID token inválido: ${motivo}`);
    this.name = "IdTokenInvalido";
  }
}

function ler(parte: string): Record<string, unknown> {
  try {
    const dados: unknown = JSON.parse(
      Buffer.from(parte, "base64url").toString("utf8"),
    );
    if (typeof dados !== "object" || dados === null) throw new Error();
    return dados as Record<string, unknown>;
  } catch {
    throw new IdTokenInvalido("formato");
  }
}

export function validarIdToken(
  idToken: string,
  o: { jwks: Jwks; clientId: string; nonce?: string; agora?: Date },
): Identidade {
  const partes = idToken.split(".");
  if (partes.length !== 3) throw new IdTokenInvalido("formato");
  const [cabecalhoB64, corpoB64, assinaturaB64] = partes;

  const cabecalho = ler(cabecalhoB64);
  const alg = cabecalho.alg;
  // Lista fechada. "none" e HS256 (que aceitaria a chave pública como
  // segredo) não entram.
  if (alg !== "RS256" && alg !== "ES256") {
    throw new IdTokenInvalido("algoritmo não aceito");
  }

  const chave = cabecalho.kid
    ? o.jwks.keys.find((k) => k.kid === cabecalho.kid)
    : o.jwks.keys.length === 1
      ? o.jwks.keys[0]
      : undefined;
  if (!chave) throw new IdTokenInvalido("chave desconhecida");

  let confere = false;
  try {
    const publica = createPublicKey({ key: chave, format: "jwk" });
    confere = verify(
      "sha256",
      Buffer.from(`${cabecalhoB64}.${corpoB64}`),
      alg === "ES256" ? { key: publica, dsaEncoding: "ieee-p1363" } : publica,
      Buffer.from(assinaturaB64, "base64url"),
    );
  } catch {
    confere = false;
  }
  if (!confere) throw new IdTokenInvalido("assinatura");

  const corpo = ler(corpoB64);
  if (corpo.iss !== EMISSOR) throw new IdTokenInvalido("emissor");

  const aud = corpo.aud;
  const audienciaConfere =
    aud === o.clientId || (Array.isArray(aud) && aud.includes(o.clientId));
  if (!audienciaConfere) throw new IdTokenInvalido("audiência");

  const agora = Math.floor((o.agora ?? new Date()).getTime() / 1000);
  if (typeof corpo.exp !== "number" || corpo.exp <= agora) {
    throw new IdTokenInvalido("vencido");
  }
  if (o.nonce !== undefined && corpo.nonce !== o.nonce) {
    throw new IdTokenInvalido("nonce");
  }
  if (typeof corpo.sub !== "string" || !corpo.sub) {
    throw new IdTokenInvalido("sem sujeito");
  }

  return {
    sujeito: corpo.sub,
    email: typeof corpo.email === "string" ? corpo.email : null,
  };
}

type Buscar = typeof fetch;
const LIMITE_MS = 10_000;

/** De onde vêm as chaves e o endereço de revogação. Nunca escritos no código. */
export async function buscarDescoberta(
  buscar: Buscar = fetch,
): Promise<{ jwksUri: string; enderecoDeRevogacao: string | null }> {
  const resposta = await buscar(URL_DESCOBERTA, {
    signal: AbortSignal.timeout(LIMITE_MS),
    redirect: "error",
  });
  if (!resposta.ok) throw new Error("descoberta da OpenAI indisponível");
  const dados = (await resposta.json()) as Record<string, unknown>;
  if (
    dados.issuer !== EMISSOR ||
    typeof dados.jwks_uri !== "string" ||
    !dados.jwks_uri.startsWith("https://")
  ) {
    throw new Error("descoberta da OpenAI em formato inesperado");
  }
  return {
    jwksUri: dados.jwks_uri,
    enderecoDeRevogacao:
      typeof dados.revocation_endpoint === "string" &&
      dados.revocation_endpoint.startsWith("https://")
        ? dados.revocation_endpoint
        : null,
  };
}

export async function buscarJwks(
  jwksUri: string,
  buscar: Buscar = fetch,
): Promise<Jwks> {
  const resposta = await buscar(jwksUri, {
    signal: AbortSignal.timeout(LIMITE_MS),
    redirect: "error",
  });
  if (!resposta.ok) throw new Error("chaves da OpenAI indisponíveis");
  const dados = (await resposta.json()) as { keys?: unknown };
  if (!Array.isArray(dados.keys)) {
    throw new Error("chaves da OpenAI em formato inesperado");
  }
  return { keys: dados.keys as ChaveJwk[] };
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/id-token.test.ts`
Expected: PASS, todos os testes.

- [ ] **Step 6: Commit**

```bash
git add src/server/ia/chatgpt-plano/id-token.ts src/server/ia/chatgpt-plano/id-token.test.ts src/server/ia/chatgpt-plano/integracao/chaves-de-teste.ts
git commit -m "feat(duke): validação do ID token contra as chaves da OpenAI" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 5: O registro de credencial e o cofre

**Files:**

- Create: `src/server/ia/chatgpt-plano/registro.ts`
- Create: `src/server/ia/chatgpt-plano/cofre.ts`
- Modify: `src/server/ia/chatgpt-plano/integracao/chaves-de-teste.ts` (acrescenta `registroDeTeste`)
- Test: `src/server/ia/chatgpt-plano/registro.test.ts`
- Test: `src/server/ia/chatgpt-plano/cofre.test.ts`

**Interfaces:**

- Consumes: `CLIENTE_DE_REGISTRO`, `EMISSOR`, `ESCOPOS` de `./constantes`; `RespostaDeTokens` de `./tokens`; `Identidade` de `./id-token`; `assinarIdToken` de `./integracao/chaves-de-teste`.
- Produces:
  - `registro.ts`: `registroDeCredencial` (esquema Zod estrito); `type RegistroDeCredencial`; `montarRegistro(d: { tokens: RespostaDeTokens; identidade: Identidade; clientId: string; hostId: string; agora: Date }): RegistroDeCredencial`.
  - `cofre.ts`: `type EscopoDoCofre = { organizacaoId: string; usuarioId: string; conexaoId: string }`; `class CofreIndisponivel`; `class CredencialIlegivel`; `cifrar(escopo: EscopoDoCofre, texto: string, env?: Record<string, string | undefined>): string`; `decifrar(escopo: EscopoDoCofre, cifrado: string, env?: Record<string, string | undefined>): string`.
  - `chaves-de-teste.ts`: `registroDeTeste(sobre?: Partial<RegistroDeCredencial>): RegistroDeCredencial`.

- [ ] **Step 1: Escrever os testes que falham**

Create `src/server/ia/chatgpt-plano/registro.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assinarIdToken, registroDeTeste } from "./integracao/chaves-de-teste";
import { montarRegistro, registroDeCredencial } from "./registro";

describe("o registro de credencial", () => {
  it("aceita o registro completo", () => {
    assert.equal(
      registroDeCredencial.safeParse(registroDeTeste()).success,
      true,
    );
  });

  it("recusa o client_id de registro, campo sobrando e token curto", () => {
    const recusa = (dados: unknown) =>
      assert.equal(registroDeCredencial.safeParse(dados).success, false);
    recusa(registroDeTeste({ client_id: "dynamic_agent_client" }));
    recusa({ ...registroDeTeste(), extra: 1 });
    recusa(registroDeTeste({ access_token: "curto" }));
    recusa(registroDeTeste({ ext_agent_host_id: "meu-notebook" }));
    recusa(registroDeTeste({ scopes: [] }));
  });

  it("é montado a partir da resposta de tokens e da identidade validada", () => {
    const agora = new Date("2026-12-30T12:00:00.000Z");
    const idToken = assinarIdToken();
    const registro = montarRegistro({
      tokens: {
        accessToken: "a".repeat(40),
        refreshToken: "r".repeat(40),
        idToken,
        expiraEmSegundos: 3600,
        escopos: ["openid", "chatgpt.tokens.use.direct"],
        renovarAPartirDe: new Date("2026-12-30T12:50:00.000Z"),
      },
      identidade: { sujeito: "sujeito-1", email: "dono@exemplo.test" },
      clientId: "oaiapp_abc",
      hostId: "urn:uuid:11111111-1111-4111-8111-111111111111",
      agora,
    });
    assert.deepEqual(registro, {
      email: "dono@exemplo.test",
      issuer: "https://auth.openai.com",
      subject: "sujeito-1",
      client_id: "oaiapp_abc",
      ext_agent_host_id: "urn:uuid:11111111-1111-4111-8111-111111111111",
      id_token: idToken,
      access_token: "a".repeat(40),
      refresh_token: "r".repeat(40),
      token_type: "Bearer",
      expires_in: 3600,
      scopes: ["openid", "chatgpt.tokens.use.direct"],
      saved_at: "2026-12-30T12:00:00.000Z",
      earliest_refresh_at: "2026-12-30T12:50:00.000Z",
    });
    assert.equal(registroDeCredencial.safeParse(registro).success, true);
  });

  it("sem ID token na resposta, não monta", () => {
    assert.throws(() =>
      montarRegistro({
        tokens: {
          accessToken: "a".repeat(40),
          refreshToken: "r".repeat(40),
          idToken: null,
          expiraEmSegundos: 3600,
          escopos: ["openid"],
          renovarAPartirDe: null,
        },
        identidade: { sujeito: "s", email: null },
        clientId: "oaiapp_abc",
        hostId: "urn:uuid:11111111-1111-4111-8111-111111111111",
        agora: new Date(),
      }),
    );
  });
});
```

Create `src/server/ia/chatgpt-plano/cofre.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CofreIndisponivel,
  CredencialIlegivel,
  cifrar,
  decifrar,
} from "./cofre";

const env = { AUTH_SECRET: "segredo-de-teste-com-mais-de-trinta-e-dois" };
const escopo = { organizacaoId: "org-1", usuarioId: "u-1", conexaoId: "c-1" };

describe("o cofre", () => {
  it("devolve o que guardou, e o cifrado não mostra o texto", () => {
    const cifrado = cifrar(escopo, "token-secreto-123", env);
    assert.ok(!cifrado.includes("token-secreto-123"));
    assert.equal(decifrar(escopo, cifrado, env), "token-secreto-123");
  });

  it("cifrar duas vezes o mesmo texto dá resultados diferentes", () => {
    assert.notEqual(cifrar(escopo, "x", env), cifrar(escopo, "x", env));
  });

  it("não decifra com outra organização, outro usuário ou outra conexão", () => {
    const cifrado = cifrar(escopo, "token", env);
    for (const outro of [
      { ...escopo, organizacaoId: "org-2" },
      { ...escopo, usuarioId: "u-2" },
      { ...escopo, conexaoId: "c-2" },
    ]) {
      assert.throws(() => decifrar(outro, cifrado, env), CredencialIlegivel);
    }
  });

  it("não decifra texto adulterado nem com outra chave", () => {
    const cifrado = cifrar(escopo, "token", env);
    const adulterado =
      cifrado.slice(0, -2) + (cifrado.endsWith("A") ? "B" : "A");
    assert.throws(() => decifrar(escopo, adulterado, env), CredencialIlegivel);
    assert.throws(
      () =>
        decifrar(escopo, cifrado, {
          AUTH_SECRET: "outro-segredo-tambem-com-mais-de-trinta-e-dois",
        }),
      CredencialIlegivel,
    );
  });

  it("DUKE_CREDENTIAL_KEY tem precedência sobre AUTH_SECRET", () => {
    const comChave = {
      ...env,
      DUKE_CREDENTIAL_KEY: "chave-propria-do-duke-com-trinta-e-dois-ou-mais",
    };
    const cifrado = cifrar(escopo, "token", comChave);
    assert.throws(() => decifrar(escopo, cifrado, env), CredencialIlegivel);
    assert.equal(decifrar(escopo, cifrado, comChave), "token");
  });

  it("sem segredo, ou com segredo curto, o cofre fica indisponível", () => {
    assert.throws(() => cifrar(escopo, "x", {}), CofreIndisponivel);
    assert.throws(
      () => cifrar(escopo, "x", { AUTH_SECRET: "curto" }),
      CofreIndisponivel,
    );
    assert.throws(() => decifrar(escopo, "abc", {}), CofreIndisponivel);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/registro.test.ts src/server/ia/chatgpt-plano/cofre.test.ts`
Expected: FAIL, com erros de módulo não encontrado para `./registro` e `./cofre`.

- [ ] **Step 3: Implementar o registro**

Create `src/server/ia/chatgpt-plano/registro.ts`:

```ts
import { z } from "zod";

import { CLIENTE_DE_REGISTRO, EMISSOR } from "./constantes";
import type { Identidade } from "./id-token";
import type { RespostaDeTokens } from "./tokens";

/**
 * O REGISTRO DE CREDENCIAL — o formato que sai do computador do dono e entra
 * no servidor. Segue o registro local que a documentação da OpenAI descreve.
 *
 * Estrito: campo sobrando é recusado. O que atravessa de uma máquina para a
 * outra é exatamente isto, e nada mais.
 */

const token = z.string().min(20).max(16_384);

export const registroDeCredencial = z
  .object({
    email: z.string().max(320).nullable(),
    issuer: z.literal(EMISSOR),
    subject: z.string().min(1).max(255),
    client_id: z
      .string()
      .min(1)
      .max(255)
      .refine(
        (valor) => valor !== CLIENTE_DE_REGISTRO,
        "o client_id guardado é o emitido, nunca o de registro",
      ),
    ext_agent_host_id: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/),
    id_token: token,
    access_token: token,
    refresh_token: token,
    token_type: z.literal("Bearer"),
    expires_in: z.number().int().min(1).max(86_400),
    scopes: z.array(z.string().min(1).max(100)).min(1).max(20),
    saved_at: z.iso.datetime(),
    earliest_refresh_at: z.iso.datetime().nullable().optional(),
  })
  .strict();

export type RegistroDeCredencial = z.infer<typeof registroDeCredencial>;

export function montarRegistro(d: {
  tokens: RespostaDeTokens;
  identidade: Identidade;
  clientId: string;
  hostId: string;
  agora: Date;
}): RegistroDeCredencial {
  if (!d.tokens.idToken) {
    throw new Error("a resposta de tokens veio sem ID token");
  }
  return registroDeCredencial.parse({
    email: d.identidade.email,
    issuer: EMISSOR,
    subject: d.identidade.sujeito,
    client_id: d.clientId,
    ext_agent_host_id: d.hostId,
    id_token: d.tokens.idToken,
    access_token: d.tokens.accessToken,
    refresh_token: d.tokens.refreshToken,
    token_type: "Bearer",
    expires_in: d.tokens.expiraEmSegundos,
    scopes: d.tokens.escopos,
    saved_at: d.agora.toISOString(),
    earliest_refresh_at: d.tokens.renovarAPartirDe?.toISOString() ?? null,
  });
}
```

- [ ] **Step 4: Acrescentar o registro de teste**

Em `src/server/ia/chatgpt-plano/integracao/chaves-de-teste.ts`, troque a linha de import das constantes e acrescente o import do tipo e a função no fim do arquivo:

```ts
import { EMISSOR, ESCOPOS } from "../constantes";
import type { Jwks } from "../id-token";
import type { RegistroDeCredencial } from "../registro";
```

```ts
/** Um registro completo e válido, com um ID token assinado pela chave de teste. */
export function registroDeTeste(
  sobre: Partial<RegistroDeCredencial> = {},
): RegistroDeCredencial {
  return {
    email: "dono@exemplo.test",
    issuer: EMISSOR,
    subject: "sujeito-de-teste",
    client_id: "oaiapp_teste",
    ext_agent_host_id: "urn:uuid:11111111-1111-4111-8111-111111111111",
    id_token: assinarIdToken(),
    access_token: `acesso-${"a".repeat(40)}`,
    refresh_token: `renovacao-${"r".repeat(40)}`,
    token_type: "Bearer",
    expires_in: 3600,
    scopes: [...ESCOPOS],
    saved_at: new Date().toISOString(),
    ...sobre,
  };
}
```

- [ ] **Step 5: Implementar o cofre**

Create `src/server/ia/chatgpt-plano/cofre.ts`:

```ts
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";

/**
 * O COFRE — onde os tokens do ChatGPT ficam ilegíveis.
 *
 * AES-256-GCM, no mesmo padrão das credenciais de canal do atendimento. Duas
 * coisas amarram cada token ao seu lugar:
 *
 *   a chave    deriva de `DUKE_CREDENTIAL_KEY` (ou de `AUTH_SECRET`) com um
 *              rótulo próprio — a mesma semente não abre o cofre de outro
 *              módulo;
 *   o escopo   organização, usuário e conexão entram como dado autenticado:
 *              um token copiado para outra linha do banco não decifra.
 *
 * Trocar `AUTH_SECRET` sem preservar a chave efetiva torna o cofre ilegível.
 * O efeito é o dono precisar entrar de novo, nunca um token exposto.
 */

type Ambiente = Record<string, string | undefined>;

export type EscopoDoCofre = {
  organizacaoId: string;
  usuarioId: string;
  conexaoId: string;
};

export class CofreIndisponivel extends Error {
  constructor() {
    super("o cofre do Duke não tem chave configurada");
    this.name = "CofreIndisponivel";
  }
}

export class CredencialIlegivel extends Error {
  constructor() {
    super("a credencial guardada não pôde ser lida");
    this.name = "CredencialIlegivel";
  }
}

const ROTULO = "tetteo:duke-chatgpt:v1";
const TAMANHO_MINIMO = 32;

function chave(env: Ambiente): Buffer {
  const semente = env.DUKE_CREDENTIAL_KEY?.trim() || env.AUTH_SECRET;
  if (!semente || semente.length < TAMANHO_MINIMO)
    throw new CofreIndisponivel();
  return createHmac("sha256", semente).update(ROTULO).digest();
}

const amarra = (escopo: EscopoDoCofre) =>
  Buffer.from(
    JSON.stringify([escopo.organizacaoId, escopo.usuarioId, escopo.conexaoId]),
  );

export function cifrar(
  escopo: EscopoDoCofre,
  texto: string,
  env: Ambiente = process.env,
): string {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave(env), iv);
  cifra.setAAD(amarra(escopo));
  const dados = Buffer.concat([cifra.update(texto, "utf8"), cifra.final()]);
  return Buffer.concat([iv, cifra.getAuthTag(), dados]).toString("base64url");
}

export function decifrar(
  escopo: EscopoDoCofre,
  cifrado: string,
  env: Ambiente = process.env,
): string {
  // Fora do `try`: chave faltando é configuração, não credencial estragada.
  const segredo = chave(env);
  try {
    const dados = Buffer.from(cifrado, "base64url");
    const cifra = createDecipheriv(
      "aes-256-gcm",
      segredo,
      dados.subarray(0, 12),
    );
    cifra.setAAD(amarra(escopo));
    cifra.setAuthTag(dados.subarray(12, 28));
    return Buffer.concat([
      cifra.update(dados.subarray(28)),
      cifra.final(),
    ]).toString("utf8");
  } catch {
    throw new CredencialIlegivel();
  }
}
```

- [ ] **Step 6: Rodar e ver passar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/registro.test.ts src/server/ia/chatgpt-plano/cofre.test.ts src/server/ia/chatgpt-plano/id-token.test.ts`
Expected: PASS nos três arquivos.

- [ ] **Step 7: Commit**

```bash
git add src/server/ia/chatgpt-plano/registro.ts src/server/ia/chatgpt-plano/registro.test.ts src/server/ia/chatgpt-plano/cofre.ts src/server/ia/chatgpt-plano/cofre.test.ts src/server/ia/chatgpt-plano/integracao/chaves-de-teste.ts
git commit -m "feat(duke): registro de credencial e cofre cifrado" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 6: A conexão no banco

**Files:**

- Create: `src/server/ia/chatgpt-plano/conexao.ts`
- Test: `src/server/ia/chatgpt-plano/conexao.integracao.ts`

**Interfaces:**

- Consumes: `db`; `cifrar`, `EscopoDoCofre` de `./cofre`; `Identidade` de `./id-token`; `RegistroDeCredencial` de `./registro`; `criarCenario`, `limparBanco`, `registroDeTeste`.
- Produces: `class DukeJaTemDono extends Error`; `type ConexaoDoDuke = { id: string; organizacaoId: string; usuarioId: string; email: string | null; clientId: string; escopos: string[]; expiraEm: Date; renovarAPartirDe: Date | null; renovadoEm: Date | null; modelo: string | null; situacao: "ATIVA" | "PRECISA_ENTRAR" | "DESCONECTADA"; ultimoErro: string | null }`; `gravarImportacao(d: { organizacaoId: string; usuarioId: string; registro: RegistroDeCredencial; identidade: Identidade }): Promise<{ id: string; criada: boolean }>`; `conexaoDaOrganizacao(organizacaoId: string): Promise<ConexaoDoDuke | null>`.

- [ ] **Step 1: Escrever o teste que falha**

Create `src/server/ia/chatgpt-plano/conexao.integracao.ts`:

```ts
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";

import { decifrar } from "./cofre";
import {
  DukeJaTemDono,
  conexaoDaOrganizacao,
  gravarImportacao,
} from "./conexao";
import { criarCenario, limparBanco } from "./integracao/cenario";
import { registroDeTeste } from "./integracao/chaves-de-teste";

let c: Awaited<ReturnType<typeof criarCenario>>;
const identidade = { sujeito: "sujeito-de-teste", email: "dono@exemplo.test" };

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
});

after(async () => {
  await db.$disconnect();
});

describe("a conexão do Duke com o ChatGPT", () => {
  test("a primeira importação cria a conexão, com os tokens cifrados", async () => {
    const registro = registroDeTeste();
    const r = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro,
      identidade,
    });
    assert.equal(r.criada, true);

    const linha = await db.dukeConexaoChatgpt.findUniqueOrThrow({
      where: { id: r.id },
    });
    assert.equal(linha.organizacaoId, c.org.id);
    assert.equal(linha.usuarioId, c.diretor.id);
    assert.equal(linha.clientId, "oaiapp_teste");
    assert.equal(linha.sujeito, "sujeito-de-teste");
    assert.equal(linha.situacao, "ATIVA");
    assert.equal(linha.renovadoEm, null);
    assert.equal(linha.modelo, null);
    assert.ok(linha.escopos.includes("chatgpt.tokens.use.direct"));
    assert.equal(
      linha.expiraEm.getTime(),
      Date.parse(registro.saved_at) + 3600 * 1000,
    );

    // Nada em claro no banco.
    const tudo = JSON.stringify(linha);
    assert.ok(!tudo.includes(registro.access_token));
    assert.ok(!tudo.includes(registro.refresh_token));
    assert.ok(!tudo.includes(registro.id_token));

    // E o cofre devolve o que entrou.
    const escopo = {
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      conexaoId: r.id,
    };
    assert.equal(
      decifrar(escopo, linha.accessTokenCifrado),
      registro.access_token,
    );
    assert.equal(
      decifrar(escopo, linha.refreshTokenCifrado),
      registro.refresh_token,
    );
  });

  test("a auditoria registra a importação, sem nenhum token", async () => {
    const registro = registroDeTeste();
    const r = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro,
      identidade,
    });
    const linhas = await db.auditoria.findMany({
      where: { entidade: "DukeConexaoChatgpt", entidadeId: r.id },
    });
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0].acao, "CRIOU");
    assert.equal(linhas[0].usuarioId, c.diretor.id);
    const texto = JSON.stringify(linhas[0]);
    assert.ok(!texto.includes(registro.access_token));
    assert.ok(!texto.includes(registro.refresh_token));
    assert.ok(!texto.includes(registro.id_token));
  });

  test("o mesmo dono importando de novo atualiza a mesma linha e mantém o modelo", async () => {
    const primeira = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: registroDeTeste(),
      identidade,
    });
    await db.dukeConexaoChatgpt.update({
      where: { id: primeira.id },
      data: {
        modelo: "modelo-escolhido",
        situacao: "PRECISA_ENTRAR",
        ultimoErro: "invalid_grant",
        renovadoEm: new Date(),
      },
    });

    const novo = registroDeTeste({ access_token: `outro-${"b".repeat(40)}` });
    const segunda = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: novo,
      identidade,
    });
    assert.equal(segunda.criada, false);
    assert.equal(segunda.id, primeira.id);
    assert.equal(await db.dukeConexaoChatgpt.count(), 1);

    const linha = await db.dukeConexaoChatgpt.findUniqueOrThrow({
      where: { id: primeira.id },
    });
    assert.equal(linha.modelo, "modelo-escolhido");
    assert.equal(linha.situacao, "ATIVA");
    assert.equal(linha.ultimoErro, null);
    assert.equal(linha.renovadoEm, null);
    assert.equal(
      decifrar(
        {
          organizacaoId: c.org.id,
          usuarioId: c.diretor.id,
          conexaoId: linha.id,
        },
        linha.accessTokenCifrado,
      ),
      novo.access_token,
    );
  });

  test("outra pessoa não toma o Duke de quem já é dono", async () => {
    const r = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: registroDeTeste(),
      identidade,
    });
    await assert.rejects(
      gravarImportacao({
        organizacaoId: c.org.id,
        usuarioId: c.outroDiretor.id,
        registro: registroDeTeste(),
        identidade,
      }),
      DukeJaTemDono,
    );
    const linha = await db.dukeConexaoChatgpt.findUniqueOrThrow({
      where: { id: r.id },
    });
    assert.equal(linha.usuarioId, c.diretor.id);
  });

  test("a leitura da conexão nunca traz token nem texto cifrado", async () => {
    assert.equal(await conexaoDaOrganizacao(c.org.id), null);
    await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: registroDeTeste(),
      identidade,
    });
    const conexao = await conexaoDaOrganizacao(c.org.id);
    assert.ok(conexao);
    assert.deepEqual(Object.keys(conexao).sort(), [
      "clientId",
      "email",
      "escopos",
      "expiraEm",
      "id",
      "modelo",
      "organizacaoId",
      "renovadoEm",
      "renovarAPartirDe",
      "situacao",
      "ultimoErro",
      "usuarioId",
    ]);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/server/ia/chatgpt-plano/conexao.integracao.ts`
Expected: FAIL, com erro de módulo não encontrado para `./conexao`.

- [ ] **Step 3: Implementar**

Create `src/server/ia/chatgpt-plano/conexao.ts`:

```ts
import { randomUUID } from "node:crypto";

import { db } from "@/server/db";

import { cifrar, type EscopoDoCofre } from "./cofre";
import type { Identidade } from "./id-token";
import type { RegistroDeCredencial } from "./registro";

/**
 * A CONEXÃO DO DUKE COM O CHATGPT, no banco.
 *
 * Uma por organização, com um dono. Quem decide SE a pessoa pode ser dona é o
 * App (`modules/duke`); aqui mora só a regra que não depende de permissão:
 * um Duke que já tem dono não muda de mão por importação.
 */

export class DukeJaTemDono extends Error {
  constructor() {
    super("o Duke desta organização já pertence a outra pessoa");
    this.name = "DukeJaTemDono";
  }
}

/** O que se pode ler da conexão. Nenhum token, nenhum texto cifrado. */
const CAMPOS = {
  id: true,
  organizacaoId: true,
  usuarioId: true,
  email: true,
  clientId: true,
  escopos: true,
  expiraEm: true,
  renovarAPartirDe: true,
  renovadoEm: true,
  modelo: true,
  situacao: true,
  ultimoErro: true,
} as const;

export type ConexaoDoDuke = {
  id: string;
  organizacaoId: string;
  usuarioId: string;
  email: string | null;
  clientId: string;
  escopos: string[];
  expiraEm: Date;
  renovarAPartirDe: Date | null;
  renovadoEm: Date | null;
  modelo: string | null;
  situacao: "ATIVA" | "PRECISA_ENTRAR" | "DESCONECTADA";
  ultimoErro: string | null;
};

export async function gravarImportacao(d: {
  organizacaoId: string;
  usuarioId: string;
  registro: RegistroDeCredencial;
  identidade: Identidade;
}): Promise<{ id: string; criada: boolean }> {
  return db.$transaction(async (tx) => {
    // Duas importações juntas não criam dois Dukes nem dois donos.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:conexao:${d.organizacaoId}`}, 0))`;

    const atual = await tx.dukeConexaoChatgpt.findUnique({
      where: { organizacaoId: d.organizacaoId },
      select: { id: true, usuarioId: true },
    });
    if (atual && atual.usuarioId !== d.usuarioId) throw new DukeJaTemDono();

    const id = atual?.id ?? randomUUID();
    const escopo: EscopoDoCofre = {
      organizacaoId: d.organizacaoId,
      usuarioId: d.usuarioId,
      conexaoId: id,
    };
    const dados = {
      emissor: d.registro.issuer,
      sujeito: d.identidade.sujeito,
      email: d.identidade.email ?? d.registro.email,
      clientId: d.registro.client_id,
      escopos: d.registro.scopes,
      accessTokenCifrado: cifrar(escopo, d.registro.access_token),
      refreshTokenCifrado: cifrar(escopo, d.registro.refresh_token),
      idTokenCifrado: cifrar(escopo, d.registro.id_token),
      expiraEm: new Date(
        Date.parse(d.registro.saved_at) + d.registro.expires_in * 1000,
      ),
      renovarAPartirDe: d.registro.earliest_refresh_at
        ? new Date(d.registro.earliest_refresh_at)
        : null,
      // Vazio de propósito: quem renova daqui em diante é o servidor.
      renovadoEm: null,
      situacao: "ATIVA" as const,
      ultimoErro: null,
    };

    if (atual) {
      await tx.dukeConexaoChatgpt.update({ where: { id }, data: dados });
    } else {
      await tx.dukeConexaoChatgpt.create({
        data: {
          id,
          organizacaoId: d.organizacaoId,
          usuarioId: d.usuarioId,
          ...dados,
        },
      });
    }

    await tx.auditoria.create({
      data: {
        organizacaoId: d.organizacaoId,
        usuarioId: d.usuarioId,
        entidade: "DukeConexaoChatgpt",
        entidadeId: id,
        acao: atual ? "ALTEROU" : "CRIOU",
        // Só o que identifica a conexão. Token nunca entra na auditoria.
        valoresDepois: {
          origem: "importacao",
          clientId: d.registro.client_id,
          sujeito: d.identidade.sujeito,
          escopos: d.registro.scopes,
        },
      },
    });

    return { id, criada: !atual };
  });
}

export async function conexaoDaOrganizacao(
  organizacaoId: string,
): Promise<ConexaoDoDuke | null> {
  return db.dukeConexaoChatgpt.findUnique({
    where: { organizacaoId },
    select: CAMPOS,
  });
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/server/ia/chatgpt-plano/conexao.integracao.ts`
Expected: PASS, 5 testes.

- [ ] **Step 5: Commit**

```bash
git add src/server/ia/chatgpt-plano/conexao.ts src/server/ia/chatgpt-plano/conexao.integracao.ts
git commit -m "feat(duke): gravação da conexão com um dono por organização" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 7: A renovação, com uma por vez, e o relógio que mantém a sessão viva

**Files:**

- Create: `src/server/ia/chatgpt-plano/renovacao.ts`
- Create: `src/server/ia/chatgpt-plano/relogio.ts`
- Test: `src/server/ia/chatgpt-plano/renovacao.integracao.ts`

**Interfaces:**

- Consumes: `db`; `cifrar`, `decifrar` de `./cofre`; `ErroDeTokens`, `renovarTokens`, `RespostaDeTokens` de `./tokens`; `gravarImportacao` de `./conexao`.
- Produces:
  - `renovacao.ts`: `MARGEM_MS` (10 minutos); `INTERVALO_DE_VIDA_MS` (24 horas); `class SemConexao`; `class ConexaoPrecisaEntrar`; `class OpenAiIndisponivel`; `type DependenciasDaRenovacao = { agora?: () => Date; renovar?: (d: { clientId: string; refreshToken: string }) => Promise<RespostaDeTokens> }`; `tokenDeAcesso(conexaoId: string, opcoes?: { forcar?: boolean }, deps?: DependenciasDaRenovacao): Promise<string>`; `manterSessaoViva(deps?: DependenciasDaRenovacao): Promise<{ conexaoId: string; resultado: "renovada" | "em-dia" | "precisa-entrar" | "indisponivel" }[]>`.
  - `relogio.ts`: `iniciarRelogioDoDuke(): void`.

- [ ] **Step 1: Escrever o teste que falha**

Create `src/server/ia/chatgpt-plano/renovacao.integracao.ts`:

```ts
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";

import { decifrar } from "./cofre";
import { gravarImportacao } from "./conexao";
import { criarCenario, limparBanco } from "./integracao/cenario";
import { registroDeTeste } from "./integracao/chaves-de-teste";
import {
  ConexaoPrecisaEntrar,
  OpenAiIndisponivel,
  SemConexao,
  manterSessaoViva,
  tokenDeAcesso,
} from "./renovacao";
import { ErroDeTokens, type RespostaDeTokens } from "./tokens";

const AGORA = new Date("2026-12-30T12:00:00.000Z");
const agora = () => AGORA;
const emMinutos = (minutos: number) =>
  new Date(AGORA.getTime() + minutos * 60_000);

let c: Awaited<ReturnType<typeof criarCenario>>;
let conexaoId: string;
let original: ReturnType<typeof registroDeTeste>;

/** Um renovador de mentira: conta as chamadas e devolve tokens novos. */
function renovador(espera = 0) {
  const chamadas: { clientId: string; refreshToken: string }[] = [];
  const renovar = async (d: { clientId: string; refreshToken: string }) => {
    chamadas.push(d);
    if (espera) await new Promise((r) => setTimeout(r, espera));
    const n = chamadas.length;
    return {
      accessToken: `acesso-novo-${n}-${"x".repeat(30)}`,
      refreshToken: `renovacao-nova-${n}-${"y".repeat(30)}`,
      idToken: null,
      expiraEmSegundos: 3600,
      escopos: [],
      renovarAPartirDe: emMinutos(50),
    } satisfies RespostaDeTokens;
  };
  return { renovar, chamadas };
}

async function ajustar(dados: {
  expiraEm?: Date;
  renovarAPartirDe?: Date | null;
  renovadoEm?: Date | null;
}) {
  await db.dukeConexaoChatgpt.update({ where: { id: conexaoId }, data: dados });
}

const linha = () =>
  db.dukeConexaoChatgpt.findUniqueOrThrow({ where: { id: conexaoId } });

function escopo() {
  return { organizacaoId: c.org.id, usuarioId: c.diretor.id, conexaoId };
}

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
  original = registroDeTeste();
  const r = await gravarImportacao({
    organizacaoId: c.org.id,
    usuarioId: c.diretor.id,
    registro: original,
    identidade: { sujeito: "sujeito-de-teste", email: "dono@exemplo.test" },
  });
  conexaoId = r.id;
});

after(async () => {
  await db.$disconnect();
});

describe("o token de acesso", () => {
  test("ainda válido: devolve o guardado, sem falar com a OpenAI", async () => {
    await ajustar({ expiraEm: emMinutos(40) });
    const r = renovador();
    assert.equal(
      await tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar }),
      original.access_token,
    );
    assert.equal(r.chamadas.length, 0);
  });

  test("a menos de 10 minutos de vencer: renova e grava tudo junto", async () => {
    await ajustar({ expiraEm: emMinutos(5), renovarAPartirDe: emMinutos(-5) });
    const r = renovador();
    const token = await tokenDeAcesso(
      conexaoId,
      {},
      { agora, renovar: r.renovar },
    );
    assert.match(token, /^acesso-novo-1-/);
    assert.equal(r.chamadas.length, 1);
    assert.equal(r.chamadas[0].clientId, "oaiapp_teste");
    assert.equal(r.chamadas[0].refreshToken, original.refresh_token);

    const l = await linha();
    assert.equal(decifrar(escopo(), l.accessTokenCifrado), token);
    assert.match(
      decifrar(escopo(), l.refreshTokenCifrado),
      /^renovacao-nova-1-/,
    );
    assert.equal(l.expiraEm.getTime(), emMinutos(60).getTime());
    assert.equal(l.renovarAPartirDe?.getTime(), emMinutos(50).getTime());
    assert.equal(l.renovadoEm?.getTime(), AGORA.getTime());
    // Renovação sem `scope` na resposta mantém os escopos que já havia.
    assert.ok(l.escopos.includes("chatgpt.tokens.use.direct"));
    // Sem ID token novo, o antigo fica.
    assert.equal(decifrar(escopo(), l.idTokenCifrado!), original.id_token);
  });

  test("respeita earliest_refresh_at enquanto o acesso ainda vale", async () => {
    await ajustar({ expiraEm: emMinutos(5), renovarAPartirDe: emMinutos(3) });
    const r = renovador();
    assert.equal(
      await tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar }),
      original.access_token,
    );
    assert.equal(
      await tokenDeAcesso(
        conexaoId,
        { forcar: true },
        { agora, renovar: r.renovar },
      ),
      original.access_token,
    );
    assert.equal(r.chamadas.length, 0);
  });

  test("vencido renova mesmo antes de earliest_refresh_at", async () => {
    await ajustar({ expiraEm: emMinutos(-1), renovarAPartirDe: emMinutos(3) });
    const r = renovador();
    await tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar });
    assert.equal(r.chamadas.length, 1);
  });

  test("forçado, renova mesmo com o acesso em dia", async () => {
    await ajustar({ expiraEm: emMinutos(40), renovarAPartirDe: emMinutos(-5) });
    const r = renovador();
    const token = await tokenDeAcesso(
      conexaoId,
      { forcar: true },
      { agora, renovar: r.renovar },
    );
    assert.match(token, /^acesso-novo-1-/);
    assert.equal(r.chamadas.length, 1);
  });

  test("dois pedidos ao mesmo tempo fazem UMA renovação", async () => {
    await ajustar({ expiraEm: emMinutos(-1) });
    const r = renovador(150);
    const [a, b] = await Promise.all([
      tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar }),
      tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar }),
    ]);
    assert.equal(r.chamadas.length, 1);
    assert.equal(a, b);
  });

  test("erro definitivo marca 'precisa entrar' e não tenta de novo", async () => {
    await ajustar({ expiraEm: emMinutos(-1) });
    let chamadas = 0;
    const renovar = async (): Promise<RespostaDeTokens> => {
      chamadas++;
      throw new ErroDeTokens("refresh_token_reused", true);
    };
    await assert.rejects(
      tokenDeAcesso(conexaoId, {}, { agora, renovar }),
      ConexaoPrecisaEntrar,
    );
    const l = await linha();
    assert.equal(l.situacao, "PRECISA_ENTRAR");
    assert.equal(l.ultimoErro, "refresh_token_reused");
    await assert.rejects(
      tokenDeAcesso(conexaoId, {}, { agora, renovar }),
      ConexaoPrecisaEntrar,
    );
    assert.equal(chamadas, 1);
  });

  test("erro passageiro mantém a credencial e a situação", async () => {
    await ajustar({ expiraEm: emMinutos(-1) });
    const renovar = async (): Promise<RespostaDeTokens> => {
      throw new ErroDeTokens("http_503", false);
    };
    await assert.rejects(
      tokenDeAcesso(conexaoId, {}, { agora, renovar }),
      OpenAiIndisponivel,
    );
    const l = await linha();
    assert.equal(l.situacao, "ATIVA");
    assert.equal(
      decifrar(escopo(), l.refreshTokenCifrado),
      original.refresh_token,
    );
  });

  test("conexão que não existe", async () => {
    await assert.rejects(
      tokenDeAcesso("nao-existe", {}, { agora, renovar: renovador().renovar }),
      SemConexao,
    );
  });
});

describe("manter a sessão viva", () => {
  test("recém-importada (nunca renovada pelo servidor): renova", async () => {
    await ajustar({ expiraEm: emMinutos(40), renovarAPartirDe: emMinutos(-5) });
    const r = renovador();
    assert.deepEqual(await manterSessaoViva({ agora, renovar: r.renovar }), [
      { conexaoId, resultado: "renovada" },
    ]);
    assert.equal(r.chamadas.length, 1);
  });

  test("renovada há 1 hora: em dia; há 25 horas: renova", async () => {
    const r = renovador();
    await ajustar({
      expiraEm: emMinutos(40),
      renovarAPartirDe: emMinutos(-5),
      renovadoEm: emMinutos(-60),
    });
    assert.deepEqual(await manterSessaoViva({ agora, renovar: r.renovar }), [
      { conexaoId, resultado: "em-dia" },
    ]);
    await ajustar({ renovadoEm: emMinutos(-25 * 60) });
    assert.deepEqual(await manterSessaoViva({ agora, renovar: r.renovar }), [
      { conexaoId, resultado: "renovada" },
    ]);
    assert.equal(r.chamadas.length, 1);
  });

  test("antes de earliest_refresh_at não insiste", async () => {
    await ajustar({ expiraEm: emMinutos(40), renovarAPartirDe: emMinutos(20) });
    const r = renovador();
    assert.deepEqual(await manterSessaoViva({ agora, renovar: r.renovar }), [
      { conexaoId, resultado: "em-dia" },
    ]);
    assert.equal(r.chamadas.length, 0);
  });

  test("conexão que precisa entrar fica de fora; erro definitivo é relatado", async () => {
    await ajustar({ expiraEm: emMinutos(-1) });
    const renovar = async (): Promise<RespostaDeTokens> => {
      throw new ErroDeTokens("invalid_grant", true);
    };
    assert.deepEqual(await manterSessaoViva({ agora, renovar }), [
      { conexaoId, resultado: "precisa-entrar" },
    ]);
    assert.deepEqual(await manterSessaoViva({ agora, renovar }), []);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/server/ia/chatgpt-plano/renovacao.integracao.ts`
Expected: FAIL, com erro de módulo não encontrado para `./renovacao`.

- [ ] **Step 3: Implementar a renovação**

Create `src/server/ia/chatgpt-plano/renovacao.ts`:

```ts
import { db } from "@/server/db";

import { cifrar, decifrar } from "./cofre";
import { ErroDeTokens, renovarTokens, type RespostaDeTokens } from "./tokens";

/**
 * A RENOVAÇÃO — e a regra de uma por vez.
 *
 * O token de renovação é ROTATIVO: cada uso devolve um novo e mata o antigo.
 * Se duas renovações correrem juntas, uma delas usa um token já morto e a
 * OpenAI encerra a sessão inteira. Numa publicação do Dokploy, dois
 * contêineres ficam no ar ao mesmo tempo — então trava de memória não serve.
 *
 * A trava é do banco, por conexão: quem chega segundo espera, relê a linha e
 * encontra o token que o primeiro acabou de gravar.
 *
 * Limite conhecido: se a OpenAI aceitar a renovação e o processo morrer antes
 * de gravar, o token novo se perde e é preciso entrar de novo.
 */

/** Renova quando faltam menos de 10 minutos para o acesso vencer. */
export const MARGEM_MS = 10 * 60_000;

/** Sem uso, o servidor renova uma vez por dia para a sessão não morrer. */
export const INTERVALO_DE_VIDA_MS = 24 * 60 * 60_000;

export class SemConexao extends Error {
  constructor() {
    super("o Duke não tem conexão com o ChatGPT");
    this.name = "SemConexao";
  }
}

export class ConexaoPrecisaEntrar extends Error {
  constructor() {
    super("a conexão com o ChatGPT caiu: é preciso entrar de novo");
    this.name = "ConexaoPrecisaEntrar";
  }
}

export class OpenAiIndisponivel extends Error {
  constructor() {
    super("a OpenAI não respondeu à renovação");
    this.name = "OpenAiIndisponivel";
  }
}

export type DependenciasDaRenovacao = {
  agora?: () => Date;
  renovar?: (d: {
    clientId: string;
    refreshToken: string;
  }) => Promise<RespostaDeTokens>;
};

type Desfecho =
  | { tipo: "ok"; token: string }
  | { tipo: "sem-conexao" }
  | { tipo: "precisa-entrar" }
  | { tipo: "indisponivel" };

/**
 * Devolve um token de acesso válido, renovando se for preciso.
 *
 * `forcar` pede renovação mesmo com o acesso em dia (é o que o motor usa
 * depois de um 401). Nem forçado se renova antes de `earliest_refresh_at`,
 * a não ser que o acesso já tenha vencido.
 */
export async function tokenDeAcesso(
  conexaoId: string,
  opcoes: { forcar?: boolean } = {},
  deps: DependenciasDaRenovacao = {},
): Promise<string> {
  const agora = deps.agora ?? (() => new Date());
  const renovar = deps.renovar ?? ((d) => renovarTokens(d));

  // O desfecho SAI da transação em vez de virar exceção lá dentro: uma
  // exceção desfaria a marca de "precisa entrar".
  const desfecho = await db.$transaction(
    async (tx): Promise<Desfecho> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:renovacao:${conexaoId}`}, 0))`;

      const linha = await tx.dukeConexaoChatgpt.findUnique({
        where: { id: conexaoId },
      });
      if (!linha) return { tipo: "sem-conexao" };
      if (linha.situacao !== "ATIVA") return { tipo: "precisa-entrar" };

      const escopo = {
        organizacaoId: linha.organizacaoId,
        usuarioId: linha.usuarioId,
        conexaoId: linha.id,
      };
      const instante = agora();
      const falta = linha.expiraEm.getTime() - instante.getTime();
      const vencido = falta <= 0;
      const cedoDemais =
        !!linha.renovarAPartirDe && instante < linha.renovarAPartirDe;
      const precisa =
        vencido || ((opcoes.forcar || falta < MARGEM_MS) && !cedoDemais);

      if (!precisa) {
        return {
          tipo: "ok",
          token: decifrar(escopo, linha.accessTokenCifrado),
        };
      }

      let novos: RespostaDeTokens;
      try {
        novos = await renovar({
          clientId: linha.clientId,
          refreshToken: decifrar(escopo, linha.refreshTokenCifrado),
        });
      } catch (erro) {
        if (erro instanceof ErroDeTokens && erro.definitivo) {
          await tx.dukeConexaoChatgpt.update({
            where: { id: linha.id },
            data: { situacao: "PRECISA_ENTRAR", ultimoErro: erro.codigo },
          });
          return { tipo: "precisa-entrar" };
        }
        if (erro instanceof ErroDeTokens) return { tipo: "indisponivel" };
        throw erro;
      }

      // Acesso, validade, escopos e o novo token de renovação: juntos.
      await tx.dukeConexaoChatgpt.update({
        where: { id: linha.id },
        data: {
          accessTokenCifrado: cifrar(escopo, novos.accessToken),
          refreshTokenCifrado: cifrar(escopo, novos.refreshToken),
          idTokenCifrado: novos.idToken
            ? cifrar(escopo, novos.idToken)
            : linha.idTokenCifrado,
          expiraEm: new Date(
            instante.getTime() + novos.expiraEmSegundos * 1000,
          ),
          renovarAPartirDe: novos.renovarAPartirDe,
          renovadoEm: instante,
          escopos: novos.escopos.length ? novos.escopos : linha.escopos,
          ultimoErro: null,
        },
      });
      return { tipo: "ok", token: novos.accessToken };
    },
    // A chamada à OpenAI tem teto de 15 s; quem espera a trava espera isso.
    { timeout: 30_000, maxWait: 30_000 },
  );

  if (desfecho.tipo === "ok") return desfecho.token;
  if (desfecho.tipo === "sem-conexao") throw new SemConexao();
  if (desfecho.tipo === "precisa-entrar") throw new ConexaoPrecisaEntrar();
  throw new OpenAiIndisponivel();
}

type Vida = {
  conexaoId: string;
  resultado: "renovada" | "em-dia" | "precisa-entrar" | "indisponivel";
};

/**
 * A conferência de fundo. Renova a conexão que o servidor nunca renovou
 * (recém-importada) ou que está há 24 horas sem renovar. É o que mantém a
 * sessão viva dentro dos 30 dias quando o dono não fala com o Duke.
 *
 * Não faz inferência: só troca tokens.
 */
export async function manterSessaoViva(
  deps: DependenciasDaRenovacao = {},
): Promise<Vida[]> {
  const instante = (deps.agora ?? (() => new Date()))();
  const conexoes = await db.dukeConexaoChatgpt.findMany({
    where: { situacao: "ATIVA" },
    select: { id: true, renovadoEm: true, renovarAPartirDe: true },
    orderBy: { criadoEm: "asc" },
  });

  const saida: Vida[] = [];
  for (const conexao of conexoes) {
    const parada =
      !conexao.renovadoEm ||
      instante.getTime() - conexao.renovadoEm.getTime() >= INTERVALO_DE_VIDA_MS;
    const cedoDemais =
      !!conexao.renovarAPartirDe && instante < conexao.renovarAPartirDe;
    if (!parada || cedoDemais) {
      saida.push({ conexaoId: conexao.id, resultado: "em-dia" });
      continue;
    }
    try {
      await tokenDeAcesso(conexao.id, { forcar: true }, deps);
      saida.push({ conexaoId: conexao.id, resultado: "renovada" });
    } catch (erro) {
      saida.push({
        conexaoId: conexao.id,
        resultado:
          erro instanceof ConexaoPrecisaEntrar
            ? "precisa-entrar"
            : "indisponivel",
      });
    }
  }
  return saida;
}
```

- [ ] **Step 4: Implementar o relógio**

Create `src/server/ia/chatgpt-plano/relogio.ts`:

```ts
import { manterSessaoViva } from "./renovacao";

/**
 * O RELÓGIO DO DUKE — bate a cada 30 minutos e confere se a sessão com o
 * ChatGPT precisa de renovação. Roda dentro do processo do Tetteo.
 *
 * Duas réplicas batendo juntas não atrapalham: a renovação tem trava no
 * banco. O log diz só o resultado; nunca um token.
 */

const INTERVALO_MS = 30 * 60_000;
const PRIMEIRA_BATIDA_MS = 60_000;

let ligado = false;

async function bater(): Promise<void> {
  try {
    for (const vida of await manterSessaoViva()) {
      if (vida.resultado !== "em-dia") {
        console.info(`[duke] sessão do ChatGPT: ${vida.resultado}`);
      }
    }
  } catch {
    console.error("[duke] a conferência da sessão do ChatGPT falhou");
  }
}

export function iniciarRelogioDoDuke(): void {
  if (ligado || process.env.DUKE_RELOGIO_ENABLED === "false") return;
  ligado = true;
  // `unref`: o relógio não segura o processo aberto na hora de desligar.
  setTimeout(() => void bater(), PRIMEIRA_BATIDA_MS).unref();
  setInterval(() => void bater(), INTERVALO_MS).unref();
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/server/ia/chatgpt-plano/renovacao.integracao.ts`
Expected: PASS, 13 testes.

- [ ] **Step 6: Commit**

```bash
git add src/server/ia/chatgpt-plano/renovacao.ts src/server/ia/chatgpt-plano/relogio.ts src/server/ia/chatgpt-plano/renovacao.integracao.ts
git commit -m "feat(duke): renovação com trava no banco e relógio da sessão" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 8: Os contratos do motor, o mapa de erros, os modelos e o motor ChatGPT

**Files:**

- Create: `src/server/agente/tipos.ts`
- Create: `src/server/ia/chatgpt-plano/erros.ts`
- Create: `src/server/ia/chatgpt-plano/modelos.ts`
- Create: `src/server/ia/chatgpt-plano/motor.ts`
- Test: `src/server/ia/chatgpt-plano/erros.test.ts`
- Test: `src/server/ia/chatgpt-plano/modelos.test.ts`
- Test: `src/server/ia/chatgpt-plano/motor.test.ts`

**Interfaces:**

- Consumes: `RECURSO` de `./constantes`; SDK `openai`.
- Produces:
  - `tipos.ts`: `type ParteDoUsuario = { tipo: "texto"; texto: string } | { tipo: "imagem"; mime: "image/jpeg" | "image/png" | "image/webp"; base64: string }`; `type ItemDeEntrada = { tipo: "usuario"; partes: ParteDoUsuario[] } | { tipo: "saida-do-modelo"; itens: unknown[] } | { tipo: "resultado-de-ferramenta"; chamadaId: string; saida: string }`; `type DefinicaoDeFerramenta = { nome: string; descricao: string; parametros: Record<string, unknown> }`; `type ChamadaDeFerramenta = { chamadaId: string; nome: string; espaco: string | null; argumentos: string }`; `type RespostaDoMotor = { texto: string; chamadas: ChamadaDeFerramenta[]; itensDeSaida: unknown[]; modelo: string; consumo: { entrada: number; saida: number } }`; `type PedidoAoMotor = { instrucoes: string; entrada: ItemDeEntrada[]; ferramentas: DefinicaoDeFerramenta[]; sinal?: AbortSignal }`; `interface Motor { responder(pedido: PedidoAoMotor): Promise<RespostaDoMotor> }`; `type TipoDeFalha = "limite-do-plano" | "indisponivel" | "nao-elegivel" | "capacidade-nao-suportada" | "acesso-recusado" | "resposta-incompleta" | "defeito"`; `class FalhaDoMotor extends Error { readonly tipo: TipoDeFalha; readonly detalhe: string }`.
  - `erros.ts`: `falhaPor(status: number | null, codigo: string | null): FalhaDoMotor`; `falhaDe(erro: unknown): FalhaDoMotor`.
  - `modelos.ts`: `type ModeloDisponivel = { slug: string; nome: string }`; `listarModelos(tokenDeAcesso: string, buscar?: typeof fetch): Promise<ModeloDisponivel[]>`.
  - `motor.ts`: `ESPACO_DAS_FERRAMENTAS = "tetteo"`; `LIMITE_DA_CHAMADA_MS = 120_000`; `type CorpoResponses`; `type EventoDoFluxo`; `type ClienteResponses = { criar(corpo: CorpoResponses, opcoes: { signal?: AbortSignal; timeout: number }): Promise<AsyncIterable<EventoDoFluxo>> }`; `montarCorpo(modelo: string, pedido: PedidoAoMotor): CorpoResponses`; `lerFluxo(eventos: AsyncIterable<EventoDoFluxo>): Promise<RespostaDoMotor>`; `motorChatgpt(o: { modelo: string; tokenDeAcesso: (opcoes?: { forcar?: boolean }) => Promise<string>; criarCliente?: (token: string) => ClienteResponses }): Motor`.

- [ ] **Step 1: Escrever os contratos**

Create `src/server/agente/tipos.ts`:

```ts
/**
 * OS CONTRATOS DO AGENTE.
 *
 * O ciclo do agente não sabe qual IA está por trás: ele fala com um `Motor`.
 * Hoje existe um, o da assinatura do ChatGPT do dono. O agente de clientes
 * terá outro, pago por uso. Trocar o motor não muda o ciclo.
 *
 * Tudo aqui é formato. Nenhuma regra, nenhuma rede.
 */

/** Áudio e vídeo não existem neste tipo de propósito: a rota não aceita. */
export type ParteDoUsuario =
  | { tipo: "texto"; texto: string }
  | {
      tipo: "imagem";
      mime: "image/jpeg" | "image/png" | "image/webp";
      base64: string;
    };

export type ItemDeEntrada =
  | { tipo: "usuario"; partes: ParteDoUsuario[] }
  /**
   * O que o modelo devolveu num passo anterior, EXATAMENTE como veio. Sem
   * guardar estado na OpenAI (`store: false`), é devolvendo todos os itens —
   * inclusive o raciocínio cifrado — que a conversa continua.
   */
  | { tipo: "saida-do-modelo"; itens: unknown[] }
  | { tipo: "resultado-de-ferramenta"; chamadaId: string; saida: string };

export type DefinicaoDeFerramenta = {
  nome: string;
  descricao: string;
  /** JSON Schema da entrada. */
  parametros: Record<string, unknown>;
};

export type ChamadaDeFerramenta = {
  chamadaId: string;
  nome: string;
  /** O agrupamento que a OpenAI informar para a chamada, quando informar. */
  espaco: string | null;
  /** JSON em texto, como o modelo mandou. Quem confere é o ciclo. */
  argumentos: string;
};

export type RespostaDoMotor = {
  texto: string;
  chamadas: ChamadaDeFerramenta[];
  itensDeSaida: unknown[];
  modelo: string;
  consumo: { entrada: number; saida: number };
};

export type PedidoAoMotor = {
  instrucoes: string;
  entrada: ItemDeEntrada[];
  ferramentas: DefinicaoDeFerramenta[];
  sinal?: AbortSignal;
};

export interface Motor {
  responder(pedido: PedidoAoMotor): Promise<RespostaDoMotor>;
}

export type TipoDeFalha =
  | "limite-do-plano"
  | "indisponivel"
  | "nao-elegivel"
  | "capacidade-nao-suportada"
  | "acesso-recusado"
  | "resposta-incompleta"
  | "defeito";

/**
 * Tudo o que o motor tem a dizer quando não respondeu. `detalhe` é um código
 * curto para o log — nunca um token, nunca o corpo da resposta.
 */
export class FalhaDoMotor extends Error {
  constructor(
    readonly tipo: TipoDeFalha,
    readonly detalhe: string,
  ) {
    super(`motor: ${tipo} (${detalhe})`);
    this.name = "FalhaDoMotor";
  }
}
```

- [ ] **Step 2: Escrever os testes que falham**

Create `src/server/ia/chatgpt-plano/erros.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FalhaDoMotor, type TipoDeFalha } from "../../agente/tipos";
import { falhaDe, falhaPor } from "./erros";

describe("o mapa de erros da rota do plano", () => {
  const casos: [number | null, string | null, TipoDeFalha][] = [
    [429, "subscription_sharing_usage_limit_exceeded", "limite-do-plano"],
    [503, "subscription_sharing_usage_unavailable", "indisponivel"],
    [503, "subscription_sharing_user_unavailable", "indisponivel"],
    [403, "subscription_sharing_user_not_eligible", "nao-elegivel"],
    [
      400,
      "subscription_sharing_unsupported_capability",
      "capacidade-nao-suportada",
    ],
    [403, "subscription_sharing_route_not_supported", "defeito"],
    [401, "subscription_sharing_invalid_user", "acesso-recusado"],
    [403, "chatpass_v2_scope_not_authorized", "acesso-recusado"],
    [403, "chatpass_v2_invalid_authorization_context", "acesso-recusado"],
    [401, null, "acesso-recusado"],
    [403, null, "nao-elegivel"],
    [429, null, "indisponivel"],
    [503, null, "indisponivel"],
    [500, null, "indisponivel"],
    [400, null, "defeito"],
    [null, "server_error", "indisponivel"],
    [null, null, "defeito"],
  ];
  for (const [status, codigo, tipo] of casos) {
    it(`${status ?? "sem status"} / ${codigo ?? "sem código"} → ${tipo}`, () => {
      assert.equal(falhaPor(status, codigo).tipo, tipo);
    });
  }

  it("o detalhe é o código, ou o status quando não há código", () => {
    assert.equal(falhaPor(429, "abc").detalhe, "abc");
    assert.equal(falhaPor(503, null).detalhe, "http_503");
    assert.equal(falhaPor(null, null).detalhe, "sem_codigo");
  });
});

describe("a tradução de um erro qualquer", () => {
  it("falha do motor passa direto", () => {
    const falha = new FalhaDoMotor("limite-do-plano", "x");
    assert.equal(falhaDe(falha), falha);
  });

  it("erro do SDK é lido por status e código", () => {
    assert.equal(
      falhaDe({
        status: 429,
        code: "subscription_sharing_usage_limit_exceeded",
      }).tipo,
      "limite-do-plano",
    );
    assert.equal(falhaDe({ status: 401 }).tipo, "acesso-recusado");
  });

  it("rede caída é 'indisponível'; pedido interrompido é 'incompleta'", () => {
    assert.equal(falhaDe(new TypeError("fetch failed")).tipo, "indisponivel");
    assert.equal(
      falhaDe(Object.assign(new Error("x"), { name: "APIConnectionError" }))
        .tipo,
      "indisponivel",
    );
    assert.equal(
      falhaDe(Object.assign(new Error("x"), { name: "AbortError" })).tipo,
      "resposta-incompleta",
    );
  });

  it("o que não se reconhece é defeito", () => {
    assert.equal(falhaDe(new Error("qualquer")).tipo, "defeito");
    assert.equal(falhaDe("texto").tipo, "defeito");
  });
});
```

Create `src/server/ia/chatgpt-plano/modelos.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FalhaDoMotor } from "../../agente/tipos";
import { listarModelos } from "./modelos";

describe("a lista de modelos da conta", () => {
  it("pede com o token e devolve só os de exibição, na ordem do servidor", async () => {
    let pedido: { url: string; autorizacao: string | null } | null = null;
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      pedido = {
        url: String(url),
        autorizacao: new Headers(init?.headers).get("authorization"),
      };
      return new Response(
        JSON.stringify({
          models: [
            { slug: "modelo-b", display_name: "Modelo B", visibility: "list" },
            { slug: "oculto", display_name: "Oculto", visibility: "hide" },
            { slug: "modelo-a", display_name: "Modelo A", visibility: "list" },
            { slug: 7, display_name: "Quebrado", visibility: "list" },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    assert.deepEqual(await listarModelos("token-de-acesso", buscar), [
      { slug: "modelo-b", nome: "Modelo B" },
      { slug: "modelo-a", nome: "Modelo A" },
    ]);
    assert.deepEqual(pedido, {
      url: "https://api.openai.com/v1/models",
      autorizacao: "Bearer token-de-acesso",
    });
  });

  it("recusa do servidor vira falha do motor, sem o token na mensagem", async () => {
    const buscar = (async () =>
      new Response(JSON.stringify({ detail: "não" }), {
        status: 401,
      })) as unknown as typeof fetch;
    await assert.rejects(
      listarModelos("token-secreto-xyz", buscar),
      (e: unknown) =>
        e instanceof FalhaDoMotor &&
        e.tipo === "acesso-recusado" &&
        !e.message.includes("token-secreto-xyz"),
    );
  });

  it("resposta sem a lista é defeito", async () => {
    const buscar = (async () =>
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
      })) as unknown as typeof fetch;
    await assert.rejects(
      listarModelos("t", buscar),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "defeito",
    );
  });
});
```

Create `src/server/ia/chatgpt-plano/motor.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FalhaDoMotor, type PedidoAoMotor } from "../../agente/tipos";
import {
  LIMITE_DA_CHAMADA_MS,
  lerFluxo,
  montarCorpo,
  motorChatgpt,
  type ClienteResponses,
  type CorpoResponses,
  type EventoDoFluxo,
} from "./motor";

const PROIBIDOS = [
  "background",
  "conversation",
  "max_output_tokens",
  "max_tool_calls",
  "metadata",
  "moderation",
  "multi_agent",
  "prompt",
  "prompt_cache_retention",
  "safety_identifier",
  "temperature",
  "top_logprobs",
  "top_p",
  "truncation",
  "user",
  "previous_response_id",
];

const pergunta = (texto: string): PedidoAoMotor => ({
  instrucoes: "Responda em português.",
  entrada: [{ tipo: "usuario", partes: [{ tipo: "texto", texto }] }],
  ferramentas: [],
});

async function* fluxo(...eventos: EventoDoFluxo[]) {
  for (const evento of eventos) yield evento;
}

const completo = (saida: Record<string, unknown>[] = []): EventoDoFluxo => ({
  type: "response.completed",
  response: {
    model: "modelo-x",
    output: saida,
    usage: { input_tokens: 12, output_tokens: 5 },
  },
});

const mensagem = (texto: string) => ({
  type: "message",
  content: [{ type: "output_text", text: texto }],
});

describe("o corpo da chamada", () => {
  it("só leva os campos aceitos, com store false e stream true", () => {
    const corpo = montarCorpo("modelo-x", pergunta("oi"));
    assert.deepEqual(Object.keys(corpo).sort(), [
      "input",
      "instructions",
      "model",
      "store",
      "stream",
    ]);
    assert.equal(corpo.store, false);
    assert.equal(corpo.stream, true);
    assert.equal(corpo.model, "modelo-x");
    assert.equal(corpo.instructions, "Responda em português.");
    for (const campo of PROIBIDOS) assert.ok(!(campo in corpo), campo);
    assert.deepEqual(corpo.input, [
      { role: "user", content: [{ type: "input_text", text: "oi" }] },
    ]);
  });

  it("nenhum item entra com papel system", () => {
    const corpo = montarCorpo("m", pergunta("oi"));
    assert.ok(!JSON.stringify(corpo.input).includes('"system"'));
  });

  it("a foto entra como imagem na mensagem do usuário", () => {
    const corpo = montarCorpo("m", {
      instrucoes: "i",
      entrada: [
        {
          tipo: "usuario",
          partes: [
            { tipo: "texto", texto: "o que é isto?" },
            { tipo: "imagem", mime: "image/jpeg", base64: "QUJD" },
          ],
        },
      ],
      ferramentas: [],
    });
    assert.deepEqual(corpo.input, [
      {
        role: "user",
        content: [
          { type: "input_text", text: "o que é isto?" },
          { type: "input_image", image_url: "data:image/jpeg;base64,QUJD" },
        ],
      },
    ]);
  });

  it("as ferramentas vão agrupadas no espaço 'tetteo'", () => {
    const corpo = montarCorpo("m", {
      ...pergunta("vendas?"),
      ferramentas: [
        {
          nome: "vendas_do_periodo",
          descricao: "Vendas de um período.",
          parametros: { type: "object", properties: {} },
        },
      ],
    });
    assert.deepEqual(corpo.tools, [
      {
        type: "namespace",
        name: "tetteo",
        description: "Consultas do Tetteo, o sistema de gestão do restaurante.",
        tools: [
          {
            type: "function",
            name: "vendas_do_periodo",
            description: "Vendas de um período.",
            parameters: { type: "object", properties: {} },
          },
        ],
      },
    ]);
  });

  it("devolve os itens do modelo como vieram e o resultado da ferramenta", () => {
    const item = {
      type: "function_call",
      call_id: "c1",
      name: "x",
      arguments: "{}",
    };
    const corpo = montarCorpo("m", {
      instrucoes: "i",
      entrada: [
        { tipo: "usuario", partes: [{ tipo: "texto", texto: "oi" }] },
        {
          tipo: "saida-do-modelo",
          itens: [{ type: "reasoning", id: "r1" }, item],
        },
        {
          tipo: "resultado-de-ferramenta",
          chamadaId: "c1",
          saida: '{"ok":true}',
        },
      ],
      ferramentas: [],
    });
    assert.deepEqual(corpo.input.slice(1), [
      { type: "reasoning", id: "r1" },
      item,
      { type: "function_call_output", call_id: "c1", output: '{"ok":true}' },
    ]);
  });
});

describe("a leitura do fluxo", () => {
  it("junta o texto, o modelo e o consumo do evento final", async () => {
    const r = await lerFluxo(
      fluxo(
        { type: "response.created" },
        { type: "response.output_text.delta" },
        completo([mensagem("Olá, "), mensagem("Pablo.")]),
      ),
    );
    assert.equal(r.texto, "Olá, Pablo.");
    assert.equal(r.modelo, "modelo-x");
    assert.deepEqual(r.consumo, { entrada: 12, saida: 5 });
    assert.deepEqual(r.chamadas, []);
    assert.equal(r.itensDeSaida.length, 2);
  });

  it("extrai os pedidos de ferramenta", async () => {
    const r = await lerFluxo(
      fluxo(
        completo([
          { type: "reasoning", id: "r1" },
          {
            type: "function_call",
            call_id: "call_1",
            name: "vendas_do_periodo",
            namespace: "tetteo",
            arguments: '{"de":"2026-12-01","ate":"2026-12-29"}',
          },
          {
            type: "function_call",
            call_id: "call_2",
            name: "movimento_de_hoje",
          },
        ]),
      ),
    );
    assert.deepEqual(r.chamadas, [
      {
        chamadaId: "call_1",
        nome: "vendas_do_periodo",
        espaco: "tetteo",
        argumentos: '{"de":"2026-12-01","ate":"2026-12-29"}',
      },
      {
        chamadaId: "call_2",
        nome: "movimento_de_hoje",
        espaco: null,
        argumentos: "{}",
      },
    ]);
    assert.equal(r.texto, "");
  });

  it("sem response.completed, a resposta não conta", async () => {
    await assert.rejects(
      lerFluxo(fluxo({ type: "response.output_text.delta" })),
      (e: unknown) =>
        e instanceof FalhaDoMotor && e.tipo === "resposta-incompleta",
    );
  });

  it("response.incomplete e response.failed viram falha", async () => {
    await assert.rejects(
      lerFluxo(fluxo({ type: "response.incomplete" })),
      (e: unknown) =>
        e instanceof FalhaDoMotor && e.tipo === "resposta-incompleta",
    );
    await assert.rejects(
      lerFluxo(
        fluxo({
          type: "response.failed",
          response: {
            error: { code: "subscription_sharing_usage_limit_exceeded" },
          },
        }),
      ),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "limite-do-plano",
    );
    await assert.rejects(
      lerFluxo(
        fluxo({
          type: "error",
          code: "subscription_sharing_usage_unavailable",
        }),
      ),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "indisponivel",
    );
  });
});

describe("o motor ChatGPT", () => {
  function cliente(
    responder: (corpo: CorpoResponses) => AsyncIterable<EventoDoFluxo>,
  ) {
    const pedidos: { token: string; corpo: CorpoResponses; timeout: number }[] =
      [];
    const criarCliente = (token: string): ClienteResponses => ({
      criar: async (corpo, opcoes) => {
        pedidos.push({ token, corpo, timeout: opcoes.timeout });
        return responder(corpo);
      },
    });
    return { criarCliente, pedidos };
  }

  it("usa o token de acesso, o modelo escolhido e o teto de tempo", async () => {
    const { criarCliente, pedidos } = cliente(() =>
      fluxo(completo([mensagem("ok")])),
    );
    const motor = motorChatgpt({
      modelo: "modelo-x",
      tokenDeAcesso: async () => "token-1",
      criarCliente,
    });
    const r = await motor.responder(pergunta("oi"));
    assert.equal(r.texto, "ok");
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0].token, "token-1");
    assert.equal(pedidos[0].corpo.model, "modelo-x");
    assert.equal(pedidos[0].timeout, LIMITE_DA_CHAMADA_MS);
  });

  it("acesso recusado: força UMA renovação e tenta de novo", async () => {
    const forcados: boolean[] = [];
    let tentativa = 0;
    const criarCliente = (token: string): ClienteResponses => ({
      criar: async () => {
        tentativa++;
        if (tentativa === 1) throw { status: 401 };
        assert.equal(token, "token-novo");
        return fluxo(completo([mensagem("agora foi")]));
      },
    });
    const motor = motorChatgpt({
      modelo: "m",
      tokenDeAcesso: async (opcoes) => {
        forcados.push(opcoes?.forcar === true);
        return opcoes?.forcar ? "token-novo" : "token-velho";
      },
      criarCliente,
    });
    assert.equal((await motor.responder(pergunta("oi"))).texto, "agora foi");
    assert.deepEqual(forcados, [false, true]);
  });

  it("recusado duas vezes: falha, sem terceira tentativa", async () => {
    let tentativas = 0;
    const motor = motorChatgpt({
      modelo: "m",
      tokenDeAcesso: async () => "t",
      criarCliente: () => ({
        criar: async () => {
          tentativas++;
          throw { status: 401 };
        },
      }),
    });
    await assert.rejects(
      motor.responder(pergunta("oi")),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "acesso-recusado",
    );
    assert.equal(tentativas, 2);
  });

  it("limite do plano não é repetido nem trocado por outro caminho", async () => {
    let tentativas = 0;
    const motor = motorChatgpt({
      modelo: "m",
      tokenDeAcesso: async () => "t",
      criarCliente: () => ({
        criar: async () => {
          tentativas++;
          throw {
            status: 429,
            code: "subscription_sharing_usage_limit_exceeded",
          };
        },
      }),
    });
    await assert.rejects(
      motor.responder(pergunta("oi")),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "limite-do-plano",
    );
    assert.equal(tentativas, 1);
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/erros.test.ts src/server/ia/chatgpt-plano/modelos.test.ts src/server/ia/chatgpt-plano/motor.test.ts`
Expected: FAIL, com erros de módulo não encontrado para `./erros`, `./modelos` e `./motor`.

- [ ] **Step 4: Implementar o mapa de erros**

Create `src/server/ia/chatgpt-plano/erros.ts`:

```ts
import { FalhaDoMotor, type TipoDeFalha } from "../../agente/tipos";

/**
 * O MAPA DE ERROS da rota do plano do ChatGPT.
 *
 * Vem da página "Errors and recovery" da documentação. A regra que governa o
 * mapa: nenhum erro leva a outro caminho de cobrança. O motor para e diz o
 * que houve; quem decide o que fazer é o dono.
 */

const POR_CODIGO: Record<string, TipoDeFalha> = {
  subscription_sharing_usage_limit_exceeded: "limite-do-plano",
  subscription_sharing_usage_unavailable: "indisponivel",
  subscription_sharing_user_unavailable: "indisponivel",
  subscription_sharing_user_not_eligible: "nao-elegivel",
  subscription_sharing_unsupported_capability: "capacidade-nao-suportada",
  // Rota ou método errados: é defeito nosso, não da conta.
  subscription_sharing_route_not_supported: "defeito",
  subscription_sharing_invalid_user: "acesso-recusado",
  chatpass_v2_scope_not_authorized: "acesso-recusado",
  chatpass_v2_invalid_authorization_context: "acesso-recusado",
  server_error: "indisponivel",
  rate_limit_exceeded: "indisponivel",
};

const POR_STATUS: Record<number, TipoDeFalha> = {
  401: "acesso-recusado",
  // Política ou região: a documentação manda mostrar a restrição.
  403: "nao-elegivel",
  // 429 SEM o código do plano é o servidor pedindo calma, não o plano no fim.
  429: "indisponivel",
  503: "indisponivel",
};

export function falhaPor(
  status: number | null,
  codigo: string | null,
): FalhaDoMotor {
  const peloCodigo = codigo ? POR_CODIGO[codigo] : undefined;
  const peloStatus =
    status === null
      ? undefined
      : (POR_STATUS[status] ?? (status >= 500 ? "indisponivel" : undefined));
  return new FalhaDoMotor(
    peloCodigo ?? peloStatus ?? "defeito",
    codigo ?? (status === null ? "sem_codigo" : `http_${status}`),
  );
}

const SEM_CONEXAO = new Set([
  "APIConnectionError",
  "APIConnectionTimeoutError",
]);
const INTERROMPIDO = new Set([
  "AbortError",
  "TimeoutError",
  "APIUserAbortError",
]);

/**
 * Traduz o que quer que tenha sido lançado. Lê o erro pelo FORMATO (status,
 * code, name) em vez de pela classe do SDK: assim o teste não precisa do SDK,
 * e uma troca de versão que renomeie uma classe não muda o comportamento.
 */
export function falhaDe(erro: unknown): FalhaDoMotor {
  if (erro instanceof FalhaDoMotor) return erro;
  if (typeof erro === "object" && erro !== null) {
    const e = erro as { status?: unknown; code?: unknown; name?: unknown };
    const status = typeof e.status === "number" ? e.status : null;
    const codigo = typeof e.code === "string" ? e.code : null;
    if (status !== null || codigo !== null) return falhaPor(status, codigo);
    const nome = typeof e.name === "string" ? e.name : "";
    if (INTERROMPIDO.has(nome)) {
      return new FalhaDoMotor("resposta-incompleta", "interrompida");
    }
    if (SEM_CONEXAO.has(nome) || erro instanceof TypeError) {
      return new FalhaDoMotor("indisponivel", "sem_conexao");
    }
  }
  return new FalhaDoMotor("defeito", "erro_desconhecido");
}
```

- [ ] **Step 5: Implementar a lista de modelos**

Create `src/server/ia/chatgpt-plano/modelos.ts`:

```ts
import { FalhaDoMotor } from "../../agente/tipos";
import { RECURSO } from "./constantes";
import { falhaDe, falhaPor } from "./erros";

/**
 * OS MODELOS DA CONTA.
 *
 * Nenhum nome de modelo é escrito no código: a lista vem da conta que entrou,
 * e o dono escolhe. A tela mostra `nome`; a chamada usa `slug`.
 */

export type ModeloDisponivel = { slug: string; nome: string };

export async function listarModelos(
  tokenDeAcesso: string,
  buscar: typeof fetch = fetch,
): Promise<ModeloDisponivel[]> {
  let resposta: Response;
  try {
    resposta = await buscar(`${RECURSO}/models`, {
      headers: { authorization: `Bearer ${tokenDeAcesso}` },
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
  } catch (erro) {
    throw falhaDe(erro);
  }

  const corpo = (await resposta.json().catch(() => null)) as {
    models?: unknown;
    error?: { code?: unknown };
  } | null;

  if (!resposta.ok) {
    const codigo =
      typeof corpo?.error?.code === "string" ? corpo.error.code : null;
    throw falhaPor(resposta.status, codigo);
  }
  if (!Array.isArray(corpo?.models)) {
    throw new FalhaDoMotor("defeito", "lista_de_modelos_inesperada");
  }

  return (corpo.models as Record<string, unknown>[])
    .filter(
      (m) =>
        m.visibility === "list" &&
        typeof m.slug === "string" &&
        typeof m.display_name === "string",
    )
    .map((m) => ({ slug: m.slug as string, nome: m.display_name as string }));
}
```

- [ ] **Step 6: Implementar o motor**

Create `src/server/ia/chatgpt-plano/motor.ts`:

```ts
import OpenAI from "openai";

import {
  FalhaDoMotor,
  type ChamadaDeFerramenta,
  type ItemDeEntrada,
  type Motor,
  type PedidoAoMotor,
  type RespostaDoMotor,
} from "../../agente/tipos";
import { RECURSO } from "./constantes";
import { falhaDe, falhaPor } from "./erros";

/**
 * O MOTOR CHATGPT — a chamada à API Responses pela assinatura do dono.
 *
 * As regras desta rota (página "Preview limitations" da documentação):
 * `store: false` e `stream: true` sempre; instruções em `instructions`, nunca
 * em item de papel system; a conversa inteira em `input`, sem
 * `previous_response_id`; ferramentas agrupadas num namespace; e uma lista de
 * campos que NUNCA entram. Por isso o corpo é montado campo a campo, e o tipo
 * `CorpoResponses` não tem onde pôr um campo proibido.
 *
 * A resposta só conta depois de `response.completed`.
 */

export const ESPACO_DAS_FERRAMENTAS = "tetteo";
export const LIMITE_DA_CHAMADA_MS = 120_000;

type ParteDoCorpo =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string };

type ItemDoCorpo =
  | { role: "user"; content: ParteDoCorpo[] }
  | { type: "function_call_output"; call_id: string; output: string }
  | Record<string, unknown>;

export type CorpoResponses = {
  model: string;
  instructions: string;
  input: ItemDoCorpo[];
  tools?: {
    type: "namespace";
    name: string;
    description: string;
    tools: {
      type: "function";
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    }[];
  }[];
  store: false;
  stream: true;
};

function itensDoCorpo(entrada: ItemDeEntrada): ItemDoCorpo[] {
  if (entrada.tipo === "usuario") {
    return [
      {
        role: "user",
        content: entrada.partes.map((parte): ParteDoCorpo =>
          parte.tipo === "texto"
            ? { type: "input_text", text: parte.texto }
            : {
                type: "input_image",
                image_url: `data:${parte.mime};base64,${parte.base64}`,
              },
        ),
      },
    ];
  }
  if (entrada.tipo === "resultado-de-ferramenta") {
    return [
      {
        type: "function_call_output",
        call_id: entrada.chamadaId,
        output: entrada.saida,
      },
    ];
  }
  // O que o modelo devolveu volta EXATAMENTE como veio: sem estado guardado
  // na OpenAI, é assim que o raciocínio dele atravessa os passos.
  return entrada.itens as Record<string, unknown>[];
}

export function montarCorpo(
  modelo: string,
  pedido: PedidoAoMotor,
): CorpoResponses {
  const corpo: CorpoResponses = {
    model: modelo,
    instructions: pedido.instrucoes,
    input: pedido.entrada.flatMap(itensDoCorpo),
    store: false,
    stream: true,
  };
  if (pedido.ferramentas.length > 0) {
    corpo.tools = [
      {
        type: "namespace",
        name: ESPACO_DAS_FERRAMENTAS,
        description: "Consultas do Tetteo, o sistema de gestão do restaurante.",
        tools: pedido.ferramentas.map((ferramenta) => ({
          type: "function" as const,
          name: ferramenta.nome,
          description: ferramenta.descricao,
          parameters: ferramenta.parametros,
        })),
      },
    ];
  }
  return corpo;
}

type ItemDeSaida = { type?: unknown; [chave: string]: unknown };

type RespostaFinal = {
  model?: string;
  output?: ItemDeSaida[];
  usage?: { input_tokens?: number; output_tokens?: number } | null;
  error?: { code?: string | null } | null;
};

/** Só o que o motor lê de cada evento. O resto do evento é ignorado. */
export type EventoDoFluxo = {
  type: string;
  response?: RespostaFinal;
  code?: string | null;
};

export async function lerFluxo(
  eventos: AsyncIterable<EventoDoFluxo>,
): Promise<RespostaDoMotor> {
  let final: RespostaFinal | null = null;
  for await (const evento of eventos) {
    if (evento.type === "response.completed") {
      final = evento.response ?? null;
    } else if (evento.type === "response.failed") {
      throw falhaPor(null, evento.response?.error?.code ?? null);
    } else if (evento.type === "response.incomplete") {
      throw new FalhaDoMotor("resposta-incompleta", "incompleta");
    } else if (evento.type === "error") {
      throw falhaPor(null, evento.code ?? null);
    }
  }
  // Fluxo que acaba sem o evento final é conexão cortada: o texto parcial
  // não vira resposta.
  if (!final) {
    throw new FalhaDoMotor("resposta-incompleta", "sem_response_completed");
  }

  const saida = final.output ?? [];

  const texto = saida
    .filter((item) => item.type === "message")
    .flatMap((item) =>
      Array.isArray(item.content)
        ? (item.content as { type?: unknown; text?: unknown }[])
        : [],
    )
    .filter(
      (parte) => parte.type === "output_text" && typeof parte.text === "string",
    )
    .map((parte) => parte.text as string)
    .join("");

  const chamadas: ChamadaDeFerramenta[] = saida
    .filter((item) => item.type === "function_call")
    .map((item) => ({
      chamadaId: typeof item.call_id === "string" ? item.call_id : "",
      nome: typeof item.name === "string" ? item.name : "",
      espaco: typeof item.namespace === "string" ? item.namespace : null,
      argumentos: typeof item.arguments === "string" ? item.arguments : "{}",
    }));

  return {
    texto,
    chamadas,
    itensDeSaida: saida,
    modelo: final.model ?? "",
    consumo: {
      entrada: final.usage?.input_tokens ?? 0,
      saida: final.usage?.output_tokens ?? 0,
    },
  };
}

export type ClienteResponses = {
  criar(
    corpo: CorpoResponses,
    opcoes: { signal?: AbortSignal; timeout: number },
  ): Promise<AsyncIterable<EventoDoFluxo>>;
};

/**
 * O cliente de verdade: o SDK oficial, com o token de acesso no lugar da
 * chave e SEM repetição automática (`maxRetries: 0`), como a documentação
 * manda. Repetir sozinho gastaria o plano do dono sem ele saber.
 */
function clientePadrao(token: string): ClienteResponses {
  const openai = new OpenAI({ apiKey: token, baseURL: RECURSO, maxRetries: 0 });
  return {
    criar: async (corpo, opcoes) =>
      (await openai.responses.create(
        corpo as unknown as Parameters<typeof openai.responses.create>[0],
        opcoes,
      )) as unknown as AsyncIterable<EventoDoFluxo>,
  };
}

export function motorChatgpt(o: {
  modelo: string;
  tokenDeAcesso: (opcoes?: { forcar?: boolean }) => Promise<string>;
  criarCliente?: (token: string) => ClienteResponses;
}): Motor {
  const criarCliente = o.criarCliente ?? clientePadrao;

  async function tentar(
    pedido: PedidoAoMotor,
    forcar: boolean,
  ): Promise<RespostaDoMotor> {
    // Fora do `try`: "precisa entrar de novo" sobe como veio, sem tradução.
    const token = await o.tokenDeAcesso({ forcar });
    try {
      const eventos = await criarCliente(token).criar(
        montarCorpo(o.modelo, pedido),
        { signal: pedido.sinal, timeout: LIMITE_DA_CHAMADA_MS },
      );
      return await lerFluxo(eventos);
    } catch (erro) {
      throw falhaDe(erro);
    }
  }

  return {
    async responder(pedido) {
      try {
        return await tentar(pedido, false);
      } catch (erro) {
        // Um 401 pode ser só token vencido no caminho: UMA renovação forçada
        // e mais uma tentativa. Nenhum outro erro é repetido.
        if (erro instanceof FalhaDoMotor && erro.tipo === "acesso-recusado") {
          return tentar(pedido, true);
        }
        throw erro;
      }
    },
  };
}
```

- [ ] **Step 7: Rodar e ver passar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/erros.test.ts src/server/ia/chatgpt-plano/modelos.test.ts src/server/ia/chatgpt-plano/motor.test.ts`
Expected: PASS nos três arquivos.

- [ ] **Step 8: Conferir tipos e fronteiras**

Run: `npm run typecheck && npx eslint src/server/agente src/server/ia/chatgpt-plano`
Expected: sem erros. Se o TypeScript reclamar do `Parameters<typeof openai.responses.create>[0]`, troque esse trecho por `corpo as never` — o corpo já é conferido pelo tipo `CorpoResponses` e pelos testes.

- [ ] **Step 9: Commit**

```bash
git add src/server/agente/tipos.ts src/server/ia/chatgpt-plano/erros.ts src/server/ia/chatgpt-plano/erros.test.ts src/server/ia/chatgpt-plano/modelos.ts src/server/ia/chatgpt-plano/modelos.test.ts src/server/ia/chatgpt-plano/motor.ts src/server/ia/chatgpt-plano/motor.test.ts
git commit -m "feat(duke): motor ChatGPT atrás do contrato Motor, com mapa de erros e modelos" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 9: A importação — segredo da subida, permissão, regras e rota

**Files:**

- Create: `src/server/ia/chatgpt-plano/segredo-de-importacao.ts`
- Create: `src/modules/duke/permissoes.ts`
- Create: `src/modules/duke/services/importacao.ts`
- Create: `src/app/api/duke/conexao/importar/route.ts`
- Create: `src/app/api/duke/conexao/importar/receber.ts`
- Modify: `src/proxy.ts` (comentário e `matcher`)
- Modify: `src/proxy.test.ts` (acrescenta um `describe`)
- Modify: `src/instrumentation.ts` (acrescenta um bloco no fim de `register`)
- Test: `src/server/ia/chatgpt-plano/segredo-de-importacao.test.ts`
- Test: `src/modules/duke/services/importacao.integracao.ts`
- Test: `src/app/api/duke/conexao/importar/receber.integracao.ts`

**Interfaces:**

- Consumes: `pode` de `@/core/sessao/nucleo`; `db`; `ESCOPO_DO_PLANO`; `DukeJaTemDono`, `gravarImportacao`; `IdTokenInvalido`, `validarIdToken`, `buscarDescoberta`, `buscarJwks`, `Jwks`; `registroDeCredencial`; `iniciarRelogioDoDuke`.
- Produces:
  - `segredo-de-importacao.ts`: `ARQUIVO_DO_SEGREDO`; `prepararSegredoDeImportacao(arquivo?: string): Promise<void>`; `segredoConfere(recebido: string | null, arquivo?: string): Promise<boolean>`.
  - `permissoes.ts`: `PERMISSAO_DUKE = "duke.usar"`; `PERMISSOES_DUKE`.
  - `importacao.ts`: `corpoDaImportacao` (Zod); `type ResultadoDaImportacao = { ok: true; conexaoId: string; criada: boolean } | { ok: false; status: number; erro: string }`; `importarCredencial(corpo: unknown, deps: { jwks: () => Promise<Jwks>; agora?: () => Date }): Promise<ResultadoDaImportacao>`.
  - `receber.ts`: `LIMITE_DO_CORPO`; `receberImportacao(request: Request, deps?: { jwks?: () => Promise<Jwks>; arquivoDoSegredo?: string }): Promise<Response>`.

- [ ] **Step 1: Escrever o teste do segredo, que falha**

Create `src/server/ia/chatgpt-plano/segredo-de-importacao.test.ts`:

```ts
import assert from "node:assert/strict";
import { readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  prepararSegredoDeImportacao,
  segredoConfere,
} from "./segredo-de-importacao";

const arquivo = path.join(os.tmpdir(), `tetteo-duke-teste-${process.pid}`);

afterEach(async () => {
  await rm(arquivo, { force: true });
});

describe("o segredo de importação", () => {
  it("é aleatório, tem 64 caracteres e muda a cada subida", async () => {
    await prepararSegredoDeImportacao(arquivo);
    const primeiro = await readFile(arquivo, "utf8");
    assert.match(primeiro, /^[0-9a-f]{64}$/);
    await prepararSegredoDeImportacao(arquivo);
    assert.notEqual(await readFile(arquivo, "utf8"), primeiro);
  });

  it("confere só com o valor exato", async () => {
    await prepararSegredoDeImportacao(arquivo);
    const segredo = await readFile(arquivo, "utf8");
    assert.equal(await segredoConfere(segredo, arquivo), true);
    assert.equal(await segredoConfere(`${segredo}0`, arquivo), false);
    assert.equal(await segredoConfere("a".repeat(64), arquivo), false);
    assert.equal(await segredoConfere("", arquivo), false);
    assert.equal(await segredoConfere(null, arquivo), false);
  });

  it("sem arquivo, ou com arquivo curto, nada confere", async () => {
    assert.equal(await segredoConfere("a".repeat(64), arquivo), false);
    await writeFile(arquivo, "curto");
    assert.equal(await segredoConfere("curto", arquivo), false);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/segredo-de-importacao.test.ts`
Expected: FAIL, com erro de módulo não encontrado para `./segredo-de-importacao`.

- [ ] **Step 3: Implementar o segredo**

Create `src/server/ia/chatgpt-plano/segredo-de-importacao.ts`:

```ts
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * O SEGREDO DE IMPORTAÇÃO.
 *
 * A credencial do ChatGPT chega ao servidor por uma rota que fica fora do
 * login — não há sessão num `docker exec`. O que a protege é este segredo:
 * um valor aleatório, gerado a cada subida do contêiner e guardado num
 * arquivo que só existe DENTRO dele.
 *
 * Quem está na internet não conhece o valor. Quem tem acesso root à VPS
 * conhece — e já alcançava o banco e o ambiente de qualquer forma: a rota
 * não dá poder novo a ninguém.
 */

export const ARQUIVO_DO_SEGREDO = path.join(
  os.tmpdir(),
  "tetteo-duke-importacao",
);

const TAMANHO = 64;

export async function prepararSegredoDeImportacao(
  arquivo: string = ARQUIVO_DO_SEGREDO,
): Promise<void> {
  // Apaga antes: `mode` só vale na criação, e o arquivo nasce 0600.
  await rm(arquivo, { force: true });
  await writeFile(arquivo, randomBytes(TAMANHO / 2).toString("hex"), {
    mode: 0o600,
    flag: "wx",
  });
}

export async function segredoConfere(
  recebido: string | null,
  arquivo: string = ARQUIVO_DO_SEGREDO,
): Promise<boolean> {
  if (!recebido) return false;
  let esperado: string;
  try {
    // O caminho é dinâmico de propósito (pasta temporária do contêiner): sem
    // este aviso ao Turbopack, o Next rastrearia o projeto inteiro.
    esperado = (
      await readFile(/*turbopackIgnore: true*/ arquivo, "utf8")
    ).trim();
  } catch {
    return false;
  }
  if (esperado.length !== TAMANHO) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/segredo-de-importacao.test.ts`
Expected: PASS, 3 testes.

- [ ] **Step 5: Escrever a permissão**

Create `src/modules/duke/permissoes.ts`:

```ts
/**
 * AS PERMISSÕES DO DUKE.
 *
 * Uma só. Tê-la é condição para SER o dono do Duke — mas não basta para ver
 * as conversas dele: isso é só do dono, como pessoa. Outro diretor, mesmo com
 * todas as permissões, não abre o Duke de quem já é dono.
 *
 * (O manifesto do App, que mostra esta permissão na tela de papéis, chega com
 * a tela do Duke.)
 */

export const PERMISSAO_DUKE = "duke.usar";

export const PERMISSOES_DUKE = [
  {
    chave: PERMISSAO_DUKE,
    descricao: "Ser o dono do Duke: conectar a assinatura e conversar com ele",
  },
] as const;
```

- [ ] **Step 6: Escrever o teste das regras da importação, que falha**

Create `src/modules/duke/services/importacao.integracao.ts`:

```ts
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";
import {
  criarCenario,
  limparBanco,
} from "@/server/ia/chatgpt-plano/integracao/cenario";
import {
  assinarIdToken,
  jwksDeTeste,
  registroDeTeste,
} from "@/server/ia/chatgpt-plano/integracao/chaves-de-teste";

import { importarCredencial } from "./importacao";

let c: Awaited<ReturnType<typeof criarCenario>>;
const deps = { jwks: async () => jwksDeTeste };

const corpo = (email: string, extra: object = {}) => ({
  usuarioEmail: email,
  registro: registroDeTeste(),
  ...extra,
});

async function recusa(dados: unknown, status: number) {
  const r = await importarCredencial(dados, deps);
  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.status, status);
  assert.equal(await db.dukeConexaoChatgpt.count(), 0);
}

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
});

after(async () => {
  await db.$disconnect();
});

describe("a importação da credencial", () => {
  test("o diretor vira o dono do Duke da organização", async () => {
    const r = await importarCredencial(corpo(c.diretor.email), deps);
    assert.equal(r.ok, true);
    const linha = await db.dukeConexaoChatgpt.findFirstOrThrow();
    assert.equal(linha.usuarioId, c.diretor.id);
    assert.equal(linha.organizacaoId, c.org.id);
    assert.equal(r.ok && r.conexaoId, linha.id);
    assert.equal(r.ok && r.criada, true);
  });

  test("o e-mail é comparado sem diferenciar maiúsculas", async () => {
    const r = await importarCredencial(
      corpo(c.diretor.email.toUpperCase()),
      deps,
    );
    assert.equal(r.ok, true);
  });

  test("formato inválido é recusado antes de qualquer consulta", async () => {
    await recusa({ usuarioEmail: "não é e-mail", registro: {} }, 400);
    await recusa({ ...corpo(c.diretor.email), sobrando: 1 }, 400);
  });

  test("sem o escopo de uso do plano, não importa", async () => {
    await recusa(
      corpo(c.diretor.email, {
        registro: registroDeTeste({ scopes: ["openid", "profile", "email"] }),
      }),
      422,
    );
  });

  test("ID token adulterado, de outro cliente ou de outro sujeito não importa", async () => {
    const adulterado = `${assinarIdToken().slice(0, -6)}AAAAAA`;
    await recusa(
      corpo(c.diretor.email, {
        registro: registroDeTeste({ id_token: adulterado }),
      }),
      422,
    );
    await recusa(
      corpo(c.diretor.email, {
        registro: registroDeTeste({ client_id: "oaiapp_outro_cliente" }),
      }),
      422,
    );
    await recusa(
      corpo(c.diretor.email, {
        registro: registroDeTeste({ subject: "outro-sujeito" }),
      }),
      422,
    );
  });

  test("sem as chaves da OpenAI, a identidade não é conferida: recusa", async () => {
    const r = await importarCredencial(corpo(c.diretor.email), {
      jwks: async () => {
        throw new Error("fora do ar");
      },
    });
    assert.equal(r.ok === false && r.status, 503);
    assert.equal(await db.dukeConexaoChatgpt.count(), 0);
  });

  test("e-mail que não é de ninguém", async () => {
    await recusa(corpo("ninguem@exemplo.test"), 404);
  });

  test("quem não tem duke.usar não vira dono", async () => {
    await recusa(corpo(c.caixa.email), 403);
  });

  test("permissão só numa loja, e não na rede, não basta", async () => {
    const papel = await db.papel.findFirstOrThrow({
      where: { organizacaoId: c.org.id, nome: "Diretor" },
    });
    const gerente = await db.usuario.create({
      data: {
        nome: "Gerente",
        email: `gerente.${Date.now()}@exemplo.test`,
        status: "ATIVO",
      },
    });
    await db.acesso.create({
      data: {
        usuarioId: gerente.id,
        organizacaoId: c.org.id,
        unidadeId: c.centro.id,
        papelId: papel.id,
      },
    });
    await recusa(corpo(gerente.email), 403);
  });

  test("usuário suspenso não vira dono", async () => {
    await db.usuario.update({
      where: { id: c.diretor.id },
      data: { status: "SUSPENSO" },
    });
    await recusa(corpo(c.diretor.email), 404);
  });

  test("o Duke que já tem dono não muda de mão", async () => {
    assert.equal(
      (await importarCredencial(corpo(c.diretor.email), deps)).ok,
      true,
    );
    const r = await importarCredencial(corpo(c.outroDiretor.email), deps);
    assert.equal(r.ok === false && r.status, 409);
    const linha = await db.dukeConexaoChatgpt.findFirstOrThrow();
    assert.equal(linha.usuarioId, c.diretor.id);
  });

  test("organização informada precisa ser uma em que a pessoa tem a permissão", async () => {
    const r = await importarCredencial(
      corpo(c.diretor.email, { organizacaoId: "organizacao-de-outro" }),
      deps,
    );
    assert.equal(r.ok === false && r.status, 403);
    const ok = await importarCredencial(
      corpo(c.diretor.email, { organizacaoId: c.org.id }),
      deps,
    );
    assert.equal(ok.ok, true);
  });
});
```

- [ ] **Step 7: Rodar e ver falhar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/modules/duke/services/importacao.integracao.ts`
Expected: FAIL, com erro de módulo não encontrado para `./importacao`.

- [ ] **Step 8: Implementar as regras da importação**

Create `src/modules/duke/services/importacao.ts`:

```ts
import { z } from "zod";

import { pode } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import { ESCOPO_DO_PLANO } from "@/server/ia/chatgpt-plano/constantes";
import {
  DukeJaTemDono,
  gravarImportacao,
} from "@/server/ia/chatgpt-plano/conexao";
import {
  IdTokenInvalido,
  validarIdToken,
  type Identidade,
  type Jwks,
} from "@/server/ia/chatgpt-plano/id-token";
import { registroDeCredencial } from "@/server/ia/chatgpt-plano/registro";

import { PERMISSAO_DUKE } from "../permissoes";

/**
 * A IMPORTAÇÃO DA CREDENCIAL — quem pode virar o dono do Duke.
 *
 * O registro chega do computador do dono, depois do login oficial. Nada do
 * que ele diz é aceito de graça: o servidor refaz a validação do ID token,
 * confere o escopo de uso do plano e decide, pelo cadastro do Tetteo, se a
 * pessoa indicada pode ser a dona.
 *
 * As recusas dizem o motivo em português e nunca devolvem dado do registro.
 */

export const corpoDaImportacao = z
  .object({
    usuarioEmail: z.email().max(320),
    organizacaoId: z.string().min(1).max(64).optional(),
    registro: registroDeCredencial,
  })
  .strict();

export type ResultadoDaImportacao =
  | { ok: true; conexaoId: string; criada: boolean }
  | { ok: false; status: number; erro: string };

const recusa = (status: number, erro: string): ResultadoDaImportacao => ({
  ok: false,
  status,
  erro,
});

/** As organizações em que a pessoa tem `duke.usar` NA REDE INTEIRA. */
async function organizacoesPermitidas(usuarioId: string): Promise<string[]> {
  const acessos = await db.acesso.findMany({
    where: {
      usuarioId,
      status: "ATIVO",
      excluidoEm: null,
      // Só acesso de rede. O Duke enxerga a operação inteira; permissão
      // restrita a uma loja não o concede.
      unidadeId: null,
      organizacao: { ativa: true, excluidoEm: null },
    },
    select: {
      organizacaoId: true,
      papel: { select: { permissoes: { select: { chave: true } } } },
    },
  });
  const porOrganizacao = new Map<string, Set<string>>();
  for (const acesso of acessos) {
    const permissoes =
      porOrganizacao.get(acesso.organizacaoId) ?? new Set<string>();
    for (const p of acesso.papel.permissoes) permissoes.add(p.chave);
    porOrganizacao.set(acesso.organizacaoId, permissoes);
  }
  return [...porOrganizacao]
    .filter(([, permissoes]) => pode({ permissoes }, PERMISSAO_DUKE))
    .map(([organizacaoId]) => organizacaoId);
}

export async function importarCredencial(
  corpo: unknown,
  deps: { jwks: () => Promise<Jwks>; agora?: () => Date },
): Promise<ResultadoDaImportacao> {
  const lido = corpoDaImportacao.safeParse(corpo);
  if (!lido.success) return recusa(400, "formato inválido");
  const { usuarioEmail, organizacaoId, registro } = lido.data;

  if (!registro.scopes.includes(ESCOPO_DO_PLANO)) {
    return recusa(422, "o login não concedeu o uso do plano do ChatGPT");
  }

  let jwks: Jwks;
  try {
    jwks = await deps.jwks();
  } catch {
    return recusa(503, "não foi possível conferir a identidade agora");
  }

  let identidade: Identidade;
  try {
    identidade = validarIdToken(registro.id_token, {
      jwks,
      clientId: registro.client_id,
      agora: deps.agora?.(),
    });
  } catch (erro) {
    if (erro instanceof IdTokenInvalido) {
      return recusa(422, "o ID token do registro não é válido");
    }
    throw erro;
  }
  if (identidade.sujeito !== registro.subject) {
    return recusa(422, "o registro não pertence à conta do ID token");
  }

  const usuario = await db.usuario.findFirst({
    where: {
      email: { equals: usuarioEmail, mode: "insensitive" },
      status: "ATIVO",
      excluidoEm: null,
    },
    select: { id: true },
  });
  if (!usuario) return recusa(404, "usuário do Tetteo não encontrado");

  const permitidas = await organizacoesPermitidas(usuario.id);
  let destino: string;
  if (organizacaoId) {
    if (!permitidas.includes(organizacaoId)) {
      return recusa(
        403,
        "essa pessoa não pode ser a dona do Duke nessa organização",
      );
    }
    destino = organizacaoId;
  } else if (permitidas.length === 0) {
    return recusa(403, "essa pessoa não tem a permissão duke.usar na rede");
  } else if (permitidas.length > 1) {
    return recusa(
      409,
      "a pessoa tem a permissão em mais de uma organização: informe qual",
    );
  } else {
    destino = permitidas[0];
  }

  try {
    const gravada = await gravarImportacao({
      organizacaoId: destino,
      usuarioId: usuario.id,
      registro,
      identidade,
    });
    return { ok: true, conexaoId: gravada.id, criada: gravada.criada };
  } catch (erro) {
    if (erro instanceof DukeJaTemDono) {
      return recusa(409, "o Duke desta organização já pertence a outra pessoa");
    }
    throw erro;
  }
}
```

- [ ] **Step 9: Rodar e ver passar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/modules/duke/services/importacao.integracao.ts`
Expected: PASS, 12 testes.

- [ ] **Step 10: Escrever o teste da rota, que falha**

Create `src/app/api/duke/conexao/importar/receber.integracao.ts`:

```ts
import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";
import {
  criarCenario,
  limparBanco,
} from "@/server/ia/chatgpt-plano/integracao/cenario";
import {
  jwksDeTeste,
  registroDeTeste,
} from "@/server/ia/chatgpt-plano/integracao/chaves-de-teste";
import { prepararSegredoDeImportacao } from "@/server/ia/chatgpt-plano/segredo-de-importacao";

import { LIMITE_DO_CORPO, receberImportacao } from "./receber";

const arquivoDoSegredo = path.join(
  os.tmpdir(),
  `tetteo-duke-rota-teste-${process.pid}`,
);
const deps = { jwks: async () => jwksDeTeste, arquivoDoSegredo };

let c: Awaited<ReturnType<typeof criarCenario>>;
let segredo: string;

function pedido(corpo: string, cabecalhos: Record<string, string> = {}) {
  return new Request("http://127.0.0.1:3000/api/duke/conexao/importar", {
    method: "POST",
    headers: { "content-type": "application/json", ...cabecalhos },
    body: corpo,
  });
}

const corpoBom = () =>
  JSON.stringify({
    usuarioEmail: c.diretor.email,
    registro: registroDeTeste(),
  });

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
  await prepararSegredoDeImportacao(arquivoDoSegredo);
  segredo = await readFile(arquivoDoSegredo, "utf8");
});

after(async () => {
  await rm(arquivoDoSegredo, { force: true });
  await db.$disconnect();
});

describe("POST /api/duke/conexao/importar", () => {
  test("sem o segredo, ou com o segredo errado: 401 e nada gravado", async () => {
    const tentativas: Record<string, string>[] = [
      {},
      { "x-duke-importacao": "a".repeat(64) },
    ];
    for (const cabecalhos of tentativas) {
      const r = await receberImportacao(pedido(corpoBom(), cabecalhos), deps);
      assert.equal(r.status, 401);
    }
    assert.equal(await db.dukeConexaoChatgpt.count(), 0);
  });

  test("com o segredo certo: grava e responde sem nenhum token", async () => {
    const corpo = corpoBom();
    const r = await receberImportacao(
      pedido(corpo, { "x-duke-importacao": segredo }),
      deps,
    );
    assert.equal(r.status, 200);
    const texto = await r.text();
    assert.deepEqual(JSON.parse(texto), { ok: true, criada: true });
    const registro = JSON.parse(corpo).registro;
    assert.ok(!texto.includes(registro.access_token));
    assert.equal(await db.dukeConexaoChatgpt.count(), 1);
  });

  test("corpo grande demais: 413; JSON quebrado: 400", async () => {
    const grande = await receberImportacao(
      pedido("x".repeat(LIMITE_DO_CORPO + 1), { "x-duke-importacao": segredo }),
      deps,
    );
    assert.equal(grande.status, 413);
    const quebrado = await receberImportacao(
      pedido("{não é json", { "x-duke-importacao": segredo }),
      deps,
    );
    assert.equal(quebrado.status, 400);
  });

  test("a recusa das regras sobe com o status e o motivo", async () => {
    const r = await receberImportacao(
      pedido(
        JSON.stringify({
          usuarioEmail: c.caixa.email,
          registro: registroDeTeste(),
        }),
        { "x-duke-importacao": segredo },
      ),
      deps,
    );
    assert.equal(r.status, 403);
    const dados = (await r.json()) as { ok: boolean; erro: string };
    assert.equal(dados.ok, false);
    assert.match(dados.erro, /duke\.usar/);
  });
});
```

- [ ] **Step 11: Rodar e ver falhar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/app/api/duke/conexao/importar/receber.integracao.ts`
Expected: FAIL, com erro de módulo não encontrado para `./receber`.

- [ ] **Step 12: Implementar a rota**

Create `src/app/api/duke/conexao/importar/receber.ts`:

```ts
import { importarCredencial } from "@/modules/duke/services/importacao";
import {
  buscarDescoberta,
  buscarJwks,
  type Jwks,
} from "@/server/ia/chatgpt-plano/id-token";
import {
  ARQUIVO_DO_SEGREDO,
  segredoConfere,
} from "@/server/ia/chatgpt-plano/segredo-de-importacao";

/**
 * A PORTA DA IMPORTAÇÃO — as travas, na ordem:
 *
 *   401  sem o segredo de importação desta subida (só existe no contêiner)
 *   413  corpo maior que 64 KB
 *   400  não é JSON
 *   ...  as recusas das regras (formato, escopo, identidade, dono)
 *   200  credencial gravada
 *
 * Fica fora do login (`proxy.ts`): quem chama é um `docker exec` dentro do
 * contêiner, não uma pessoa com sessão. A resposta nunca carrega token.
 */

export const LIMITE_DO_CORPO = 65_536;

const responder = (status: number, corpo: Record<string, unknown>) =>
  Response.json(corpo, { status });

async function chavesDaOpenAi(): Promise<Jwks> {
  const descoberta = await buscarDescoberta();
  return buscarJwks(descoberta.jwksUri);
}

export async function receberImportacao(
  request: Request,
  deps: { jwks?: () => Promise<Jwks>; arquivoDoSegredo?: string } = {},
): Promise<Response> {
  const confere = await segredoConfere(
    request.headers.get("x-duke-importacao"),
    deps.arquivoDoSegredo ?? ARQUIVO_DO_SEGREDO,
  );
  if (!confere) return responder(401, { ok: false, erro: "não autorizado" });

  const texto = await request.text();
  if (Buffer.byteLength(texto, "utf8") > LIMITE_DO_CORPO) {
    return responder(413, { ok: false, erro: "grande demais" });
  }

  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return responder(400, { ok: false, erro: "formato inválido" });
  }

  const resultado = await importarCredencial(corpo, {
    jwks: deps.jwks ?? chavesDaOpenAi,
  });
  if (!resultado.ok) {
    console.warn(`[duke] importação recusada (${resultado.status})`);
    return responder(resultado.status, { ok: false, erro: resultado.erro });
  }

  console.info("[duke] credencial importada");
  return responder(200, { ok: true, criada: resultado.criada });
}
```

Create `src/app/api/duke/conexao/importar/route.ts`:

```ts
import { receberImportacao } from "./receber";

/**
 * POST /api/duke/conexao/importar — a credencial do ChatGPT do dono chegando
 * ao servidor.
 *
 * Máquina, não gente: fica fora do login (`proxy.ts`) e se autentica pelo
 * segredo de importação desta subida, no cabeçalho `x-duke-importacao`. As
 * travas moram em `receber.ts`.
 */
export async function POST(request: Request) {
  return receberImportacao(request);
}
```

- [ ] **Step 13: Rodar e ver passar**

Run: `npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/app/api/duke/conexao/importar/receber.integracao.ts`
Expected: PASS, 4 testes.

- [ ] **Step 14: Escrever o teste da exceção no proxy, que falha**

Em `src/proxy.test.ts`, acrescente no fim do arquivo:

```ts
describe("a exceção da importação do Duke no proxy", () => {
  test("só a rota exata fica fora do login", () => {
    assert.equal(exigeLogin("/api/duke/conexao/importar"), false);
  });

  test("vizinhos e o resto do Duke continuam atrás do login", () => {
    for (const caminho of [
      "/api/duke",
      "/api/duke/conexao",
      "/api/duke/conexao/importar/x",
      "/api/duke/conexao/importar-outra",
      "/api/duke/whatsapp",
      "/duke",
    ])
      assert.equal(exigeLogin(caminho), true);
  });
});
```

Run: `npx tsx --test src/proxy.test.ts`
Expected: FAIL em "só a rota exata fica fora do login".

- [ ] **Step 15: Abrir a exceção exata no proxy**

Em `src/proxy.ts`, no comentário que lista as exceções, acrescente logo depois do parágrafo de `api/assistente-privado/registros`:

```ts
 * `api/duke/conexao/importar` — a credencial do ChatGPT do dono chegando por
 *                      `docker exec`, de dentro do contêiner. Máquina, com o
 *                      segredo de importação da subida (`x-duke-importacao`).
 *                      A exceção é ESTA rota exata: o resto de `api/duke/`
 *                      continua atrás do login.
```

E no `matcher`, troque o trecho `api/assistente-privado/registros|` por `api/assistente-privado/registros|api/duke/conexao/importar$|`. O resto da expressão não muda.

Run: `npx tsx --test src/proxy.test.ts`
Expected: PASS, todos os testes, inclusive os que já existiam.

- [ ] **Step 16: Gerar o segredo e ligar o relógio na subida**

Em `src/instrumentation.ts`, dentro de `register()`, acrescente depois do último bloco `if` (o da Saipos) e antes da chave que fecha a função:

```ts
if (
  process.env.NEXT_RUNTIME === "nodejs" &&
  process.env.NEXT_PHASE !== "phase-production-build"
) {
  // O Duke: o segredo de importação desta subida e o relógio que mantém a
  // sessão do ChatGPT viva. Nenhum dos dois faz inferência.
  const [{ prepararSegredoDeImportacao }, { iniciarRelogioDoDuke }] =
    await Promise.all([
      import("./server/ia/chatgpt-plano/segredo-de-importacao"),
      import("./server/ia/chatgpt-plano/relogio"),
    ]);
  await prepararSegredoDeImportacao();
  iniciarRelogioDoDuke();
}
```

- [ ] **Step 17: Conferir tipos, fronteiras e a suíte de unidade**

Run: `npm run typecheck && npm run lint && npm test`
Expected: sem erros de tipo, sem violação de fronteira, e todos os testes de unidade passando.

- [ ] **Step 18: Commit**

```bash
git add src/server/ia/chatgpt-plano/segredo-de-importacao.ts src/server/ia/chatgpt-plano/segredo-de-importacao.test.ts src/modules/duke src/app/api/duke src/proxy.ts src/proxy.test.ts src/instrumentation.ts
git commit -m "feat(duke): importação da credencial por rota interna ao contêiner" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 10: O script do computador do dono — entrar, provar, enviar

**Files:**

- Create: `src/server/ia/chatgpt-plano/envio.ts`
- Create: `scripts/chatgpt-plano/duke.ts`
- Test: `src/server/ia/chatgpt-plano/envio.test.ts`

**Interfaces:**

- Consumes: tudo das Tasks 2, 3, 4, 5 e 8 (funções puras e o motor).
- Produces:
  - `envio.ts`: `TRECHO_DE_IMPORTACAO: string`; `destinoDoEnvio` (Zod estrito: `{ ssh: string; chave?: string; filtroDoConteiner: string }`); `type DestinoDoEnvio`; `comandoRemoto(filtroDoConteiner: string): string`; `argumentosDoSsh(destino: DestinoDoEnvio): string[]`.
  - `duke.ts`: os comandos `entrar`, `provar [--modelo slug]`, `enviar --email <e-mail>` e `situacao`, rodados com `npx tsx scripts/chatgpt-plano/duke.ts <comando>`.

Arquivos locais do script, em `~/.config/tetteo/chatgpt-plano/`, fora de qualquer repositório: `maquina.json` (`{ hostId }`), `credencial.json` (o registro; depois do envio, só o mapeamento) e `destino.json` (`{ ssh, chave, filtroDoConteiner }`, criado pelo operador).

- [ ] **Step 1: Escrever o teste do envio, que falha**

Create `src/server/ia/chatgpt-plano/envio.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import vm from "node:vm";

import {
  TRECHO_DE_IMPORTACAO,
  argumentosDoSsh,
  comandoRemoto,
  destinoDoEnvio,
} from "./envio";

describe("o trecho que roda dentro do contêiner", () => {
  it("é JavaScript válido e fala só com a própria aplicação", () => {
    assert.doesNotThrow(() => new vm.Script(TRECHO_DE_IMPORTACAO));
    assert.ok(TRECHO_DE_IMPORTACAO.includes("http://127.0.0.1:"));
    assert.ok(TRECHO_DE_IMPORTACAO.includes("/api/duke/conexao/importar"));
    assert.ok(TRECHO_DE_IMPORTACAO.includes("tetteo-duke-importacao"));
    assert.ok(TRECHO_DE_IMPORTACAO.includes("x-duke-importacao"));
  });
});

describe("o comando remoto", () => {
  it("leva o trecho em base64, sem aspas que o shell possa quebrar", () => {
    const comando = comandoRemoto("tetteo-app");
    assert.ok(comando.includes("--filter name=tetteo-app"));
    assert.ok(comando.includes('docker exec -i "$c" node -e'));
    const base64 = /Buffer\.from\('([A-Za-z0-9+/=]+)','base64'\)/.exec(comando);
    assert.ok(base64);
    assert.equal(
      Buffer.from(base64[1], "base64").toString("utf8"),
      TRECHO_DE_IMPORTACAO,
    );
  });

  it("recusa filtro que não seja nome simples", () => {
    for (const ruim of ["", "a b", "x;reboot", "$(id)", "a'b", 'a"b', "a|b"]) {
      assert.throws(() => comandoRemoto(ruim), /filtro/);
    }
  });
});

describe("o destino do envio", () => {
  it("aceita usuário@servidor, chave e filtro; recusa o resto", () => {
    const bom = {
      ssh: "root@203.0.113.7",
      chave: "C:/Users/dono/.ssh/chave",
      filtroDoConteiner: "tetteo-app",
    };
    assert.equal(destinoDoEnvio.safeParse(bom).success, true);
    assert.equal(
      destinoDoEnvio.safeParse({ ...bom, chave: undefined }).success,
      true,
    );
    for (const ruim of [
      { ...bom, ssh: "root@servidor; reboot" },
      { ...bom, ssh: "sem-arroba" },
      { ...bom, filtroDoConteiner: "a b" },
      { ...bom, sobrando: 1 },
    ]) {
      assert.equal(destinoDoEnvio.safeParse(ruim).success, false);
    }
  });

  it("monta os argumentos do ssh na ordem certa", () => {
    const argumentos = argumentosDoSsh({
      ssh: "root@203.0.113.7",
      chave: "C:/Users/dono/.ssh/chave",
      filtroDoConteiner: "tetteo-app",
    });
    assert.deepEqual(argumentos.slice(0, 5), [
      "-o",
      "BatchMode=yes",
      "-i",
      "C:/Users/dono/.ssh/chave",
      "root@203.0.113.7",
    ]);
    assert.equal(argumentos[5], comandoRemoto("tetteo-app"));
    assert.equal(argumentos.length, 6);
    assert.deepEqual(
      argumentosDoSsh({
        ssh: "root@203.0.113.7",
        filtroDoConteiner: "tetteo-app",
      }).slice(0, 3),
      ["-o", "BatchMode=yes", "root@203.0.113.7"],
    );
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/envio.test.ts`
Expected: FAIL, com erro de módulo não encontrado para `./envio`.

- [ ] **Step 3: Implementar o envio**

Create `src/server/ia/chatgpt-plano/envio.ts`:

```ts
import { z } from "zod";

/**
 * O ENVIO DA CREDENCIAL PARA O SERVIDOR — a parte que precisa estar certa.
 *
 * A credencial sai do computador do dono pela ENTRADA PADRÃO de
 * `ssh … docker exec -i <contêiner> node -e …`. Ela nunca aparece em
 * argumento de comando, variável de ambiente, arquivo no servidor ou log.
 *
 * O que vai como argumento é só o programa abaixo, em base64 — sem aspas que
 * o shell remoto possa interpretar — e o filtro do contêiner, que só aceita
 * nome simples.
 */

/**
 * Roda DENTRO do contêiner: lê a credencial da entrada padrão, pega o segredo
 * de importação desta subida e entrega os dois à própria aplicação, por
 * 127.0.0.1. Imprime só o status e o começo da resposta — que nunca tem token.
 */
export const TRECHO_DE_IMPORTACAO = [
  'const fs=require("fs"),os=require("os"),path=require("path");',
  'let d="";process.stdin.setEncoding("utf8");',
  'process.stdin.on("data",(c)=>{d+=c});',
  'process.stdin.on("end",async()=>{try{',
  'const s=fs.readFileSync(path.join(os.tmpdir(),"tetteo-duke-importacao"),"utf8").trim();',
  'const r=await fetch("http://127.0.0.1:"+(process.env.PORT||"3000")+"/api/duke/conexao/importar",',
  '{method:"POST",headers:{"content-type":"application/json","x-duke-importacao":s},body:d});',
  'const t=await r.text();console.log(r.status+" "+t.slice(0,300));process.exit(r.ok?0:1);',
  '}catch(e){console.log("0 a aplicacao nao respondeu dentro do conteiner");process.exit(1)}});',
].join("");

const NOME_SIMPLES = /^[A-Za-z0-9_.-]{1,80}$/;

export const destinoDoEnvio = z
  .object({
    /** usuário@servidor. Vem da configuração local do dono, nunca do Git. */
    ssh: z.string().regex(/^[A-Za-z0-9_.-]+@[A-Za-z0-9_.-]+$/),
    /** Caminho da chave SSH. Opcional: sem ele, vale a configuração do ssh. */
    chave: z.string().min(1).max(500).optional(),
    /** Parte do nome do contêiner do Tetteo, para o `docker ps --filter`. */
    filtroDoConteiner: z.string().regex(NOME_SIMPLES),
  })
  .strict();

export type DestinoDoEnvio = z.infer<typeof destinoDoEnvio>;

export function comandoRemoto(filtroDoConteiner: string): string {
  if (!NOME_SIMPLES.test(filtroDoConteiner)) {
    throw new Error("filtro do contêiner inválido");
  }
  const programa = Buffer.from(TRECHO_DE_IMPORTACAO, "utf8").toString("base64");
  return [
    `c=$(docker ps --filter name=${filtroDoConteiner} --format '{{.Names}}' | head -n 1);`,
    `[ -n "$c" ] || { echo "0 conteiner do Tetteo nao encontrado"; exit 3; };`,
    `docker exec -i "$c" node -e "eval(Buffer.from('${programa}','base64').toString())"`,
  ].join(" ");
}

export function argumentosDoSsh(destino: DestinoDoEnvio): string[] {
  return [
    "-o",
    "BatchMode=yes",
    ...(destino.chave ? ["-i", destino.chave] : []),
    destino.ssh,
    comandoRemoto(destino.filtroDoConteiner),
  ];
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx tsx --test src/server/ia/chatgpt-plano/envio.test.ts`
Expected: PASS, 5 testes.

- [ ] **Step 5: Escrever o script**

Create `scripts/chatgpt-plano/duke.ts`:

```ts
/**
 * O LOGIN DO DUKE NO COMPUTADOR DO DONO.
 *
 *   npx tsx scripts/chatgpt-plano/duke.ts entrar
 *   npx tsx scripts/chatgpt-plano/duke.ts provar [--modelo <slug>]
 *   npx tsx scripts/chatgpt-plano/duke.ts enviar --email <login no Tetteo>
 *   npx tsx scripts/chatgpt-plano/duke.ts situacao
 *
 * O retorno do login oficial da OpenAI é em 127.0.0.1, que só alcança o
 * computador com o navegador — por isso o login acontece aqui, e não na VPS.
 * Depois de `enviar`, os tokens saem deste computador: só o servidor renova.
 *
 * As regras (o que vai no endereço, o que se aceita de volta, a validação do
 * ID token, o corpo da chamada) moram em `src/server/ia/chatgpt-plano/` e têm
 * teste. Este arquivo é só a cola: navegador, porta, arquivo e ssh.
 *
 * NADA daqui imprime token. Quem entra e autoriza é o dono, no navegador.
 */

import { spawn } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";

import {
  FalhaDoMotor,
  type PedidoAoMotor,
} from "../../src/server/agente/tipos";
import {
  conferirRetorno,
  enderecoDeAutorizacao,
  novaTentativa,
  novoHostId,
} from "../../src/server/ia/chatgpt-plano/autorizacao";
import {
  CAMINHO_DE_RETORNO,
  ESCOPO_DO_PLANO,
} from "../../src/server/ia/chatgpt-plano/constantes";
import {
  argumentosDoSsh,
  destinoDoEnvio,
} from "../../src/server/ia/chatgpt-plano/envio";
import {
  buscarDescoberta,
  buscarJwks,
  validarIdToken,
} from "../../src/server/ia/chatgpt-plano/id-token";
import { listarModelos } from "../../src/server/ia/chatgpt-plano/modelos";
import { motorChatgpt } from "../../src/server/ia/chatgpt-plano/motor";
import {
  montarRegistro,
  registroDeCredencial,
  type RegistroDeCredencial,
} from "../../src/server/ia/chatgpt-plano/registro";
import {
  ErroDeTokens,
  renovarTokens,
  trocarCodigo,
} from "../../src/server/ia/chatgpt-plano/tokens";

// ---------------------------------------------------------------------------
// Os arquivos locais — fora de qualquer repositório, só do usuário.
// ---------------------------------------------------------------------------

const PASTA = path.join(os.homedir(), ".config", "tetteo", "chatgpt-plano");
const arquivo = (nome: string) => path.join(PASTA, nome);

/** O que sobra no computador depois do envio: nenhum token. */
type Mapeamento = Pick<
  RegistroDeCredencial,
  | "email"
  | "issuer"
  | "subject"
  | "client_id"
  | "ext_agent_host_id"
  | "saved_at"
> & { enviado_em?: string };

async function garantirPasta(): Promise<void> {
  await mkdir(PASTA, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") return;
  // No Windows o modo não vale: tira a herança e deixa só o usuário atual.
  await new Promise<void>((resolver) => {
    const processo = spawn(
      "icacls",
      [
        PASTA,
        "/inheritance:r",
        "/grant:r",
        `${os.userInfo().username}:(OI)(CI)F`,
      ],
      { stdio: "ignore" },
    );
    processo.on("close", () => resolver());
    processo.on("error", () => resolver());
  });
}

async function ler(nome: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(arquivo(nome), "utf8")) as unknown;
  } catch {
    return null;
  }
}

/** Grava inteiro ou não grava: arquivo temporário e troca de nome. */
async function gravar(nome: string, dados: unknown): Promise<void> {
  await garantirPasta();
  const temporario = `${arquivo(nome)}.${process.pid}.tmp`;
  await writeFile(temporario, JSON.stringify(dados, null, 2), { mode: 0o600 });
  await rename(temporario, arquivo(nome));
}

async function credencialCompleta(): Promise<RegistroDeCredencial> {
  const lido = registroDeCredencial.safeParse(await ler("credencial.json"));
  if (!lido.success) {
    throw new Error(
      "Não há credencial completa neste computador. Rode `entrar` primeiro. (Depois de `enviar`, os tokens ficam só no servidor.)",
    );
  }
  return lido.data;
}

// ---------------------------------------------------------------------------
// entrar
// ---------------------------------------------------------------------------

type Ouvinte = {
  porta: number;
  esperarRetorno: () => Promise<URLSearchParams>;
  fechar: () => void;
};

/** Escuta em 127.0.0.1. Tenta a porta 1455; ocupada, pega uma livre. */
function abrirOuvinte(): Promise<Ouvinte> {
  return new Promise((resolver, rejeitar) => {
    let entregar: (parametros: URLSearchParams) => void = () => {};
    const chegou = new Promise<URLSearchParams>((r) => {
      entregar = r;
    });

    const servidor = createServer((pedido, resposta) => {
      const url = new URL(pedido.url ?? "/", "http://127.0.0.1");
      if (pedido.method !== "GET" || url.pathname !== CAMINHO_DE_RETORNO) {
        resposta.writeHead(404).end();
        return;
      }
      resposta
        .writeHead(200, { "content-type": "text/html; charset=utf-8" })
        .end(
          '<!doctype html><meta charset="utf-8"><title>Tetteo</title><p>Pronto. Pode fechar esta aba e voltar para a conversa.</p>',
        );
      entregar(url.searchParams);
    });

    servidor.once("error", (erro: NodeJS.ErrnoException) => {
      if (erro.code !== "EADDRINUSE") return rejeitar(erro);
      servidor.once("error", rejeitar);
      servidor.listen(0, "127.0.0.1");
    });
    servidor.on("listening", () => {
      const endereco = servidor.address();
      if (typeof endereco !== "object" || !endereco) {
        return rejeitar(new Error("o ouvinte do retorno não subiu"));
      }
      resolver({
        porta: endereco.port,
        esperarRetorno: () =>
          Promise.race([
            chegou,
            new Promise<never>((_, r) => {
              setTimeout(
                () => r(new Error("O login não foi concluído em 5 minutos.")),
                300_000,
              ).unref();
            }),
          ]),
        fechar: () => servidor.close(),
      });
    });
    servidor.listen(1455, "127.0.0.1");
  });
}

function abrirNavegador(endereco: string, aoFalhar: () => void): void {
  const [comando, argumentos]: [string, string[]] =
    process.platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", endereco]]
      : process.platform === "darwin"
        ? ["open", [endereco]]
        : ["xdg-open", [endereco]];
  const processo = spawn(comando, argumentos, {
    stdio: "ignore",
    detached: true,
  });
  processo.on("error", aoFalhar);
  processo.unref();
}

async function entrar(): Promise<void> {
  const maquinaLida = (await ler("maquina.json")) as {
    hostId?: unknown;
  } | null;
  const hostId =
    typeof maquinaLida?.hostId === "string" ? maquinaLida.hostId : novoHostId();
  await gravar("maquina.json", { hostId });

  const anterior = (await ler(
    "credencial.json",
  )) as Partial<RegistroDeCredencial> | null;
  const ouvinte = await abrirOuvinte();
  const tentativa = novaTentativa(ouvinte.porta, anterior?.client_id ?? null);
  const dicas = {
    hostId,
    idTokenHint: anterior?.id_token,
    loginHint: anterior?.email ?? undefined,
  };

  console.log(
    "Abrindo a página da OpenAI no navegador. Entre na sua conta e autorize o Tetteo.",
  );
  abrirNavegador(enderecoDeAutorizacao(tentativa, dicas), () => {
    // Sem a dica do ID token: endereço com ela não deve ir para a tela.
    console.log("Não consegui abrir o navegador. Abra este endereço:");
    console.log(
      enderecoDeAutorizacao(tentativa, { hostId, loginHint: dicas.loginHint }),
    );
  });

  let parametros: URLSearchParams;
  try {
    parametros = await ouvinte.esperarRetorno();
  } finally {
    ouvinte.fechar();
  }

  const retorno = conferirRetorno(tentativa, parametros);
  if (retorno.tipo === "negado") {
    throw new Error("Você não autorizou o acesso. Nada foi salvo.");
  }
  if (retorno.tipo === "erro") {
    throw new Error(`O retorno do login foi recusado: ${retorno.motivo}.`);
  }

  const tokens = await trocarCodigo({
    clientId: retorno.clientId,
    code: retorno.code,
    verificador: tentativa.verificador,
    redirectUri: tentativa.redirectUri,
  });
  if (!tokens.idToken) throw new Error("A OpenAI não devolveu o ID token.");

  const descoberta = await buscarDescoberta();
  const identidade = validarIdToken(tokens.idToken, {
    jwks: await buscarJwks(descoberta.jwksUri),
    clientId: retorno.clientId,
    nonce: tentativa.nonce,
  });
  if (anterior?.subject && anterior.subject !== identidade.sujeito) {
    throw new Error(
      "A conta que entrou não é a mesma do registro salvo. Nada foi alterado.",
    );
  }

  if (!tokens.escopos.includes(ESCOPO_DO_PLANO)) {
    // Sem o uso do plano o login vale, mas a IA não responde. Guarda só o
    // mapeamento, para a próxima tentativa reaproveitar o registro.
    await gravar("credencial.json", {
      email: identidade.email,
      issuer: "https://auth.openai.com",
      subject: identidade.sujeito,
      client_id: retorno.clientId,
      ext_agent_host_id: hostId,
      saved_at: new Date().toISOString(),
    } satisfies Mapeamento);
    throw new Error(
      "O login funcionou, mas o uso do plano do ChatGPT não foi autorizado. Rode `entrar` de novo e aceite o uso do plano.",
    );
  }

  await gravar(
    "credencial.json",
    montarRegistro({
      tokens,
      identidade,
      clientId: retorno.clientId,
      hostId,
      agora: new Date(),
    }),
  );
  console.log(
    `Login concluído para ${identidade.email ?? "a sua conta"}. Próximo passo: provar.`,
  );
}

// ---------------------------------------------------------------------------
// provar
// ---------------------------------------------------------------------------

/** Renova e GRAVA na hora: o token de renovação antigo morre ao ser usado. */
async function renovarLocal(
  registro: RegistroDeCredencial,
): Promise<RegistroDeCredencial> {
  const novos = await renovarTokens({
    clientId: registro.client_id,
    refreshToken: registro.refresh_token,
  });
  const atualizado: RegistroDeCredencial = {
    ...registro,
    access_token: novos.accessToken,
    refresh_token: novos.refreshToken,
    id_token: novos.idToken ?? registro.id_token,
    expires_in: novos.expiraEmSegundos,
    scopes: novos.escopos.length ? novos.escopos : registro.scopes,
    saved_at: new Date().toISOString(),
    earliest_refresh_at: novos.renovarAPartirDe?.toISOString() ?? null,
  };
  await gravar("credencial.json", atualizado);
  return atualizado;
}

const pergunta = (texto: string): PedidoAoMotor => ({
  instrucoes: "Responda em português, em uma frase curta.",
  entrada: [{ tipo: "usuario", partes: [{ tipo: "texto", texto }] }],
  ferramentas: [],
});

async function provar(modeloPedido: string | undefined): Promise<void> {
  let registro = await credencialCompleta();

  const vence = Date.parse(registro.saved_at) + registro.expires_in * 1000;
  if (vence - Date.now() < 10 * 60_000) {
    registro = await renovarLocal(registro);
    console.log("O acesso estava vencendo e foi renovado antes da prova.");
  }

  const modelos = await listarModelos(registro.access_token);
  console.log("Modelos liberados na sua conta:");
  for (const m of modelos) console.log(`  - ${m.nome}  [${m.slug}]`);

  const modelo = modeloPedido ?? modelos[0]?.slug;
  if (!modelo || !modelos.some((m) => m.slug === modelo)) {
    throw new Error("Escolha um modelo da lista acima com --modelo <slug>.");
  }

  const motor = motorChatgpt({
    modelo,
    tokenDeAcesso: async (opcoes) => {
      if (opcoes?.forcar) registro = await renovarLocal(registro);
      return registro.access_token;
    },
  });

  const primeira = await motor.responder(
    pergunta("Diga exatamente: Duke no ar."),
  );
  console.log(
    `1) O modelo ${primeira.modelo} respondeu: ${primeira.texto} (tokens: ${primeira.consumo.entrada} de entrada, ${primeira.consumo.saida} de saída)`,
  );

  const liberada = registro.earliest_refresh_at
    ? Date.parse(registro.earliest_refresh_at)
    : 0;
  if (liberada > Date.now()) {
    console.log(
      `2) A OpenAI só permite renovar esta sessão a partir de ${new Date(liberada).toLocaleTimeString("pt-BR")}. Rode \`provar\` de novo depois desse horário para a prova da renovação.`,
    );
  } else {
    registro = await renovarLocal(registro);
    console.log("2) Renovação forçada concluída e gravada.");
    const segunda = await motor.responder(
      pergunta("Diga exatamente: Duke segue no ar."),
    );
    console.log(
      `3) Depois da renovação, ${segunda.modelo} respondeu: ${segunda.texto}`,
    );
  }

  // A sonda de ferramenta: registra COMO a OpenAI devolve um pedido de
  // ferramenta nesta rota. O plano do ciclo (marco 2) depende deste formato.
  const sonda = await motor.responder({
    instrucoes: "Use a ferramenta disponível para atender ao pedido.",
    entrada: [
      {
        tipo: "usuario",
        partes: [
          { tipo: "texto", texto: "Use a ferramenta eco com o texto: teste" },
        ],
      },
    ],
    ferramentas: [
      {
        nome: "eco",
        descricao: "Devolve o texto recebido.",
        parametros: {
          type: "object",
          properties: {
            texto: { type: "string", description: "O texto a devolver" },
          },
          required: ["texto"],
          additionalProperties: false,
        },
      },
    ],
  });
  console.log(
    `4) Sonda de ferramenta — chamadas: ${JSON.stringify(sonda.chamadas)}`,
  );
  console.log(
    `   Tipos dos itens de saída: ${sonda.itensDeSaida
      .map((item) => String((item as { type?: unknown }).type))
      .join(", ")}`,
  );
}

// ---------------------------------------------------------------------------
// enviar
// ---------------------------------------------------------------------------

async function enviar(email: string): Promise<void> {
  const registro = await credencialCompleta();
  const destino = destinoDoEnvio.safeParse(await ler("destino.json"));
  if (!destino.success) {
    throw new Error(
      `Falta ${arquivo("destino.json")} com { "ssh": "usuario@servidor", "chave": "caminho da chave", "filtroDoConteiner": "nome do contêiner do Tetteo" }.`,
    );
  }

  const saida = await new Promise<{ codigo: number; texto: string }>(
    (resolver, rejeitar) => {
      const processo = spawn("ssh", argumentosDoSsh(destino.data), {
        stdio: ["pipe", "pipe", "inherit"],
      });
      let texto = "";
      processo.stdout.setEncoding("utf8");
      processo.stdout.on("data", (pedaco: string) => {
        texto += pedaco;
      });
      processo.on("error", rejeitar);
      processo.on("close", (codigo) =>
        resolver({ codigo: codigo ?? 1, texto }),
      );
      // A credencial vai pela entrada padrão. Em nenhum argumento.
      processo.stdin.end(JSON.stringify({ usuarioEmail: email, registro }));
    },
  );

  if (saida.codigo !== 0 || !saida.texto.startsWith("200 ")) {
    throw new Error(
      `O servidor não aceitou a credencial: ${saida.texto.trim().slice(0, 300) || "sem resposta"}`,
    );
  }

  await gravar("credencial.json", {
    email: registro.email,
    issuer: registro.issuer,
    subject: registro.subject,
    client_id: registro.client_id,
    ext_agent_host_id: registro.ext_agent_host_id,
    saved_at: registro.saved_at,
    enviado_em: new Date().toISOString(),
  } satisfies Mapeamento);
  console.log(
    "Credencial entregue ao servidor. Os tokens foram apagados deste computador: daqui em diante só o servidor renova.",
  );
}

// ---------------------------------------------------------------------------
// situacao
// ---------------------------------------------------------------------------

async function situacao(): Promise<void> {
  const bruto = (await ler("credencial.json")) as
    | (Partial<RegistroDeCredencial> & {
        enviado_em?: string;
      })
    | null;
  if (!bruto) {
    console.log("Nenhum login feito neste computador ainda.");
    return;
  }
  console.log(`Conta: ${bruto.email ?? "(sem e-mail)"}`);
  console.log(`Registro na OpenAI: ${bruto.client_id ? "feito" : "não feito"}`);
  if (registroDeCredencial.safeParse(bruto).success && bruto.saved_at) {
    const vence = Date.parse(bruto.saved_at) + (bruto.expires_in ?? 0) * 1000;
    console.log(
      `Tokens neste computador: sim (acesso vence às ${new Date(vence).toLocaleTimeString("pt-BR")})`,
    );
  } else {
    console.log(
      `Tokens neste computador: não${bruto.enviado_em ? ` (enviados ao servidor em ${new Date(bruto.enviado_em).toLocaleString("pt-BR")})` : ""}`,
    );
  }
}

// ---------------------------------------------------------------------------
// a porta de entrada
// ---------------------------------------------------------------------------

const MENSAGENS: Record<FalhaDoMotor["tipo"], string> = {
  "limite-do-plano":
    "Limite de uso do seu plano atingido. Veja em https://chatgpt.com/settings/usage",
  indisponivel: "A OpenAI não respondeu agora. Tente de novo em instantes.",
  "nao-elegivel":
    "A OpenAI recusou este acesso para a sua conta (política ou região).",
  "capacidade-nao-suportada":
    "O pedido usou algo que este acesso não aceita. É defeito do script.",
  "acesso-recusado": "A OpenAI recusou a credencial. Rode `entrar` de novo.",
  "resposta-incompleta": "A resposta não chegou inteira. Tente de novo.",
  defeito: "Erro inesperado na chamada. É defeito do script.",
};

function explicar(erro: unknown): string {
  if (erro instanceof FalhaDoMotor) {
    return `${MENSAGENS[erro.tipo]} [${erro.detalhe}]`;
  }
  if (erro instanceof ErroDeTokens) {
    return erro.definitivo
      ? `A sessão não vale mais (${erro.codigo}). Rode \`entrar\` de novo.`
      : `O servidor de tokens da OpenAI não respondeu (${erro.codigo}). Tente de novo.`;
  }
  return erro instanceof Error ? erro.message : "erro desconhecido";
}

const [comando, ...resto] = process.argv.slice(2);

function opcao(nome: string): string | undefined {
  const indice = resto.indexOf(`--${nome}`);
  return indice >= 0 ? resto[indice + 1] : undefined;
}

const comandos: Record<string, () => Promise<void>> = {
  entrar,
  provar: () => provar(opcao("modelo")),
  enviar: () => {
    const email = opcao("email");
    if (!email) {
      throw new Error("Informe --email com o seu e-mail de login no Tetteo.");
    }
    return enviar(email);
  },
  situacao,
};

const executar = comando ? comandos[comando] : undefined;
if (!executar) {
  console.log(
    "Uso: npx tsx scripts/chatgpt-plano/duke.ts <entrar|provar|enviar|situacao> [--modelo <slug>] [--email <login no Tetteo>]",
  );
  process.exitCode = 1;
} else {
  Promise.resolve()
    .then(executar)
    .catch((erro: unknown) => {
      console.error(explicar(erro));
      process.exitCode = 1;
    });
}
```

- [ ] **Step 6: Conferir o script sem falar com a OpenAI**

```bash
npx tsx scripts/chatgpt-plano/duke.ts
npx tsx scripts/chatgpt-plano/duke.ts situacao
npm run typecheck && npx eslint scripts/chatgpt-plano src/server/ia/chatgpt-plano/envio.ts
```

Expected: o primeiro comando imprime a linha de uso e sai com código 1; o segundo imprime "Nenhum login feito neste computador ainda." (ou a conta já registrada); o terceiro não aponta erros.

- [ ] **Step 7: Commit**

```bash
git add src/server/ia/chatgpt-plano/envio.ts src/server/ia/chatgpt-plano/envio.test.ts scripts/chatgpt-plano/duke.ts
git commit -m "feat(duke): login no computador do dono e envio da credencial por SSH" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 11: Variáveis, documentação e acertos no desenho

**Files:**

- Modify: `.env.example`
- Create: `docs/duke.md`
- Create: `docs/duke-threat-model.md`
- Modify: `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`

**Interfaces:**

- Consumes: o comportamento entregue nas Tasks 1 a 10.
- Produces: documentação. Nenhum código.

- [ ] **Step 1: Declarar as variáveis**

No fim de `.env.example`, acrescente:

```bash

# ---------------------------------------------------------------------------
# DUKE — o agente do dono, movido pela assinatura do ChatGPT dele
# ---------------------------------------------------------------------------
# Não existe chave de API da OpenAI aqui: o acesso vem do login oficial, feito
# no computador do dono (scripts/chatgpt-plano/duke.ts) e guardado cifrado no
# banco. Veja docs/duke.md.
#
# Chave estável opcional do cofre do Duke (mínimo 32 caracteres). Sem ela,
# deriva de AUTH_SECRET. Preserve-a antes de trocar AUTH_SECRET; nunca a
# publique.
DUKE_CREDENTIAL_KEY=""
# O relógio que mantém a sessão do ChatGPT viva. "false" desliga.
DUKE_RELOGIO_ENABLED="true"
```

- [ ] **Step 2: Escrever o guia de operação**

Create `docs/duke.md`:

````markdown
# Duke — operação

O Duke é o agente de IA do dono, movido pela assinatura do ChatGPT dele. O
desenho está em `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`.
Este guia cobre o que já está no ar.

## O que existe hoje (marco 1)

- O login oficial da OpenAI, feito no computador do dono.
- A credencial cifrada no banco do Tetteo, uma por organização, com um dono.
- A renovação automática, com uma renovação por vez.
- O motor que chama o modelo, ainda sem conversa: o WhatsApp chega nos marcos
  seguintes.

Não existe chave de API da OpenAI em lugar nenhum. Se o limite do plano
acabar ou o acesso cair, o Duke para e avisa; nunca troca para uma API paga.

## Conectar a assinatura

Tudo roda na pasta do projeto, no computador do dono.

1. **Entrar.** Abre a página da OpenAI no navegador; quem entra e autoriza é
   o dono.

   ```bash
   npx tsx scripts/chatgpt-plano/duke.ts entrar
   ```

2. **Provar.** Lista os modelos da conta, faz uma pergunta real, força uma
   renovação e pergunta de novo.

   ```bash
   npx tsx scripts/chatgpt-plano/duke.ts provar --modelo <slug da lista>
   ```

3. **Enviar.** Entrega a credencial ao servidor por SSH e apaga os tokens do
   computador.

   ```bash
   npx tsx scripts/chatgpt-plano/duke.ts enviar --email <login do dono no Tetteo>
   ```

`situacao` mostra o que está guardado no computador, sem nenhum token.

### Os arquivos do computador

Ficam em `~/.config/tetteo/chatgpt-plano/`, fora de qualquer repositório, com
acesso só do usuário:

| Arquivo           | Guarda                                                               |
| ----------------- | -------------------------------------------------------------------- |
| `maquina.json`    | O identificador desta máquina (`ext_agent_host_id`)                  |
| `credencial.json` | O registro do login. Depois de `enviar`, só o mapeamento, sem tokens |
| `destino.json`    | Para onde enviar: `ssh`, `chave` e `filtroDoConteiner`. Criado à mão |

`destino.json` nunca entra no Git: o endereço do servidor é do dono.

## No servidor

- A credencial entra por `POST /api/duke/conexao/importar`, que só aceita o
  segredo de importação gerado a cada subida do contêiner. O segredo fica num
  arquivo dentro do contêiner; de fora, ninguém o conhece.
- Um relógio confere a sessão a cada 30 minutos e renova a que está há 24
  horas sem renovar. É o que a mantém viva dentro dos 30 dias.
- O log mostra `[duke] credencial importada` e
  `[duke] sessão do ChatGPT: renovada`. Nunca um token.

### Variáveis

| Variável               | Efeito                                                                    |
| ---------------------- | ------------------------------------------------------------------------- |
| `DUKE_CREDENTIAL_KEY`  | Chave estável do cofre (32+ caracteres). Sem ela, deriva de `AUTH_SECRET` |
| `DUKE_RELOGIO_ENABLED` | `false` desliga o relógio da sessão                                       |

Trocar `AUTH_SECRET` sem ter `DUKE_CREDENTIAL_KEY` torna a credencial
ilegível. O efeito é o dono precisar entrar de novo; nenhum token fica
exposto.

## Quando algo dá errado

| Sintoma                                         | O que fazer                                                            |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| A conexão ficou em "precisa entrar"             | Rodar `entrar`, `provar` e `enviar` de novo                            |
| O servidor ficou mais de 30 dias sem renovar    | O mesmo: a sessão venceu                                               |
| `enviar` diz que o contêiner não foi encontrado | Conferir `filtroDoConteiner` em `destino.json`                         |
| `enviar` devolve 409                            | O Duke da organização já tem outro dono                                |
| `enviar` devolve 403                            | O usuário não tem `duke.usar` na rede inteira                          |
| Limite do plano atingido                        | Ver `https://chatgpt.com/settings/usage`. O Duke não usa outro caminho |

## Consumo, limite e desconexão

- **Ver o consumo e limitar este aplicativo:** `https://chatgpt.com/settings/usage`.
- **Cortar o acesso de vez:** desconectar o aplicativo "Tetteo" nas
  configurações do ChatGPT. A OpenAI ainda não oferece revogação por máquina
  para sessão transferida ao servidor.
````

- [ ] **Step 3: Escrever o modelo de ameaças do marco 1**

Create `docs/duke-threat-model.md`:

```markdown
# Duke — modelo de ameaças

Cobre o que o marco 1 pôs no ar: o login da assinatura do ChatGPT, a
credencial no servidor e a renovação. O canal de WhatsApp, as ferramentas e a
tela entram aqui quando forem construídos.

## O que precisa ser protegido

| Ativo                             | Por quê                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------ |
| Token de renovação do ChatGPT     | Dá acesso contínuo ao plano do dono. Rotativo: usado duas vezes, mata a sessão |
| Token de acesso                   | Uma hora de uso do plano                                                       |
| ID token                          | Identifica a conta do dono na OpenAI                                           |
| A chave do cofre                  | Abre os três acima                                                             |
| O vínculo "quem é o dono do Duke" | Decide quem fala com o Duke e quem vê as conversas dele                        |

## Fronteiras de confiança

1. **Computador do dono ↔ OpenAI.** Login pelo navegador, com PKCE, `state` e
   `nonce`. O Tetteo nunca vê a senha.
2. **Computador do dono ↔ VPS.** SSH. A credencial atravessa pela entrada
   padrão, uma vez.
3. **Internet ↔ aplicação.** A rota de importação fica fora do login, atrás do
   segredo da subida.
4. **Aplicação ↔ banco.** Tokens cifrados com chave que não está no banco.
5. **Aplicação ↔ OpenAI.** Renovação e inferência, com o token de acesso.

## Abusos considerados

| Abuso                                                           | Defesa                                                                                                 | Resíduo                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Alguém na internet envia uma credencial falsa para virar o dono | A rota exige o segredo da subida, que só existe dentro do contêiner; a exceção no proxy é a rota exata | Quem tem root na VPS consegue. Já alcançava banco e ambiente |
| Credencial forjada com ID token inventado                       | O servidor refaz a validação: assinatura contra as chaves da OpenAI, emissor, audiência e validade     | —                                                            |
| Um diretor tenta tomar o Duke de outro                          | Um Duke por organização; importação de outra pessoa é recusada (409)                                   | —                                                            |
| Gerente de uma loja tenta virar dono                            | `duke.usar` precisa valer na rede inteira                                                              | —                                                            |
| Vazamento do banco (cópia, backup)                              | Tokens em AES-256-GCM; a chave deriva de segredo do ambiente, fora do banco; cifra amarrada à linha    | Banco **e** ambiente vazados juntos expõem os tokens         |
| Token copiado para outra linha ou outra organização             | Organização, usuário e conexão entram como dado autenticado da cifra                                   | —                                                            |
| Token em log, URL, auditoria ou mensagem de erro                | Erros carregam só códigos curtos; a auditoria guarda identificadores; testes conferem as respostas     | Disciplina em código novo                                    |
| Token no repositório público                                    | Arquivos locais fora do repositório; nenhum segredo em `.env.example`; varredura antes de publicar     | —                                                            |
| Duas renovações simultâneas matam a sessão                      | Trava do banco por conexão; quem chega segundo relê a linha                                            | Queda do processo entre a resposta da OpenAI e a gravação    |
| Renovação em laço contra a OpenAI                               | Erro definitivo marca "precisa entrar" e para; passageiro não repete sozinho                           | —                                                            |
| O sistema cai para uma API paga sem o dono saber                | Não existe chave de API cadastrada nem motor reserva; o SDK roda com `maxRetries: 0`                   | —                                                            |
| Injeção de comando no envio por SSH                             | Destino e filtro do contêiner aceitam só nome simples; o programa remoto vai em base64                 | —                                                            |
| Página falsa captura o retorno do login                         | Retorno só em `127.0.0.1`; `state` conferido antes de tudo; código trocado com o verificador PKCE      | Malware no próprio computador do dono                        |
| Credencial esquecida no computador do dono                      | `enviar` apaga os tokens locais; a pasta tem acesso só do usuário                                      | Entre `entrar` e `enviar`, os tokens estão no computador     |

## O que o marco 1 não faz

- Não há inferência no servidor: o motor existe, mas nada o chama ainda.
- Não há tela nem botão de desconectar: a revogação é feita nas configurações
  do ChatGPT.
- A assinatura só pode trabalhar para o dono. Os marcos seguintes precisam
  manter isso: nenhum outro webhook, canal, App, rotina ou usuário alcança o
  motor do plano.
```

- [ ] **Step 4: Acertar o desenho**

Em `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`:

1. Na tabela "Onde cada parte mora" (§4), na linha de `scripts/chatgpt-plano/`, troque a descrição por: `O login no computador e o envio por SSH. TypeScript rodado com tsx, como os outros scripts; reaproveita as regras de src/server/ia/chatgpt-plano/`.
2. Em §5.2, troque `` `scripts/chatgpt-plano/entrar.mjs` faz, nesta ordem: `` por `` `scripts/chatgpt-plano/duke.ts entrar` faz, nesta ordem: ``.
3. No diagrama de §4, troque `scripts/chatgpt-plano/entrar.mjs` por `scripts/chatgpt-plano/duke.ts`.
4. Em §18, troque a frase das variáveis por: ``Variáveis novas no Dokploy, todas opcionais: `DUKE_CREDENTIAL_KEY`, `DUKE_RELOGIO_ENABLED` e `DUKE_TRANSCRICAO_MODELO`.``
5. Em §20, na lista "A confirmar na documentação durante a implementação", apague o item sobre os itens de raciocínio e acrescente, logo acima da lista, o parágrafo: `Já confirmado: sem estado guardado na OpenAI, o raciocínio do modelo atravessa os passos devolvendo todos os itens de saída exatamente como vieram (guia de raciocínio da OpenAI, modo sem estado).`

- [ ] **Step 5: Formatar e revisar o diff**

```bash
npx prettier --write docs/duke.md docs/duke-threat-model.md docs/superpowers/specs/2026-12-30-duke-fase-1-design.md
npx prettier --check .
git diff --stat
```

Expected: `All matched files use Prettier code style!` e um diff que só toca os quatro arquivos desta task.

- [ ] **Step 6: Commit**

```bash
git add .env.example docs/duke.md docs/duke-threat-model.md docs/superpowers/specs/2026-12-30-duke-fase-1-design.md
git commit -m "docs(duke): operação, modelo de ameaças e variáveis do marco 1" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 12: Verificação completa, a prova com o dono e a publicação

A ordem é de propósito: a chamada real à OpenAI é provada **no computador do dono antes de publicar**. Se a API real responder num formato diferente do esperado, o ajuste entra no mesmo pull request.

**Files:**

- Modify: `docs/duke.md` (acrescenta a seção "O que a prova mostrou")

**Interfaces:**

- Consumes: tudo.
- Produces: o marco 1 em produção, com a credencial do dono no servidor, e o registro do formato real das respostas da OpenAI para o plano do marco 2.

- [ ] **Step 1: Rodar tudo**

```bash
npm run check
npm run test:integracao
npm run build
```

Expected: os três terminam sem erro. Se `npm run check` reclamar de formatação, rode `npx prettier --write` nos arquivos apontados e repita.

- [ ] **Step 2: O dono entra — única etapa em que ele age**

```bash
npx tsx scripts/chatgpt-plano/duke.ts entrar
```

O navegador abre na página da OpenAI. **Quem entra na conta e autoriza é o dono.** Nunca peça senha nem token na conversa.

Expected: `Login concluído para <e-mail da conta>. Próximo passo: provar.`

> **Ajustes feitos nesta etapa, na execução (o código da Task 10 acima ficou anterior a eles; vale o arquivo no repositório):**
>
> - A página abria só no navegador padrão do sistema. No computador do dono o padrão não era o navegador em que a conta do ChatGPT estava aberta: ele entrou e a OpenAI mostrou erro. Entrou a opção `entrar --navegador <chrome|edge>`, com as regras em `src/server/ia/chatgpt-plano/navegador.ts` e teste em `navegador.test.ts`. Com `--navegador chrome` o login concluiu na primeira tentativa.
> - Para listar os modelos sem fazer pergunta com um modelo que o dono não escolheu, rode `provar --modelo so-listar`: a lista sai e o comando para pedindo a escolha.
> - `provar` renovava antes da primeira pergunta com 10 minutos de margem. A OpenAI só libera a renovação 54 minutos depois do login (`earliest_refresh_at`), então essa margem pedia cedo demais e a renovação forçada do Step 3 nunca acontecia. Agora `provar` só renova antes se o acesso não dá nem para a primeira pergunta.
> - O dono pediu para não esperar esse horário. Entrou `provar --renovar-ja`, que tenta a renovação antes do `earliest_refresh_at`. A documentação da OpenAI não diz o que acontece nesse caso; na prova a renovação foi aceita, 37 minutos depois do login.

- [ ] **Step 3: Provar a chamada real e a renovação**

```bash
npx tsx scripts/chatgpt-plano/duke.ts provar
```

A primeira execução usa o primeiro modelo da lista. Mostre a lista ao dono, peça a escolha dele e rode de novo com ela:

```bash
npx tsx scripts/chatgpt-plano/duke.ts provar --modelo <slug escolhido pelo dono>
```

Expected: a linha `1)` com o modelo e a resposta "Duke no ar."; a linha `2)` com a renovação concluída, ou com o horário a partir do qual a OpenAI a permite (nesse caso, repita depois desse horário até ver a linha `3)`); a linha `3)` com a segunda resposta; e a linha `4)` com as chamadas da sonda de ferramenta.

Se a sonda falhar com `capacidade-nao-suportada`, ou se a linha `4)` vier sem nenhuma chamada, a API real trata as ferramentas de um jeito diferente do que `montarCorpo` e `lerFluxo` esperam. Pare aqui: reproduza o formato real num teste novo de `motor.test.ts`, ajuste o código até o teste e a sonda passarem, e só então continue.

- [ ] **Step 4: Registrar o que a prova mostrou**

Em `docs/duke.md`, acrescente no fim a seção abaixo. Em cada item, troque a descrição pelo que o Step 3 imprimiu. Nenhum token, nenhum e-mail.

```markdown
## O que a prova mostrou

Registrado na prova do marco 1. O plano do ciclo (marco 2) parte daqui.

- **Modelos liberados na conta:** os `slug` listados pelo comando `provar`.
- **Modelo escolhido pelo dono:** o `slug` usado na prova.
- **Pedido de ferramenta:** o conteúdo da linha `4)` — se o nome veio puro
  (`eco`) ou com o espaço (`tetteo`) junto, e se o campo `espaco` veio
  preenchido.
- **Itens de saída:** os tipos listados (por exemplo `reasoning`,
  `function_call`, `message`).
- **Renovação:** se foi permitida na hora ou só a partir de um horário
  (`earliest_refresh_at`).
```

```bash
npx prettier --write docs/duke.md
git add docs/duke.md
git commit -m "docs(duke): o que a prova do marco 1 mostrou" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

- [ ] **Step 5: Varrer o que vai ser publicado**

```bash
git diff origin/main...HEAD | grep -n -E "eyJ[A-Za-z0-9_-]{30,}|oaiapp_[A-Za-z0-9]{12,}|sk-[A-Za-z0-9]{20,}|[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}" | grep -v -E "127\.0\.0\.1|203\.0\.113\." || echo "nada encontrado"
git status --short
```

Expected: `nada encontrado`, e nenhum arquivo `.env.local`, `credencial.json` ou `destino.json` na lista. (`203.0.113.x` é a faixa reservada para exemplos, usada nos testes.)

- [ ] **Step 6: Atualizar o ramo e abrir o pull request**

```bash
git fetch origin main
git merge origin/main
npm run check && npm run build
git push -u origin claude/agente-harness-proprio
gh pr create --base main --title "feat(duke): marco 1 — login da assinatura do ChatGPT, cofre e motor" --body "$(cat <<'EOF'
## O que entra

Marco 1 do Duke (`docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`):

- Login oficial da OpenAI no computador do dono (`scripts/chatgpt-plano/duke.ts`).
- Credencial cifrada no banco, uma por organização, com um dono.
- Renovação com trava do banco e relógio que mantém a sessão viva.
- Motor ChatGPT atrás do contrato `Motor`, com mapa de erros e lista de modelos.
- Rota interna ao contêiner para receber a credencial.

Nada chama o motor no servidor ainda: o WhatsApp chega no marco 3.

## Como foi verificado

- `npm run check`, `npm run test:integracao` e `npm run build`.
- Nenhum teste automático fala com a OpenAI.
- Chamada real e renovação provadas pelo dono com `duke.ts provar` (`docs/duke.md`).
- Migração só aditiva: `duke_host` e `duke_conexao_chatgpt`.

Operação em `docs/duke.md`; ameaças em `docs/duke-threat-model.md`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

Expected: o endereço do pull request. Se o `merge` trouxer conflito, resolva preservando as mudanças das duas partes e repita as verificações antes do `push`.

- [ ] **Step 7: Integrar e conferir a publicação**

```bash
gh pr merge --merge
```

Depois, no PowerShell, só para consultar:

```powershell
& "$env:USERPROFILE/.config/dokploy/Invoke-Dokploy.ps1" -Endpoint project.all
```

Expected: a publicação do Tetteo aparece concluída depois do commit do merge. Só então siga: a migração roda na subida do contêiner, e a rota de importação só existe com o código novo no ar.

- [ ] **Step 8: Enviar a credencial ao servidor**

Crie `~/.config/tetteo/chatgpt-plano/destino.json` com o endereço SSH, a chave e o nome do contêiner do Tetteo. Os valores estão em `~/.config/dokploy/README.md` e no painel do Dokploy; **não vão para o repositório**. Depois:

```bash
npx tsx scripts/chatgpt-plano/duke.ts enviar --email <login do dono no Tetteo>
npx tsx scripts/chatgpt-plano/duke.ts situacao
```

Expected: `Credencial entregue ao servidor…` e, em `situacao`, `Tokens neste computador: não (enviados ao servidor em …)`.

- [ ] **Step 9: Conferir no servidor, sem ler token**

No servidor, pelo SSH já configurado, consulte os logs do contêiner do Tetteo dos últimos 40 minutos filtrando por `[duke]`.

Expected: `[duke] credencial importada` e, até 30 minutos depois (ou no horário liberado pela OpenAI), `[duke] sessão do ChatGPT: renovada`. Se aparecer `precisa-entrar`, a renovação do servidor falhou: pare e investigue antes de seguir.

- [ ] **Step 10: Diário e resumo ao dono**

```bash
node "C:/Users/Lenovo/.agents/diario/diario.mjs" anotar claude 'Duke marco 1 em producao: assinatura ChatGPT do dono conectada pelo login oficial, credencial cifrada no banco, renovacao do servidor conferida. Sem inferencia no servidor ainda; proximo e o marco 2 (ciclo e ferramentas)' 'docs/duke.md; docs/superpowers/plans/2026-12-30-duke-marco-1-login-cofre-motor.md'
```

Depois, diga ao dono, em até 5 linhas: como ver o consumo e limitar este aplicativo (`https://chatgpt.com/settings/usage`), como desconectar (configurações do ChatGPT, aplicativo "Tetteo") e que o próximo passo é o plano do marco 2.

---

## O que este plano não cobre

- O botão **Desconectar** e a escolha do modelo no servidor: chegam com a tela (marco 5). A função `revogarSessao` já existe.
- As tabelas do canal, do pareamento, das conversas e das saídas: marco 3.
- O ciclo do agente e as cinco ferramentas: marco 2.
- Foto e áudio: marco 4. O corpo da chamada já aceita imagem.
