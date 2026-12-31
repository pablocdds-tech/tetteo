import { imagemNoAr } from "@/modules/links/services/publico";
import { lerArquivo } from "@/server/arquivos";

/** GET /foto/<id>: só a imagem que aparece na página que está no ar. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const achado = (await imagemNoAr(id)) ? await lerArquivo(id) : null;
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
