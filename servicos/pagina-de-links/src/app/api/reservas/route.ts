import { after } from "next/server";
import { visaoPublica, type DadosDaReserva } from "@/domain/reservas";
import {
  agoraDoPedido,
  dentroDoLimite,
  quemPediu,
} from "@/services/armazenamento";
import { carregarConfiguracao } from "@/services/configuracao";
import { avisarMudanca } from "@/services/avisos";
import { criarReserva, comBloqueios } from "@/services/reservas";

export async function POST(req: Request) {
  let c: Record<string, unknown>;
  try {
    c = await req.json();
  } catch {
    return Response.json({ mensagem: "Pedido inválido." }, { status: 400 });
  }
  if (!c || typeof c !== "object" || Array.isArray(c))
    return Response.json({ mensagem: "Pedido inválido." }, { status: 400 });
  if (c.site)
    return Response.json({ mensagem: "Pedido inválido." }, { status: 400 }); // campo-isca
  if (!dentroDoLimite(`res:${quemPediu(req)}`, 5, 10 * 60_000))
    return Response.json(
      { mensagem: "Muitas tentativas. Tente de novo daqui a pouco." },
      { status: 429 },
    );
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  const dados: DadosDaReserva = {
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
  };
  const cfg = await comBloqueios(await carregarConfiguracao());
  const r = await criarReserva(cfg, dados, agoraDoPedido(c.agora));
  if (!r.ok)
    return Response.json(
      { mensagem: r.mensagem, campo: r.campo },
      { status: r.campo === "hora" ? 409 : 422 },
    );
  // Depois de responder: avisa o cliente e a loja. Falha no aviso não desfaz a reserva.
  const reserva = r.reserva;
  after(() => avisarMudanca(cfg, reserva, "criada"));
  return Response.json({ reserva: visaoPublica(reserva) }, { status: 201 });
}
