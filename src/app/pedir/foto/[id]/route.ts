import { arquivoPublicoDaVitrine } from "@/modules/pdv/services/cardapio-online";
import { lerArquivo } from "@/server/arquivos";

/** GET /foto/<id>: só o que está na vitrine do cardápio publicado. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const achado = (await arquivoPublicoDaVitrine(id))
    ? await lerArquivo(id)
    : null;
  if (!achado) return new Response("Não encontrado.", { status: 404 });
  return new Response(new Uint8Array(achado.bytes), {
    headers: {
      "Content-Type": achado.registro.tipo,
      "Content-Length": String(achado.bytes.length),
      // Foto nova ganha identificador novo: a antiga pode ficar guardada.
      "Cache-Control": "public, max-age=604800, immutable",
    },
  });
}
