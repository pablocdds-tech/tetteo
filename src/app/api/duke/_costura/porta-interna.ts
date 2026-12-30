import {
  ARQUIVO_DO_SEGREDO,
  segredoConfere,
} from "@/server/ia/chatgpt-plano/segredo-de-importacao";

/**
 * A PORTA DAS ROTAS INTERNAS DO DUKE.
 *
 * Estas rotas ficam fora do login (`proxy.ts`): quem chama é um `docker exec`
 * dentro do contêiner, a mando do dono, pelo computador dele. O que as protege
 * é o segredo gerado a cada subida, que só existe num arquivo DENTRO do
 * contêiner (`segredo-de-importacao.ts`). Quem está na internet não o conhece.
 *
 * As travas, na ordem:
 *
 *   401  sem o segredo desta subida
 *   413  corpo maior que o limite da rota
 *   400  não é JSON
 */

export const responder = (status: number, corpo: Record<string, unknown>) =>
  Response.json(corpo, { status });

export type PortaInterna =
  { ok: true; corpo: unknown } | { ok: false; resposta: Response };

export async function abrirPortaInterna(
  request: Request,
  o: { limite: number; arquivoDoSegredo?: string },
): Promise<PortaInterna> {
  const confere = await segredoConfere(
    request.headers.get("x-duke-importacao"),
    o.arquivoDoSegredo ?? ARQUIVO_DO_SEGREDO,
  );
  if (!confere) {
    return {
      ok: false,
      resposta: responder(401, { ok: false, erro: "não autorizado" }),
    };
  }

  const texto = await request.text();
  if (Buffer.byteLength(texto, "utf8") > o.limite) {
    return {
      ok: false,
      resposta: responder(413, { ok: false, erro: "grande demais" }),
    };
  }

  try {
    return { ok: true, corpo: JSON.parse(texto) };
  } catch {
    return {
      ok: false,
      resposta: responder(400, { ok: false, erro: "formato inválido" }),
    };
  }
}
