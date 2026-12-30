import { criarFreio } from "@/server/freio-por-endereco";

/**
 * Limites folgados de propósito: na rede do celular, muitos clientes dividem o
 * mesmo endereço. Quem segura abuso de verdade são os limites por telefone e
 * por fila, no serviço.
 */
export const passouDoLimite = criarFreio({
  enviar: { maximo: 30, janelaMs: 60_000 },
  acompanhar: { maximo: 300, janelaMs: 60_000 },
});
