import { escopoDaConexaoOd } from "@/connectors/opendelivery/recebimento";
import { fotoDaVitrineDaUnidade } from "@/modules/pdv/services/pedidos-aplicativo";
import { lerArquivo } from "@/server/arquivos";
import { freioOd } from "../../../_costura/freio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARQUIVO = /^[a-z0-9]{20,40}$/;
const naoEncontrado = () => new Response("Não encontrado.", { status: 404 });

/** GET: só as fotos que estão na vitrine da unidade desta conexão. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ conexao: string; id: string }> },
) {
  const limite = freioOd("foto", request);
  if (limite) return limite;
  const { conexao, id } = await params;
  if (!UUID.test(conexao) || !ARQUIVO.test(id)) return naoEncontrado();
  const escopo = await escopoDaConexaoOd(conexao);
  if (!escopo || !(await fotoDaVitrineDaUnidade(escopo, id)))
    return naoEncontrado();
  const achado = await lerArquivo(id);
  if (!achado) return naoEncontrado();
  return new Response(new Uint8Array(achado.bytes), {
    headers: {
      "Content-Type": achado.registro.tipo,
      "Content-Length": String(achado.bytes.length),
      // Foto nova ganha identificador novo: a antiga pode ficar guardada.
      "Cache-Control": "public, max-age=604800, immutable",
    },
  });
}
