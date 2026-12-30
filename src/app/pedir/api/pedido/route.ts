import { z } from "zod";
import { ErroPdv } from "@/modules/pdv/schemas/erro";
import { receberPedidoOnline } from "@/modules/pdv/services/pedidos-online";
import { passouDoLimite } from "../../freio";

/**
 * POST /api/pedido no endereço do cardápio — aberto, sem conta e sem cookie.
 *
 * Toda regra mora no serviço; aqui ficam só as travas de porta: origem, tipo,
 * tamanho e frequência.
 */
const LIMITE = 32 * 1024;
const responder = (status: number, mensagem?: string) =>
  Response.json(mensagem ? { mensagem } : { ok: true }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

function mesmaOrigem(request: Request) {
  try {
    return (
      new URL(request.headers.get("origin") ?? "").host ===
      request.headers.get("host")
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (
    !mesmaOrigem(request) ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return responder(403, "Abra o cardápio de novo para enviar o pedido.");
  if (passouDoLimite("enviar", request.headers))
    return responder(
      429,
      "Muitas tentativas. Espere um minuto e tente de novo.",
    );
  if (Number(request.headers.get("content-length") ?? 0) > LIMITE)
    return responder(413, "Pedido grande demais. Divida em dois.");
  const texto = await request.text();
  if (Buffer.byteLength(texto) > LIMITE)
    return responder(413, "Pedido grande demais. Divida em dois.");
  try {
    await receberPedidoOnline(JSON.parse(texto));
    return responder(201);
  } catch (erro) {
    if (erro instanceof ErroPdv) return responder(422, erro.message);
    if (erro instanceof SyntaxError || erro instanceof z.ZodError)
      return responder(
        400,
        (erro instanceof z.ZodError &&
          erro.issues.find((i) => i.code === "custom")?.message) ||
          "Confira os dados do pedido e tente de novo.",
      );
    // Sem o conteúdo: ele tem nome, telefone e endereço do cliente.
    console.error(
      "[cardápio online] falha ao receber pedido:",
      erro instanceof Error ? erro.name : "erro desconhecido",
    );
    return responder(500, "Não conseguimos enviar agora. Tente de novo.");
  }
}
