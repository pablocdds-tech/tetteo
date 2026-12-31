import sharp from "sharp";

export const dynamic = "force-static";

/** A pizza meio a meio da capa, em tamanho de aba do navegador. */
const PIZZA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
<circle cx="48" cy="48" r="46" fill="#d99a4e"/>
<circle cx="48" cy="48" r="38" fill="#b02424"/>
<path d="M48 13a35 35 0 0 0 0 70z" fill="#e9b44c"/>
<path d="M48 13a35 35 0 0 1 0 70z" fill="#f3d79a"/>
<g fill="#b02424"><circle cx="34" cy="30" r="7"/><circle cx="25" cy="50" r="7"/><circle cx="38" cy="66" r="7"/></g>
</svg>`;

/** GET /favicon.ico no endereço do cardápio (ver `destinoNoCardapio`). */
export async function GET() {
  const png = await sharp(Buffer.from(PIZZA)).png().toBuffer();
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
