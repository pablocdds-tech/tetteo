import { comoFerramenta, type ContextoDoAgente } from "@/core/agente/contexto";
import {
  ErroDeFerramenta,
  ferramenta,
  type Ferramenta,
} from "@/server/agente/ferramenta";
import { diaDeBrasilia, rotuloDaUnidade } from "@/server/agente/saida";

import {
  entradaDeVendas,
  entradaDoMovimento,
  saidaDeVendas,
  saidaDoMovimento,
} from "./schemas/agente";
import { dataValida } from "./schemas/vendas";
import { consultarPulso } from "./services/pulso";
import { consultarVendas } from "./services/vendas";

/**
 * AS FERRAMENTAS QUE O ANALYTICS OFERECE AO AGENTE.
 *
 * Só de leitura. Cada uma reaproveita o serviço da tela — que já confere a
 * permissão `analytics.ver` e o que a pessoa enxerga — e devolve somente os
 * campos de `schemas/agente.ts`. Os números são os mesmos da tela.
 */

const UM_DIA = 86_400_000;

function exigirPeriodo(de: string, ate: string): void {
  if (
    !dataValida(de) ||
    !dataValida(ate) ||
    de > ate ||
    Date.parse(ate) - Date.parse(de) > 366 * UM_DIA
  ) {
    throw new ErroDeFerramenta(
      "Informe datas válidas, em ordem, com até 366 dias.",
    );
  }
}

export const ferramentasDoAnalytics: Ferramenta<ContextoDoAgente>[] = [
  ferramenta({
    nome: "vendas_do_periodo",
    descricao:
      "Vendas da Saipos num período de dias: total, quantidade, canceladas, ticket médio, divisão por canal e por modalidade, e o detalhe por dia (ou por mês, em período longo). Use para ontem, uma semana, um mês ou um ano. Para o dia de hoje, ainda em andamento, prefira movimento_de_hoje. Sem unidade, soma todas as unidades que o dono enxerga.",
    entrada: entradaDeVendas,
    async executar(contexto: ContextoDoAgente, entrada) {
      exigirPeriodo(entrada.de, entrada.ate);
      const sessao = await contexto.naUnidade(entrada.unidade);
      const dados = await comoFerramenta(sessao, () =>
        consultarVendas(sessao, entrada.de, entrada.ate),
      );
      return saidaDeVendas({
        dados,
        de: entrada.de,
        ate: entrada.ate,
        unidade: rotuloDaUnidade(sessao),
        agora: contexto.agora(),
      });
    },
  }),

  ferramenta({
    nome: "movimento_de_hoje",
    descricao:
      "Vendas de hoje até agora na Saipos, hora a hora, e a comparação com o mesmo dia da semana passada até o mesmo horário. Use para saber como está o dia. Sem unidade, soma todas as unidades que o dono enxerga.",
    entrada: entradaDoMovimento,
    async executar(contexto: ContextoDoAgente, entrada) {
      const sessao = await contexto.naUnidade(entrada.unidade);
      const agora = contexto.agora();
      const hoje = diaDeBrasilia(agora);
      const [pulso, vendas] = await comoFerramenta(sessao, () =>
        Promise.all([
          consultarPulso(sessao, hoje, hoje, agora),
          consultarVendas(sessao, hoje, hoje),
        ]),
      );
      return saidaDoMovimento({
        pulso,
        vendas,
        hoje,
        unidade: rotuloDaUnidade(sessao),
        agora,
      });
    },
  }),
];
