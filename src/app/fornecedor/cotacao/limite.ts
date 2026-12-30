import { headers } from "next/headers";
import { criarFreio } from "@/server/freio-por-endereco";

/**
 * O FREIO DA PÁGINA PÚBLICA — por endereço de rede, na memória do servidor.
 *
 * O código do link tem 256 bits: adivinhar não é o risco. O freio existe para
 * o robô que martela a página e para o formulário enviado em laço, e se soma
 * às travas do próprio link (dez envios inválidos o bloqueiam; um envio a cada
 * dez segundos).
 */
const freio = criarFreio({
  ler: { maximo: 30, janelaMs: 60_000 },
  enviar: { maximo: 12, janelaMs: 60_000 },
});

export async function passouDoLimite(tipo: "ler" | "enviar") {
  return freio(tipo, await headers());
}
