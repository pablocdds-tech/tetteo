import { after } from "next/server";
import { visaoPublica } from "@/modules/links/pagina/reservas";
import { avisarMudanca } from "@/modules/links/services/avisos";
import { paginaNoAr } from "@/modules/links/services/publico";
import {
  cancelarPeloCliente,
  ReservaRecusada,
} from "@/modules/links/services/reservas";
import { enviarPeloAtendimento } from "../../../_costura/whatsapp";
import { falhou, lerEnvio, passouDoLimite, responder } from "../../../entrada";

/** POST /api/reservas/cancelar — com o código e o fim do WhatsApp. */
export async function POST(request: Request) {
  const envio = await lerEnvio(request);
  if ("status" in envio)
    return responder(envio.status, { mensagem: "Pedido inválido." });
  if (passouDoLimite("acompanhar", request.headers))
    return responder(429, {
      mensagem: "Muitas tentativas. Tente de novo daqui a pouco.",
    });
  const { codigo, finalTelefone } = envio.corpo;
  try {
    const pagina = await paginaNoAr();
    if (!pagina)
      return responder(404, { mensagem: "A página está fora do ar." });
    const reserva = await cancelarPeloCliente(pagina, codigo, finalTelefone);
    after(() =>
      avisarMudanca(
        enviarPeloAtendimento,
        pagina,
        reserva,
        "cancelada_pelo_cliente",
      ),
    );
    return responder(200, {
      reserva: visaoPublica(reserva),
      podeCancelar: false,
    });
  } catch (erro) {
    if (erro instanceof ReservaRecusada)
      return responder(erro.campo === "codigo" ? 404 : 409, {
        mensagem: erro.message,
      });
    return falhou("cancelar de reserva", erro);
  }
}
