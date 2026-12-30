import { comoFerramenta, type ContextoDoAgente } from "@/core/agente/contexto";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import {
  ErroDeFerramenta,
  ferramenta,
  type Ferramenta,
} from "@/server/agente/ferramenta";
import { rotuloDaUnidade } from "@/server/agente/saida";

import {
  entradaDoCaixa,
  entradaSoUnidade,
  saidaDoCaixa,
  saidaDosCaixas,
  saidaDosPedidos,
} from "./schemas/agente";
import { ErroPdv } from "./schemas/erro";
import { consultarCaixa, listarHistoricoCaixas } from "./services/caixa";
import { consultarResumoOperacao } from "./services/resumo-operacao";

/**
 * AS FERRAMENTAS QUE O PDV OFERECE AO AGENTE.
 *
 * Só de leitura. Cada uma reaproveita o serviço da tela — que já confere a
 * permissão `pdv.ver` e a unidade — e devolve somente os campos de
 * `schemas/agente.ts`. O PDV é físico: toda consulta exige uma unidade.
 */

/** As recusas do PDV são frases prontas para a pessoa: passam como vieram. */
async function noPdv<T>(
  sessao: ContextoSessao,
  consulta: () => Promise<T>,
): Promise<T> {
  return comoFerramenta(sessao, async () => {
    try {
      return await consulta();
    } catch (erro) {
      if (erro instanceof ErroPdv) throw new ErroDeFerramenta(erro.message);
      throw erro;
    }
  });
}

export const ferramentasDoPdv: Ferramenta<ContextoDoAgente>[] = [
  ferramenta({
    nome: "pedidos_em_andamento",
    descricao:
      "Situação do PDV do Tetteo agora: pedidos em andamento por etapa, os cinco pedidos abertos há mais tempo (número, etapa e minutos) e as vendas e o faturamento do PDV hoje e nos últimos sete dias. Exige uma unidade.",
    entrada: entradaSoUnidade,
    async executar(contexto: ContextoDoAgente, entrada) {
      const sessao = await contexto.naUnidade(entrada.unidade);
      const agora = contexto.agora();
      const resumo = await noPdv(sessao, () =>
        consultarResumoOperacao(sessao, agora),
      );
      return saidaDosPedidos({
        resumo,
        unidade: rotuloDaUnidade(sessao),
        agora,
      });
    },
  }),

  ferramenta({
    nome: "caixas_recentes",
    descricao:
      "Os dez caixas mais recentes da unidade no PDV do Tetteo: identificador, abertura, fechamento, saldo inicial e valor contado. Use antes de conferir_caixa, para pegar o identificador. Exige uma unidade.",
    entrada: entradaSoUnidade,
    async executar(contexto: ContextoDoAgente, entrada) {
      const sessao = await contexto.naUnidade(entrada.unidade);
      const historico = await noPdv(sessao, () =>
        listarHistoricoCaixas(sessao, 1),
      );
      return saidaDosCaixas({
        historico,
        unidade: rotuloDaUnidade(sessao),
        agora: contexto.agora(),
      });
    },
  }),

  ferramenta({
    nome: "conferir_caixa",
    descricao:
      "Conferência de UM caixa do PDV do Tetteo: aberto ou fechado, saldo inicial, total vendido, totais por forma de pagamento e por modalidade, suprimentos, sangrias, dinheiro esperado na gaveta, dinheiro contado e a diferença, além dos lançamentos com horário, tipo, valor e descrição. O identificador vem de caixas_recentes. Exige uma unidade.",
    entrada: entradaDoCaixa,
    async executar(contexto: ContextoDoAgente, entrada) {
      const sessao = await contexto.naUnidade(entrada.unidade);
      const caixa = await noPdv(sessao, () =>
        consultarCaixa(sessao, entrada.caixa),
      );
      return saidaDoCaixa({
        caixa,
        unidade: rotuloDaUnidade(sessao),
        agora: contexto.agora(),
      });
    },
  }),
];
