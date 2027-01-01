import { criarFreio } from "@/server/freio-por-endereco";

/**
 * Limite por endereço das três rotas de máquina. Folgado: um aplicativo manda
 * os avisos de muitas lojas pelos mesmos poucos endereços. Quem segura abuso de
 * verdade são a assinatura do aviso e a chave de leitura.
 */
const passou = criarFreio({
  merchant: { maximo: 60, janelaMs: 60_000 },
  evento: { maximo: 600, janelaMs: 60_000 },
  foto: { maximo: 600, janelaMs: 60_000 },
});

/** A resposta 429 quando o endereço passou do limite, ou nulo. */
export function freioOd(
  tipo: "merchant" | "evento" | "foto",
  request: Request,
): Response | null {
  if (!passou(tipo, request.headers)) return null;
  return Response.json(
    { mensagem: "Muitas chamadas seguidas. Aguarde um minuto." },
    {
      status: 429,
      headers: { "Cache-Control": "no-store", "Retry-After": "60" },
    },
  );
}
