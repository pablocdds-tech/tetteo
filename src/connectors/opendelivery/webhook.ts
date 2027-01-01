import {
  LIMITE_EVENTO_OD,
  PRAZO_GRAVACAO_OD_MS,
  PRAZO_LEITURA_OD_MS,
} from "./config";
import type { ResultadoMerchantOd } from "./merchant";
import { esquemaEventoOd, type EventoOd } from "./schemas";
import { assinaturaConfereOd, hashOd, igualOd } from "./seguranca";

/**
 * AS DUAS ROTAS QUE O APLICATIVO CHAMA, SEM BANCO.
 *
 * Quem lê e grava chega por parâmetro: assim a conferência de assinatura e de
 * chave é testada sem banco. `recebimento.ts` liga estas funções ao Prisma.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const responder = (status: number, mensagem: string) =>
  Response.json(
    { mensagem },
    { status, headers: { "Cache-Control": "no-store" } },
  );
const prazo = <T>(promessa: Promise<T>, ms: number) => {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promessa,
    new Promise<never>((_, recusar) => {
      relogio = setTimeout(() => recusar(new Error("prazo")), ms);
    }),
  ]).finally(() => clearTimeout(relogio));
};

/** O que a rota de eventos precisa saber da conexão para conferir o aviso. */
export type ConexaoDoAvisoOd = {
  merchantId: string;
  clientSecret: string;
  appId: string | null;
};
export type PortasDoAvisoOd = {
  /** Conexão ativa de unidade ativa, ou nulo. */
  carregar(conexaoId: string): Promise<ConexaoDoAvisoOd | null>;
  /** Grava o evento; repetido não é erro. */
  gravar(conexaoId: string, evento: EventoOd): Promise<void>;
};

/** `POST /v1/newEvent`: confere, grava e só então responde 204. */
export async function receberEventoOdCom(
  request: Request,
  conexaoId: string,
  portas: PortasDoAvisoOd,
): Promise<Response> {
  const negar = () => responder(401, "Aviso não autorizado.");
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return responder(415, "Envie JSON.");
  if (Number(request.headers.get("content-length")) > LIMITE_EVENTO_OD)
    return responder(413, "O aviso excede o limite permitido.");
  const leitor = request.body?.getReader();
  if (!leitor) return responder(400, "Aviso inválido.");
  let corpo: Buffer;
  try {
    corpo = await prazo(
      (async () => {
        const partes: Uint8Array[] = [];
        let tamanho = 0;
        for (;;) {
          const parte = await leitor.read();
          if (parte.done) break;
          tamanho += parte.value.byteLength;
          if (tamanho > LIMITE_EVENTO_OD) throw new Error("tamanho");
          partes.push(parte.value);
        }
        return Buffer.concat(partes);
      })(),
      PRAZO_LEITURA_OD_MS,
    );
  } catch (erro) {
    void leitor.cancel().catch(() => undefined);
    return erro instanceof Error && erro.message === "tamanho"
      ? responder(413, "O aviso excede o limite permitido.")
      : responder(400, "Aviso inválido ou fora do prazo de leitura.");
  }

  let conexao: ConexaoDoAvisoOd | null;
  try {
    conexao = UUID.test(conexaoId)
      ? await prazo(portas.carregar(conexaoId), PRAZO_GRAVACAO_OD_MS)
      : null;
  } catch {
    return responder(
      503,
      "Não foi possível conferir o aviso. Tente novamente.",
    );
  }
  // A conta é feita mesmo sem conexão, para a resposta não denunciar qual existe.
  const assinatura = assinaturaConfereOd(
    corpo,
    conexao?.clientSecret || "conexao-inexistente",
    request.headers.get("x-app-signature"),
  );
  const loja = igualOd(
    request.headers.get("x-app-merchantid") ?? "",
    conexao?.merchantId ?? "loja-inexistente",
  );
  const aplicativo =
    !conexao?.appId ||
    igualOd(
      (request.headers.get("x-app-id") ?? "").toLowerCase(),
      conexao.appId.toLowerCase(),
    );
  if (!conexao || !conexao.clientSecret || !assinatura || !loja || !aplicativo)
    return negar();

  let evento: EventoOd;
  try {
    evento = esquemaEventoOd.parse(JSON.parse(corpo.toString("utf8")));
  } catch {
    return responder(400, "Aviso fora do padrão.");
  }
  try {
    await prazo(portas.gravar(conexaoId, evento), PRAZO_GRAVACAO_OD_MS);
  } catch {
    return responder(503, "Não foi possível gravar o aviso. Tente novamente.");
  }
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}

export type EscopoDaConexaoOd = {
  organizacaoId: string;
  unidadeId: string;
  conexaoId: string;
};
/** Devolve o cardápio pronto ou a lista do que falta. Vem da camada de cima. */
export type MontarMerchantOd = (
  escopo: EscopoDaConexaoOd,
) => Promise<ResultadoMerchantOd>;

/** `GET /v1/merchant`: chave de leitura no cabeçalho `X-API-KEY`. */
export async function responderMerchantOdCom(
  request: Request,
  conexaoId: string,
  carregar: (
    conexaoId: string,
  ) => Promise<(EscopoDaConexaoOd & { apiKeyHash: string }) | null>,
  montar: MontarMerchantOd,
): Promise<Response> {
  const indisponivel = () =>
    new Response("Cardápio indisponível no momento.", {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
        "Retry-After": "300",
      },
    });
  let conexao: Awaited<ReturnType<typeof carregar>>;
  try {
    conexao = UUID.test(conexaoId) ? await carregar(conexaoId) : null;
  } catch {
    return indisponivel();
  }
  if (!conexao || !conexao.apiKeyHash)
    return responder(404, "Loja não encontrada.");
  const chave = request.headers.get("x-api-key") ?? "";
  if (
    chave.length < 32 ||
    chave.length > 512 ||
    !igualOd(hashOd(chave), conexao.apiKeyHash)
  )
    return responder(401, "Chave de leitura inválida.");
  try {
    const resultado = await montar({
      organizacaoId: conexao.organizacaoId,
      unidadeId: conexao.unidadeId,
      conexaoId: conexao.conexaoId,
    });
    // O que falta aparece na tela de configuração, não para o aplicativo.
    if (!resultado.ok) return indisponivel();
    return Response.json(resultado.merchant, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return indisponivel();
  }
}
