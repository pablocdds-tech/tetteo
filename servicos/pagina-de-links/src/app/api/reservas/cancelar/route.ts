import { after } from "next/server";
import { visaoPublica } from "@/domain/reservas";
import {
  agoraDoPedido,
  dentroDoLimite,
  quemPediu,
} from "@/services/armazenamento";
import { avisarMudanca } from "@/services/avisos";
import { carregarConfiguracao } from "@/services/configuracao";
import { cancelarReserva, comBloqueios } from "@/services/reservas";

export async function POST(req: Request) {
  const c = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!c || typeof c !== "object")
    return Response.json({ mensagem: "Pedido inválido." }, { status: 400 });
  if (!dentroDoLimite(`con:${quemPediu(req)}`, 10, 10 * 60_000))
    return Response.json(
      { mensagem: "Muitas tentativas. Tente de novo daqui a pouco." },
      { status: 429 },
    );
  const cfg = await comBloqueios(await carregarConfiguracao());
  const r = await cancelarReserva(
    cfg,
    c.codigo,
    c.finalTelefone,
    agoraDoPedido(c.agora),
  );
  if (!r.ok)
    return Response.json({ mensagem: r.mensagem }, { status: r.status });
  const reserva = r.reserva;
  after(() => avisarMudanca(cfg, reserva, "cancelada_pelo_cliente"));
  return Response.json({
    reserva: visaoPublica(reserva),
    podeCancelar: false,
  });
}
