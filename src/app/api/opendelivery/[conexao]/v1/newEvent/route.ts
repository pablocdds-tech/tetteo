import { receberEventoOd } from "@/connectors/opendelivery/recebimento";
import { freioOd } from "../../../_costura/freio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST: aviso assinado do aplicativo. Grava e responde; o relógio processa. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ conexao: string }> },
) {
  const limite = freioOd("evento", request);
  if (limite) return limite;
  const { conexao } = await params;
  return receberEventoOd(request, conexao);
}
