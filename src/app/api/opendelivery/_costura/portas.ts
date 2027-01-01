import type { PortasOd } from "@/connectors/opendelivery/fila";
import {
  registrarPedidoDeAplicativo,
  situacoesDasVendas,
} from "@/modules/pdv/services/pedidos-aplicativo";

/**
 * A COSTURA ENTRE O OPEN DELIVERY E O PDV.
 *
 * Conector não importa módulo e módulo não importa conector: é aqui, na camada
 * de rotas, que o trabalhador do Open Delivery recebe o que o PDV oferece.
 */
export const portasDoPdv: PortasOd = {
  aceitar: registrarPedidoDeAplicativo,
  situacoes: situacoesDasVendas,
};
