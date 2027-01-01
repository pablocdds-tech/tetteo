# Duke — marco 5: a tela, o modelo de ameaças completo e a prova final — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O dono abre o Duke no Tetteo e vê se ele está de pé (a conexão com o ChatGPT, o número, o aparelho), pausa, pareia, escolhe o modelo e a unidade, lê o histórico e desconecta — e a fase 1 fecha com o modelo de ameaças completo e a prova de ponta a ponta em produção.

**Architecture:** A tela é um App novo no registro (`/duke`), com duas páginas renderizadas no servidor e ações de servidor. Tudo passa por uma porta só, `acessoAoDuke`, que confere pela sessão que a pessoa é a DONA da conexão da organização: ter `duke.usar` não basta. As ações reaproveitam os serviços que os comandos já usam; a situação e a ligação do número saem da rota interna para uma costura que o comando e a tela chamam igual. Desconectar é novo: revoga a sessão no endereço que a OpenAI publica e apaga os tokens, sob a mesma trava da renovação.

**Tech Stack:** Next.js 16 (App Router, ações de servidor, `useActionState`), TypeScript, Prisma 7 + PostgreSQL, Zod 4, `node:test` com `tsx`. Nenhuma dependência nova. Nenhuma migração: `DESCONECTADA` e `avisoVistoEm` já existem desde o marco 1. Nenhuma variável nova.

**Desenho:** `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md` (§5.6, §7.1, §7.2, §11, §14, §15, §17).

## Global Constraints

- O repositório é público. Nada de `.env`, credencial, endereço do servidor, nome real de instância, e-mail, telefone, número do negócio ou conteúdo de conversa em código, teste, documento ou mensagem de commit.
- Só o dono do Duke vê e age. Toda página e toda ação conferem, no servidor, que o usuário da sessão é o dono da conexão da organização. Outro diretor não recebe dado nenhum.
- Nenhum token, texto cifrado, segredo do webhook ou telefone inteiro chega ao navegador, ao log, a um endereço ou à auditoria.
- A assinatura só trabalha para o dono. Nenhuma ação da tela faz inferência nem abre caminho novo até o motor do plano.
- Nunca trocar para uma API paga nem para outro motor. Limite atingido ou acesso caído: avisar e parar.
- Nenhum nome de modelo escrito no código: a lista vem da conta, e só entra um `slug` que está nela.
- Um App não importa de outro App. `*.test.ts` não importa nada que importe `@/server/db`; o que toca o banco é `*.integracao.ts`.
- Componentes e cores do `DESIGN.md` e de `src/design-system/`. Cartão não entra em cartão; uma ação primária por tela; navegar é `<a>`, fazer é `<button>`.
- Testes com banco rodam no ambiente descartável da VPS, nunca num banco ligado no computador do dono, nunca no banco de produção.
- `npm run check` e `npm run build` passam antes de publicar. Código novo só vai para a `main` depois do "sim" do dono. Nunca forçar push.
- Migrações de produção só com `prisma migrate deploy`. Este plano não tem migração.

## Estado deste plano

As tarefas 1 a 5 foram **escritas e testadas no ramo `claude/duke-marco-5` em 31/12/2026, durante a escrita do plano**, para o plano não sair com código que não roda. Os blocos de código abaixo são cópia exata dos arquivos do ramo, ou o diff deles contra a `main`. Os testes foram escritos junto com o código; o passo de ver cada teste falhar antes não foi registrado.

Verificado em 31/12/2026, com o ramo em cima da `main` daquele dia:

- `npm run check`: sem erro, 1.300 testes de unidade, 0 falhas, e os cinco avisos antigos do ESLint.
- `npm run build`: sem erro, com os três avisos antigos do Turbopack, e `/duke` e `/duke/historico` na lista de rotas.
- Testes com banco, **no ambiente de teste descartável da VPS**: 690 testes, 0 falhas. O que foi criado lá para a rodada (pasta, contêiner e dois bancos) foi removido no fim, e o banco de teste voltou a ficar desligado.
- Varredura do histórico do Git (a `main` e este ramo): nenhum token, chave de API ou chave privada.

**A aparência da tela não foi vista antes de publicar.** Não há banco no computador do dono (regra dele), e sem banco a tela não abre. O que existe é a compilação, as regras de camadas e os testes do que a tela chama. A tarefa 6 confere a tela em produção logo depois da publicação.

Uma revisão independente do código, feita só de leitura, não conseguiu quebrar nenhuma das regras de segurança (só o dono; nada sensível no navegador, no log ou em endereço; nenhuma inferência; nenhuma regra do comando afrouxada) e apontou seis ajustes. Cinco já estão no ramo, com teste onde cabia: a lista que voltava ao valor antigo depois de salvar; a conversa parada que aparecia como em andamento; a desconexão que podia estourar o tempo da transação; a credencial nova que seria apagada se chegasse durante a desconexão; e o canal buscado só pela pessoa, sem a organização. A conferência deste plano contra o desenho achou uma falta, que também já está no ramo, com teste: o desenho diz que a tela mostra os envios de resultado incerto (§7.4 e §14), e a primeira versão não mostrava.

O sexto ajuste da revisão fica registrado como limite: ao clicar em **Entendi**, **Desconectar** ou **Revogar o aparelho**, o botão some e o foco do teclado volta ao começo da página.

Falta a tarefa 6: o "sim" do dono, a publicação, a conferência da tela em produção e a prova final. Parte da prova depende do aparelho dele.

## Os planos da fase 1

| Marco | Plano                                                    | Estado                       |
| ----- | -------------------------------------------------------- | ---------------------------- |
| 1     | Login, cofre, renovação e motor provado por comando      | publicado em 30/12/2026      |
| 2     | O ciclo e as cinco ferramentas                           | publicado em 30/12/2026      |
| 3     | O canal por texto: JB, pareamento, entrada, fila e saída | publicado em 30/12/2026      |
| 4     | Áudio e foto                                             | publicado em 30 e 31/12/2026 |
| 5     | A tela, o modelo de ameaças completo e a prova           | **este plano**               |

## O que o código e a produção mostraram antes de escrever

- **O banco já estava pronto para a tela.** `DukeConexaoChatgpt` tem a situação `DESCONECTADA` e o campo `avisoVistoEm` desde o marco 1; `DukeMensagem` guarda o modelo e os tokens de cada resposta desde o marco 3. Nenhuma migração.
- **Desconectar já tinha metade escrita.** `revogarSessao` (em `tokens.ts`) e `buscarDescoberta` (em `id-token.ts`, que devolve o endereço de revogação) existem e têm teste desde o marco 1, sem ninguém chamar. A descoberta da OpenAI, lida em 31/12/2026, publica um `revocation_endpoint`.
- **As regras do número moravam dentro da rota do comando.** `POST /api/duke/canal` fazia, no próprio arquivo, a leitura da situação e a ligação com o Evolution. A tela precisa das duas: elas saem para `_costura/numero.ts`, e a rota passa a chamá-las. Os testes da rota continuam valendo como estão.
- **Escolher o modelo identificava o dono pelo e-mail.** O miolo ganha uma entrada para quem já tem a conexão em mãos (`modeloDaConexao`); o comando não muda.
- **Não existe campo "o plano está no limite".** O motor devolve a recusa a cada pergunta, e o Duke grava o aviso fixo como a fala dele naquele turno. A tela lê a última fala.
- **O login não cabe na tela.** Ele é feito no computador do dono, com retorno em `127.0.0.1`, e a credencial viaja por SSH (marco 1). A tela mostra o passo a passo; não inicia o login.
- **Outro diretor tem `*`.** A permissão `duke.usar` vale para todo diretor, então o ícone aparece para todos eles. Quem barra é a porta da tela, pela pessoa.
- **A sessão das telas depende do Next.** `obterContexto` lê o cookie e a sessão do Auth.js, e não roda em teste. Por isso a regra de quem abre fica numa função pura de banco (`acessoAoDuke`), testada com banco, e as ações ficam finas.

## Decisões deste plano

- **Duas páginas: o painel e o histórico.** O desenho listava o histórico como um bloco; ele ganhou página própria e o painel mostra só as cinco últimas conversas.
- **Uma porta só.** `acessoAoDuke(sessão)` devolve `dono`, `sem-duke`, `de-outra-pessoa` ou `sem-permissao`. As páginas e todas as ações começam por ela.
- **Outro diretor vê uma tela que diz que o Duke é pessoal**, sem dado nenhum. Um ícone que leva a "página não encontrada" pareceria defeito. Quem não tem a permissão recebe página inexistente.
- **O login continua no computador.** O bloco da conexão mostra o passo a passo "Continuar com ChatGPT" com os dois comandos. Nenhum token passa pelo navegador.
- **Desconectar apaga os tokens mesmo sem a confirmação da OpenAI.** Quem pediu para desconectar quer o Tetteo sem a credencial. Sem a confirmação, a tela avisa e aponta as configurações do ChatGPT. A linha da conexão fica, com o dono e o modelo.
- **Desconectar usa a trava da renovação.** As duas nunca correm juntas. A descoberta do endereço é lida antes da trava.
- **Desconectar não apaga a credencial de quem entrou de novo no meio do caminho.** A importação usa outra trava; por isso o apagar só vale para a credencial que foi lida e revogada.
- **"Limite de uso atingido" vem da última fala do Duke.** Se foi o aviso do limite, a faixa aparece; a primeira resposta de verdade a apaga. O Duke não presume quando o limite volta.
- **A lista de modelos só é pedida quando o dono clica em trocar.** Abrir o painel não chama a OpenAI.
- **O código de pareamento volta na resposta da ação**, aparece uma vez e não entra em endereço. O log registra que foi gerado.
- **Pela tela, o número só vem de uma conta particular do dono em Atendimentos.** É mais estreito que o comando, que aceita qualquer instância que passe pelas regras.
- **O histórico não traz o resultado bruto das consultas.** Mostra o nome, o que foi pedido, se deu certo e a duração.
- **O Evolution fora do ar não derruba o painel.** O bloco do número avisa e o resto abre.
- **Resposta sem entrega confirmada aparece como contagem.** O bloco do número diz quantas respostas dos últimos 7 dias saíram sem confirmação e quantas não saíram, e o histórico marca a conversa. O texto da resposta não entra na contagem. É o "a tela mostra" do desenho (§7.4 e §14).
- **O formulário não é zerado depois da ação.** O React zera os campos quando uma ação de formulário termina, e a lista voltaria a mostrar o valor antigo logo depois de salvar. O envio é feito pelo próprio controle.
- **Pausar e retomar são um controle só**, que fica no lugar e muda de nome.
- **Conversa parada há mais de 3 horas não aparece como em andamento.** O fim por silêncio só é gravado quando chega a mensagem seguinte.
- **O canal da tela é o da organização da conexão**, e não só o da pessoa.
- **As ações devolvem uma frase**, mostrada ao lado do botão. Nenhum estado vai para o endereço, a não ser `?modelos=1` (abrir a lista) e `?antes=<data>` (página do histórico).
- **O que a tela não faz:** não inicia o login, não apaga conversa, não mostra QR Code do número (isso é da Severina) e não tem segundo fator próprio.

## Estrutura de arquivos

| Arquivo                                     | Responsabilidade                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| `src/server/ia/chatgpt-plano/desconexao.ts` | Revogar a sessão e apagar os tokens, sob a trava da renovação                  |
| `src/server/ia/chatgpt-plano/conexao.ts`    | (muda) O aviso "você está usando o seu plano": ler e marcar como visto         |
| `src/modules/duke/manifest.ts`              | O App Duke: rota, ícone, cor, navegação e permissão                            |
| `src/modules/duke/services/painel.ts`       | `acessoAoDuke`: quem abre o painel                                             |
| `src/modules/duke/schemas/historico.ts`     | Contas puras do histórico: resumo, limite do plano, rótulos                    |
| `src/modules/duke/services/historico.ts`    | As conversas de um canal para a tela, sem o resultado bruto das consultas      |
| `src/modules/duke/services/canal.ts`        | (muda) `canalDaConexao`: o canal da organização da conexão                     |
| `src/modules/duke/services/modelo.ts`       | (muda) `modeloDaConexao`, para quem já sabe de quem é a conexão                |
| `src/app/api/duke/_costura/numero.ts`       | A situação do número e a ligação a uma instância, para o comando e para a tela |
| `src/app/api/duke/canal/receber.ts`         | (muda) Passa a chamar a costura do número                                      |
| `src/app/(shell)/duke/porta.tsx`            | A entrada das páginas, a tela de quem não é o dono e o passo a passo de entrar |
| `src/app/(shell)/duke/acoes.ts`             | As ações de servidor da tela                                                   |
| `src/app/(shell)/duke/controles.tsx`        | O formulário com botão e retorno, e o código de pareamento                     |
| `src/app/(shell)/duke/formato.ts`           | Datas, números e durações                                                      |
| `src/app/(shell)/duke/page.tsx`             | O painel                                                                       |
| `src/app/(shell)/duke/historico/page.tsx`   | O histórico                                                                    |

---

### Task 1: Desconectar

**Files:**

- Create: `src/server/ia/chatgpt-plano/desconexao.ts`
- Create: `src/server/ia/chatgpt-plano/desconexao.integracao.ts`
- Modify: `src/server/ia/chatgpt-plano/conexao.ts`

**Interfaces:**

- Consumes: `revogarSessao(d: { clientId; refreshToken; endereco }): Promise<boolean>` de `./tokens`; `buscarDescoberta(): Promise<{ jwksUri; enderecoDeRevogacao: string | null }>` de `./id-token`; `decifrar(escopo, texto)` de `./cofre`.
- Produces:
  - `desconectarConexao(conexaoId: string, deps?: { revogar?: (d: { clientId: string; refreshToken: string }) => Promise<boolean> }): Promise<Desconexao>`
  - `type Desconexao = { tipo: "desconectada"; revogada: boolean } | { tipo: "ja-desconectada" } | { tipo: "sem-conexao" } | { tipo: "mudou" }` — `mudou`: entraram de novo durante a desconexão, e nada foi apagado
  - `avisoDoPlanoVistoEm(conexaoId: string): Promise<Date | null>` e `marcarAvisoDoPlanoVisto(conexaoId: string, agora?: Date): Promise<void>`, em `conexao.ts`

- [x] **Step 1: Escrever o teste com banco**

Create `src/server/ia/chatgpt-plano/desconexao.integracao.ts`:

```ts
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";

import { gravarImportacao } from "./conexao";
import { desconectarConexao } from "./desconexao";
import { criarCenario, limparBanco } from "./integracao/cenario";
import { registroDeTeste } from "./integracao/chaves-de-teste";
import { ConexaoPrecisaEntrar, tokenDeAcesso } from "./renovacao";

let c: Awaited<ReturnType<typeof criarCenario>>;
let conexaoId: string;
let original: ReturnType<typeof registroDeTeste>;

const IDENTIDADE = { sujeito: "sujeito-de-teste", email: "dono@exemplo.test" };

const linha = () =>
  db.dukeConexaoChatgpt.findUniqueOrThrow({ where: { id: conexaoId } });

/** Uma revogação de mentira: guarda o que recebeu e responde o combinado. */
function revogador(confirma: boolean) {
  const chamadas: { clientId: string; refreshToken: string }[] = [];
  return {
    chamadas,
    revogar: async (d: { clientId: string; refreshToken: string }) => {
      chamadas.push(d);
      return confirma;
    },
  };
}

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
  original = registroDeTeste();
  const r = await gravarImportacao({
    organizacaoId: c.org.id,
    usuarioId: c.diretor.id,
    registro: original,
    identidade: IDENTIDADE,
  });
  conexaoId = r.id;
});

after(async () => {
  await db.$disconnect();
});

describe("desconectar o Duke do ChatGPT", () => {
  test("revoga a sessão com o token guardado e apaga os três tokens", async () => {
    const { revogar, chamadas } = revogador(true);
    const resultado = await desconectarConexao(conexaoId, { revogar });

    assert.deepEqual(resultado, { tipo: "desconectada", revogada: true });
    assert.deepEqual(chamadas, [
      { clientId: original.client_id, refreshToken: original.refresh_token },
    ]);

    const depois = await linha();
    assert.equal(depois.situacao, "DESCONECTADA");
    assert.equal(depois.accessTokenCifrado, "");
    assert.equal(depois.refreshTokenCifrado, "");
    assert.equal(depois.idTokenCifrado, null);
    assert.equal(depois.ultimoErro, null);
    // O dono, a organização e o client_id ficam: entrar de novo não muda o dono.
    assert.equal(depois.usuarioId, c.diretor.id);
    assert.equal(depois.organizacaoId, c.org.id);
    assert.equal(depois.clientId, original.client_id);
  });

  test("sem a confirmação da OpenAI, apaga do mesmo jeito e deixa o aviso", async () => {
    const { revogar } = revogador(false);
    const resultado = await desconectarConexao(conexaoId, { revogar });

    assert.deepEqual(resultado, { tipo: "desconectada", revogada: false });
    const depois = await linha();
    assert.equal(depois.situacao, "DESCONECTADA");
    assert.equal(depois.refreshTokenCifrado, "");
    assert.equal(depois.ultimoErro, "revogacao_nao_confirmada");
  });

  test("a auditoria guarda a mudança de situação, e nenhum token", async () => {
    await desconectarConexao(conexaoId, { revogar: revogador(true).revogar });

    const registros = await db.auditoria.findMany({
      where: { entidade: "DukeConexaoChatgpt", entidadeId: conexaoId },
      orderBy: { quando: "asc" },
    });
    const ultimo = registros.at(-1);
    assert.ok(ultimo);
    assert.deepEqual(ultimo.valoresAntes, { situacao: "ATIVA" });
    assert.deepEqual(ultimo.valoresDepois, {
      situacao: "DESCONECTADA",
      revogada: true,
    });
    const texto = JSON.stringify(registros);
    assert.ok(!texto.includes(original.refresh_token));
    assert.ok(!texto.includes(original.access_token));
  });

  test("depois de desconectar, ninguém consegue um token de acesso", async () => {
    await desconectarConexao(conexaoId, { revogar: revogador(true).revogar });
    let renovacoes = 0;
    await assert.rejects(
      tokenDeAcesso(
        conexaoId,
        { forcar: true },
        {
          renovar: async () => {
            renovacoes++;
            throw new Error("não devia renovar");
          },
        },
      ),
      ConexaoPrecisaEntrar,
    );
    assert.equal(renovacoes, 0);
  });

  test("desconectar duas vezes não chama a OpenAI de novo", async () => {
    const { revogar, chamadas } = revogador(true);
    await desconectarConexao(conexaoId, { revogar });
    assert.deepEqual(await desconectarConexao(conexaoId, { revogar }), {
      tipo: "ja-desconectada",
    });
    assert.equal(chamadas.length, 1);
  });

  test("conexão que já tinha caído também é revogada e apagada", async () => {
    await db.dukeConexaoChatgpt.update({
      where: { id: conexaoId },
      data: { situacao: "PRECISA_ENTRAR", ultimoErro: "invalid_grant" },
    });
    const { revogar, chamadas } = revogador(true);
    assert.deepEqual(await desconectarConexao(conexaoId, { revogar }), {
      tipo: "desconectada",
      revogada: true,
    });
    assert.equal(chamadas.length, 1);
    assert.equal((await linha()).refreshTokenCifrado, "");
  });

  test("token que não decifra: apaga sem chamar a OpenAI", async () => {
    await db.dukeConexaoChatgpt.update({
      where: { id: conexaoId },
      data: { refreshTokenCifrado: "não é um texto cifrado" },
    });
    const { revogar, chamadas } = revogador(true);
    assert.deepEqual(await desconectarConexao(conexaoId, { revogar }), {
      tipo: "desconectada",
      revogada: false,
    });
    assert.equal(chamadas.length, 0);
    assert.equal((await linha()).situacao, "DESCONECTADA");
  });

  test("entraram de novo durante a desconexão: a credencial nova não é apagada", async () => {
    const nova = registroDeTeste();
    const resultado = await desconectarConexao(conexaoId, {
      // Enquanto a OpenAI revoga a sessão antiga, chega uma credencial nova.
      revogar: async () => {
        await gravarImportacao({
          organizacaoId: c.org.id,
          usuarioId: c.diretor.id,
          registro: nova,
          identidade: IDENTIDADE,
        });
        return true;
      },
    });

    assert.deepEqual(resultado, { tipo: "mudou" });
    const depois = await linha();
    assert.equal(depois.situacao, "ATIVA");
    assert.notEqual(depois.refreshTokenCifrado, "");
    assert.notEqual(depois.accessTokenCifrado, "");
    // Nada foi desconectado, então a auditoria não diz que foi.
    const registros = await db.auditoria.findMany({
      where: { entidade: "DukeConexaoChatgpt", entidadeId: conexaoId },
    });
    assert.ok(
      !JSON.stringify(registros.map((r) => r.valoresDepois)).includes(
        "DESCONECTADA",
      ),
    );
  });

  test("conexão que não existe", async () => {
    assert.deepEqual(
      await desconectarConexao("00000000-0000-0000-0000-000000000000", {
        revogar: revogador(true).revogar,
      }),
      { tipo: "sem-conexao" },
    );
  });

  test("entrar de novo depois de desconectar reativa a MESMA conexão, do mesmo dono", async () => {
    await desconectarConexao(conexaoId, { revogar: revogador(true).revogar });
    const outra = registroDeTeste();
    const r = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: outra,
      identidade: IDENTIDADE,
    });
    assert.deepEqual(r, { id: conexaoId, criada: false });
    const depois = await linha();
    assert.equal(depois.situacao, "ATIVA");
    assert.equal(depois.ultimoErro, null);
    assert.notEqual(depois.refreshTokenCifrado, "");
  });
});
```

- [x] **Step 2: Rodar e ver falhar**

No ambiente de teste da VPS (ver a tarefa 6, passo 3, para o jeito de rodar lá):

```bash
npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/server/ia/chatgpt-plano/desconexao.integracao.ts
```

Esperado: falha, porque `./desconexao` não existe.

- [x] **Step 3: Escrever a desconexão**

Create `src/server/ia/chatgpt-plano/desconexao.ts`:

```ts
import { db } from "@/server/db";

import { decifrar } from "./cofre";
import { buscarDescoberta } from "./id-token";
import { revogarSessao } from "./tokens";

/**
 * DESCONECTAR — encerra a sessão na OpenAI e apaga os tokens do cofre.
 *
 * A linha da conexão fica: o dono, a organização, o `client_id` e o modelo
 * continuam lá, para que entrar de novo não mude de quem é o Duke. O que some
 * são os três tokens.
 *
 * Os tokens são apagados MESMO quando a OpenAI não confirma a revogação. Quem
 * pediu para desconectar quer o Tetteo sem a credencial; a sessão que talvez
 * tenha sobrado do lado de lá é avisada na tela, com o caminho para encerrá-la
 * nas configurações do ChatGPT.
 *
 * Usa a mesma trava da renovação: as duas nunca correm juntas, então uma
 * renovação não grava um token novo por cima de uma conexão desconectada.
 *
 * A importação de uma credencial nova usa outra trava. Por isso o apagar é
 * condicional: só apaga se a credencial ainda é a que foi revogada. Se alguém
 * entrou de novo no meio do caminho, a credencial nova fica, e quem chamou
 * fica sabendo (`mudou`).
 */

export type Desconexao =
  | { tipo: "desconectada"; revogada: boolean }
  | { tipo: "ja-desconectada" }
  | { tipo: "sem-conexao" }
  /** Entraram de novo durante a desconexão: nada foi apagado. */
  | { tipo: "mudou" };

type Revogar = (d: {
  clientId: string;
  refreshToken: string;
}) => Promise<boolean>;

export type DependenciasDaDesconexao = {
  /** `true` só quando a OpenAI confirmou a revogação. */
  revogar?: Revogar;
};

/**
 * O endereço de revogação vem da descoberta da OpenAI, nunca do código. É
 * lido ANTES da trava, para a espera dele não contar no tempo da transação.
 */
async function revogadorDaOpenAi(): Promise<Revogar> {
  let endereco: string | null = null;
  try {
    endereco = (await buscarDescoberta()).enderecoDeRevogacao;
  } catch {
    endereco = null;
  }
  return async (d) => (endereco ? revogarSessao({ ...d, endereco }) : false);
}

export async function desconectarConexao(
  conexaoId: string,
  deps: DependenciasDaDesconexao = {},
): Promise<Desconexao> {
  const revogar = deps.revogar ?? (await revogadorDaOpenAi());

  return db.$transaction(
    async (tx): Promise<Desconexao> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:renovacao:${conexaoId}`}, 0))`;

      const linha = await tx.dukeConexaoChatgpt.findUnique({
        where: { id: conexaoId },
      });
      if (!linha) return { tipo: "sem-conexao" };
      if (linha.situacao === "DESCONECTADA") return { tipo: "ja-desconectada" };

      // Token que não decifra (a chave do cofre mudou) não tem como ser
      // revogado daqui: segue para apagar, com a revogação não confirmada.
      let refreshToken: string | null = null;
      try {
        refreshToken = decifrar(
          {
            organizacaoId: linha.organizacaoId,
            usuarioId: linha.usuarioId,
            conexaoId: linha.id,
          },
          linha.refreshTokenCifrado,
        );
      } catch {
        refreshToken = null;
      }
      const revogada = refreshToken
        ? await revogar({ clientId: linha.clientId, refreshToken })
        : false;

      const apagada = await tx.dukeConexaoChatgpt.updateMany({
        // Só a credencial que foi lida (e revogada) é apagada.
        where: {
          id: linha.id,
          refreshTokenCifrado: linha.refreshTokenCifrado,
        },
        data: {
          accessTokenCifrado: "",
          refreshTokenCifrado: "",
          idTokenCifrado: null,
          renovarAPartirDe: null,
          situacao: "DESCONECTADA",
          ultimoErro: revogada ? null : "revogacao_nao_confirmada",
        },
      });
      if (apagada.count === 0) return { tipo: "mudou" };

      await tx.auditoria.create({
        data: {
          organizacaoId: linha.organizacaoId,
          usuarioId: linha.usuarioId,
          entidade: "DukeConexaoChatgpt",
          entidadeId: linha.id,
          acao: "ALTEROU",
          // Só a situação. Token nunca entra na auditoria.
          valoresAntes: { situacao: linha.situacao },
          valoresDepois: { situacao: "DESCONECTADA", revogada },
        },
      });
      return { tipo: "desconectada", revogada };
    },
    // Dentro da transação cabem a espera por uma renovação em curso (até
    // 15 s) e a revogação (até 15 s). O teto deixa folga para as duas.
    { timeout: 45_000, maxWait: 30_000 },
  );
}
```

- [x] **Step 4: O aviso do plano, na conexão**

Modify `src/server/ia/chatgpt-plano/conexao.ts`. Aplique com `git apply`:

```diff
diff --git a/src/server/ia/chatgpt-plano/conexao.ts b/src/server/ia/chatgpt-plano/conexao.ts
index 22c7f33..8681520 100644
--- a/src/server/ia/chatgpt-plano/conexao.ts
+++ b/src/server/ia/chatgpt-plano/conexao.ts
@@ -180,3 +180,27 @@ export async function escolherModelo(d: {
     });
   });
 }
+
+/**
+ * O aviso "você está usando o seu plano do ChatGPT" aparece uma vez: até o
+ * dono dizer que entendeu. Entrar de novo não o traz de volta.
+ */
+export async function avisoDoPlanoVistoEm(
+  conexaoId: string,
+): Promise<Date | null> {
+  const linha = await db.dukeConexaoChatgpt.findUnique({
+    where: { id: conexaoId },
+    select: { avisoVistoEm: true },
+  });
+  return linha?.avisoVistoEm ?? null;
+}
+
+export async function marcarAvisoDoPlanoVisto(
+  conexaoId: string,
+  agora: Date = new Date(),
+): Promise<void> {
+  await db.dukeConexaoChatgpt.updateMany({
+    where: { id: conexaoId, avisoVistoEm: null },
+    data: { avisoVistoEm: agora },
+  });
+}
```

- [x] **Step 5: Rodar de novo**

O mesmo comando do passo 2. Esperado: 10 testes, 0 falhas.

- [x] **Step 6: Commit**

```bash
git add src/server/ia/chatgpt-plano/desconexao.ts src/server/ia/chatgpt-plano/desconexao.integracao.ts src/server/ia/chatgpt-plano/conexao.ts
git commit -m "feat(duke): desconectar revoga a sessão na OpenAI e apaga os tokens do cofre"
```

---

### Task 2: O App, a porta e o histórico

**Files:**

- Create: `src/modules/duke/manifest.ts`
- Create: `src/modules/duke/manifest.test.ts`
- Create: `src/modules/duke/services/painel.ts`
- Create: `src/modules/duke/schemas/historico.ts`
- Create: `src/modules/duke/schemas/historico.test.ts`
- Create: `src/modules/duke/services/historico.ts`
- Create: `src/modules/duke/services/painel.integracao.ts`
- Modify: `src/modules/duke/permissoes.ts`
- Modify: `src/modules/duke/services/canal.ts`
- Modify: `src/registro-de-apps.ts`

**Interfaces:**

- Consumes: `conexaoDaOrganizacao(organizacaoId): Promise<ConexaoDoDuke | null>` de `@/server/ia/chatgpt-plano/conexao`; `pode(contexto, chave)` de `@/core/sessao/nucleo`; `AVISOS.limiteDoPlano` de `../avisos`.
- Produces:
  - `manifestoDuke: ManifestoDoApp`
  - `acessoAoDuke(sessao): Promise<AcessoAoDuke>`, com `type AcessoAoDuke = { tipo: "dono"; conexao: ConexaoDoDuke } | { tipo: "sem-duke" } | { tipo: "de-outra-pessoa" } | { tipo: "sem-permissao" }`
  - `type MensagemDoHistorico`, `resumoDaConversa(mensagens): ResumoDaConversa`, `planoNoLimite(ultimaSaida): boolean`, `conversaEmAndamento(conversa, agora: Date): boolean`, `situacaoDaConversa(conversa, agora: Date): string`, `autorDaMensagem(m): string`
  - `canalDaConexao(conexao: { organizacaoId: string; usuarioId: string }): Promise<CanalDoDuke | null>`, em `services/canal.ts`
  - `historicoDoCanal(canalId, o?: { limite?: number; antesDe?: Date | null }): Promise<{ conversas: ConversaDoHistorico[]; haMais: boolean }>` e `ultimaSaidaDoCanal(canalId): Promise<{ tipo; texto; criadoEm } | null>`
  - `enviosNaoConfirmadosDoCanal(canalId, desde: Date): Promise<{ incertos: number; falhos: number; ultimoEm: Date | null }>`; cada `ConversaDoHistorico` traz `enviosNaoConfirmados: number`

- [x] **Step 1: Os testes de unidade**

Create `src/modules/duke/schemas/historico.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AVISOS } from "../avisos";
import {
  autorDaMensagem,
  conversaEmAndamento,
  planoNoLimite,
  resumoDaConversa,
  situacaoDaConversa,
  type MensagemDoHistorico,
} from "./historico";

let ordem = 0;
const linha = (m: Partial<MensagemDoHistorico>): MensagemDoHistorico => ({
  ordem: ++ordem,
  direcao: "ENTRADA",
  tipo: "TEXTO",
  texto: null,
  ferramenta: null,
  entrada: null,
  ok: null,
  duracaoMs: null,
  modelo: null,
  tokensDeEntrada: null,
  tokensDeSaida: null,
  criadoEm: new Date("2026-12-31T12:00:00.000Z"),
  ...m,
});

const consulta = (ferramenta: string, ok = true) =>
  linha({ direcao: "INTERNA", tipo: "FERRAMENTA", ferramenta, ok });

const resposta = (entrada: number, saida: number, modelo = "modelo-a") =>
  linha({
    direcao: "SAIDA",
    tipo: "TEXTO",
    texto: "resposta",
    modelo,
    tokensDeEntrada: entrada,
    tokensDeSaida: saida,
  });

describe("o resumo de uma conversa", () => {
  it("conta as perguntas, junta as consultas sem repetir e soma o consumo", () => {
    const resumo = resumoDaConversa([
      linha({ texto: "quanto vendeu hoje?" }),
      consulta("movimento_de_hoje"),
      resposta(1700, 20),
      linha({ tipo: "AUDIO", texto: "e ontem?" }),
      consulta("vendas_do_periodo"),
      consulta("vendas_do_periodo"),
      consulta("caixas_recentes", false),
      resposta(2100, 35),
    ]);
    assert.deepEqual(resumo, {
      perguntas: 2,
      consultas: ["movimento_de_hoje", "vendas_do_periodo", "caixas_recentes"],
      consultasComFalha: 1,
      modelos: ["modelo-a"],
      tokensDeEntrada: 3800,
      tokensDeSaida: 55,
      avisos: 0,
    });
  });

  it("aviso fixo não tem modelo nem consumo, e é contado à parte", () => {
    const resumo = resumoDaConversa([
      linha({ tipo: "FOTO", texto: "[foto]" }),
      linha({ direcao: "SAIDA", tipo: "AVISO", texto: AVISOS.fotoFalhou }),
    ]);
    assert.equal(resumo.perguntas, 1);
    assert.equal(resumo.avisos, 1);
    assert.deepEqual(resumo.modelos, []);
    assert.equal(resumo.tokensDeEntrada + resumo.tokensDeSaida, 0);
  });

  it("conversa vazia é tudo zero", () => {
    assert.deepEqual(resumoDaConversa([]), {
      perguntas: 0,
      consultas: [],
      consultasComFalha: 0,
      modelos: [],
      tokensDeEntrada: 0,
      tokensDeSaida: 0,
      avisos: 0,
    });
  });
});

describe("o plano está no limite?", () => {
  it("sim, quando a última fala do Duke foi o aviso do limite", () => {
    assert.equal(
      planoNoLimite({ tipo: "AVISO", texto: AVISOS.limiteDoPlano }),
      true,
    );
  });

  it("não, depois de uma resposta, de outro aviso ou sem conversa", () => {
    assert.equal(planoNoLimite({ tipo: "TEXTO", texto: "Vendeu 10." }), false);
    assert.equal(planoNoLimite({ tipo: "AVISO", texto: AVISOS.teto }), false);
    assert.equal(planoNoLimite(null), false);
  });

  it("não se deixa enganar por uma resposta que repete o texto do aviso", () => {
    assert.equal(
      planoNoLimite({ tipo: "TEXTO", texto: AVISOS.limiteDoPlano }),
      false,
    );
  });
});

describe("como a conversa e as linhas aparecem", () => {
  const AGORA = new Date("2026-12-31T15:00:00.000Z");
  const haMinutos = (minutos: number) =>
    new Date(AGORA.getTime() - minutos * 60_000);

  it("diz se a conversa está em andamento ou por que foi encerrada", () => {
    const aberta = {
      ultimaMensagemEm: haMinutos(10),
      encerradaEm: null,
      motivoDoEncerramento: null,
    };
    assert.equal(situacaoDaConversa(aberta, AGORA), "em andamento");
    assert.equal(conversaEmAndamento(aberta, AGORA), true);

    const encerrada = (motivoDoEncerramento: string) => ({
      ultimaMensagemEm: haMinutos(30),
      encerradaEm: haMinutos(20),
      motivoDoEncerramento,
    });
    assert.match(
      situacaoDaConversa(encerrada("PEDIDO"), AGORA),
      /novo assunto/,
    );
    assert.match(situacaoDaConversa(encerrada("SILENCIO"), AGORA), /3 horas/);
    assert.equal(situacaoDaConversa(encerrada("OUTRO"), AGORA), "encerrada");
    assert.equal(conversaEmAndamento(encerrada("PEDIDO"), AGORA), false);
  });

  it("conversa sem fim gravado e parada há mais de 3 horas não está em andamento", () => {
    // O fim por silêncio só é gravado quando chega a mensagem seguinte.
    const parada = {
      ultimaMensagemEm: haMinutos(3 * 60 + 1),
      encerradaEm: null,
      motivoDoEncerramento: null,
    };
    assert.equal(conversaEmAndamento(parada, AGORA), false);
    assert.equal(
      situacaoDaConversa(parada, AGORA),
      "parada há mais de 3 horas",
    );

    const noLimite = { ...parada, ultimaMensagemEm: haMinutos(3 * 60) };
    assert.equal(conversaEmAndamento(noLimite, AGORA), true);
  });

  it("nomeia quem falou", () => {
    assert.equal(
      autorDaMensagem({ direcao: "ENTRADA", tipo: "TEXTO" }),
      "Você",
    );
    assert.equal(
      autorDaMensagem({ direcao: "ENTRADA", tipo: "AUDIO" }),
      "Você, por áudio",
    );
    assert.equal(
      autorDaMensagem({ direcao: "ENTRADA", tipo: "FOTO" }),
      "Você, com foto",
    );
    assert.equal(autorDaMensagem({ direcao: "SAIDA", tipo: "TEXTO" }), "Duke");
    assert.equal(
      autorDaMensagem({ direcao: "SAIDA", tipo: "AVISO" }),
      "Aviso do Duke",
    );
    assert.equal(
      autorDaMensagem({ direcao: "INTERNA", tipo: "FERRAMENTA" }),
      "Consulta",
    );
    // Tipo que ainda não existe não quebra a tela.
    assert.equal(
      autorDaMensagem({ direcao: "ENTRADA", tipo: "VIDEO" }),
      "Você",
    );
    assert.equal(autorDaMensagem({ direcao: "SAIDA", tipo: "VIDEO" }), "Duke");
  });
});
```

Create `src/modules/duke/manifest.test.ts`:

```ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { manifestoDuke } from "./manifest";
import { PERMISSAO_DUKE } from "./permissoes";

describe("o manifesto do Duke", () => {
  it("só aparece para quem tem a permissão do Duke", () => {
    assert.equal(manifestoDuke.permissaoParaVer, PERMISSAO_DUKE);
    assert.deepEqual(
      manifestoDuke.permissoes.map((p) => p.chave),
      [PERMISSAO_DUKE],
    );
  });

  it("é dono de /duke e nenhum destino sai de lá", () => {
    assert.equal(manifestoDuke.rota, "/duke");
    for (const destino of manifestoDuke.navegacao) {
      assert.ok(
        destino.rota === "/duke" || destino.rota.startsWith("/duke/"),
        destino.rota,
      );
      // Nenhum destino pede outra permissão: quem decide é a porta da tela.
      assert.equal(destino.permissao, undefined);
    }
  });
});
```

- [x] **Step 2: Rodar e ver falhar**

```bash
npx tsx --test src/modules/duke/schemas/historico.test.ts src/modules/duke/manifest.test.ts
```

Esperado: falha, porque `./historico` e `./manifest` não existem.

- [x] **Step 3: O manifesto e o registro**

Create `src/modules/duke/manifest.ts`:

```ts
import type { ManifestoDoApp } from "@/core/registry/tipos";

import { PERMISSAO_DUKE, PERMISSOES_DUKE } from "./permissoes";

/**
 * Duke.
 *
 * O App do dono: a conexão com a assinatura do ChatGPT, o número de WhatsApp,
 * a pausa e o histórico. A conversa não acontece aqui — acontece no WhatsApp.
 *
 * `duke.usar` faz o ícone aparecer, mas não abre o painel: quem abre é só o
 * DONO do Duke. Outro diretor, que tem todas as permissões, vê o ícone e
 * encontra uma tela que não mostra nada do Duke.
 */
export const manifestoDuke: ManifestoDoApp = {
  chave: "duke",
  nome: "Duke",
  subtitulo: "Seu trainee no WhatsApp",
  icone: "pessoa",
  cor: { fundo: "#0E7490", frente: "#FFFFFF" },
  area: "gestao",
  rota: "/duke",
  navegacao: [
    { rota: "/duke", nome: "Painel" },
    { rota: "/duke/historico", nome: "Histórico" },
  ],
  permissaoParaVer: PERMISSAO_DUKE,
  permissoes: [...PERMISSOES_DUKE],
  comportamentoNaRede: "consolida",
};
```

Modify `src/registro-de-apps.ts`. Aplique com `git apply`:

```diff
diff --git a/src/registro-de-apps.ts b/src/registro-de-apps.ts
index 26ab990..86bb318 100644
--- a/src/registro-de-apps.ts
+++ b/src/registro-de-apps.ts
@@ -7,6 +7,7 @@ import { manifestoSeverina } from "@/modules/assistente/manifest";
 import { manifestoCardapio } from "@/modules/cardapio/manifest";
 import { manifestoChecklists } from "@/modules/checklists/manifest";
 import { manifestoCompras } from "@/modules/compras/manifest";
+import { manifestoDuke } from "@/modules/duke/manifest";
 import { manifestoEstoque } from "@/modules/estoque/manifest";
 import { manifestoFinanceiro } from "@/modules/financeiro/manifest";

@@ -34,6 +35,8 @@ export const APPS_REGISTRADOS: ManifestoDoApp[] = [
   manifestoPdv,
   manifestoAnalytics,

+  manifestoDuke,
+
   manifestoCrm,

   manifestoSeverina,
```

Modify `src/modules/duke/permissoes.ts`. Aplique com `git apply`:

```diff
diff --git a/src/modules/duke/permissoes.ts b/src/modules/duke/permissoes.ts
index cd1c1b5..987a1dc 100644
--- a/src/modules/duke/permissoes.ts
+++ b/src/modules/duke/permissoes.ts
@@ -5,8 +5,8 @@
  * as conversas dele: isso é só do dono, como pessoa. Outro diretor, mesmo com
  * todas as permissões, não abre o Duke de quem já é dono.
  *
- * (O manifesto do App, que mostra esta permissão na tela de papéis, chega com
- * a tela do Duke.)
+ * O manifesto do App (`manifest.ts`) a mostra na tela de papéis; quem decide
+ * se a pessoa abre o painel é `services/painel.ts`.
  */

 export const PERMISSAO_DUKE = "duke.usar";
```

- [x] **Step 4: As contas do histórico**

Create `src/modules/duke/schemas/historico.ts`:

```ts
import { AVISOS } from "../avisos";
import { assuntoVenceu } from "./assunto";

/**
 * O HISTÓRICO DO DUKE, EM NÚMEROS — o que a tela mostra de cada conversa sem
 * abrir as mensagens: quantas perguntas, quais consultas, qual modelo e
 * quanto do plano foi gasto.
 *
 * Tudo aqui é conta sobre o que já está gravado. Nada fala com o banco.
 */

export type MensagemDoHistorico = {
  ordem: number;
  direcao: string;
  tipo: string;
  texto: string | null;
  ferramenta: string | null;
  entrada: string | null;
  ok: boolean | null;
  duracaoMs: number | null;
  modelo: string | null;
  tokensDeEntrada: number | null;
  tokensDeSaida: number | null;
  criadoEm: Date;
};

export type ResumoDaConversa = {
  /** Mensagens do dono: texto, áudio e foto. */
  perguntas: number;
  /** As consultas usadas, sem repetição, na ordem em que apareceram. */
  consultas: string[];
  /** Consultas que falharam. */
  consultasComFalha: number;
  modelos: string[];
  tokensDeEntrada: number;
  tokensDeSaida: number;
  /** Respostas que não vieram do modelo: limite, queda, tipo não lido. */
  avisos: number;
};

const semRepetir = (valores: (string | null)[]): string[] => [
  ...new Set(valores.filter((v): v is string => !!v)),
];

export function resumoDaConversa(
  mensagens: MensagemDoHistorico[],
): ResumoDaConversa {
  const consultas = mensagens.filter((m) => m.tipo === "FERRAMENTA");
  return {
    perguntas: mensagens.filter((m) => m.direcao === "ENTRADA").length,
    consultas: semRepetir(consultas.map((m) => m.ferramenta)),
    consultasComFalha: consultas.filter((m) => m.ok === false).length,
    modelos: semRepetir(mensagens.map((m) => m.modelo)),
    tokensDeEntrada: mensagens.reduce(
      (soma, m) => soma + (m.tokensDeEntrada ?? 0),
      0,
    ),
    tokensDeSaida: mensagens.reduce(
      (soma, m) => soma + (m.tokensDeSaida ?? 0),
      0,
    ),
    avisos: mensagens.filter((m) => m.direcao === "SAIDA" && m.tipo === "AVISO")
      .length,
  };
}

/**
 * O plano está no limite? Vale a ÚLTIMA coisa que o Duke disse ao dono: se
 * foi o aviso do limite, a tela mostra "Limite de uso atingido". A primeira
 * resposta de verdade depois disso apaga o aviso sozinha.
 *
 * O Duke não presume quando o limite volta: a OpenAI não informa o horário.
 */
export function planoNoLimite(
  ultimaSaida: { tipo: string; texto: string | null } | null,
): boolean {
  return (
    ultimaSaida?.tipo === "AVISO" && ultimaSaida.texto === AVISOS.limiteDoPlano
  );
}

const MOTIVOS: Record<string, string> = {
  SILENCIO: "encerrada depois de 3 horas de silêncio",
  PEDIDO: "encerrada a pedido (novo assunto)",
  TAMANHO: "encerrada por ter ficado comprida demais",
};

type Andamento = {
  ultimaMensagemEm: Date;
  encerradaEm: Date | null;
  motivoDoEncerramento: string | null;
};

/**
 * A conversa ainda recebe a próxima mensagem? O encerramento por silêncio só
 * é GRAVADO quando chega a mensagem seguinte: uma conversa sem fim gravado e
 * parada há mais de 3 horas já acabou, só não foi marcada.
 */
export function conversaEmAndamento(conversa: Andamento, agora: Date): boolean {
  return (
    !conversa.encerradaEm && !assuntoVenceu(conversa.ultimaMensagemEm, agora)
  );
}

export function situacaoDaConversa(conversa: Andamento, agora: Date): string {
  if (conversa.encerradaEm) {
    return MOTIVOS[conversa.motivoDoEncerramento ?? ""] ?? "encerrada";
  }
  return conversaEmAndamento(conversa, agora)
    ? "em andamento"
    : "parada há mais de 3 horas";
}

const ROTULOS: Record<string, string> = {
  "ENTRADA:TEXTO": "Você",
  "ENTRADA:AUDIO": "Você, por áudio",
  "ENTRADA:FOTO": "Você, com foto",
  "SAIDA:TEXTO": "Duke",
  "SAIDA:AUDIO": "Duke",
  "SAIDA:AVISO": "Aviso do Duke",
  "INTERNA:FERRAMENTA": "Consulta",
};

/** Quem falou, do jeito que o dono lê. */
export function autorDaMensagem(m: { direcao: string; tipo: string }): string {
  return (
    ROTULOS[`${m.direcao}:${m.tipo}`] ??
    (m.direcao === "ENTRADA" ? "Você" : "Duke")
  );
}
```

- [x] **Step 5: Rodar os testes de unidade**

O mesmo comando do passo 2. Esperado: 11 testes, 0 falhas.

- [x] **Step 6: O teste com banco da porta e do histórico**

Create `src/modules/duke/services/painel.integracao.ts`:

```ts
import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { contextoDeFundo } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import {
  conexaoDaOrganizacao,
  conexaoDoDono,
} from "@/server/ia/chatgpt-plano/conexao";
import {
  criarCenario,
  limparBanco,
} from "@/server/ia/chatgpt-plano/integracao/cenario";
import {
  jwksDeTeste,
  registroDeTeste,
} from "@/server/ia/chatgpt-plano/integracao/chaves-de-teste";

import { AVISOS } from "../avisos";
import { planoNoLimite } from "../schemas/historico";
import { canalDaConexao, ligarCanal } from "./canal";
import { conversaParaResponder, gravarTurno } from "./conversa";
import {
  enviosNaoConfirmadosDoCanal,
  historicoDoCanal,
  ultimaSaidaDoCanal,
} from "./historico";
import { importarCredencial } from "./importacao";
import { acessoAoDuke } from "./painel";

type Cenario = Awaited<ReturnType<typeof criarCenario>>;

const AGORA = new Date("2026-12-31T12:00:00.000Z");
const maisMinutos = (minutos: number) =>
  new Date(AGORA.getTime() + minutos * 60_000);

const SIGILO = "RESULTADO-BRUTO-QUE-NAO-VAI-PARA-A-TELA";

async function sessaoDe(usuarioId: string) {
  const sessao = await contextoDeFundo(usuarioId, null);
  assert.ok(sessao);
  return sessao;
}

/** Importa a credencial de teste: a pessoa vira a dona do Duke da organização. */
async function conectar(c: Cenario, usuario: { id: string; email: string }) {
  const importada = await importarCredencial(
    { usuarioEmail: usuario.email, registro: registroDeTeste() },
    { jwks: async () => jwksDeTeste },
  );
  assert.equal(importada.ok, true);
  const conexao = await conexaoDoDono(usuario.id);
  assert.ok(conexao);
  assert.equal(conexao.organizacaoId, c.org.id);
  return conexao;
}

async function comNumero(c: Cenario, instancia: string) {
  const conexao = await conectar(c, c.diretor);
  const ligacao = await ligarCanal({ conexao, instancia, env: {} });
  assert.ok(ligacao.ok);
  return ligacao.canal;
}

/** Uma conversa nova, com uma pergunta, uma consulta e a fala do Duke. */
async function conversar(
  canalId: string,
  quando: Date,
  fala: { tipo: "TEXTO" | "AVISO"; texto: string },
) {
  const { conversa } = await conversaParaResponder({
    canalId,
    agora: quando,
    recomecar: true,
  });
  await gravarTurno({
    conversaId: conversa.id,
    agora: quando,
    itensNovos: [],
    mensagens: [
      { direcao: "ENTRADA", tipo: "TEXTO", texto: "quanto vendeu hoje?" },
      {
        direcao: "INTERNA",
        tipo: "FERRAMENTA",
        ferramenta: "movimento_de_hoje",
        entrada: "{}",
        resultado: SIGILO,
        ok: true,
        duracaoMs: 40,
      },
      {
        direcao: "SAIDA",
        tipo: fala.tipo,
        texto: fala.texto,
        duracaoMs: 900,
        modelo: fala.tipo === "TEXTO" ? "modelo-de-teste" : undefined,
        tokensDeEntrada: fala.tipo === "TEXTO" ? 1700 : 0,
        tokensDeSaida: fala.tipo === "TEXTO" ? 20 : 0,
      },
    ],
  });
  return conversa.id;
}

let c: Cenario;

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
});

after(async () => {
  await db.$disconnect();
});

describe("quem abre o painel do Duke", () => {
  test("o dono abre, e recebe a conexão dele", async () => {
    const conexao = await conectar(c, c.diretor);
    const acesso = await acessoAoDuke(await sessaoDe(c.diretor.id));
    assert.equal(acesso.tipo, "dono");
    assert.ok(acesso.tipo === "dono");
    assert.equal(acesso.conexao.id, conexao.id);
    // Nenhum token, nem cifrado, vem junto.
    assert.deepEqual(
      Object.keys(acesso.conexao).filter((campo) =>
        /token|cifrado/i.test(campo),
      ),
      [],
    );
  });

  test("outro diretor, com todas as permissões, não recebe nada do Duke", async () => {
    await conectar(c, c.diretor);
    const acesso = await acessoAoDuke(await sessaoDe(c.outroDiretor.id));
    assert.deepEqual(acesso, { tipo: "de-outra-pessoa" });
  });

  test("quem não tem a permissão não fica sabendo nem se o Duke existe", async () => {
    const sessaoDoCaixa = await sessaoDe(c.caixa.id);
    assert.deepEqual(await acessoAoDuke(sessaoDoCaixa), {
      tipo: "sem-permissao",
    });
    await conectar(c, c.diretor);
    assert.deepEqual(await acessoAoDuke(sessaoDoCaixa), {
      tipo: "sem-permissao",
    });
  });

  test("organização sem Duke: quem pode ser o dono vê como conectar", async () => {
    assert.deepEqual(await acessoAoDuke(await sessaoDe(c.diretor.id)), {
      tipo: "sem-duke",
    });
  });

  test("o diretor de outra organização não enxerga o Duke desta", async () => {
    await conectar(c, c.diretor);
    const outra = await criarCenario();
    assert.deepEqual(await acessoAoDuke(await sessaoDe(outra.diretor.id)), {
      tipo: "sem-duke",
    });
  });
});

describe("o canal que a tela mostra", () => {
  test("é o da organização da conexão, mesmo para quem é dono de dois Dukes", async () => {
    // A mesma pessoa, diretora em duas organizações, com um Duke em cada.
    const outra = await criarCenario();
    const papel = await db.papel.create({
      data: {
        organizacaoId: outra.org.id,
        nome: "Diretor visitante",
        permissoes: { create: [{ chave: "*" }] },
      },
    });
    await db.acesso.create({
      data: {
        usuarioId: c.diretor.id,
        organizacaoId: outra.org.id,
        unidadeId: null,
        papelId: papel.id,
      },
    });
    for (const organizacaoId of [c.org.id, outra.org.id]) {
      const importada = await importarCredencial(
        {
          usuarioEmail: c.diretor.email,
          organizacaoId,
          registro: registroDeTeste(),
        },
        { jwks: async () => jwksDeTeste },
      );
      assert.equal(importada.ok, true);
    }
    const daqui = await conexaoDaOrganizacao(c.org.id);
    const deLa = await conexaoDaOrganizacao(outra.org.id);
    assert.ok(daqui && deLa);
    const canalDaqui = await ligarCanal({
      conexao: daqui,
      instancia: "sv-canal-daqui",
      env: {},
    });
    const canalDeLa = await ligarCanal({
      conexao: deLa,
      instancia: "sv-canal-de-la",
      env: {},
    });
    assert.ok(canalDaqui.ok && canalDeLa.ok);

    assert.equal((await canalDaConexao(daqui))?.instancia, "sv-canal-daqui");
    assert.equal((await canalDaConexao(deLa))?.instancia, "sv-canal-de-la");
  });

  test("conexão sem número ligado não tem canal", async () => {
    const conexao = await conectar(c, c.diretor);
    assert.equal(await canalDaConexao(conexao), null);
  });
});

describe("o histórico do Duke", () => {
  test("traz as conversas do canal, da mais recente para a mais antiga", async () => {
    const canal = await comNumero(c, "sv-historico-a");
    const primeira = await conversar(canal.id, maisMinutos(0), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 100,00.",
    });
    const segunda = await conversar(canal.id, maisMinutos(10), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 200,00.",
    });

    const { conversas, haMais } = await historicoDoCanal(canal.id);
    assert.equal(haMais, false);
    assert.deepEqual(
      conversas.map((x) => x.id),
      [segunda, primeira],
    );
    assert.deepEqual(
      conversas[0].mensagens.map((m) => [m.ordem, m.direcao, m.tipo]),
      [
        [1, "ENTRADA", "TEXTO"],
        [2, "INTERNA", "FERRAMENTA"],
        [3, "SAIDA", "TEXTO"],
      ],
    );
    // A primeira foi encerrada quando a segunda começou.
    assert.equal(conversas[1].motivoDoEncerramento, "PEDIDO");
    assert.equal(conversas[0].encerradaEm, null);
  });

  test("o resultado bruto das consultas não sai do banco", async () => {
    const canal = await comNumero(c, "sv-historico-b");
    await conversar(canal.id, maisMinutos(0), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 100,00.",
    });
    const historico = await historicoDoCanal(canal.id);
    const consulta = historico.conversas[0].mensagens[1];
    assert.equal(consulta.ferramenta, "movimento_de_hoje");
    assert.equal(consulta.ok, true);
    assert.ok(!("resultado" in consulta));
    assert.ok(!JSON.stringify(historico).includes(SIGILO));
  });

  test("pagina pelas conversas mais antigas", async () => {
    const canal = await comNumero(c, "sv-historico-c");
    const ids: string[] = [];
    for (const minutos of [0, 10, 20]) {
      ids.push(
        await conversar(canal.id, maisMinutos(minutos), {
          tipo: "TEXTO",
          texto: "ok",
        }),
      );
    }
    const primeiraPagina = await historicoDoCanal(canal.id, { limite: 2 });
    assert.equal(primeiraPagina.haMais, true);
    assert.deepEqual(
      primeiraPagina.conversas.map((x) => x.id),
      [ids[2], ids[1]],
    );
    const segundaPagina = await historicoDoCanal(canal.id, {
      limite: 2,
      antesDe: primeiraPagina.conversas[1].ultimaMensagemEm,
    });
    assert.equal(segundaPagina.haMais, false);
    assert.deepEqual(
      segundaPagina.conversas.map((x) => x.id),
      [ids[0]],
    );
  });

  test("um canal nunca mostra a conversa de outro", async () => {
    const canal = await comNumero(c, "sv-historico-d");
    await conversar(canal.id, maisMinutos(0), { tipo: "TEXTO", texto: "A" });

    const outra = await criarCenario();
    const conexaoDaOutra = await conectar(outra, outra.diretor);
    const ligacao = await ligarCanal({
      conexao: conexaoDaOutra,
      instancia: "sv-historico-de-outra",
      env: {},
    });
    assert.ok(ligacao.ok);
    await conversar(ligacao.canal.id, maisMinutos(5), {
      tipo: "TEXTO",
      texto: "CONVERSA-DA-OUTRA-ORGANIZACAO",
    });

    const historico = await historicoDoCanal(canal.id);
    assert.equal(historico.conversas.length, 1);
    assert.ok(
      !JSON.stringify(historico).includes("CONVERSA-DA-OUTRA-ORGANIZACAO"),
    );
    assert.equal((await ultimaSaidaDoCanal(canal.id))?.texto, "A");
  });

  test("canal sem conversa: lista vazia e nenhuma última fala", async () => {
    const canal = await comNumero(c, "sv-historico-e");
    assert.deepEqual(await historicoDoCanal(canal.id), {
      conversas: [],
      haMais: false,
    });
    assert.equal(await ultimaSaidaDoCanal(canal.id), null);
  });
});

describe("as respostas que não tiveram a entrega confirmada", () => {
  let chave = 0;
  const envio = (d: {
    canalId: string;
    conversaId: string | null;
    situacao: "ENVIADO" | "INCERTO" | "FALHOU" | "DESCARTADO";
    criadoEm: Date;
  }) =>
    db.dukeSaida.create({
      data: {
        ...d,
        chave: `teste-de-envio-${++chave}`,
        texto: "TEXTO-DA-RESPOSTA-QUE-NAO-VAI-NA-CONTAGEM",
      },
    });

  test("conta incertas e falhas do canal desde a data, e nada mais", async () => {
    const canal = await comNumero(c, "sv-envios");
    const conversaId = await conversar(canal.id, maisMinutos(0), {
      tipo: "TEXTO",
      texto: "ok",
    });
    const base = { canalId: canal.id, conversaId };
    await envio({ ...base, situacao: "ENVIADO", criadoEm: maisMinutos(1) });
    await envio({ ...base, situacao: "INCERTO", criadoEm: maisMinutos(2) });
    await envio({ ...base, situacao: "INCERTO", criadoEm: maisMinutos(3) });
    await envio({ ...base, situacao: "FALHOU", criadoEm: maisMinutos(4) });
    await envio({ ...base, situacao: "DESCARTADO", criadoEm: maisMinutos(5) });
    // Antiga demais para a janela.
    await envio({ ...base, situacao: "FALHOU", criadoEm: maisMinutos(-60) });

    const contagem = await enviosNaoConfirmadosDoCanal(
      canal.id,
      maisMinutos(-1),
    );
    assert.deepEqual(contagem, {
      incertos: 2,
      falhos: 1,
      ultimoEm: maisMinutos(4),
    });
    assert.ok(!JSON.stringify(contagem).includes("TEXTO-DA-RESPOSTA"));

    // No histórico, a conversa mostra quantas respostas ficaram sem confirmação.
    const historico = await historicoDoCanal(canal.id);
    assert.equal(historico.conversas[0].enviosNaoConfirmados, 4);
    assert.ok(!JSON.stringify(historico).includes("TEXTO-DA-RESPOSTA"));
  });

  test("canal sem problema de entrega: tudo zero", async () => {
    const canal = await comNumero(c, "sv-envios-ok");
    assert.deepEqual(
      await enviosNaoConfirmadosDoCanal(canal.id, maisMinutos(-1)),
      { incertos: 0, falhos: 0, ultimoEm: null },
    );
  });

  test("não conta o envio de outro canal", async () => {
    const canal = await comNumero(c, "sv-envios-meu");
    const outra = await criarCenario();
    const ligacao = await ligarCanal({
      conexao: await conectar(outra, outra.diretor),
      instancia: "sv-envios-de-outra",
      env: {},
    });
    assert.ok(ligacao.ok);
    await envio({
      canalId: ligacao.canal.id,
      conversaId: null,
      situacao: "FALHOU",
      criadoEm: maisMinutos(1),
    });
    assert.deepEqual(
      await enviosNaoConfirmadosDoCanal(canal.id, maisMinutos(-1)),
      { incertos: 0, falhos: 0, ultimoEm: null },
    );
  });
});

describe("o aviso de limite do plano na tela", () => {
  test("aparece quando a última fala foi o aviso, e some na resposta seguinte", async () => {
    const canal = await comNumero(c, "sv-limite");
    await conversar(canal.id, maisMinutos(0), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 100,00.",
    });
    assert.equal(planoNoLimite(await ultimaSaidaDoCanal(canal.id)), false);

    await conversar(canal.id, maisMinutos(10), {
      tipo: "AVISO",
      texto: AVISOS.limiteDoPlano,
    });
    assert.equal(planoNoLimite(await ultimaSaidaDoCanal(canal.id)), true);

    await conversar(canal.id, maisMinutos(20), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 300,00.",
    });
    assert.equal(planoNoLimite(await ultimaSaidaDoCanal(canal.id)), false);
  });
});
```

- [x] **Step 7: A porta, o canal da conexão e a leitura do histórico**

Create `src/modules/duke/services/painel.ts`:

```ts
import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import {
  conexaoDaOrganizacao,
  type ConexaoDoDuke,
} from "@/server/ia/chatgpt-plano/conexao";

import { PERMISSAO_DUKE } from "../permissoes";

/**
 * QUEM ABRE O PAINEL DO DUKE.
 *
 * Ter `duke.usar` é necessário, mas não basta: o painel, o histórico e toda
 * ação da tela pertencem ao DONO do Duke, como pessoa. Outro diretor tem
 * todas as permissões e mesmo assim não vê nada.
 *
 * Toda rota da tela começa por aqui. A resposta nunca carrega dado do Duke
 * para quem não é o dono — só o fato de que ele não é.
 */

export type AcessoAoDuke =
  | { tipo: "dono"; conexao: ConexaoDoDuke }
  /** A organização ainda não tem Duke: quem pode ser o dono vê como conectar. */
  | { tipo: "sem-duke" }
  | { tipo: "de-outra-pessoa" }
  | { tipo: "sem-permissao" };

export async function acessoAoDuke(
  sessao: Pick<ContextoSessao, "permissoes"> & {
    usuario: { id: string };
    organizacao: { id: string };
  },
): Promise<AcessoAoDuke> {
  if (!pode(sessao, PERMISSAO_DUKE)) return { tipo: "sem-permissao" };
  const conexao = await conexaoDaOrganizacao(sessao.organizacao.id);
  if (!conexao) return { tipo: "sem-duke" };
  if (conexao.usuarioId !== sessao.usuario.id) {
    return { tipo: "de-outra-pessoa" };
  }
  return { tipo: "dono", conexao };
}
```

Modify `src/modules/duke/services/canal.ts`. Aplique com `git apply`:

```diff
diff --git a/src/modules/duke/services/canal.ts b/src/modules/duke/services/canal.ts
index 6e20ff5..34ec2ff 100644
--- a/src/modules/duke/services/canal.ts
+++ b/src/modules/duke/services/canal.ts
@@ -60,6 +60,23 @@ export async function canalDoDono(
   });
 }

+/**
+ * O canal DESTA conexão: o da organização dela, e só se for do mesmo dono. É
+ * o que a tela usa, porque ela sabe em qual organização a sessão está.
+ */
+export async function canalDaConexao(conexao: {
+  organizacaoId: string;
+  usuarioId: string;
+}): Promise<CanalDoDuke | null> {
+  return db.dukeCanalWhatsapp.findFirst({
+    where: {
+      organizacaoId: conexao.organizacaoId,
+      usuarioId: conexao.usuarioId,
+    },
+    select: CAMPOS,
+  });
+}
+
 export async function canalPorId(id: string): Promise<CanalDoDuke | null> {
   return db.dukeCanalWhatsapp.findUnique({ where: { id }, select: CAMPOS });
 }
```

Create `src/modules/duke/services/historico.ts`:

```ts
import { db } from "@/server/db";

import type { MensagemDoHistorico } from "../schemas/historico";

/**
 * O HISTÓRICO DO DUKE — as conversas de um canal, para a tela do dono.
 *
 * Quem chama já conferiu que a pessoa é a dona do canal: aqui a única chave é
 * o canal. Só leitura.
 *
 * O resultado bruto das consultas NÃO sai daqui. Ele fica no banco para o
 * modelo; na tela aparecem o nome da consulta, o que foi pedido, se deu certo
 * e quanto demorou.
 */

export type ConversaDoHistorico = {
  id: string;
  iniciadaEm: Date;
  ultimaMensagemEm: Date;
  encerradaEm: Date | null;
  motivoDoEncerramento: string | null;
  mensagens: MensagemDoHistorico[];
  /** Respostas desta conversa que não tiveram a entrega confirmada. */
  enviosNaoConfirmados: number;
};

/**
 * Envio INCERTO saiu sem confirmação (pode ter chegado ou não) e nunca é
 * repetido; envio que FALHOU comprovadamente não saiu, depois das tentativas.
 */
const NAO_CONFIRMADOS = ["INCERTO", "FALHOU"] as const;

export const CONVERSAS_POR_PAGINA = 20;

export async function historicoDoCanal(
  canalId: string,
  o: { limite?: number; antesDe?: Date | null } = {},
): Promise<{ conversas: ConversaDoHistorico[]; haMais: boolean }> {
  const limite = Math.min(Math.max(o.limite ?? CONVERSAS_POR_PAGINA, 1), 50);
  const linhas = await db.dukeConversa.findMany({
    where: {
      canalId,
      ...(o.antesDe ? { ultimaMensagemEm: { lt: o.antesDe } } : {}),
    },
    orderBy: { ultimaMensagemEm: "desc" },
    take: limite + 1,
    select: {
      id: true,
      iniciadaEm: true,
      ultimaMensagemEm: true,
      encerradaEm: true,
      motivoDoEncerramento: true,
    },
  });
  const pagina = linhas.slice(0, limite);
  if (pagina.length === 0) return { conversas: [], haMais: false };

  const mensagens = await db.dukeMensagem.findMany({
    where: { conversaId: { in: pagina.map((c) => c.id) } },
    orderBy: [{ conversaId: "asc" }, { ordem: "asc" }],
    select: {
      conversaId: true,
      ordem: true,
      direcao: true,
      tipo: true,
      texto: true,
      ferramenta: true,
      entrada: true,
      ok: true,
      duracaoMs: true,
      modelo: true,
      tokensDeEntrada: true,
      tokensDeSaida: true,
      criadoEm: true,
    },
  });
  const envios = await db.dukeSaida.groupBy({
    by: ["conversaId"],
    where: {
      canalId,
      conversaId: { in: pagina.map((c) => c.id) },
      situacao: { in: [...NAO_CONFIRMADOS] },
    },
    _count: { _all: true },
  });
  const naoConfirmados = new Map(
    envios.map((e) => [e.conversaId, e._count._all]),
  );
  const porConversa = new Map<string, MensagemDoHistorico[]>();
  for (const { conversaId, ...mensagem } of mensagens) {
    const lista = porConversa.get(conversaId) ?? [];
    lista.push(mensagem);
    porConversa.set(conversaId, lista);
  }
  return {
    conversas: pagina.map((c) => ({
      ...c,
      mensagens: porConversa.get(c.id) ?? [],
      enviosNaoConfirmados: naoConfirmados.get(c.id) ?? 0,
    })),
    haMais: linhas.length > limite,
  };
}

/**
 * Quantas respostas não tiveram a entrega confirmada desde uma data. É o que
 * a tela mostra quando o Evolution ou o número falham: só a contagem, nunca o
 * texto da resposta.
 */
export async function enviosNaoConfirmadosDoCanal(
  canalId: string,
  desde: Date,
): Promise<{ incertos: number; falhos: number; ultimoEm: Date | null }> {
  const grupos = await db.dukeSaida.groupBy({
    by: ["situacao"],
    where: {
      canalId,
      situacao: { in: [...NAO_CONFIRMADOS] },
      criadoEm: { gte: desde },
    },
    _count: { _all: true },
    _max: { criadoEm: true },
  });
  const de = (situacao: (typeof NAO_CONFIRMADOS)[number]) =>
    grupos.find((g) => g.situacao === situacao);
  const datas = grupos
    .map((g) => g._max.criadoEm)
    .filter((d): d is Date => d !== null);
  return {
    incertos: de("INCERTO")?._count._all ?? 0,
    falhos: de("FALHOU")?._count._all ?? 0,
    ultimoEm: datas.length
      ? new Date(Math.max(...datas.map((d) => d.getTime())))
      : null,
  };
}

/** A última coisa que o Duke disse ao dono neste canal. */
export async function ultimaSaidaDoCanal(
  canalId: string,
): Promise<{ tipo: string; texto: string | null; criadoEm: Date } | null> {
  const recentes = await db.dukeConversa.findMany({
    where: { canalId },
    orderBy: { ultimaMensagemEm: "desc" },
    take: 3,
    select: { id: true },
  });
  if (recentes.length === 0) return null;
  return db.dukeMensagem.findFirst({
    where: { conversaId: { in: recentes.map((c) => c.id) }, direcao: "SAIDA" },
    orderBy: { criadoEm: "desc" },
    select: { tipo: true, texto: true, criadoEm: true },
  });
}
```

- [x] **Step 8: Rodar o teste com banco**

No ambiente de teste da VPS:

```bash
npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 src/modules/duke/services/painel.integracao.ts
```

Esperado: 16 testes, 0 falhas.

- [x] **Step 9: Commit**

```bash
git add src/modules/duke/manifest.ts src/modules/duke/manifest.test.ts src/modules/duke/permissoes.ts src/modules/duke/services/canal.ts src/registro-de-apps.ts src/modules/duke/services/painel.ts src/modules/duke/services/painel.integracao.ts src/modules/duke/schemas/historico.ts src/modules/duke/schemas/historico.test.ts src/modules/duke/services/historico.ts
git commit -m "feat(duke): o App Duke entra no registro, com a porta de quem abre o painel e o histórico"
```

---

### Task 3: A costura do número e do modelo

**Files:**

- Create: `src/app/api/duke/_costura/numero.ts`
- Modify: `src/app/api/duke/canal/receber.ts`
- Modify: `src/modules/duke/services/modelo.ts`
- Test: `src/app/api/duke/canal/receber.integracao.ts` e `src/modules/duke/services/modelo.integracao.ts` (já existem e não mudam)

**Interfaces:**

- Consumes: `ligarCanal`, `canalDoDono`, `contasParticularesDoDono` de `@/modules/duke/services/canal`; `aparelhoPareado` de `@/modules/duke/services/pareamento`; `enderecoDoWebhook`, `EVENTOS_DO_DUKE`, `type ProvedorDoCanal` de `./provedor`.
- Produces:
  - `situacaoDoNumero(d: { conexao; canal: CanalDoDuke | null; provedor: ProvedorDoCanal; env }): Promise<SituacaoDoNumero>`
  - `ligarNumero(d: { conexao; instancia: string; substituir: boolean; provedor: ProvedorDoCanal; env }): Promise<{ ok: true; instancia: string; criado: boolean } | { ok: false; status: number; erro: string }>`
  - `modeloDaConexao(conexao: ConexaoDoDuke, pedido: string | undefined, deps?): Promise<ResultadoDoModelo>`

É uma mudança de lugar, sem regra nova: os testes que já existem são a rede.

- [x] **Step 1: A costura do número**

Create `src/app/api/duke/_costura/numero.ts`:

```ts
import { contextoDeFundo } from "@/core/sessao/nucleo";
import { mascararTelefone } from "@/lib/telefone";
import {
  canalDoDono,
  contasParticularesDoDono,
  ligarCanal,
  type CanalDoDuke,
} from "@/modules/duke/services/canal";
import { aparelhoPareado } from "@/modules/duke/services/pareamento";
import type { ConexaoDoDuke } from "@/server/ia/chatgpt-plano/conexao";

import {
  enderecoDoWebhook,
  EVENTOS_DO_DUKE,
  type ProvedorDoCanal,
} from "./provedor";

/**
 * O NÚMERO DO DUKE — a situação dele e a ligação a uma instância.
 *
 * As duas coisas falam com o Evolution, e são pedidas por dois caminhos: o
 * comando que o dono roda do computador (`POST /api/duke/canal`) e a tela do
 * Duke. Moram aqui para os dois fazerem exatamente o mesmo.
 *
 * Quem chama já sabe que a conexão é do dono. Nada aqui devolve o segredo do
 * webhook nem o telefone inteiro.
 */

type Ambiente = Record<string, string | undefined>;

export type SituacaoDoNumero = {
  canal: {
    instancia: string;
    pausado: boolean;
    unidadePadrao: string | null;
    ultimaMensagemRecebidaEm: string | null;
    /** `null`: o Evolution não respondeu. */
    numeroConectado: boolean | null;
    /** As mensagens do número estão sendo entregues ao Duke? */
    webhookNoDuke: boolean | null;
  } | null;
  /** Só os últimos dígitos: o telefone inteiro não sai do servidor. */
  aparelho: string | null;
  contasParticulares: { nome: string; instancia: string; atendendo: boolean }[];
};

export async function situacaoDoNumero(d: {
  conexao: ConexaoDoDuke;
  canal: CanalDoDuke | null;
  provedor: ProvedorDoCanal;
  env: Ambiente;
}): Promise<SituacaoDoNumero> {
  const { conexao, canal } = d;
  const provedor = canal ? d.provedor(canal) : null;
  const [conexaoDoNumero, webhook, aparelho, contas, sessao] =
    await Promise.all([
      provedor?.consultarConexao() ?? null,
      provedor?.lerEventos() ?? null,
      canal ? aparelhoPareado(canal.id) : null,
      contasParticularesDoDono(conexao.organizacaoId, conexao.usuarioId),
      contextoDeFundo(conexao.usuarioId, null),
    ]);
  return {
    canal: canal
      ? {
          instancia: canal.instancia,
          pausado: canal.pausado,
          unidadePadrao:
            sessao?.unidadesVisiveis.find((u) => u.id === canal.unidadePadraoId)
              ?.nome ?? null,
          ultimaMensagemRecebidaEm: canal.webhookVistoEm?.toISOString() ?? null,
          numeroConectado:
            conexaoDoNumero?.tipo === "ok"
              ? conexaoDoNumero.estado === "CONECTADO"
              : null,
          webhookNoDuke:
            webhook?.ok === true
              ? webhook.valor.ativo &&
                webhook.valor.url === enderecoDoWebhook(canal.id, d.env)
              : null,
        }
      : null,
    aparelho: aparelho ? mascararTelefone(aparelho.telefone) : null,
    contasParticulares: contas,
  };
}

export type LigacaoDoNumero =
  | { ok: true; instancia: string; criado: boolean }
  | { ok: false; status: number; erro: string };

const recusa = (status: number, erro: string): LigacaoDoNumero => ({
  ok: false,
  status,
  erro,
});

/**
 * Liga o Duke a uma instância do Evolution e aponta o webhook dela para o
 * Duke. Uma instância que já entrega as mensagens a outro sistema só é
 * trocada com a confirmação (`substituir`).
 */
export async function ligarNumero(d: {
  conexao: ConexaoDoDuke;
  instancia: string;
  substituir: boolean;
  provedor: ProvedorDoCanal;
  env: Ambiente;
}): Promise<LigacaoDoNumero> {
  const { conexao, env } = d;
  const provedor = d.provedor({ instancia: d.instancia });
  if (!provedor) {
    return recusa(503, "o Evolution não está configurado no servidor");
  }
  // Antes de gravar: a instância já entrega mensagens a outro sistema?
  const atual = await provedor.lerEventos();
  if (!atual.ok) {
    return recusa(502, "o Evolution não respondeu sobre essa instância");
  }
  const existente = await canalDoDono(conexao.usuarioId);
  const jaEhDoDuke =
    !!existente &&
    atual.valor.url !== null &&
    atual.valor.url === enderecoDoWebhook(existente.id, env);
  if (atual.valor.ativo && atual.valor.url && !jaEhDoDuke && !d.substituir) {
    return recusa(
      409,
      "essa instância já entrega as mensagens a outro sistema: repita confirmando a troca",
    );
  }

  const ligacao = await ligarCanal({ conexao, instancia: d.instancia, env });
  if (!ligacao.ok) {
    console.warn(`[duke] canal recusado (${ligacao.status})`);
    return recusa(ligacao.status, ligacao.erro);
  }
  const url = enderecoDoWebhook(ligacao.canal.id, env);
  if (!url) {
    return recusa(
      503,
      "o endereço público do Tetteo (APP_URL) precisa ser https",
    );
  }
  const configurado = await provedor.configurarEventos({
    url,
    senha: ligacao.segredo,
    eventos: EVENTOS_DO_DUKE,
  });
  if (!configurado.ok) {
    return recusa(
      502,
      "o canal foi gravado, mas o Evolution não aceitou o webhook: repita o comando",
    );
  }
  console.info("[duke] canal ligado");
  return {
    ok: true,
    instancia: ligacao.canal.instancia,
    criado: ligacao.criado,
  };
}
```

- [x] **Step 2: A rota do comando passa a chamá-la**

Modify `src/app/api/duke/canal/receber.ts`. Aplique com `git apply`:

```diff
diff --git a/src/app/api/duke/canal/receber.ts b/src/app/api/duke/canal/receber.ts
index 03d3a95..addb372 100644
--- a/src/app/api/duke/canal/receber.ts
+++ b/src/app/api/duke/canal/receber.ts
@@ -2,35 +2,27 @@ import { z } from "zod";

 import { acharUnidade } from "@/core/agente/contexto";
 import { contextoDeFundo } from "@/core/sessao/nucleo";
-import { mascararTelefone } from "@/lib/telefone";
 import { AVISOS } from "@/modules/duke/avisos";
 import {
   canalDoDono,
-  contasParticularesDoDono,
   definirUnidadePadrao,
-  ligarCanal,
   NOME_DE_INSTANCIA,
   pausarCanal,
 } from "@/modules/duke/services/canal";
 import { donoPorEmail } from "@/modules/duke/services/dono";
 import {
-  aparelhoPareado,
   gerarCodigoDePareamento,
   revogarPareamento,
 } from "@/modules/duke/services/pareamento";
 import { ErroDeFerramenta } from "@/server/agente/ferramenta";

+import { ligarNumero, situacaoDoNumero } from "../_costura/numero";
 import { abrirPortaInterna, responder } from "../_costura/porta-interna";
-import {
-  enderecoDoWebhook,
-  EVENTOS_DO_DUKE,
-  provedorDoAmbiente,
-  type ProvedorDoCanal,
-} from "../_costura/provedor";
+import { provedorDoAmbiente, type ProvedorDoCanal } from "../_costura/provedor";

 /**
  * A PORTA DO CANAL — o que o dono faz com o número do Duke, do computador
- * dele, enquanto a tela não existe (ela chega no marco 5).
+ * dele. A tela do Duke faz o mesmo, pela sessão dele no Tetteo.
  *
  *   situacao   o número ligado, o aparelho pareado e de onde escolher
  *   ligar      liga o Duke a uma instância do Evolution e aponta o webhook
@@ -101,67 +93,19 @@ export async function receberCanal(
     if (!pedido.instancia) {
       return responder(400, { ok: false, erro: "informe a instância" });
     }
-    const provedor = provedorDe({ instancia: pedido.instancia });
-    if (!provedor) {
-      return responder(503, {
-        ok: false,
-        erro: "o Evolution não está configurado no servidor",
-      });
-    }
-    // Antes de gravar: a instância já entrega mensagens a outro sistema?
-    const atual = await provedor.lerEventos();
-    if (!atual.ok) {
-      return responder(502, {
-        ok: false,
-        erro: "o Evolution não respondeu sobre essa instância",
-      });
-    }
-    const jaEhDoDuke = (url: string | null, canalId: string) =>
-      url !== null && url === enderecoDoWebhook(canalId, env);
-    const existente = await canalDoDono(conexao.usuarioId);
-    if (
-      atual.valor.ativo &&
-      atual.valor.url &&
-      !(existente && jaEhDoDuke(atual.valor.url, existente.id)) &&
-      !pedido.substituir
-    ) {
-      return responder(409, {
-        ok: false,
-        erro: "essa instância já entrega as mensagens a outro sistema: repita confirmando a troca",
-      });
-    }
-
-    const ligacao = await ligarCanal({
+    const ligacao = await ligarNumero({
       conexao,
       instancia: pedido.instancia,
+      substituir: pedido.substituir === true,
+      provedor: provedorDe,
       env,
     });
     if (!ligacao.ok) {
-      console.warn(`[duke] canal recusado (${ligacao.status})`);
       return responder(ligacao.status, { ok: false, erro: ligacao.erro });
     }
-    const url = enderecoDoWebhook(ligacao.canal.id, env);
-    if (!url) {
-      return responder(503, {
-        ok: false,
-        erro: "o endereço público do Tetteo (APP_URL) precisa ser https",
-      });
-    }
-    const configurado = await provedor.configurarEventos({
-      url,
-      senha: ligacao.segredo,
-      eventos: EVENTOS_DO_DUKE,
-    });
-    if (!configurado.ok) {
-      return responder(502, {
-        ok: false,
-        erro: "o canal foi gravado, mas o Evolution não aceitou o webhook: repita o comando",
-      });
-    }
-    console.info("[duke] canal ligado");
     return responder(200, {
       ok: true,
-      instancia: ligacao.canal.instancia,
+      instancia: ligacao.instancia,
       criado: ligacao.criado,
     });
   }
@@ -169,41 +113,18 @@ export async function receberCanal(
   const canal = await canalDoDono(conexao.usuarioId);

   if (pedido.acao === "situacao") {
-    const provedor = canal ? provedorDe(canal) : null;
-    const [conexaoDoNumero, webhook, aparelho, contas] = await Promise.all([
-      provedor?.consultarConexao() ?? null,
-      provedor?.lerEventos() ?? null,
-      canal ? aparelhoPareado(canal.id) : null,
-      contasParticularesDoDono(conexao.organizacaoId, conexao.usuarioId),
-    ]);
-    const sessao = await contextoDeFundo(conexao.usuarioId, null);
+    const situacao = await situacaoDoNumero({
+      conexao,
+      canal,
+      provedor: provedorDe,
+      env,
+    });
     return responder(200, {
       ok: true,
-      canal: canal
-        ? {
-            instancia: canal.instancia,
-            pausado: canal.pausado,
-            unidadePadrao:
-              sessao?.unidadesVisiveis.find(
-                (u) => u.id === canal.unidadePadraoId,
-              )?.nome ?? null,
-            ultimaMensagemRecebidaEm:
-              canal.webhookVistoEm?.toISOString() ?? null,
-            numeroConectado:
-              conexaoDoNumero?.tipo === "ok"
-                ? conexaoDoNumero.estado === "CONECTADO"
-                : null,
-            webhookNoDuke:
-              webhook?.ok === true
-                ? webhook.valor.ativo &&
-                  webhook.valor.url === enderecoDoWebhook(canal.id, env)
-                : null,
-          }
-        : null,
-      // Só os últimos dígitos: o telefone inteiro não sai do servidor.
-      aparelho: aparelho ? mascararTelefone(aparelho.telefone) : null,
+      canal: situacao.canal,
+      aparelho: situacao.aparelho,
       modelo: conexao.modelo,
-      contasParticulares: contas,
+      contasParticulares: situacao.contasParticulares,
     });
   }

```

- [x] **Step 3: O miolo do modelo**

Modify `src/modules/duke/services/modelo.ts`. Aplique com `git apply`:

```diff
diff --git a/src/modules/duke/services/modelo.ts b/src/modules/duke/services/modelo.ts
index 55e8932..1fef98c 100644
--- a/src/modules/duke/services/modelo.ts
+++ b/src/modules/duke/services/modelo.ts
@@ -1,7 +1,10 @@
 import { z } from "zod";

 import { FalhaDoMotor } from "@/server/agente/tipos";
-import { escolherModelo } from "@/server/ia/chatgpt-plano/conexao";
+import {
+  escolherModelo,
+  type ConexaoDoDuke,
+} from "@/server/ia/chatgpt-plano/conexao";
 import {
   listarModelos,
   type ModeloDisponivel,
@@ -64,7 +67,18 @@ export async function modeloDoDuke(

   const dono = await donoPorEmail(lido.data.usuarioEmail);
   if (!dono.ok) return recusa(dono.status, dono.erro);
-  const { conexao } = dono;
+  return modeloDaConexao(dono.conexao, lido.data.modelo, deps);
+}
+
+/**
+ * O mesmo, para quem já sabe de quem é a conexão: a tela, que identifica o
+ * dono pela sessão. Sem `pedido`, só lista.
+ */
+export async function modeloDaConexao(
+  conexao: ConexaoDoDuke,
+  pedido: string | undefined,
+  deps: { modelos?: (conexaoId: string) => Promise<ModeloDisponivel[]> } = {},
+): Promise<ResultadoDoModelo> {
   if (conexao.situacao !== "ATIVA") {
     return recusa(409, "a conexão com o ChatGPT precisa de um novo login");
   }
@@ -82,7 +96,6 @@ export async function modeloDoDuke(
     throw erro;
   }

-  const pedido = lido.data.modelo;
   if (pedido === undefined) {
     return { ok: true, modelo: conexao.modelo, mudou: false, disponiveis };
   }
```

- [x] **Step 4: Rodar os testes que já existiam**

No ambiente de teste da VPS:

```bash
npx tsx --import ./scripts/ambiente-de-teste.ts --test --test-concurrency=1 "src/app/api/duke/canal/receber.integracao.ts" src/modules/duke/services/modelo.integracao.ts
```

Esperado: os mesmos testes de antes, 0 falhas. As respostas da rota não mudam em nada.

- [x] **Step 5: Commit**

```bash
git add src/app/api/duke/_costura/numero.ts src/app/api/duke/canal/receber.ts src/modules/duke/services/modelo.ts
git commit -m "refactor(duke): a situação e a ligação do número vão para a costura, para o comando e a tela"
```

---

### Task 4: A tela

**Files:**

- Create: `src/app/(shell)/duke/formato.ts`
- Create: `src/app/(shell)/duke/porta.tsx`
- Create: `src/app/(shell)/duke/acoes.ts`
- Create: `src/app/(shell)/duke/controles.tsx`
- Create: `src/app/(shell)/duke/page.tsx`
- Create: `src/app/(shell)/duke/historico/page.tsx`

**Interfaces:**

- Consumes: tudo o que as tarefas 1 a 3 produzem; `obterContexto`, `contextoDeFundo` de `@/core/sessao/contexto`; `provedorDoAmbiente` de `@/app/api/duke/_costura/provedor`; `pausarCanal`, `definirUnidadePadrao`, `canalDoDono`, `contasParticularesDoDono` de `@/modules/duke/services/canal`; `gerarCodigoDePareamento`, `revogarPareamento` de `@/modules/duke/services/pareamento`; os tijolos de `@/design-system/`.
- Produces:
  - `type Retorno = { ok: boolean; mensagem: string; codigo?: string; validoAte?: string } | null`
  - As ações `entendiAcao`, `escolherModeloAcao`, `desconectarAcao`, `pausarAcao`, `unidadeAcao`, `gerarCodigoAcao`, `desparearAcao`, `ligarNumeroAcao`, todas `(anterior: Retorno, dados: FormData) => Promise<Retorno>`
  - `abrirDuke(): Promise<{ sessao; acesso }>`, `<DukeDeOutraPessoa />`, `<ComoEntrar email aberto />`
  - `<AcaoDoDuke acao rotulo … />` e `<GerarCodigo acao temAparelho />`

As páginas e as ações não têm teste próprio: dependem da sessão do Next, que não roda em teste. A regra de quem abre (`acessoAoDuke`), o histórico, o limite, a desconexão, o número e o modelo têm teste nas tarefas 1 a 3. O que a tela acrescenta é conferido em produção, na tarefa 6.

- [x] **Step 1: O formato**

Create `src/app/(shell)/duke/formato.ts`:

```ts
/**
 * Como a tela do Duke escreve datas, números e durações.
 */

const FUSO = "America/Sao_Paulo";

const DIA_E_HORA = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: FUSO,
});
const SO_A_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeStyle: "short",
  timeZone: FUSO,
});

export const quando = (data: Date | string): string =>
  DIA_E_HORA.format(new Date(data));

export const hora = (data: Date | string): string =>
  SO_A_HORA.format(new Date(data));

export const inteiro = (valor: number): string => valor.toLocaleString("pt-BR");

export function duracao(ms: number | null): string | null {
  if (ms === null) return null;
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
}

/** "2 perguntas", "1 pergunta". */
export const plural = (n: number, um: string, varios: string): string =>
  `${inteiro(n)} ${n === 1 ? um : varios}`;
```

- [x] **Step 2: A porta das páginas**

Create `src/app/(shell)/duke/porta.tsx`:

```ts
import "server-only";

import { redirect } from "next/navigation";

import { obterContexto, type ContextoSessao } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Vazio } from "@/design-system/vazio";
import {
  acessoAoDuke,
  type AcessoAoDuke,
} from "@/modules/duke/services/painel";

/**
 * A PORTA DA TELA DO DUKE — as duas páginas entram por aqui.
 *
 * Quem não é o dono não recebe nenhum dado do Duke: nem a conta, nem o
 * número, nem a contagem de conversas.
 */
export async function abrirDuke(): Promise<{
  sessao: ContextoSessao;
  acesso: AcessoAoDuke;
}> {
  const sessao = await obterContexto();
  if (!sessao) redirect("/login");
  return { sessao, acesso: await acessoAoDuke(sessao) };
}

/** O que outro diretor encontra: a explicação, e mais nada. */
export function DukeDeOutraPessoa() {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <CabecalhoDePagina titulo="Duke" />
      <Cartao className="mt-6">
        <Vazio
          icone="cadeado"
          titulo="O Duke é pessoal"
          explicacao="Só o dono do Duke abre este painel. A conexão, o número e as conversas dele não aparecem para mais ninguém, nem para outro diretor."
        />
      </Cartao>
    </div>
  );
}

const COMANDO = "npx tsx scripts/chatgpt-plano/duke.ts";

/**
 * O passo a passo de entrar. O login é feito no computador do dono, na página
 * da OpenAI: o Tetteo nunca vê a senha, e nenhum token passa pelo navegador.
 */
export function ComoEntrar({
  email,
  aberto,
}: {
  email: string;
  aberto: boolean;
}) {
  return (
    <details className="border-line border-t px-4 py-3" open={aberto}>
      <summary className="cursor-pointer text-sm font-semibold">
        Continuar com ChatGPT: como entrar
      </summary>
      <ol className="text-ink-2 mt-3 list-decimal space-y-3 pl-5 text-sm leading-5">
        <li>
          No seu computador, na pasta do Tetteo, rode:
          <Codigo>{`${COMANDO} entrar`}</Codigo>A página da OpenAI abre no
          navegador. Quem entra e autoriza é você; o Tetteo nunca vê a sua
          senha. Se a sua conta do ChatGPT está aberta em outro navegador,
          acrescente <code className="font-mono">--navegador chrome</code> ou{" "}
          <code className="font-mono">--navegador edge</code>.
        </li>
        <li>
          Entregue a credencial ao servidor:
          <Codigo>{`${COMANDO} enviar --email ${email}`}</Codigo>
          Ela vai cifrada para o banco e é apagada do computador. Daí em diante
          só o servidor renova o acesso.
        </li>
        <li>
          Volte a esta tela e atualize a página: a conexão aparece como
          conectada.
        </li>
      </ol>
    </details>
  );
}

function Codigo({ children }: { children: string }) {
  return (
    <code className="bg-surface-2 border-line my-1.5 block overflow-x-auto rounded-md border px-3 py-2 font-mono text-[13px] leading-5 whitespace-pre">
      {children}
    </code>
  );
}
```

- [x] **Step 3: As ações**

Create `src/app/(shell)/duke/acoes.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ligarNumero } from "@/app/api/duke/_costura/numero";
import { provedorDoAmbiente } from "@/app/api/duke/_costura/provedor";
import { contextoDeFundo, obterContexto } from "@/core/sessao/contexto";
import {
  canalDaConexao,
  contasParticularesDoDono,
  definirUnidadePadrao,
  pausarCanal,
} from "@/modules/duke/services/canal";
import { modeloDaConexao } from "@/modules/duke/services/modelo";
import { acessoAoDuke } from "@/modules/duke/services/painel";
import {
  gerarCodigoDePareamento,
  revogarPareamento,
} from "@/modules/duke/services/pareamento";
import {
  marcarAvisoDoPlanoVisto,
  type ConexaoDoDuke,
} from "@/server/ia/chatgpt-plano/conexao";
import { desconectarConexao } from "@/server/ia/chatgpt-plano/desconexao";

/**
 * AS AÇÕES DA TELA DO DUKE.
 *
 * Toda ação começa conferindo, pela sessão, que quem clicou é o DONO do Duke.
 * Ter `duke.usar` não basta: outro diretor leva a recusa, sem saber mais nada.
 *
 * O que volta para o navegador é uma frase. Nunca token, segredo do webhook
 * ou telefone inteiro. O código de pareamento volta uma vez, para o dono
 * enviar pelo WhatsApp, e não fica em endereço nenhum.
 *
 * O log diz o que aconteceu, sem conteúdo.
 */

export type Retorno = {
  ok: boolean;
  mensagem: string;
  codigo?: string;
  validoAte?: string;
} | null;

const CAMINHO = "/duke";

const feito = (mensagem = ""): NonNullable<Retorno> => ({
  ok: true,
  mensagem,
});
const falhou = (mensagem: string): NonNullable<Retorno> => ({
  ok: false,
  mensagem,
});
const SO_O_DONO = falhou("Só o dono do Duke pode fazer isso.");
const SEM_NUMERO = falhou("O Duke ainda não tem um número ligado.");

async function conexaoDoDono(): Promise<ConexaoDoDuke | null> {
  const sessao = await obterContexto();
  if (!sessao) redirect("/login");
  const acesso = await acessoAoDuke(sessao);
  return acesso.tipo === "dono" ? acesso.conexao : null;
}

export async function entendiAcao(): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  await marcarAvisoDoPlanoVisto(conexao.id);
  revalidatePath(CAMINHO);
  return feito();
}

export async function escolherModeloAcao(
  _anterior: Retorno,
  dados: FormData,
): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const pedido = String(dados.get("modelo") ?? "").trim();
  if (!pedido || pedido.length > 120) return falhou("Escolha um modelo.");

  const resultado = await modeloDaConexao(conexao, pedido);
  revalidatePath(CAMINHO);
  if (resultado.ok) {
    if (resultado.mudou) console.info("[duke] modelo escolhido pela tela");
    return feito("Modelo salvo.");
  }
  if (resultado.status === 422) {
    return falhou("Esse modelo não está na lista da sua conta.");
  }
  if (resultado.status === 409) {
    return falhou("A conexão com o ChatGPT precisa de um novo login.");
  }
  return falhou("A OpenAI não devolveu a lista de modelos agora.");
}

export async function desconectarAcao(): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const resultado = await desconectarConexao(conexao.id);
  revalidatePath(CAMINHO);
  if (resultado.tipo === "desconectada") {
    console.info(
      `[duke] desconectado pela tela (${
        resultado.revogada ? "sessão revogada" : "revogação não confirmada"
      })`,
    );
  }
  if (resultado.tipo === "mudou") {
    return falhou(
      "A conexão mudou enquanto eu desconectava. Confira a situação e, se ainda quiser, desconecte de novo.",
    );
  }
  // O que ficou (e o que fazer se a OpenAI não confirmou) a tela mostra.
  return feito();
}

export async function pausarAcao(
  _anterior: Retorno,
  dados: FormData,
): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const canal = await canalDaConexao(conexao);
  if (!canal) return SEM_NUMERO;
  const pausado = dados.get("pausar") === "1";
  await pausarCanal(canal, pausado);
  console.info(`[duke] ${pausado ? "pausado" : "retomado"}`);
  revalidatePath(CAMINHO);
  return feito(
    pausado
      ? "Pausado: o Duke não lê nem responde."
      : "Retomado: o Duke voltou a ler e responder.",
  );
}

export async function unidadeAcao(
  _anterior: Retorno,
  dados: FormData,
): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const canal = await canalDaConexao(conexao);
  if (!canal) return SEM_NUMERO;

  const pedido = String(dados.get("unidade") ?? "").trim();
  if (!pedido) {
    await definirUnidadePadrao(canal.id, null);
    revalidatePath(CAMINHO);
    return feito("Sem unidade padrão.");
  }
  // A unidade vem de um campo do navegador: só vale se o dono a enxerga.
  const fundo = await contextoDeFundo(conexao.usuarioId, null);
  const unidade = fundo?.unidadesVisiveis.find((u) => u.id === pedido);
  if (!unidade) {
    return falhou("Essa unidade não está entre as que você enxerga.");
  }
  await definirUnidadePadrao(canal.id, unidade.id);
  revalidatePath(CAMINHO);
  return feito(`Unidade padrão: ${unidade.nome}.`);
}

export async function gerarCodigoAcao(): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const canal = await canalDaConexao(conexao);
  if (!canal) return SEM_NUMERO;
  const { codigo, validoAte } = await gerarCodigoDePareamento(canal.id);
  console.info("[duke] código de pareamento gerado");
  return { ok: true, mensagem: "", codigo, validoAte: validoAte.toISOString() };
}

export async function desparearAcao(): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const canal = await canalDaConexao(conexao);
  if (!canal) return SEM_NUMERO;
  const revogados = await revogarPareamento(canal.id);
  if (revogados > 0) console.info("[duke] aparelho despareado");
  revalidatePath(CAMINHO);
  return feito();
}

export async function ligarNumeroAcao(
  _anterior: Retorno,
  dados: FormData,
): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;

  // Pela tela, o número só sai de uma conta particular do próprio dono.
  const pedido = String(dados.get("instancia") ?? "").trim();
  const contas = await contasParticularesDoDono(
    conexao.organizacaoId,
    conexao.usuarioId,
  );
  const conta = contas.find((c) => c.instancia === pedido);
  if (!conta) return falhou("Escolha de qual conta o número vem.");

  const ligacao = await ligarNumero({
    conexao,
    instancia: conta.instancia,
    substituir: dados.get("substituir") === "on",
    provedor: provedorDoAmbiente(),
    env: process.env,
  });
  revalidatePath(CAMINHO);
  if (!ligacao.ok) {
    const motivo = ligacao.erro
      .replace("repita confirmando a troca", "marque a confirmação da troca")
      .replace("repita o comando", "tente de novo");
    return falhou(`Não foi possível ligar o número: ${motivo}.`);
  }
  return feito("Número ligado ao Duke. Agora pareie o seu aparelho.");
}
```

- [x] **Step 4: Os controles**

Create `src/app/(shell)/duke/controles.tsx`:

```ts
"use client";

import { useActionState, useTransition, type ReactNode } from "react";

import { Botao } from "@/design-system/botao";

import type { Retorno } from "./acoes";

/**
 * OS CONTROLES DA TELA DO DUKE.
 *
 * Um formulário, um botão e a frase que a ação devolveu. Quem decide se a
 * pessoa pode é o servidor: aqui só se pede.
 */

type Acao = (anterior: Retorno, dados: FormData) => Promise<Retorno>;

export function AcaoDoDuke({
  acao,
  rotulo,
  peso = "secundario",
  tamanho = "pequeno",
  confirmar,
  campos,
  children,
  emLinha = false,
}: {
  acao: Acao;
  rotulo: string;
  peso?: "primario" | "secundario" | "fantasma" | "destrutivo";
  tamanho?: "pequeno" | "medio";
  /** A pergunta do navegador, para o que não tem desfazer. */
  confirmar?: string;
  campos?: Record<string, string>;
  /** Os campos visíveis: uma lista, uma caixa de marcar. */
  children?: ReactNode;
  /** Campo e botão na mesma linha. */
  emLinha?: boolean;
}) {
  const [retorno, enviar, pendente] = useActionState(acao, null);
  const [, iniciar] = useTransition();
  return (
    <form
      action={enviar}
      onSubmit={(evento) => {
        // O envio é feito daqui, e não pela ação do formulário: o React zera
        // os campos quando uma ação de formulário termina, e a lista voltaria
        // a mostrar o valor antigo logo depois de salvar o novo.
        evento.preventDefault();
        if (confirmar && !window.confirm(confirmar)) return;
        const dados = new FormData(evento.currentTarget);
        iniciar(() => enviar(dados));
      }}
      className="flex min-w-0 flex-col items-start gap-2"
    >
      {campos &&
        Object.entries(campos).map(([nome, valor]) => (
          <input key={nome} type="hidden" name={nome} value={valor} />
        ))}
      <div
        className={
          emLinha
            ? "flex max-w-full flex-wrap items-end gap-3"
            : "flex max-w-full flex-col items-start gap-3"
        }
      >
        {children}
        <Botao
          type="submit"
          peso={peso}
          tamanho={tamanho}
          carregando={pendente}
        >
          {rotulo}
        </Botao>
      </div>
      {retorno?.mensagem && (
        <p
          role="status"
          className={`text-sm ${retorno.ok ? "text-ok" : "text-bad"}`}
        >
          {retorno.mensagem}
        </p>
      )}
    </form>
  );
}

/**
 * O código de pareamento. Aparece uma vez, aqui, e some ao sair da tela: o
 * dono o envia do WhatsApp dele para o número do Duke.
 */
export function GerarCodigo({
  acao,
  temAparelho,
}: {
  acao: Acao;
  temAparelho: boolean;
}) {
  const [retorno, enviar, pendente] = useActionState(acao, null);
  return (
    <div className="flex min-w-0 flex-col items-start gap-3">
      <form action={enviar}>
        <Botao
          type="submit"
          peso="secundario"
          tamanho="pequeno"
          carregando={pendente}
        >
          {temAparelho ? "Parear outro aparelho" : "Gerar código de pareamento"}
        </Botao>
      </form>
      {retorno?.codigo ? (
        <div
          role="status"
          className="border-line bg-surface-2 rounded-lg border p-4"
        >
          <p className="text-ink-2 text-sm">
            Envie este código, do seu WhatsApp, para o número do Duke:
          </p>
          <p className="mt-2 font-mono text-[28px] leading-9 font-semibold tracking-[0.3em] tabular-nums">
            {retorno.codigo}
          </p>
          <p className="text-ink-3 mt-2 text-xs leading-[18px]">
            {retorno.validoAte
              ? `Vale até ${new Date(retorno.validoAte).toLocaleTimeString(
                  "pt-BR",
                  { hour: "2-digit", minute: "2-digit" },
                )}, `
              : "Vale por 10 minutos, "}
            uma vez só. Cinco tentativas erradas invalidam o código. Quando ele
            chegar, o Duke responde no WhatsApp que o aparelho foi pareado.
            {temAparelho &&
              " O aparelho atual continua valendo até o novo ser pareado."}
          </p>
        </div>
      ) : (
        retorno?.mensagem && (
          <p role="status" className="text-bad text-sm">
            {retorno.mensagem}
          </p>
        )
      )}
    </div>
  );
}
```

- [x] **Step 5: O painel**

Create `src/app/(shell)/duke/page.tsx`:

```ts
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { situacaoDoNumero } from "@/app/api/duke/_costura/numero";
import { provedorDoAmbiente } from "@/app/api/duke/_costura/provedor";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";
import { ENDERECO_DE_USO } from "@/modules/duke/avisos";
import {
  planoNoLimite,
  resumoDaConversa,
  situacaoDaConversa,
} from "@/modules/duke/schemas/historico";
import { canalDaConexao } from "@/modules/duke/services/canal";
import {
  enviosNaoConfirmadosDoCanal,
  historicoDoCanal,
  ultimaSaidaDoCanal,
} from "@/modules/duke/services/historico";
import { modeloDaConexao } from "@/modules/duke/services/modelo";
import { avisoDoPlanoVistoEm } from "@/server/ia/chatgpt-plano/conexao";

import {
  desconectarAcao,
  desparearAcao,
  entendiAcao,
  escolherModeloAcao,
  gerarCodigoAcao,
  ligarNumeroAcao,
  pausarAcao,
  unidadeAcao,
} from "./acoes";
import { AcaoDoDuke, GerarCodigo } from "./controles";
import { inteiro, plural, quando } from "./formato";
import { abrirDuke, ComoEntrar, DukeDeOutraPessoa } from "./porta";

/**
 * O PAINEL DO DUKE.
 *
 * Não há conversa aqui: ela acontece no WhatsApp. O painel mostra se o Duke
 * está de pé — a conexão com o ChatGPT, o número, o aparelho — e dá ao dono
 * os controles: pausar, parear, escolher o modelo e a unidade, desconectar.
 *
 * Só o dono vê. Nenhum token, segredo ou telefone inteiro chega ao navegador.
 */

export const dynamic = "force-dynamic";

const SETE_DIAS_MS = 7 * 24 * 60 * 60_000;

const CAMPO =
  "border-line-2 bg-surface text-ink h-10 max-w-full rounded-md border px-3 text-base";

export default async function PainelDoDuke({
  searchParams,
}: {
  searchParams: Promise<{ modelos?: string }>;
}) {
  const { sessao, acesso } = await abrirDuke();
  if (acesso.tipo === "sem-permissao") notFound();
  if (acesso.tipo === "de-outra-pessoa") return <DukeDeOutraPessoa />;

  if (acesso.tipo === "sem-duke") {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <CabecalhoDePagina
          titulo="Duke"
          contexto="Seu trainee no WhatsApp, movido pela sua assinatura do ChatGPT"
        />
        <Cartao como="section">
          <TituloDeSecao>Conexão com o ChatGPT</TituloDeSecao>
          <p className="text-ink-2 px-4 py-3 text-sm">
            O Duke ainda não foi conectado. Ele usa o plano do ChatGPT de quem
            entra: não existe chave de API nem cobrança por uso.
          </p>
          <ComoEntrar email={sessao.usuario.email} aberto />
        </Cartao>
      </div>
    );
  }

  const { conexao } = acesso;
  const { modelos } = await searchParams;
  const ativa = conexao.situacao === "ATIVA";
  const canal = await canalDaConexao(conexao);
  const agora = new Date();

  const [numero, avisoVistoEm, ultimaSaida, recentes, lista, envios] =
    await Promise.all([
      // O Evolution fora do ar não derruba o painel: o bloco avisa.
      situacaoDoNumero({
        conexao,
        canal,
        provedor: provedorDoAmbiente(),
        env: process.env,
      }).catch(() => null),
      avisoDoPlanoVistoEm(conexao.id),
      canal ? ultimaSaidaDoCanal(canal.id) : null,
      canal ? historicoDoCanal(canal.id, { limite: 5 }) : null,
      // A lista de modelos é pedida à OpenAI: só quando o dono quer trocar.
      modelos === "1" && ativa ? modeloDaConexao(conexao, undefined) : null,
      canal
        ? enviosNaoConfirmadosDoCanal(
            canal.id,
            new Date(agora.getTime() - SETE_DIAS_MS),
          )
        : null,
    ]);

  const noLimite = ativa && planoNoLimite(ultimaSaida);
  const conta = numero?.contasParticulares.find(
    (c) => c.instancia === canal?.instancia,
  );
  const contas = numero?.contasParticulares ?? [];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <CabecalhoDePagina
        titulo="Duke"
        contexto="Seu trainee no WhatsApp. Só você abre este painel."
        acao={
          // Um controle só, que fica no lugar: pausar e retomar não tiram o
          // foco de quem usa o teclado, e a frase da ação tem onde aparecer.
          canal ? (
            <AcaoDoDuke
              acao={pausarAcao}
              campos={{ pausar: canal.pausado ? "0" : "1" }}
              rotulo={canal.pausado ? "Retomar o Duke" : "Pausar o Duke"}
              peso={canal.pausado ? "primario" : "secundario"}
              tamanho="medio"
            />
          ) : undefined
        }
      />

      {canal?.pausado && (
        <Faixa tom="aviso" titulo="O Duke está pausado">
          Ele não lê nem responde no WhatsApp até você retomar.
        </Faixa>
      )}

      {noLimite && (
        <Faixa
          tom="aviso"
          titulo="Limite de uso atingido"
          acao={
            <a
              href={ENDERECO_DE_USO}
              target="_blank"
              rel="noopener noreferrer"
              className={estiloDeBotao("primario", "medio")}
            >
              Gerenciar uso
            </a>
          }
        >
          O plano do ChatGPT chegou ao limite e o Duke parou de responder. Ele
          volta sozinho quando o limite voltar; não usa outro caminho nem API
          paga.
        </Faixa>
      )}

      {conexao.situacao === "PRECISA_ENTRAR" && (
        <Faixa tom="ruim" titulo="A conexão com o ChatGPT caiu">
          O Duke parou de responder. É preciso entrar de novo, pelo passo a
          passo abaixo. Ele não usa outro caminho nem API paga.
        </Faixa>
      )}

      {/* ------------------------------------------------------------------ */}
      <Cartao como="section">
        <TituloDeSecao
          apoio={
            conexao.situacao === "DESCONECTADA"
              ? "Sem credencial guardada no Tetteo"
              : "Usando o plano do ChatGPT"
          }
          acao={
            <a
              href={ENDERECO_DE_USO}
              target="_blank"
              rel="noopener noreferrer"
              className={estiloDeBotao("secundario", "pequeno")}
            >
              Gerenciar uso
            </a>
          }
        >
          Conexão com o ChatGPT
        </TituloDeSecao>

        {ativa && !avisoVistoEm && (
          <div className="border-line bg-info-sub space-y-2 border-b px-4 py-3">
            <p className="text-sm font-semibold">
              Você está usando o seu plano do ChatGPT
            </p>
            <p className="text-ink-2 text-sm">
              Cada resposta do Duke gasta do limite da sua assinatura, o mesmo
              do ChatGPT. Não existe chave de API nem cobrança por uso: se o
              limite acabar, o Duke avisa e para.
            </p>
            <AcaoDoDuke acao={entendiAcao} rotulo="Entendi" />
          </div>
        )}

        {conexao.situacao === "DESCONECTADA" &&
          conexao.ultimoErro === "revogacao_nao_confirmada" && (
            <p className="border-line bg-warn-sub border-b px-4 py-3 text-sm">
              Os tokens foram apagados do Tetteo, mas a OpenAI não confirmou o
              encerramento da sessão. Para garantir, desconecte o aplicativo
              “Tetteo” nas configurações do ChatGPT.
            </p>
          )}

        <dl className="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
          <Dado rotulo="Situação">
            {ativa ? (
              <Etiqueta tom="ok">Conectada</Etiqueta>
            ) : conexao.situacao === "PRECISA_ENTRAR" ? (
              <Etiqueta tom="ruim">Precisa entrar de novo</Etiqueta>
            ) : (
              <Etiqueta>Desconectada</Etiqueta>
            )}
          </Dado>
          <Dado rotulo="Conta do ChatGPT">{conexao.email ?? "—"}</Dado>
          <Dado rotulo="Modelo">
            <span id="modelo" className="font-mono">
              {conexao.modelo ?? "nenhum escolhido"}
            </span>
            {ativa && modelos !== "1" && (
              <>
                {" · "}
                <Link
                  href="/duke?modelos=1#modelo"
                  className="text-accent underline"
                >
                  {conexao.modelo ? "Trocar" : "Escolher"}
                </Link>
              </>
            )}
          </Dado>
          {ativa && (
            <>
              <Dado rotulo="Acesso válido até">{quando(conexao.expiraEm)}</Dado>
              <Dado rotulo="Última renovação pelo servidor">
                {conexao.renovadoEm
                  ? quando(conexao.renovadoEm)
                  : "Ainda não renovou"}
              </Dado>
            </>
          )}
        </dl>

        {lista && (
          <div className="border-line border-t px-4 py-3">
            {lista.ok || lista.disponiveis?.length ? (
              <AcaoDoDuke
                acao={escolherModeloAcao}
                rotulo="Salvar modelo"
                emLinha
              >
                <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">
                  <span className="text-ink-2">Modelos da sua conta</span>
                  <select
                    name="modelo"
                    defaultValue={conexao.modelo ?? ""}
                    required
                    className={CAMPO}
                  >
                    {!conexao.modelo && <option value="">Escolha…</option>}
                    {(lista.disponiveis ?? []).map((m) => (
                      <option key={m.slug} value={m.slug}>
                        {m.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </AcaoDoDuke>
            ) : (
              <p role="status" className="text-bad text-sm">
                {lista.status === 409
                  ? "A conexão com o ChatGPT precisa de um novo login."
                  : "Não foi possível ler os modelos da sua conta agora. Tente de novo em instantes."}
              </p>
            )}
            <p className="text-ink-3 mt-2 text-xs leading-[18px]">
              A lista vem da sua conta, na hora. Nem todo modelo lê foto: depois
              de trocar, mande uma foto ao Duke para conferir.
            </p>
          </div>
        )}

        <ComoEntrar email={sessao.usuario.email} aberto={!ativa} />

        {conexao.situacao !== "DESCONECTADA" && (
          <div className="border-line flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
            <p className="text-ink-2 max-w-xl text-sm">
              Desconectar encerra a sessão na OpenAI e apaga os tokens do
              Tetteo. O Duke para de responder até você entrar de novo.
            </p>
            <AcaoDoDuke
              acao={desconectarAcao}
              rotulo="Desconectar"
              peso="destrutivo"
              confirmar="Desconectar o Duke do ChatGPT? Ele para de responder no WhatsApp. Para voltar, é preciso entrar de novo pelo computador."
            />
          </div>
        )}
      </Cartao>

      {/* ------------------------------------------------------------------ */}
      <Cartao como="section">
        <TituloDeSecao apoio="O WhatsApp por onde você fala com o Duke">
          Número do Duke
        </TituloDeSecao>

        {!numero ? (
          <p role="status" className="text-ink-2 px-4 py-4 text-sm">
            Não foi possível consultar o número agora. Atualize a página em
            instantes.
          </p>
        ) : !canal || !numero.canal ? (
          <Vazio
            icone="sem-sinal"
            titulo="Nenhum número ligado ao Duke"
            explicacao={
              contas.length
                ? "Escolha a conta particular de Atendimentos de onde o número vem. A IA e as respostas da equipe dessa conta precisam estar desligadas."
                : "Primeiro conecte o número em Severina › Conectar WhatsApp, numa conta só sua. Depois ele aparece aqui para ser ligado ao Duke."
            }
            acao={contas.length ? <LigarNumero contas={contas} /> : undefined}
          />
        ) : (
          <>
            <dl className="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
              <Dado rotulo="Conta de origem">
                {conta?.nome ?? numero.canal.instancia}
              </Dado>
              <Dado rotulo="WhatsApp do número">
                {numero.canal.numeroConectado === null ? (
                  <Etiqueta>Sem resposta do Evolution</Etiqueta>
                ) : numero.canal.numeroConectado ? (
                  <Etiqueta tom="ok">Conectado</Etiqueta>
                ) : (
                  <Etiqueta tom="ruim">Desconectado</Etiqueta>
                )}
              </Dado>
              <Dado rotulo="Mensagens chegando ao Duke">
                {numero.canal.webhookNoDuke === null ? (
                  <Etiqueta>Sem resposta do Evolution</Etiqueta>
                ) : numero.canal.webhookNoDuke ? (
                  <Etiqueta tom="ok">Sim</Etiqueta>
                ) : (
                  <Etiqueta tom="ruim">Não</Etiqueta>
                )}
              </Dado>
              <Dado rotulo="Aparelho pareado">
                {numero.aparelho ?? (
                  <Etiqueta tom="aviso">Nenhum aparelho</Etiqueta>
                )}
              </Dado>
              <Dado rotulo="Última mensagem recebida">
                {numero.canal.ultimaMensagemRecebidaEm
                  ? quando(numero.canal.ultimaMensagemRecebidaEm)
                  : "Nenhuma ainda"}
              </Dado>
            </dl>

            {(numero.canal.numeroConectado === false ||
              numero.canal.webhookNoDuke === false) && (
              <p className="border-line bg-warn-sub border-t px-4 py-3 text-sm">
                {numero.canal.numeroConectado === false
                  ? "O número caiu do WhatsApp: reconecte-o em Severina › Conectar WhatsApp. Enquanto isso, nada chega ao Duke."
                  : "As mensagens deste número estão indo para outro lugar. Ligue o número de novo, em “Trocar o número”, para elas voltarem ao Duke."}
              </p>
            )}

            {envios && envios.incertos + envios.falhos > 0 && (
              <p className="border-line bg-warn-sub border-t px-4 py-3 text-sm">
                Nos últimos 7 dias,{" "}
                {[
                  envios.incertos > 0 &&
                    plural(
                      envios.incertos,
                      "resposta saiu sem confirmação de entrega",
                      "respostas saíram sem confirmação de entrega",
                    ),
                  envios.falhos > 0 &&
                    plural(
                      envios.falhos,
                      "resposta não saiu",
                      "respostas não saíram",
                    ),
                ]
                  .filter(Boolean)
                  .join(" e ")}
                {envios.ultimoEm
                  ? ` (a última em ${quando(envios.ultimoEm)})`
                  : ""}
                . O Duke não repete um envio incerto, para você não receber em
                dobro: se faltou uma resposta, pergunte de novo.
              </p>
            )}

            <div className="border-line flex flex-wrap items-start gap-3 border-t px-4 py-3">
              <GerarCodigo
                acao={gerarCodigoAcao}
                temAparelho={!!numero.aparelho}
              />
              {numero.aparelho && (
                <AcaoDoDuke
                  acao={desparearAcao}
                  rotulo="Revogar o aparelho"
                  peso="destrutivo"
                  confirmar="Revogar o aparelho pareado? O Duke não lê nem responde até você parear de novo."
                />
              )}
            </div>

            {contas.length > 0 && (
              <details className="border-line border-t px-4 py-3">
                <summary className="cursor-pointer text-sm font-semibold">
                  Trocar o número
                </summary>
                <div className="mt-3">
                  <LigarNumero contas={contas} atual={canal.instancia} />
                </div>
              </details>
            )}
          </>
        )}
      </Cartao>

      {/* ------------------------------------------------------------------ */}
      {canal && (
        <Cartao como="section">
          <TituloDeSecao apoio="A loja de que o Duke fala quando você não diz qual">
            Preferências
          </TituloDeSecao>
          <div className="px-4 py-4">
            {sessao.unidadesVisiveis.length <= 1 ? (
              <p className="text-ink-2 text-sm">
                Você enxerga uma unidade só
                {sessao.unidadesVisiveis[0]
                  ? ` (${sessao.unidadesVisiveis[0].nome})`
                  : ""}
                : ela já é a padrão do Duke.
              </p>
            ) : (
              <AcaoDoDuke acao={unidadeAcao} rotulo="Salvar" emLinha>
                <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">
                  <span className="text-ink-2">Unidade padrão</span>
                  <select
                    name="unidade"
                    defaultValue={canal.unidadePadraoId ?? ""}
                    className={CAMPO}
                  >
                    <option value="">Nenhuma: o Duke pergunta</option>
                    {sessao.unidadesVisiveis.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </AcaoDoDuke>
            )}
          </div>
        </Cartao>
      )}

      {/* ------------------------------------------------------------------ */}
      <Cartao como="section">
        <TituloDeSecao
          apoio="Só leitura. As fotos e os áudios não são guardados"
          acao={
            recentes?.conversas.length ? (
              <Link
                href="/duke/historico"
                className={estiloDeBotao("secundario", "pequeno")}
              >
                Ver o histórico
              </Link>
            ) : undefined
          }
        >
          Últimas conversas
        </TituloDeSecao>
        {recentes?.conversas.length ? (
          <ul className="divide-line divide-y">
            {recentes.conversas.map((conversa) => {
              const resumo = resumoDaConversa(conversa.mensagens);
              return (
                <li key={conversa.id} className="px-4 py-3">
                  <p className="text-sm">
                    <span className="font-semibold">
                      {quando(conversa.ultimaMensagemEm)}
                    </span>
                    <span className="text-ink-3">
                      {" · "}
                      {situacaoDaConversa(conversa, agora)}
                    </span>
                  </p>
                  <p className="text-ink-2 mt-0.5 text-sm">
                    {plural(resumo.perguntas, "pergunta", "perguntas")}
                    {resumo.consultas.length > 0 &&
                      ` · consultas: ${resumo.consultas.join(", ")}`}
                    {resumo.modelos.length > 0 &&
                      ` · ${resumo.modelos.join(", ")}`}
                    {resumo.tokensDeEntrada + resumo.tokensDeSaida > 0 &&
                      ` · ${inteiro(resumo.tokensDeEntrada)} tokens de entrada e ${inteiro(resumo.tokensDeSaida)} de saída`}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <Vazio
            icone="relogio"
            titulo="Nenhuma conversa ainda"
            explicacao="As conversas aparecem aqui depois da primeira mensagem do aparelho pareado, pelo WhatsApp."
          />
        )}
      </Cartao>
    </div>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-ink-3 text-xs leading-[18px]">{rotulo}</dt>
      <dd className="text-sm leading-5 break-words">{children}</dd>
    </div>
  );
}

function Faixa({
  tom,
  titulo,
  acao,
  children,
}: {
  tom: "aviso" | "ruim";
  titulo: string;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${
        tom === "ruim"
          ? "border-bad/25 bg-bad-sub"
          : "border-warn/25 bg-warn-sub"
      }`}
    >
      <div className="max-w-2xl min-w-0">
        <p className="text-sm font-semibold">{titulo}</p>
        <p className="text-ink-2 mt-0.5 text-sm">{children}</p>
      </div>
      {acao}
    </div>
  );
}

/** De qual conta particular de Atendimentos o número do Duke vem. */
function LigarNumero({
  contas,
  atual,
}: {
  contas: { nome: string; instancia: string; atendendo: boolean }[];
  atual?: string;
}) {
  return (
    <AcaoDoDuke acao={ligarNumeroAcao} rotulo="Ligar ao Duke">
      <label className="flex min-w-0 flex-col gap-1.5 text-left text-sm font-semibold">
        <span className="text-ink-2">Conta de Atendimentos</span>
        <select
          name="instancia"
          defaultValue={atual ?? ""}
          required
          className={CAMPO}
        >
          <option value="">Escolha…</option>
          {contas.map((c) => (
            <option key={c.instancia} value={c.instancia}>
              {c.nome}
              {c.atendendo ? " (ainda atende clientes)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="text-ink-2 flex items-start gap-2 text-left text-sm">
        <input type="checkbox" name="substituir" className="mt-0.5 size-4" />
        <span>
          Trocar mesmo que este número já entregue as mensagens a outro sistema
        </span>
      </label>
    </AcaoDoDuke>
  );
}
```

- [x] **Step 6: O histórico**

Create `src/app/(shell)/duke/historico/page.tsx`:

```ts
import Link from "next/link";
import { notFound } from "next/navigation";

import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";
import {
  autorDaMensagem,
  conversaEmAndamento,
  resumoDaConversa,
  situacaoDaConversa,
  type MensagemDoHistorico,
} from "@/modules/duke/schemas/historico";
import { canalDaConexao } from "@/modules/duke/services/canal";
import { historicoDoCanal } from "@/modules/duke/services/historico";

import { duracao, hora, inteiro, plural, quando } from "../formato";
import { abrirDuke, DukeDeOutraPessoa } from "../porta";

/**
 * O HISTÓRICO DO DUKE — as conversas, do jeito que aconteceram.
 *
 * Só leitura, e só para o dono. Mostra o que ele escreveu (ou a transcrição
 * do áudio, ou a marca da foto), cada consulta que o Duke fez, a resposta, o
 * modelo e o consumo. O resultado bruto das consultas não vem para a tela.
 */

export const dynamic = "force-dynamic";

export default async function HistoricoDoDuke({
  searchParams,
}: {
  searchParams: Promise<{ antes?: string }>;
}) {
  const { acesso } = await abrirDuke();
  if (acesso.tipo === "sem-permissao") notFound();
  if (acesso.tipo === "de-outra-pessoa") return <DukeDeOutraPessoa />;

  const canal =
    acesso.tipo === "dono" ? await canalDaConexao(acesso.conexao) : null;
  const agora = new Date();
  const { antes } = await searchParams;
  // O endereço é digitável: só vale uma data de verdade, numa faixa que o
  // banco aceita.
  const corte = antes ? new Date(antes) : null;
  const ano = corte ? corte.getUTCFullYear() : Number.NaN;
  const antesDe = corte && ano >= 2020 && ano <= 2100 ? corte : null;
  const { conversas, haMais } = canal
    ? await historicoDoCanal(canal.id, { antesDe })
    : { conversas: [], haMais: false };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <CabecalhoDePagina
        titulo="Histórico do Duke"
        contexto="As conversas pelo WhatsApp, com as consultas, o modelo e o consumo. Só leitura."
      />

      {conversas.length === 0 ? (
        <Cartao>
          <Vazio
            icone="relogio"
            titulo={
              antesDe
                ? "Não há conversas mais antigas"
                : "Nenhuma conversa ainda"
            }
            explicacao={
              antesDe
                ? "Você chegou ao começo do histórico."
                : "As conversas aparecem aqui depois da primeira mensagem do aparelho pareado, pelo WhatsApp."
            }
            acao={
              antesDe ? (
                <Link
                  href="/duke/historico"
                  className={estiloDeBotao("secundario", "pequeno")}
                >
                  Voltar às mais recentes
                </Link>
              ) : undefined
            }
          />
        </Cartao>
      ) : (
        conversas.map((conversa) => {
          const resumo = resumoDaConversa(conversa.mensagens);
          return (
            <Cartao key={conversa.id} como="section">
              <TituloDeSecao
                apoio={[
                  plural(resumo.perguntas, "pergunta", "perguntas"),
                  resumo.consultas.length
                    ? `consultas: ${resumo.consultas.join(", ")}`
                    : "sem consultas",
                  resumo.modelos.join(", "),
                  resumo.tokensDeEntrada + resumo.tokensDeSaida > 0
                    ? `${inteiro(resumo.tokensDeEntrada)} tokens de entrada e ${inteiro(resumo.tokensDeSaida)} de saída`
                    : "",
                  conversa.enviosNaoConfirmados > 0
                    ? plural(
                        conversa.enviosNaoConfirmados,
                        "resposta sem entrega confirmada",
                        "respostas sem entrega confirmada",
                      )
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                acao={
                  conversaEmAndamento(conversa, agora) ? (
                    <Etiqueta tom="ok">Em andamento</Etiqueta>
                  ) : undefined
                }
              >
                {quando(conversa.iniciadaEm)}
                <span className="text-ink-3 font-normal">
                  {" · "}
                  {situacaoDaConversa(conversa, agora)}
                </span>
              </TituloDeSecao>
              <details>
                <summary className="text-accent cursor-pointer px-4 py-3 text-sm font-semibold">
                  Ver as {inteiro(conversa.mensagens.length)} linhas desta
                  conversa
                </summary>
                <ol className="divide-line border-line divide-y border-t">
                  {conversa.mensagens.map((mensagem) => (
                    <Linha key={mensagem.ordem} mensagem={mensagem} />
                  ))}
                </ol>
              </details>
            </Cartao>
          );
        })
      )}

      {haMais && conversas.length > 0 && (
        <div className="flex justify-center">
          <Link
            href={`/duke/historico?antes=${encodeURIComponent(
              conversas[conversas.length - 1].ultimaMensagemEm.toISOString(),
            )}`}
            className={estiloDeBotao("secundario", "medio")}
          >
            Conversas mais antigas
          </Link>
        </div>
      )}
    </div>
  );
}

function Linha({ mensagem }: { mensagem: MensagemDoHistorico }) {
  const consulta = mensagem.tipo === "FERRAMENTA";
  const detalhes = [
    hora(mensagem.criadoEm),
    mensagem.modelo,
    mensagem.tokensDeEntrada || mensagem.tokensDeSaida
      ? `${inteiro(mensagem.tokensDeEntrada ?? 0)} + ${inteiro(mensagem.tokensDeSaida ?? 0)} tokens`
      : null,
    duracao(mensagem.duracaoMs),
  ].filter(Boolean);

  return (
    <li className="px-4 py-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-[18px]">
        <span className="text-ink text-sm font-semibold">
          {autorDaMensagem(mensagem)}
        </span>
        <span className="text-ink-3">{detalhes.join(" · ")}</span>
        {consulta && mensagem.ok === false && (
          <Etiqueta tom="ruim">Falhou</Etiqueta>
        )}
      </p>
      {consulta ? (
        <p className="text-ink-2 mt-1 font-mono text-[13px] leading-5 break-words">
          {mensagem.ferramenta}
          {mensagem.entrada && mensagem.entrada !== "{}"
            ? ` ${mensagem.entrada}`
            : ""}
        </p>
      ) : (
        mensagem.texto && (
          <p className="mt-1 text-sm leading-5 break-words whitespace-pre-wrap">
            {mensagem.texto}
          </p>
        )
      )}
    </li>
  );
}
```

- [x] **Step 7: Tipos, camadas e formatação**

```bash
npx tsc --noEmit
npx eslint "src/app/(shell)/duke" src/modules/duke src/app/api/duke src/server/ia/chatgpt-plano
npx prettier --check "src/app/(shell)/duke"
```

Esperado: os três sem erro.

- [x] **Step 8: Commit**

```bash
git add "src/app/(shell)/duke"
git commit -m "feat(duke): a tela do Duke, com painel e histórico, só para o dono"
```

---

### Task 5: Operação, modelo de ameaças e desenho

**Files:**

- Modify: `docs/duke.md`
- Modify: `docs/duke-threat-model.md`
- Modify: `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`

- [x] **Step 1: O guia de operação**

Acrescenta a seção "A tela" (quem abre, o painel, limite e acesso caído, desconectar, o histórico), atualiza "O que existe hoje", "Consumo, limite e desconexão" e a tabela de "Quando algo dá errado".

Modify `docs/duke.md`. Aplique com `git apply`:

```diff
diff --git a/docs/duke.md b/docs/duke.md
index 2c3774a..3b2fa79 100644
--- a/docs/duke.md
+++ b/docs/duke.md
@@ -4,7 +4,7 @@ O Duke é o agente de IA do dono, movido pela assinatura do ChatGPT dele. O
 desenho está em `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`.
 Este guia cobre o que já está no ar.

-## O que existe hoje (marcos 1 a 4)
+## O que existe hoje (marcos 1 a 5)

 - O login oficial da OpenAI, feito no computador do dono.
 - A credencial cifrada no banco do Tetteo, uma por organização, com um dono.
@@ -17,8 +17,11 @@ Este guia cobre o que já está no ar.
   pergunta.
 - Os comandos no computador do dono: escolher o modelo, fazer uma pergunta ao
   Duke no servidor e cuidar do número de WhatsApp.
+- A tela do Duke no Tetteo, em `/duke`, só para o dono: a conexão, o número,
+  o aparelho, a pausa, a unidade padrão, o histórico e o botão de desconectar.

-A tela chega no marco 5.
+O login continua sendo feito no computador do dono: a tela mostra o passo a
+passo, mas nenhum token passa pelo navegador.

 Não existe chave de API da OpenAI em lugar nenhum. Se o limite do plano
 acabar ou o acesso cair, o Duke para e avisa; nunca troca para uma API paga.
@@ -377,6 +380,9 @@ npx tsx scripts/chatgpt-plano/duke.ts canal --email <login do dono no Tetteo> --

 Pausado, o Duke não lê nem responde. É o que o dono usa se perder o celular.

+Ligar o número, parear, revogar o aparelho, pausar e escolher a unidade
+também são feitos pela tela (`/duke`).
+
 ### O que fica gravado

 | Tabela                | Guarda                                                                                       |
@@ -393,6 +399,104 @@ confirmados, `[duke] áudio não ouvido (motivo)` e
 `[duke] foto não lida (motivo)`. Nunca o telefone, a pergunta, a
 transcrição, a foto ou a resposta.

+## A tela
+
+O Duke tem um App no Tetteo, em `/duke`, com duas páginas: **Painel** e
+**Histórico**. Não há conversa pela tela: ela acontece no WhatsApp.
+
+### Quem abre
+
+Só o dono do Duke. A permissão `duke.usar` faz o ícone aparecer, mas não
+abre o painel: toda página e toda ação conferem, pela sessão, que a pessoa é
+a dona da conexão da organização.
+
+- Outro diretor, mesmo com todas as permissões, encontra uma tela que diz que
+  o Duke é pessoal e não mostra nenhum dado dele.
+- Quem não tem a permissão não vê o ícone, e o endereço responde como página
+  inexistente.
+- Enquanto a organização não tem Duke, quem tem a permissão vê só o passo a
+  passo de conectar.
+
+### O painel
+
+| Bloco                 | O que mostra                                                                                                               | O que faz                                                                               |
+| --------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
+| Conexão com o ChatGPT | Situação, conta, modelo, validade do acesso e última renovação                                                             | **Gerenciar uso**, **Trocar** o modelo, o passo a passo de entrar e **Desconectar**     |
+| Número do Duke        | Conta de origem, se o número está no WhatsApp, se as mensagens chegam ao Duke, o aparelho pareado e a última mensagem lida | Gerar o código de pareamento, **Revogar o aparelho** e ligar ou trocar o número         |
+| Preferências          | A unidade padrão                                                                                                           | Escolher ou limpar. Quem enxerga uma unidade só não precisa escolher: ela já é a padrão |
+| Últimas conversas     | As cinco mais recentes, com as consultas, o modelo e o consumo                                                             | Abre o histórico                                                                        |
+
+No alto fica **Pausar o Duke**. Pausado, ele não lê nem responde, e o painel
+mostra uma faixa com **Retomar o Duke**. É o que o dono usa se perder o
+celular, junto de **Revogar o aparelho**.
+
+- **O login não é feito pela tela.** O bloco da conexão traz o passo a passo
+  "Continuar com ChatGPT", com os comandos do computador do dono. Nenhum
+  token passa pelo navegador.
+- No primeiro uso aparece, uma vez, o aviso "Você está usando o seu plano do
+  ChatGPT", com **Entendi**.
+- **Gerenciar uso** abre `https://chatgpt.com/settings/usage`.
+- A lista de modelos é pedida à OpenAI só quando o dono clica em **Trocar**.
+  Só é gravado um modelo que está nessa lista.
+- O código de pareamento aparece uma vez, na própria tela, e não entra em
+  endereço nenhum. O aparelho aparece só pelos últimos dígitos.
+- Pela tela, o número só pode vir de uma conta particular do dono em
+  Atendimentos. As outras regras são as do comando `canal`.
+- A situação do número consulta o Evolution a cada abertura do painel. Se ele
+  não responder, o bloco diz isso e o resto do painel continua.
+- Quando alguma resposta dos últimos 7 dias não teve a entrega confirmada, o
+  bloco do número diz quantas saíram sem confirmação e quantas não saíram. O
+  histórico marca a conversa. O texto da resposta não aparece nessa contagem.
+
+### Limite atingido e acesso caído
+
+- **Limite de uso atingido.** Quando a última coisa que o Duke disse foi o
+  aviso do limite do plano, o painel mostra a faixa "Limite de uso atingido",
+  com **Gerenciar uso** como ação principal. A faixa some na primeira
+  resposta de verdade depois disso. O Duke não presume quando o limite volta:
+  a OpenAI não informa o horário.
+- **A conexão caiu.** A faixa diz que é preciso entrar de novo, e o passo a
+  passo já aparece aberto.
+
+Nos dois casos o Duke para e avisa, na tela e no WhatsApp. Não troca de motor
+nem usa API paga.
+
+### Desconectar
+
+**Desconectar** encerra a sessão na OpenAI, no endereço de revogação que a
+própria OpenAI publica, e apaga os três tokens do banco. A linha da conexão
+fica, com o dono e o modelo: entrar de novo não muda de quem é o Duke.
+
+- Os tokens são apagados mesmo quando a OpenAI não confirma a revogação.
+  Nesse caso o painel avisa e manda desconectar o aplicativo "Tetteo" nas
+  configurações do ChatGPT.
+- Desconectar e renovar usam a mesma trava do banco: uma renovação não grava
+  um token novo por cima de uma conexão desconectada.
+- Se uma credencial nova chegar (`enviar`) enquanto a desconexão espera a
+  OpenAI, ela não é apagada: a tela pede para conferir a situação.
+- Depois de desconectar, o Duke responde no WhatsApp, uma vez, que a conexão
+  caiu.
+- Para voltar: `entrar` e `enviar`, como na primeira vez.
+
+### O histórico
+
+`/duke/historico` mostra as conversas, vinte por página, da mais recente
+para a mais antiga. De cada uma: quando começou, se está em andamento, parada
+há mais de 3 horas ou por que terminou, quantas perguntas, quais consultas, o
+modelo e os tokens.
+Abrindo a conversa aparecem as linhas: o que o dono escreveu (ou a
+transcrição do áudio, ou a marca da foto), cada consulta com o que foi pedido
+e a duração, e a resposta.
+
+O resultado bruto das consultas fica no banco e não vai para a tela. Fotos e
+áudios não aparecem porque nunca foram guardados.
+
+O log mostra `[duke] modelo escolhido pela tela`,
+`[duke] desconectado pela tela (…)`, `[duke] pausado`, `[duke] retomado`,
+`[duke] código de pareamento gerado`, `[duke] aparelho despareado` e
+`[duke] canal ligado`. Nunca o código, o telefone ou o conteúdo de uma
+conversa.
+
 ## Quando algo dá errado

 | Sintoma                                            | O que fazer                                                                                                       |
@@ -403,6 +507,10 @@ transcrição, a foto ou a resposta.
 | `enviar` devolve 409                               | O Duke da organização já tem outro dono                                                                           |
 | `enviar` devolve 403                               | O usuário não tem `duke.usar` na rede inteira                                                                     |
 | Limite do plano atingido                           | Ver `https://chatgpt.com/settings/usage`. O Duke não usa outro caminho                                            |
+| A tela mostra "Limite de uso atingido"             | O mesmo. A faixa some quando o Duke voltar a responder                                                            |
+| A tela diz "O Duke é pessoal"                      | A pessoa não é a dona do Duke. Só o dono abre o painel                                                            |
+| O bloco do número diz "Sem resposta do Evolution"  | O Evolution não respondeu em 4 segundos. Atualizar a página; se continuar, conferir o serviço                     |
+| Depois de desconectar, a tela pede outro passo     | A OpenAI não confirmou a revogação: desconectar o aplicativo "Tetteo" nas configurações do ChatGPT                |
 | `perguntar` diz que não há modelo escolhido        | Rodar `modelo --modelo <slug>`                                                                                    |
 | `modelo` diz que o modelo não está na lista        | Escolher um `slug` da lista que o próprio comando mostrou                                                         |
 | `perguntar` ou `modelo` devolve 404                | O e-mail não é o do dono do Duke                                                                                  |
@@ -412,7 +520,7 @@ transcrição, a foto ou a resposta.
 | `canal --ligar` diz que já entrega a outro sistema | Repetir com `--substituir`, se a troca é mesmo a intenção                                                         |
 | O Duke não responde no WhatsApp                    | Rodar `canal`: conferir número conectado, mensagens chegando, aparelho e pausa                                    |
 | O código de pareamento não funcionou               | Gerar outro com `canal --parear`; ele vale 10 minutos e 5 tentativas                                              |
-| Celular perdido ou roubado                         | `canal --pausar` e `canal --desparear`                                                                            |
+| Celular perdido ou roubado                         | Na tela: **Pausar o Duke** e **Revogar o aparelho**. Ou `canal --pausar` e `canal --desparear`                    |
 | O Duke responde que não conseguiu ouvir o áudio    | Ver no log o motivo de `[duke] áudio não ouvido`, na tabela abaixo                                                |
 | O Duke responde que não conseguiu abrir o áudio    | O arquivo não é nota de voz, MP3, M4A ou WAV, ou passa de 12 MB                                                   |
 | O Duke ouviu errado um número ou um nome           | A linha `Ouvi:` mostra o que foi entendido. Repetir ou escrever                                                   |
@@ -454,9 +562,13 @@ Quando é o modelo que recusa a imagem, o log mostra
 ## Consumo, limite e desconexão

 - **Ver o consumo e limitar este aplicativo:** `https://chatgpt.com/settings/usage`.
-- **Cortar o acesso de vez:** desconectar o aplicativo "Tetteo" nas
-  configurações do ChatGPT. A OpenAI ainda não oferece revogação por máquina
-  para sessão transferida ao servidor.
+  O painel do Duke tem o atalho **Gerenciar uso**, e o histórico mostra os
+  tokens de cada conversa.
+- **Desconectar:** o botão **Desconectar** do painel encerra a sessão na
+  OpenAI e apaga os tokens do Tetteo.
+- **Cortar o acesso de vez, por fora do Tetteo:** desconectar o aplicativo
+  "Tetteo" nas configurações do ChatGPT. A OpenAI ainda não oferece revogação
+  por máquina para sessão transferida ao servidor.

 ## O que a prova mostrou

```

- [x] **Step 2: O modelo de ameaças**

Passa a cobrir os cinco marcos: a sessão do dono como ativo, a fronteira navegador ↔ aplicação, a tabela de abusos da tela e o que ainda não existe.

Modify `docs/duke-threat-model.md`. Aplique com `git apply`:

```diff
diff --git a/docs/duke-threat-model.md b/docs/duke-threat-model.md
index a858ef7..a8facd2 100644
--- a/docs/duke-threat-model.md
+++ b/docs/duke-threat-model.md
@@ -1,28 +1,29 @@
 # Duke — modelo de ameaças

-Cobre o que os marcos 1 a 4 puseram no ar: o login da assinatura do ChatGPT,
+Cobre o que os marcos 1 a 5 puseram no ar: o login da assinatura do ChatGPT,
 a credencial no servidor, a renovação, o ciclo do agente, as cinco consultas,
-o comando de prova e a conversa por texto, áudio e foto no WhatsApp. A tela
-entra aqui quando for construída.
+o comando de prova, a conversa por texto, áudio e foto no WhatsApp e a tela
+do Duke no Tetteo, com o botão de desconectar.

 ## O que precisa ser protegido

-| Ativo                             | Por quê                                                                          |
-| --------------------------------- | -------------------------------------------------------------------------------- |
-| Token de renovação do ChatGPT     | Dá acesso contínuo ao plano do dono. Rotativo: usado duas vezes, mata a sessão   |
-| Token de acesso                   | Uma hora de uso do plano                                                         |
-| ID token                          | Identifica a conta do dono na OpenAI                                             |
-| A chave do cofre                  | Abre os três acima                                                               |
-| O vínculo "quem é o dono do Duke" | Decide quem fala com o Duke e quem vê as conversas dele                          |
-| Os números do negócio             | Vendas, pedidos e caixa só saem para o dono e, com `store: false`, para a OpenAI |
-| Dado pessoal de cliente e equipe  | Nome, telefone, endereço e documento não podem sair do Tetteo                    |
-| O plano do ChatGPT do dono        | Cada chamada ao modelo gasta do limite dele                                      |
-| O pareamento                      | Decide qual aparelho fala com o Duke e recebe as respostas                       |
-| O segredo do webhook              | Quem o tem entrega "mensagens" ao Duke como se fosse o Evolution                 |
-| As conversas gravadas             | Perguntas do dono e resultados das consultas; só ele pode vê-las                 |
-| A voz do dono                     | O áudio sai do servidor para o Google, para ser transcrito                       |
-| A cota do Gemini                  | É a mesma chave que a Severina usa; áudio demais atrasa os avisos dela           |
-| O que aparece nas fotos do dono   | A imagem inteira sai do servidor para a OpenAI, com tudo o que estiver nela      |
+| Ativo                             | Por quê                                                                            |
+| --------------------------------- | ---------------------------------------------------------------------------------- |
+| Token de renovação do ChatGPT     | Dá acesso contínuo ao plano do dono. Rotativo: usado duas vezes, mata a sessão     |
+| Token de acesso                   | Uma hora de uso do plano                                                           |
+| ID token                          | Identifica a conta do dono na OpenAI                                               |
+| A chave do cofre                  | Abre os três acima                                                                 |
+| O vínculo "quem é o dono do Duke" | Decide quem fala com o Duke e quem vê as conversas dele                            |
+| Os números do negócio             | Vendas, pedidos e caixa só saem para o dono e, com `store: false`, para a OpenAI   |
+| Dado pessoal de cliente e equipe  | Nome, telefone, endereço e documento não podem sair do Tetteo                      |
+| O plano do ChatGPT do dono        | Cada chamada ao modelo gasta do limite dele                                        |
+| O pareamento                      | Decide qual aparelho fala com o Duke e recebe as respostas                         |
+| O segredo do webhook              | Quem o tem entrega "mensagens" ao Duke como se fosse o Evolution                   |
+| As conversas gravadas             | Perguntas do dono e resultados das consultas; só ele pode vê-las                   |
+| A voz do dono                     | O áudio sai do servidor para o Google, para ser transcrito                         |
+| A cota do Gemini                  | É a mesma chave que a Severina usa; áudio demais atrasa os avisos dela             |
+| O que aparece nas fotos do dono   | A imagem inteira sai do servidor para a OpenAI, com tudo o que estiver nela        |
+| A sessão do dono no Tetteo        | Quem a tem abre o painel: lê o histórico, pausa, pareia outro aparelho, desconecta |

 ## Fronteiras de confiança

@@ -44,6 +45,10 @@ entra aqui quando for construída.
 9. **Evolution ↔ aplicação.** O webhook chega pela internet, assinado com o
    segredo do canal. A assinatura prova quem chamou, não o corpo: o transporte
    precisa ser https.
+10. **Navegador do dono ↔ aplicação.** A tela e as ações do Duke ficam atrás
+    do login do Tetteo. Nada do que o navegador manda é aceito de graça: a
+    sessão, a permissão e o dono são conferidos de novo no servidor, a cada
+    pedido.

 ## Abusos considerados

@@ -89,7 +94,7 @@ entra aqui quando for construída.
 | Alguém escreve "sou o dono" ou imita o jeito dele                | A identidade vem do telefone que o WhatsApp atestou, nunca do texto                                                                       | —                                                                              |
 | Alguém tenta adivinhar o código de pareamento                    | 6 dígitos, 10 minutos, uso único e 5 tentativas; só existe código quando o dono pediu um                                                  | Quem vê o código na tela do dono naquela janela pode parear o próprio aparelho |
 | Cópia do banco revela o código de pareamento                     | Fica só a assinatura, feita com a chave do cofre, que não está no banco                                                                   | Banco **e** ambiente vazados juntos                                            |
-| Celular do dono perdido ou roubado                               | `canal --pausar` e `canal --desparear`. Nesta fase o dano é leitura de números                                                            | Até o dono pausar, quem está com o WhatsApp dele fala com o Duke               |
+| Celular do dono perdido ou roubado                               | **Pausar o Duke** e **Revogar o aparelho**, na tela, ou `canal --pausar` e `canal --desparear`. Nesta fase o dano é leitura de números    | Até o dono pausar, quem está com o WhatsApp dele fala com o Duke               |
 | Alguém na internet chama o webhook fingindo ser o Evolution      | Assinatura HS256 com o segredo do canal, conferida antes de ler o corpo; algoritmo fixo; validade curta; limite de chamadas               | Quem tem o segredo (root na VPS ou no Evolution) consegue                      |
 | Webhook de uma instância é entregue em outro canal               | O canal vem do endereço; a instância do evento precisa ser a do canal (403)                                                               | —                                                                              |
 | Corpo gigante ou malformado derruba a entrada                    | Limite de 256 KB contado na leitura; envelope estrito; erro vira resposta, não exceção                                                    | —                                                                              |
@@ -102,7 +107,7 @@ entra aqui quando for construída.
 | O número do Duke continua atendendo clientes                     | A ligação recusa instância com IA ou respostas da equipe ligadas em Atendimentos, e instância de outra pessoa ou de outra parte do Tetteo | Alguém religar essa instância em Atendimentos tira o webhook do Duke           |
 | A troca de webhook derruba outro sistema sem querer              | Instância que já entrega a outro endereço só é trocada com a confirmação explícita                                                        | —                                                                              |
 | O log guarda telefone, pergunta ou resposta                      | O log registra acontecimentos e códigos curtos                                                                                            | —                                                                              |
-| Outro diretor lê as conversas do Duke                            | Não existe tela nem rota que as mostre; as tabelas não têm ligação com o Kernel                                                           | Quem tem acesso ao banco lê                                                    |
+| Outro diretor lê as conversas do Duke                            | A tela e as ações só respondem ao dono (ver "A tela"); as tabelas não têm ligação com o Kernel                                            | Quem tem acesso ao banco lê                                                    |

 ### O áudio (marco 4)

@@ -140,6 +145,30 @@ entra aqui quando for construída.
 | O modelo escolhido não aceita imagem e o Duke busca outro caminho  | Não existe outro caminho: a recusa de capacidade vira um aviso fixo. Nenhum outro modelo, serviço ou chave é usado para ler a foto      | —                                                                                               |
 | A prova com foto vira um jeito de mandar imagem pelo plano         | Mesmas travas do comando de prova: dentro do contêiner, com o segredo da subida, só para o dono; a imagem tem até 1 MB e nada é gravado | Quem tem root na VPS consegue. Já alcançava o banco e os tokens                                 |

+### A tela (marco 5)
+
+| Abuso                                                                     | Defesa                                                                                                                                                  | Resíduo                                                                                          |
+| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
+| Outro diretor abre `/duke` para ver a conexão, o número ou as conversas   | Toda página confere que o usuário da sessão é o dono da conexão da organização; quem não é recebe uma tela sem dado nenhum do Duke                      | Quem tem acesso ao banco lê                                                                      |
+| Outro diretor chama uma ação da tela direto (pausar, parear, desconectar) | Cada ação roda no servidor e refaz a mesma conferência antes de tudo; o Next só aceita a ação vinda do próprio endereço do Tetteo                       | —                                                                                                |
+| Quem não tem `duke.usar` descobre se o Duke existe                        | Sem a permissão o ícone não aparece e o endereço responde como página inexistente, com ou sem Duke                                                      | —                                                                                                |
+| Diretor de outra organização enxerga este Duke                            | A conexão é buscada pela organização da sessão, nunca por um identificador vindo do navegador                                                           | —                                                                                                |
+| Token, segredo do webhook ou telefone inteiro chega ao navegador          | A leitura da conexão não seleciona os campos cifrados; a tela nunca lê o segredo do webhook; o telefone sai só com os últimos dígitos                   | Disciplina em código novo                                                                        |
+| Alguém com a sessão do dono aberta pareia o próprio aparelho              | O código exige um clique, vale 10 minutos e uma vez; pausar e revogar estão na mesma tela                                                               | Quem tem a sessão do dono tem o Duke: lê o histórico, pareia e desconecta. A defesa é a do login |
+| O código de pareamento vaza por endereço, histórico do navegador ou log   | Volta só na resposta da ação, aparece uma vez e não entra em endereço; o log registra que foi gerado, nunca o código                                    | Quem vê a tela do dono naquela janela pode usar o código                                         |
+| Um campo do navegador escolhe unidade, modelo ou instância alheios        | Unidade conferida contra as que o dono enxerga; modelo conferido contra a lista da conta naquela hora; instância só de conta particular do dono         | —                                                                                                |
+| O histórico mostra dado pessoal de cliente ou de funcionário              | A tela recebe o que o dono escreveu, a transcrição, a marca da foto, a resposta e o nome e os argumentos de cada consulta; o resultado bruto não é lido | O que o dono escreveu ou ditou aparece como ele escreveu                                         |
+| Texto de uma conversa executa código no navegador do dono                 | Todo texto é escapado pelo React; a tela não monta HTML com conteúdo de conversa                                                                        | —                                                                                                |
+| Desconectar deixa a sessão viva na OpenAI                                 | Revogação no endereço publicado pela OpenAI; sem a confirmação, os tokens são apagados do mesmo jeito e a tela aponta as configurações do ChatGPT       | A OpenAI não oferece revogação por máquina para sessão transferida                               |
+| Desconectar e uma renovação correm juntas, e um token novo sobrevive      | As duas usam a mesma trava do banco, por conexão                                                                                                        | —                                                                                                |
+| Uma credencial nova chega durante a desconexão e é apagada junto          | O apagar só vale para a credencial que foi lida e revogada; se ela mudou, nada é apagado e a tela pede para conferir                                    | —                                                                                                |
+| Quem é dono de dois Dukes vê, numa organização, o número da outra         | O canal da tela é buscado pela organização da conexão, e não só pela pessoa                                                                             | O comando `canal` ainda busca só pela pessoa                                                     |
+| Desconectar por engano                                                    | Pergunta de confirmação; o dono e o modelo ficam, e entrar de novo reativa a mesma conexão                                                              | É preciso refazer o login no computador                                                          |
+| A tela vira um caminho novo até o motor do plano                          | Nenhuma ação da tela faz inferência: listar os modelos e revogar a sessão não gastam o plano                                                            | —                                                                                                |
+| Abrir o painel muitas vezes gasta chamadas à OpenAI                       | A lista de modelos só é pedida quando o dono clica em trocar                                                                                            | Cada abertura do painel faz duas consultas ao Evolution, de até 4 segundos                       |
+| O Evolution fora do ar derruba o painel                                   | A consulta do número tem limite de tempo e falha sozinha: o bloco avisa e o resto abre                                                                  | —                                                                                                |
+| O limite do plano acaba e o sistema procura outro caminho                 | Não existe outro caminho: a tela mostra "Limite de uso atingido" e o Duke para                                                                          | A faixa depende de a última fala gravada ter sido a do limite; o Duke não sabe quando ele volta  |
+
 ## O terceiro caminho até o motor

 O desenho previa dois caminhos até o motor do plano: a mensagem do aparelho
@@ -162,9 +191,13 @@ WhatsApp, e nada da prova é gravado.

 ## O que ainda não existe

-- Não há tela nem botão de desconectar: a revogação é feita nas configurações
-  do ChatGPT. O número, o pareamento, a pausa e a unidade são cuidados pelo
-  comando `canal`.
+- O login não é feito pela tela: continua no computador do dono, e a
+  credencial chega ao servidor por SSH.
+- A tela não apaga conversas nem mostra o resultado bruto das consultas.
+- Não há segundo fator próprio do Duke: quem tem a sessão do dono no Tetteo
+  abre o painel.
+- O painel não avisa antes de o limite do plano acabar. Ele mostra que acabou
+  depois que o Duke recebeu a recusa da OpenAI.
 - O Duke não responde em áudio e não lê vídeo, documento, PDF, figurinha nem
   foto de visualização única.
 - O Duke não apaga nem borra nada de uma foto antes de enviá-la à OpenAI.
```

- [x] **Step 3: O desenho**

Registra como a tela ficou onde o desenho deixava em aberto: duas páginas, login no computador, o limite lido da última fala e a desconexão que apaga mesmo sem a confirmação.

Modify `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`. Aplique com `git apply`:

```diff
diff --git a/docs/superpowers/specs/2026-12-30-duke-fase-1-design.md b/docs/superpowers/specs/2026-12-30-duke-fase-1-design.md
index 1e75e3c..fecbb5d 100644
--- a/docs/superpowers/specs/2026-12-30-duke-fase-1-design.md
+++ b/docs/superpowers/specs/2026-12-30-duke-fase-1-design.md
@@ -249,6 +249,11 @@ gravar, o token novo se perde e é preciso entrar de novo.
 apaga os tokens e mantém o mapeamento. Se a revogação não for confirmada, a
 tela diz isso e aponta para as configurações do ChatGPT.

+Os tokens são apagados mesmo sem a confirmação: quem pediu para desconectar
+quer o Tetteo sem a credencial. Desconectar usa a mesma trava da renovação.
+O endereço confirmado em 31/12/2026, lido da descoberta, fica em
+`auth.openai.com`; o código não o escreve, lê da descoberta a cada vez.
+
 ---

 ## 6. O motor ChatGPT
@@ -294,8 +299,9 @@ clientes (Severina › Atendimentos). Para virar o número do Duke:
 2. O Pablo informa o nome da instância na tela do Duke. O servidor usa a
    credencial administrativa do Evolution que já está no ambiente para apontar
    o webhook da instância para `POST /api/duke/whatsapp/<canal>`, com um
-   segredo próprio. Nenhuma chave é digitada. (Até a tela existir, no marco 5,
-   isso é feito pelo comando `canal`, do computador dele — plano do marco 3.)
+   segredo próprio. Nenhuma chave é digitada. Pela tela, o número só pode vir
+   de uma conta particular dele em Atendimentos. (O comando `canal`, do
+   computador dele, faz o mesmo — plano do marco 3.)

 Existe um Duke por organização, com um dono e um número.

@@ -304,8 +310,8 @@ Existe um Duke por organização, com um dono e um número.
 O Duke só existe para um aparelho: o do Pablo.

 - A tela mostra um código de 6 dígitos, válido por 10 minutos e de uso único.
-  Cinco tentativas erradas invalidam o código. (Até a tela existir, quem
-  mostra o código é o comando `canal --parear`.)
+  Cinco tentativas erradas invalidam o código. O código aparece uma vez e
+  não entra em endereço. (O comando `canal --parear` também o mostra.)
 - O Pablo envia esse código do WhatsApp dele para o JB.
 - O servidor liga ao Duke o telefone que o WhatsApp atestou para aquela
   mensagem e o identificador do contato. O texto da mensagem nunca prova
@@ -510,6 +516,18 @@ os tokens do `DESIGN.md`. Não há conversa pela tela.
 confere que o usuário da sessão é o dono do Duke. Outro diretor, mesmo com
 todas as permissões, não abre a tela.

+Como ficou no marco 5:
+
+- São duas páginas: o painel (`/duke`) e o histórico (`/duke/historico`).
+- O login não é feito pela tela. O "passo a passo" são os comandos do
+  computador do dono; nenhum token passa pelo navegador.
+- A lista de modelos é pedida à OpenAI só quando o dono vai trocar.
+- Outro diretor vê o ícone, porque tem a permissão, e encontra uma tela que
+  diz que o Duke é pessoal, sem dado nenhum. Quem não tem a permissão recebe
+  página inexistente.
+- O histórico não mostra o resultado bruto das consultas: só o nome, o que foi
+  pedido, se deu certo e a duração.
+
 As diretrizes de interface da OpenAI entram assim:

 - o passo de conectar usa o rótulo **Continuar com ChatGPT**;
@@ -518,7 +536,9 @@ As diretrizes de interface da OpenAI entram assim:
 - o bloco de conexão mostra **Usando o plano do ChatGPT** e o link
   **Gerenciar uso** para `https://chatgpt.com/settings/usage`;
 - ao bater o limite, a tela mostra **Limite de uso atingido**, com
-  **Gerenciar uso** como ação principal.
+  **Gerenciar uso** como ação principal. Vale a última coisa que o Duke disse
+  ao dono: se foi o aviso do limite, a faixa aparece, e some na primeira
+  resposta de verdade. A OpenAI não informa quando o limite volta.

 ---

```

- [x] **Step 4: Formatação e varredura**

```bash
npx prettier --check docs/duke.md docs/duke-threat-model.md docs/superpowers/specs/2026-12-30-duke-fase-1-design.md
git diff origin/main -- docs | grep -n -i -E "sk-[a-z0-9]|eyJ[A-Za-z0-9_-]{10}|@gmail|[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}" || echo "nada encontrado"
```

Esperado: formatação em dia e "nada encontrado".

- [x] **Step 5: Commit**

```bash
git add docs/duke.md docs/duke-threat-model.md docs/superpowers/specs/2026-12-30-duke-fase-1-design.md docs/superpowers/plans/2026-12-31-duke-marco-5-tela.md
git commit -m "docs(duke): a tela, o modelo de ameaças dos cinco marcos e o plano do marco 5"
```

---

### Task 6: Verificação, publicação e a prova final

Não há arquivo novo de código nesta tarefa. Ela mexe em produção e fecha a fase 1; parte dela depende do dono.

- [x] **Step 1: Verificação completa**

```bash
npm run check
```

Esperado: código 0, com os avisos antigos do ESLint e nenhum novo.

Feito em 31/12/2026: código 0, 1.300 testes de unidade, 0 falhas, e os cinco avisos antigos do ESLint.

- [x] **Step 2: Build**

```bash
npm run build
```

Esperado: código 0, com `/duke` e `/duke/historico` na lista de rotas.

Feito em 31/12/2026: código 0, com os três avisos antigos do Turbopack; `/duke` e `/duke/historico` estão na lista de rotas.

- [x] **Step 3: Testes com banco, na VPS**

No ambiente de teste descartável do servidor: mandar o código do ramo com `git archive`, criar dois bancos `_test` a partir do banco-modelo já migrado, rodar as duas metades de `src/**/*.integracao.ts` em paralelo e remover tudo no fim, deixando o banco de teste desligado como estava. Nunca no banco de produção.

Esperado: 0 falhas, com os testes novos das tarefas 1 e 2 entre os que rodaram.

Feito em 31/12/2026: 690 testes, 0 falhas, com os 26 novos entre eles. O que foi criado na VPS para a rodada foi removido no fim.

- [x] **Step 4: Revisão independente**

Uma leitura do diff contra a `main` por alguém que não escreveu o código, procurando: página ou ação que não passe por `acessoAoDuke`; token, segredo ou telefone inteiro chegando ao navegador ou ao log; e regra dos comandos que a tela afrouxe.

Feito em 31/12/2026: nenhuma das regras de segurança foi quebrada; seis ajustes apontados, cinco aplicados (ver "Estado deste plano").

- [x] **Step 5: Varredura antes de publicar**

```bash
git diff origin/main | grep -n -i -E "sk-[a-z0-9]{20}|eyJ[A-Za-z0-9_-]{20}|BEGIN [A-Z ]*PRIVATE KEY|@gmail\.com|[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}" || echo "nada encontrado"
git status --short
```

Esperado: "nada encontrado" e nenhum arquivo fora do plano.

Feito em 31/12/2026: "nada encontrado" no diff. Além dele, o histórico inteiro da `main` e deste ramo foi varrido atrás de token, chave de API e chave privada: nada.

- [x] **Step 6: O "sim" do dono**

Mostrar a ele o que muda (o ícone do Duke aparece no menu; só ele abre) e pedir a publicação. Sem o "sim", o ramo não é enviado.

- [x] **Step 7: Publicar**

Conferir que a `main` não andou (`git fetch origin main`; se andou, integrar sem descartar nada e repetir os passos 1 a 3), enviar o ramo, abrir o pull request e integrar. O Dokploy publica sozinho. A publicação terminou quando o contêiner da aplicação aparece com data de criação posterior à integração.

Como foi: a `main` tinha andado nove commits (a página de links dentro do Tetteo, com duas migrações que só criam tabelas `links_*`). O ramo foi posto em cima dela sem conflito (o único arquivo em comum era `src/registro-de-apps.ts`), `npm run check` passou com 1.449 testes e `npm run build` listou `/duke` e `/duke/historico`. Integrado pelo pull request 45.

A publicação não começou sozinha: o aviso do GitHub ao Dokploy ainda apontava para a porta direta do painel, fechada pelo firewall do servidor naquela noite. O dono apontou o aviso para o domínio do painel; a publicação seguinte da `main` subiu o contêiner com a tela.

- [x] **Step 8: Conferir a tela em produção**

Com a sessão do dono no Tetteo, só olhando e com um único clique sem efeito:

1. O ícone do Duke aparece no menu e `/duke` abre o painel.
2. O bloco da conexão mostra "Conectada", a conta, o modelo e a validade, e o aviso "Você está usando o seu plano do ChatGPT".
3. **Trocar** lista os modelos da conta; salvar o MESMO modelo responde "Modelo salvo." e nada muda. É o clique que prova que formulário, ação de servidor e retorno estão ligados.
4. O bloco do número mostra o número conectado, as mensagens chegando ao Duke e o aparelho só pelos últimos dígitos.
5. `/duke/historico` mostra as conversas dos marcos 3 e 4, com as consultas, o modelo e os tokens.
6. No HTML recebido não há token, segredo nem telefone inteiro.
7. Os registros do contêiner mostram só as linhas `[duke]` previstas.

Ficam para o dono, porque mexem no que está funcionando ou são a confirmação dele: **Entendi**, **Pausar o Duke** e **Retomar o Duke**, **Gerar código**, **Revogar o aparelho**, **Ligar ao Duke** e **Desconectar**.

Como foi: o dono entrou no Tetteo e os sete pontos conferiram. Salvar o mesmo modelo não escreve linha no registro, porque nada mudou. Um ajuste saiu dessa conferência: o painel mostrava a hora da última mensagem de cada conversa e o histórico a do começo; o painel passou a mostrar a do começo.

- [ ] **Step 9: A prova final (§17 do desenho)**

1. Uma pergunta real por texto pelo WhatsApp; a resposta e o modelo aparecem no histórico da tela.
2. Uma pergunta por áudio e uma foto lida, pelo WhatsApp.
3. Uma renovação forçada, seguida de nova pergunta.
4. Uma mensagem de outro número, que fica sem resposta e sem registro de conteúdo.
5. Uma varredura confirmando que nenhum token está no código, no histórico do Git ou nos registros do contêiner.
6. Um resumo de até 5 linhas ao dono: como ver o consumo, como limitar o uso deste aplicativo no ChatGPT e como desconectar.

Os itens 1, 2 e 4 dependem do aparelho do dono. O que já foi provado nos marcos 3 e 4 (texto, áudio e outro número) vale; falta a foto pelo WhatsApp e ver a conversa no histórico. Os itens 3, 5 e 6 não dependem dele.

Como foi: os itens 1, 3, 4, 5 e 6 fecharam (a pergunta por texto e a por áudio aparecem no histórico da tela, com a resposta e o modelo). Do item 2 falta a foto pelo WhatsApp, que depende do aparelho do dono; por isso este passo continua aberto.

- [x] **Step 10: Registrar o que a prova mostrou**

Acrescentar a `docs/duke.md` a seção "O que a prova final mostrou", marcar os passos deste plano e publicar por um pull request só de documentação.

- [x] **Step 11: Diário, Notion e resumo ao dono**

Uma linha no diário compartilhado; o cartão DUKE-05 com o histórico do avanço e, se a prova fechou, Concluído; e o resumo de até 5 linhas do item 6.
