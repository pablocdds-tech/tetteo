import sharp from "sharp";
import { ArquivoRecusado } from "./arquivos";
import { tipoPelaAssinatura } from "./tipo-de-arquivo";

/**
 * FOTO QUE VAI PARA A INTERNET — pequena e sem rastros.
 *
 * Reescrever a imagem corta o peso para a rede do celular e joga fora os
 * metadados: foto de telefone costuma levar o lugar onde foi tirada.
 */
export const LIMITE_FOTO_ORIGINAL = 12 * 1024 * 1024;
const LADO = 900;

export async function prepararFotoPublica(
  bytes: Uint8Array,
): Promise<Uint8Array> {
  if (!bytes.length || bytes.length > LIMITE_FOTO_ORIGINAL)
    throw new ArquivoRecusado("Envie uma foto de até 12 MB.");
  if (!tipoPelaAssinatura(bytes))
    throw new ArquivoRecusado("Só dá para enviar foto (JPG, PNG ou WebP).");
  try {
    return await sharp(bytes, { limitInputPixels: 50_000_000, animated: false })
      .autoOrient()
      .resize(LADO, LADO, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
  } catch {
    throw new ArquivoRecusado("Não conseguimos abrir esta foto. Tente outra.");
  }
}
