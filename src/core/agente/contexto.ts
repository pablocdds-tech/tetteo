import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import { ErroDeFerramenta } from "@/server/agente/ferramenta";

import type { ContextoSessao, UnidadeVisivel } from "../sessao/nucleo";

/**
 * O CONTEXTO DO AGENTE — o dono do Duke, visto pelas ferramentas.
 *
 * Toda ferramenta roda como o dono: com as permissões e as unidades DELE,
 * montadas no servidor (`contextoDeFundo`). O modelo não escolhe organização
 * nem usuário. A única coisa que ele pode pedir é outra unidade, pelo nome —
 * e o nome é conferido aqui contra as unidades que o dono enxerga.
 *
 * Este arquivo não importa o banco: quem monta a sessão chega por `montar`.
 * É o que deixa as regras de unidade testáveis sem banco.
 */

export type ContextoDoAgente = {
  /** O dono na unidade padrão — ou na rede inteira, sem unidade padrão. */
  sessao: ContextoSessao;
  /** O dono em outra unidade, pedida pelo nome. Sem nome, devolve `sessao`. */
  naUnidade(nome: string | undefined): Promise<ContextoSessao>;
  /** O relógio das consultas. Fixo nos testes. */
  agora(): Date;
};

type Montar = (
  usuarioId: string,
  unidadeId: string | null,
) => Promise<ContextoSessao | null>;

const simplificar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const citar = (texto: string) => `"${texto.slice(0, 60)}"`;

/**
 * Acha UMA unidade pelo que o dono disse: o nome inteiro ou o código valem
 * primeiro; depois, um pedaço do nome — desde que só uma combine. Nunca
 * chuta: sem achar, ou achando mais de uma, devolve a lista para o dono
 * escolher.
 */
export function acharUnidade(
  unidades: UnidadeVisivel[],
  pedido: string,
): UnidadeVisivel {
  const alvo = simplificar(pedido);
  const disponiveis =
    unidades.map((u) => u.nome).join(", ") || "nenhuma unidade";
  if (!alvo) {
    throw new ErroDeFerramenta(
      `Informe o nome da unidade. Unidades disponíveis: ${disponiveis}.`,
    );
  }
  const exatas = unidades.filter(
    (u) => simplificar(u.nome) === alvo || simplificar(u.codigo) === alvo,
  );
  const candidatas = exatas.length
    ? exatas
    : unidades.filter((u) => simplificar(u.nome).includes(alvo));
  if (candidatas.length === 1) return candidatas[0];
  if (candidatas.length === 0) {
    throw new ErroDeFerramenta(
      `Não achei a unidade ${citar(pedido)}. Unidades disponíveis: ${disponiveis}.`,
    );
  }
  throw new ErroDeFerramenta(
    `Mais de uma unidade combina com ${citar(pedido)}: ${candidatas
      .map((u) => `${u.nome} (código ${u.codigo})`)
      .join(", ")}. Peça pelo nome inteiro ou pelo código.`,
  );
}

export async function contextoDoAgente(d: {
  usuarioId: string;
  unidadePadraoId: string | null;
  montar: Montar;
  agora?: () => Date;
}): Promise<ContextoDoAgente | null> {
  const sessao = await d.montar(d.usuarioId, d.unidadePadraoId);
  if (!sessao) return null;
  return {
    sessao,
    agora: d.agora ?? (() => new Date()),
    async naUnidade(nome) {
      if (nome === undefined) return sessao;
      const unidade = acharUnidade(sessao.unidadesVisiveis, nome);
      if (sessao.unidadeAtiva?.id === unidade.id) return sessao;
      // As permissões podem mudar de uma unidade para outra: monta de novo.
      const outra = await d.montar(d.usuarioId, unidade.id);
      if (!outra) {
        throw new ErroDeFerramenta(`Sem acesso à unidade ${unidade.nome}.`);
      }
      return outra;
    },
  };
}

/**
 * Roda uma consulta de serviço e traduz as recusas conhecidas em mensagem
 * segura para o modelo. Sem unidade, a recusa do serviço ganha a lista de
 * unidades, para o Duke repassar ao dono. O resto sobe como veio e vira
 * "a consulta falhou" no ciclo.
 */
export async function comoFerramenta<T>(
  sessao: ContextoSessao,
  consulta: () => Promise<T>,
): Promise<T> {
  try {
    return await consulta();
  } catch (erro) {
    if (erro instanceof ExigeUnidade) {
      const nomes = sessao.unidadesVisiveis.map((u) => u.nome).join(", ");
      throw new ErroDeFerramenta(
        `${erro.message} Unidades disponíveis: ${nomes || "nenhuma unidade"}.`,
      );
    }
    if (erro instanceof SemPermissao) throw new ErroDeFerramenta(erro.message);
    throw erro;
  }
}
