import { ErroLinks } from "@/modules/links/services/escopo";
import { receberSugestao } from "@/modules/links/services/publico";
import { lerEnvio, passouDoLimite } from "../../entrada";

/** POST /api/sugestoes no endereço da página de links — aberto, sem conta. */
const responder = (status: number, mensagem?: string) =>
  Response.json(mensagem ? { mensagem } : { ok: true }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

export async function POST(request: Request) {
  const envio = await lerEnvio(request);
  if ("status" in envio) return responder(envio.status, "Pedido inválido.");
  const { nome, texto, site } = envio.corpo;
  // Campo-isca preenchido: é robô. Responde como se tivesse dado certo.
  if (site) return responder(201);
  if (passouDoLimite("sugerir", request.headers))
    return responder(
      429,
      "Recebemos várias sugestões daí. Tente de novo daqui a pouco.",
    );
  try {
    await receberSugestao({
      nome: typeof nome === "string" ? nome : "",
      texto: typeof texto === "string" ? texto : "",
    });
    return responder(201);
  } catch (erro) {
    if (erro instanceof ErroLinks) return responder(422, erro.message);
    // Sem o conteúdo: ele tem o nome de quem escreveu.
    console.error(
      "[página de links] falha ao receber sugestão:",
      erro instanceof Error ? erro.name : "erro desconhecido",
    );
    return responder(500, "Não conseguimos enviar agora. Tente de novo.");
  }
}
