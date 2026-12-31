import { podeCancelar, visaoPublica } from "@/domain/reservas";
import {
  agoraDoPedido,
  dentroDoLimite,
  quemPediu,
} from "@/services/armazenamento";
import { carregarConfiguracao } from "@/services/configuracao";
import { consultarReserva } from "@/services/reservas";

export async function POST(req: Request) {
  const c = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!c || typeof c !== "object")
    return Response.json({ mensagem: "Pedido inválido." }, { status: 400 });
  // Freio contra adivinhação de código.
  if (!dentroDoLimite(`con:${quemPediu(req)}`, 10, 10 * 60_000))
    return Response.json(
      { mensagem: "Muitas tentativas. Tente de novo daqui a pouco." },
      { status: 429 },
    );
  const r = await consultarReserva(c.codigo, c.finalTelefone);
  if (!r)
    return Response.json(
      {
        mensagem:
          "Não encontramos essa reserva. Confira o código e os 4 últimos números do WhatsApp.",
      },
      { status: 404 },
    );
  const cfg = await carregarConfiguracao();
  const loja = cfg.lojas.find((l) => l.id === r.lojaId);
  return Response.json({
    reserva: visaoPublica(r),
    podeCancelar: !!loja && podeCancelar(r, loja, agoraDoPedido(c.agora)),
  });
}
