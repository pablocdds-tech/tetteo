import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import { ErroOd, validarUrlOd } from "./config";
import { cnpjOd, esquemaDadosLojaOd, type DadosLojaOd } from "./loja";
import {
  cifrarOd,
  contextoOd,
  escopoOd,
  hashOd,
  novaApiKey,
  type EscopoOd,
} from "./seguranca";

/**
 * O QUE A TELA DE CONFIGURAÇÃO FAZ.
 *
 * Segredo entra, nunca sai: client secret e token ficam cifrados, a chave de
 * leitura do cardápio fica só como SHA-256 e é mostrada uma única vez.
 */

const escopoDe = (escopo: EscopoOd) => ({
  organizacaoId: escopo.organizacaoId,
  unidadeId: escopo.unidadeId,
});
async function unidadeDe(escopo: EscopoOd) {
  const unidade = await db.unidade.findFirst({
    where: {
      id: escopo.unidadeId,
      organizacaoId: escopo.organizacaoId,
      ativa: true,
      excluidoEm: null,
      organizacao: { ativa: true, excluidoEm: null },
    },
    select: { documento: true },
  });
  if (!unidade) throw new ErroOd("unidade", "Unidade indisponível.");
  return unidade;
}
/** Auditoria só com o que mudou de estado; nunca segredo nem endereço. */
async function auditar(
  tx: Prisma.TransactionClient,
  escopo: EscopoOd,
  entidade: "OpenDeliveryLoja" | "OpenDeliveryConexao",
  entidadeId: string,
  acao: "CRIOU" | "ALTEROU" | "EXCLUIU",
  estado: string,
) {
  await tx.auditoria.create({
    data: {
      ...escopo,
      entidade,
      entidadeId,
      acao,
      valoresDepois: { estado },
    },
  });
}
const nomeRepetido = (erro: unknown) =>
  erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002"
    ? new ErroOd("nome", "Já existe uma conexão com esse nome nesta unidade.")
    : erro;
function ler<T>(esquema: z.ZodType<T>, entrada: unknown): T {
  const lido = esquema.safeParse(entrada);
  if (!lido.success)
    throw new ErroOd(
      "dados",
      lido.error.issues[0]?.message && lido.error.issues[0].path.length
        ? `Revise o campo ${lido.error.issues[0].path.join(".")}.`
        : "Revise os dados informados.",
    );
  return lido.data;
}

export async function lerLojaOd(ctx: ContextoSessao): Promise<{
  merchantId: string | null;
  dados: DadosLojaOd | null;
  documento: string | null;
}> {
  const escopo = escopoOd(ctx);
  const [unidade, loja] = await Promise.all([
    unidadeDe(escopo),
    db.openDeliveryLoja.findUnique({
      where: { organizacaoId_unidadeId: escopoDe(escopo) },
      select: { merchantId: true, dados: true },
    }),
  ]);
  const dados = esquemaDadosLojaOd.safeParse(loja?.dados);
  return {
    merchantId: loja?.merchantId ?? null,
    dados: dados.success ? dados.data : null,
    documento: unidade.documento,
  };
}

export async function salvarLojaOd(
  ctx: ContextoSessao,
  entrada: unknown,
): Promise<{ merchantId: string }> {
  const escopo = escopoOd(ctx);
  const dados = ler(esquemaDadosLojaOd, entrada);
  const cnpj = cnpjOd((await unidadeDe(escopo)).documento);
  if (!cnpj)
    throw new ErroOd(
      "documento",
      "Cadastre o CNPJ da unidade, com 14 números, antes de configurar os aplicativos.",
    );
  return db.$transaction(async (tx) => {
    const onde = { organizacaoId_unidadeId: escopoDe(escopo) };
    const atual = await tx.openDeliveryLoja.findUnique({ where: onde });
    // A identidade da loja nos aplicativos nasce uma vez e nunca mais muda.
    const loja = atual
      ? await tx.openDeliveryLoja.update({ where: onde, data: { dados } })
      : await tx.openDeliveryLoja.create({
          data: {
            ...escopoDe(escopo),
            merchantId: `${cnpj}-${randomUUID()}`,
            dados,
          },
        });
    await auditar(
      tx,
      escopo,
      "OpenDeliveryLoja",
      loja.id,
      atual ? "ALTEROU" : "CRIOU",
      "DADOS_DA_LOJA_SALVOS",
    );
    return { merchantId: loja.merchantId };
  });
}

export type ConexaoOdDaTela = {
  id: string;
  nome: string;
  appId: string | null;
  baseUrl: string;
  authBaseUrl: string | null;
  clientId: string;
  ativa: boolean;
  usarPolling: boolean;
  ultimoEventoEm: string | null;
  ultimoErro: string | null;
  criadoEm: string;
  eventosPendentes: number;
  eventosComFalha: number;
  acoesComFalha: number;
};

export async function listarConexoesOd(
  ctx: ContextoSessao,
): Promise<ConexaoOdDaTela[]> {
  const escopo = escopoOd(ctx);
  await unidadeDe(escopo);
  const conexoes = await db.openDeliveryConexao.findMany({
    // Conexão removida que ficou só como histórico não aparece.
    where: { ...escopoDe(escopo), NOT: { ativa: false, apiKeyHash: "" } },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: {
      id: true,
      nome: true,
      appId: true,
      baseUrl: true,
      authBaseUrl: true,
      clientId: true,
      ativa: true,
      usarPolling: true,
      ultimoEventoEm: true,
      ultimoErro: true,
      criadoEm: true,
    },
  });
  return Promise.all(
    conexoes.map(async (conexao) => {
      const daConexao = { ...escopoDe(escopo), conexaoId: conexao.id };
      const [eventosPendentes, eventosComFalha, acoesComFalha] =
        await Promise.all([
          db.openDeliveryEvento.count({
            where: { ...daConexao, estado: "PENDENTE" },
          }),
          db.openDeliveryEvento.count({
            where: { ...daConexao, estado: "FALHOU" },
          }),
          db.openDeliveryAcao.count({
            where: {
              ...escopoDe(escopo),
              estado: "FALHOU",
              pedido: { conexaoId: conexao.id },
            },
          }),
        ]);
      return {
        ...conexao,
        ultimoEventoEm: conexao.ultimoEventoEm?.toISOString() ?? null,
        criadoEm: conexao.criadoEm.toISOString(),
        eventosPendentes,
        eventosComFalha,
        acoesComFalha,
      };
    }),
  );
}

const nome = z.string().trim().min(1).max(80);
const appId = z.string().trim().max(100).nullish();
const endereco = z.string().trim().min(1).max(500);
const clientId = z.string().trim().min(1).max(200);
const clientSecret = z
  .string()
  .min(1)
  .max(2000)
  .refine((v) => !/[\r\n]/.test(v));
const esquemaNovaConexao = z.strictObject({
  nome,
  appId,
  baseUrl: endereco,
  authBaseUrl: endereco.nullish(),
  clientId,
  clientSecret,
  usarPolling: z.boolean().default(false),
});
const esquemaAlteracao = z.strictObject({
  id: z.uuid(),
  nome: nome.optional(),
  appId,
  baseUrl: endereco.optional(),
  authBaseUrl: endereco.nullish(),
  clientId: clientId.optional(),
  /** Só quando for para trocar; em branco mantém o atual. */
  clientSecret: clientSecret.optional(),
  usarPolling: z.boolean().optional(),
  ativa: z.boolean().optional(),
});
export type NovaConexaoOd = z.input<typeof esquemaNovaConexao>;
export type AlteracaoConexaoOd = z.input<typeof esquemaAlteracao>;

/** Cria a conexão e devolve a chave de leitura do cardápio — uma única vez. */
export async function criarConexaoOd(
  ctx: ContextoSessao,
  entrada: unknown,
): Promise<{ id: string; apiKey: string }> {
  const escopo = escopoOd(ctx);
  await unidadeDe(escopo);
  const dados = ler(esquemaNovaConexao, entrada);
  const baseUrl = validarUrlOd(dados.baseUrl);
  const authBaseUrl = dados.authBaseUrl
    ? validarUrlOd(dados.authBaseUrl)
    : null;
  const id = randomUUID();
  const apiKey = novaApiKey();
  try {
    await db.$transaction(async (tx) => {
      await tx.openDeliveryConexao.create({
        data: {
          id,
          ...escopoDe(escopo),
          nome: dados.nome,
          appId: dados.appId || null,
          baseUrl,
          authBaseUrl,
          clientId: dados.clientId,
          clientSecretCifrado: cifrarOd(
            dados.clientSecret,
            contextoOd(escopo, id, "segredo"),
          ),
          apiKeyHash: hashOd(apiKey),
          usarPolling: dados.usarPolling,
        },
      });
      await auditar(
        tx,
        escopo,
        "OpenDeliveryConexao",
        id,
        "CRIOU",
        "CONEXAO_CRIADA",
      );
    });
  } catch (erro) {
    throw nomeRepetido(erro);
  }
  return { id, apiKey };
}

export async function atualizarConexaoOd(
  ctx: ContextoSessao,
  entrada: unknown,
): Promise<void> {
  const escopo = escopoOd(ctx);
  await unidadeDe(escopo);
  const dados = ler(esquemaAlteracao, entrada);
  const onde = { id: dados.id, ...escopoDe(escopo) };
  try {
    await db.$transaction(async (tx) => {
      const atual = await tx.openDeliveryConexao.findFirst({ where: onde });
      if (!atual || (!atual.ativa && !atual.apiKeyHash))
        throw new ErroOd("conexao", "Conexão não encontrada nesta unidade.");
      const baseUrl =
        dados.baseUrl === undefined
          ? atual.baseUrl
          : validarUrlOd(dados.baseUrl);
      const authBaseUrl =
        dados.authBaseUrl === undefined
          ? atual.authBaseUrl
          : dados.authBaseUrl
            ? validarUrlOd(dados.authBaseUrl)
            : null;
      // Endereço novo com o segredo antigo mandaria a credencial para outro
      // servidor: trocar o destino exige informar o segredo de novo.
      if (
        (baseUrl !== atual.baseUrl || authBaseUrl !== atual.authBaseUrl) &&
        !dados.clientSecret
      )
        throw new ErroOd(
          "segredo",
          "Para trocar o endereço do aplicativo, informe o client secret de novo.",
        );
      if (dados.ativa && !atual.clientSecretCifrado && !dados.clientSecret)
        throw new ErroOd(
          "segredo",
          "Informe o client secret para reativar a conexão.",
        );
      await tx.openDeliveryConexao.updateMany({
        where: onde,
        data: {
          ...(dados.nome === undefined ? {} : { nome: dados.nome }),
          ...(dados.appId === undefined ? {} : { appId: dados.appId || null }),
          baseUrl,
          authBaseUrl,
          ...(dados.clientId === undefined ? {} : { clientId: dados.clientId }),
          ...(dados.clientSecret
            ? {
                clientSecretCifrado: cifrarOd(
                  dados.clientSecret,
                  contextoOd(escopo, atual.id, "segredo"),
                ),
              }
            : {}),
          ...(dados.usarPolling === undefined
            ? {}
            : { usarPolling: dados.usarPolling }),
          ...(dados.ativa === undefined ? {} : { ativa: dados.ativa }),
          // Qualquer mudança derruba o token guardado e a passagem em curso.
          revisao: { increment: 1 },
          tokenCifrado: null,
          tokenExpiraEm: null,
          concessaoDono: null,
          concessaoAte: null,
          ultimoErro: null,
        },
      });
      await auditar(
        tx,
        escopo,
        "OpenDeliveryConexao",
        atual.id,
        "ALTEROU",
        dados.ativa === false
          ? "CONEXAO_PAUSADA"
          : dados.clientSecret
            ? "CONEXAO_ALTERADA_COM_SEGREDO_NOVO"
            : "CONEXAO_ALTERADA",
      );
    });
  } catch (erro) {
    throw nomeRepetido(erro);
  }
}

/** Troca a chave de leitura do cardápio. A antiga para de valer na hora. */
export async function trocarApiKeyOd(
  ctx: ContextoSessao,
  id: string,
): Promise<{ apiKey: string }> {
  const escopo = escopoOd(ctx);
  await unidadeDe(escopo);
  const apiKey = novaApiKey();
  await db.$transaction(async (tx) => {
    const mudou = await tx.openDeliveryConexao.updateMany({
      where: { id, ...escopoDe(escopo), apiKeyHash: { not: "" } },
      data: { apiKeyHash: hashOd(apiKey) },
    });
    if (mudou.count !== 1)
      throw new ErroOd("conexao", "Conexão não encontrada nesta unidade.");
    await auditar(
      tx,
      escopo,
      "OpenDeliveryConexao",
      id,
      "ALTEROU",
      "CHAVE_DE_LEITURA_TROCADA",
    );
  });
  return { apiKey };
}

/**
 * Remove a conexão. Com pedidos ou eventos, a linha fica como histórico,
 * desativada e sem nenhum segredo; sem nada, é apagada.
 */
export async function removerConexaoOd(
  ctx: ContextoSessao,
  id: string,
): Promise<{ apagada: boolean }> {
  const escopo = escopoOd(ctx);
  await unidadeDe(escopo);
  return db.$transaction(async (tx) => {
    const onde = { id, ...escopoDe(escopo) };
    const atual = await tx.openDeliveryConexao.findFirst({
      where: onde,
      select: {
        nome: true,
        ativa: true,
        apiKeyHash: true,
        _count: { select: { eventos: true, pedidos: true } },
      },
    });
    if (!atual || (!atual.ativa && !atual.apiKeyHash))
      throw new ErroOd("conexao", "Conexão não encontrada nesta unidade.");
    const apagada = !atual._count.eventos && !atual._count.pedidos;
    if (apagada) await tx.openDeliveryConexao.deleteMany({ where: onde });
    else
      await tx.openDeliveryConexao.updateMany({
        where: onde,
        data: {
          ativa: false,
          // Libera o nome para uma conexão nova com o mesmo aplicativo.
          nome: `${atual.nome.slice(0, 80)} (removida ${id.slice(0, 8)})`,
          clientSecretCifrado: "",
          apiKeyHash: "",
          tokenCifrado: null,
          tokenExpiraEm: null,
          revisao: { increment: 1 },
          concessaoDono: null,
          concessaoAte: null,
        },
      });
    await auditar(
      tx,
      escopo,
      "OpenDeliveryConexao",
      id,
      apagada ? "EXCLUIU" : "ALTEROU",
      apagada ? "CONEXAO_APAGADA" : "CONEXAO_REMOVIDA",
    );
    return { apagada };
  });
}
