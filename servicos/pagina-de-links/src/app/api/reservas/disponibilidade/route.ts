import { disponibilidade } from "@/domain/reservas";
import { agoraDoPedido } from "@/services/armazenamento";
import { carregarConfiguracao } from "@/services/configuracao";
import { lerReservas, comBloqueios } from "@/services/reservas";

export const dynamic = "force-dynamic";

/** Horários de um dia. Só diz se há vaga; não revela quem reservou nem quantas mesas restam. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const cfg = await comBloqueios(await carregarConfiguracao());
  const loja = cfg.lojas.find((l) => l.id === q.get("loja"));
  const pessoas = Number(q.get("pessoas"));
  if (!loja?.reservas?.ativa || !Number.isInteger(pessoas) || pessoas < 1)
    return Response.json({ horarios: [] }, { status: 400 });
  const horarios = disponibilidade(
    loja,
    await lerReservas(),
    {
      data: q.get("data") ?? "",
      pessoas,
      ambiente: q.get("ambiente") || undefined,
    },
    agoraDoPedido(q.get("agora")),
    cfg.diasFechados,
  );
  return Response.json(
    {
      horarios: horarios.map(({ hora, disponivel, motivo }) => ({
        hora,
        disponivel,
        motivo,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
