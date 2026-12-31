import { lerMidia } from "@/services/armazenamento";

const TIPO: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** Imagens enviadas pelo painel. São públicas por natureza: aparecem no site. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ nome: string }> },
) {
  const { nome } = await params;
  const bytes = await lerMidia(nome);
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type":
        TIPO[nome.split(".").pop()!] ?? "application/octet-stream",
      // o nome nunca é reaproveitado, então o navegador pode guardar para sempre
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
