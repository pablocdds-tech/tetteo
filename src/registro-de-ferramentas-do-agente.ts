import type { ContextoDoAgente } from "@/core/agente/contexto";
import { ferramentasDoAnalytics } from "@/modules/analytics/agente";
import { ferramentasDoPdv } from "@/modules/pdv/agente";
import type { Ferramenta } from "@/server/agente/ferramenta";

/**
 * O REGISTRO DE FERRAMENTAS DO AGENTE — raiz de composição, irmã de
 * `registro-de-ferramentas.ts`.
 *
 * É o único arquivo que conhece todos os Apps que oferecem consultas ao
 * agente. Um App não importa de outro, e o ciclo (`server/agente`) não importa
 * de App nenhum: quem junta as duas pontas é este arquivo, fora de `core/` e
 * de `modules/`.
 *
 * Instalar as ferramentas de um App novo é acrescentar uma linha aqui. O
 * ciclo e o motor não mudam.
 *
 * (Sem `import "server-only"`, ao contrário do irmão: os testes com banco
 * importam este arquivo direto, fora do Next.)
 */
export const FERRAMENTAS_DO_AGENTE: Ferramenta<ContextoDoAgente>[] = [
  ...ferramentasDoAnalytics,
  ...ferramentasDoPdv,
];
