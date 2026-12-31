import { after } from "next/server";
import { visaoPublica } from "@/modules/links/pagina/reservas";
import { avisarMudanca } from "@/modules/links/services/avisos";
import { paginaNoAr } from "@/modules/links/services/publico";
import {
  criarReserva,
  ReservaRecusada,
} from "@/modules/links/services/reservas";
import { enviarPeloAtendimento } from "../../_costura/whatsapp";
import { falhou, lerEnvio, passouDoLimite, responder } from "../../entrada";

/** POST /api/reservas — aberta, sem conta. */
export async function POST(request: Request) {
  const envio = await lerEnvio(request);
  if ("status" in envio || envio.corpo.site)
    return responder("status" in envio ? envio.status : 400, {
      mensagem: "Pedido inválido.",
    });
  if (passouDoLimite("reservar", request.headers))
    return responder(429, {
      mensagem: "Muitas tentativas. Tente de novo daqui a pouco.",
    });
  const c = envio.corpo;
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  try {
    const pagina = await paginaNoAr();
    if (!pagina)
      return responder(404, { mensagem: "A página está fora do ar." });
    const reserva = await criarReserva(pagina, {
      lojaId: texto(c.lojaId),
      data: texto(c.data),
      hora: texto(c.hora),
      pessoas: Number(c.pessoas),
      ambiente: texto(c.ambiente) || undefined,
      nome: texto(c.nome),
      telefone: texto(c.telefone),
      motivo: texto(c.motivo) || undefined,
      observacoes: texto(c.observacoes) || undefined,
      aceite: c.aceite === true,
    });
    after(() =>
      avisarMudanca(enviarPeloAtendimento, pagina, reserva, "criada"),
    );
    return responder(201, { reserva: visaoPublica(reserva) });
  } catch (erro) {
    if (erro instanceof ReservaRecusada)
      return responder(erro.campo === "hora" ? 409 : 422, {
        mensagem: erro.message,
        campo: erro.campo,
      });
    return falhou("reservas", erro);
  }
}
