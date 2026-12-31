import { randomUUID } from "node:crypto";
import { validarSugestao } from "@/domain/sugestao";
import {
  acrescentar,
  comTrava,
  dentroDoLimite,
} from "@/services/armazenamento";

export async function POST(req: Request) {
  let corpo: { nome?: unknown; texto?: unknown; site?: unknown };
  try {
    corpo = await req.json();
  } catch {
    return Response.json({ mensagem: "Pedido inválido." }, { status: 400 });
  }
  // JSON válido que não é objeto (texto, número, null, lista) também é pedido inválido.
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo))
    return Response.json({ mensagem: "Pedido inválido." }, { status: 400 });
  // Campo-isca preenchido: é robô. Responde como se tivesse dado certo e não grava.
  if (corpo.site) return Response.json({ ok: true });
  const s = {
    nome: String(corpo.nome ?? ""),
    texto: String(corpo.texto ?? ""),
  };
  const erro = validarSugestao(s);
  if (erro)
    return Response.json(
      { mensagem: erro.mensagem, campo: erro.campo },
      { status: 422 },
    );
  const quem =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!dentroDoLimite(`sug:${quem}`, 3, 10 * 60_000)) {
    return Response.json(
      {
        mensagem:
          "Recebemos várias sugestões suas. Tente de novo daqui a pouco.",
      },
      { status: 429 },
    );
  }
  await comTrava("sugestoes", () =>
    acrescentar("sugestoes", {
      id: randomUUID(),
      criadoEm: new Date().toISOString(),
      nome: s.nome.trim(),
      texto: s.texto.trim(),
      status: "nova",
      resposta: null,
    }),
  );
  return Response.json({ ok: true }, { status: 201 });
}
