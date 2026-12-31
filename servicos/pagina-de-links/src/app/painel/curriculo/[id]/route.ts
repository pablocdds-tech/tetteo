import { podeAcessar } from "@/domain/painel";
import { curriculoDe } from "@/services/painel";
import { sessaoAtual } from "@/services/sessao";

export const dynamic = "force-dynamic";

/** Download do currículo: só com sessão e com o papel de candidaturas. Cada download fica registrado. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const s = await sessaoAtual();
  if (!s) return new Response(null, { status: 401 });
  if (!podeAcessar(s, "candidaturas"))
    return new Response(null, { status: 403 });
  const arq = await curriculoDe(s, (await params).id);
  if (!arq) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(arq.bytes), {
    headers: {
      "Content-Type": arq.tipo,
      "Content-Disposition": `attachment; filename="${arq.nome}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
