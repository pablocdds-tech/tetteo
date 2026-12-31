import { EVENTOS, type NomeDoEvento } from "@/domain/origem";
import { acrescentar, dentroDoLimite } from "@/services/armazenamento";

const texto = (v: unknown, max = 60) =>
  typeof v === "string" && v ? v.slice(0, max) : undefined;

/** Registra clique e visita. Sem dado pessoal: não guarda IP, nome nem telefone. */
export async function POST(req: Request) {
  let c: Record<string, unknown>;
  try {
    c = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!c || typeof c !== "object") return new Response(null, { status: 400 });
  if (!EVENTOS.includes(c.evento as NomeDoEvento))
    return new Response(null, { status: 422 });
  const quem =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!dentroDoLimite(`ev:${quem}`, 120, 60_000))
    return new Response(null, { status: 429 });
  await acrescentar("eventos", {
    evento: c.evento,
    quando: new Date().toISOString(),
    loja: texto(c.loja),
    secao: texto(c.secao),
    botao: texto(c.botao),
    origem: texto(c.origem, 40),
    midia: texto(c.midia, 40),
    campanha: texto(c.campanha, 40),
    dispositivo: c.dispositivo === "mobile" ? "mobile" : "desktop",
  });
  return new Response(null, { status: 204 });
}
