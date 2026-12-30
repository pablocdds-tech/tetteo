import { z } from "zod";

/**
 * O CONTRATO DE FERRAMENTA — o que o ciclo sabe oferecer ao modelo.
 *
 * Uma ferramenta é uma consulta com nome, descrição e entrada conferida. O
 * ciclo nunca executa o que o modelo pediu sem passar pelo Zod da própria
 * ferramenta: `rodar` é a única porta, e ela confere antes de executar.
 *
 * `C` é o contexto de quem pergunta. O ciclo não sabe o que há dentro dele (a
 * camada `server` não conhece sessão nem App): só o repassa.
 */

/** Recusa com mensagem SEGURA: o texto vai para o modelo e, dele, para o dono. */
export class ErroDeFerramenta extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroDeFerramenta";
  }
}

/** A entrada que o modelo mandou não passou na conferência. */
export class EntradaInvalida extends Error {
  constructor(readonly problemas: string[]) {
    super(`Entrada inválida: ${problemas.join("; ")}.`);
    this.name = "EntradaInvalida";
  }
}

export type Ferramenta<C> = {
  nome: string;
  descricao: string;
  /** JSON Schema da entrada, derivado do Zod. É o que o modelo enxerga. */
  parametros: Record<string, unknown>;
  /** Confere a entrada bruta e executa. Nada roda com entrada não conferida. */
  rodar(contexto: C, entradaBruta: unknown): Promise<unknown>;
};

/** Toda ferramenta aceita `unidade`, opcional (§7.7 do desenho). */
export const campoUnidade = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .optional()
  .describe(
    "Nome da unidade. Informe só quando o dono pedir uma unidade específica; sem isso vale a unidade padrão dele.",
  );

const NOME = /^[a-z][a-z0-9_]{2,47}$/;

export function ferramenta<C, E>(d: {
  nome: string;
  descricao: string;
  entrada: z.ZodType<E>;
  executar(contexto: C, entrada: E): Promise<unknown>;
}): Ferramenta<C> {
  if (!NOME.test(d.nome)) {
    throw new Error(`nome de ferramenta inválido: ${d.nome}`);
  }
  const parametros: Record<string, unknown> = {
    ...z.toJSONSchema(d.entrada, { io: "input" }),
  };
  // A OpenAI recebe só o esquema; o endereço do rascunho não faz parte dele.
  delete parametros.$schema;
  if (parametros.type !== "object") {
    throw new Error(`a entrada de ${d.nome} precisa ser um objeto`);
  }

  return {
    nome: d.nome,
    descricao: d.descricao,
    parametros,
    async rodar(contexto, entradaBruta) {
      const conferida = d.entrada.safeParse(entradaBruta);
      if (!conferida.success) {
        throw new EntradaInvalida(
          conferida.error.issues.slice(0, 5).map((problema) => {
            const campo = problema.path.join(".");
            return campo ? `${campo}: ${problema.message}` : problema.message;
          }),
        );
      }
      return d.executar(contexto, conferida.data);
    },
  };
}
