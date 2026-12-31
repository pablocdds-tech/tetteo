import { obterContexto } from "@/core/sessao/contexto";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import { abrirCurriculo } from "@/modules/links/services/candidaturas";

/** GET — baixa o currículo e registra quem abriu. Qualquer "não" vira 404. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const negado = () => new Response("Não encontrado.", { status: 404 });
  const ctx = await obterContexto();
  if (!ctx) return negado();
  try {
    const cv = await abrirCurriculo(ctx, (await params).id);
    if (!cv) return negado();
    return new Response(new Uint8Array(cv.bytes), {
      headers: {
        "Content-Type": cv.tipo,
        "Content-Length": String(cv.bytes.length),
        // Arquivo de desconhecido: baixa, nunca abre dentro do sistema.
        "Content-Disposition": `attachment; filename="${cv.nome}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (erro) {
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade)
      return negado();
    throw erro;
  }
}
