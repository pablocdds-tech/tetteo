import type { ItemDeEntrada, ParteDoUsuario } from "@/server/agente/tipos";
import { tipoPelaAssinatura } from "@/server/tipo-de-arquivo";

/**
 * A FOTO NO TURNO DO DONO.
 *
 * A imagem vai ao modelo só no turno em que chegou (§7.7 do desenho). O que
 * fica guardado na conversa é o texto do turno — a marca de foto e a legenda
 * — e o que o Duke respondeu. Assim a foto não é gravada no Tetteo nem
 * reenviada à OpenAI a cada pergunta seguinte.
 */

export type FotoParaOModelo = Extract<ParteDoUsuario, { tipo: "imagem" }>;

/**
 * Os bytes viram a parte de imagem do pedido. O tipo vem dos próprios bytes e
 * precisa bater com o declarado; o que não é JPG, PNG ou WebP não segue.
 */
export function fotoParaOModelo(
  bytes: Uint8Array,
  declarado: string,
): FotoParaOModelo | null {
  const mime = tipoPelaAssinatura(bytes);
  if (!mime || mime !== declarado) return null;
  return {
    tipo: "imagem",
    mime,
    base64: Buffer.from(bytes).toString("base64"),
  };
}

/** O mesmo turno, de dois jeitos: como vai ao modelo e como fica guardado. */
export function turnoDoDono(
  pergunta: string,
  fotos: FotoParaOModelo[],
): { aoModelo: ItemDeEntrada; guardado: ItemDeEntrada } {
  const texto: ParteDoUsuario = { tipo: "texto", texto: pergunta };
  const guardado: ItemDeEntrada = { tipo: "usuario", partes: [texto] };
  return {
    guardado,
    aoModelo:
      fotos.length === 0
        ? guardado
        : { tipo: "usuario", partes: [texto, ...fotos] },
  };
}
