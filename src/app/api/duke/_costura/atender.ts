import { contextoDoAgente } from "@/core/agente/contexto";
import { contextoDeFundo, pode } from "@/core/sessao/nucleo";
import { AVISOS, textoDoDesfecho } from "@/modules/duke/avisos";
import { instrucoesDoDuke } from "@/modules/duke/instrucoes";
import { PERMISSAO_DUKE } from "@/modules/duke/permissoes";
import { FERRAMENTAS_DO_AGENTE } from "@/registro-de-ferramentas-do-agente";
import { executarCiclo, type ResultadoDoCiclo } from "@/server/agente/ciclo";
import type { ItemDeEntrada, Motor } from "@/server/agente/tipos";
import type { ConexaoDoDuke } from "@/server/ia/chatgpt-plano/conexao";
import { motorChatgpt } from "@/server/ia/chatgpt-plano/motor";
import { tokenDeAcesso } from "@/server/ia/chatgpt-plano/renovacao";

/**
 * A COSTURA DO DUKE — uma mensagem do dono, do começo ao fim.
 *
 * É aqui que as peças se encontram: a conexão do dono, o contexto dele
 * (`contextoDeFundo`), as instruções, as ferramentas de todos os Apps, o
 * motor do plano do ChatGPT e o ciclo. Nenhuma delas conhece as outras.
 *
 * O motor só é montado para o DONO da conexão, na organização da conexão, e
 * enquanto ele mantém a permissão `duke.usar`. Quem chama esta função decide
 * de onde veio a mensagem: hoje, o comando de prova; no marco 3, o WhatsApp.
 */

export type Atendimento =
  | {
      tipo: "recusado";
      motivo:
        | "conexao-inativa"
        | "sem-modelo"
        | "sem-acesso"
        | "unidade-indisponivel";
      aviso: string;
    }
  | { tipo: "atendido"; texto: string; resultado: ResultadoDoCiclo };

const recusar = (
  motivo: Extract<Atendimento, { tipo: "recusado" }>["motivo"],
  aviso: string,
): Atendimento => ({ tipo: "recusado", motivo, aviso });

export async function atenderDono(d: {
  conexao: ConexaoDoDuke;
  /** A conversa atual, terminando na mensagem do dono. */
  entrada: ItemDeEntrada[];
  unidadePadraoId: string | null;
  /** Só nos testes: o motor de mentira. */
  motor?: Motor;
  agora?: () => Date;
}): Promise<Atendimento> {
  const { conexao } = d;
  if (conexao.situacao !== "ATIVA") {
    return recusar("conexao-inativa", AVISOS.conexaoCaiu);
  }
  if (!conexao.modelo) return recusar("sem-modelo", AVISOS.semModelo);

  const agora = d.agora ?? (() => new Date());
  let contexto = await contextoDoAgente({
    usuarioId: conexao.usuarioId,
    unidadePadraoId: d.unidadePadraoId,
    montar: contextoDeFundo,
    agora,
  });
  // Quem enxerga uma unidade só não precisa escolher: ela é a padrão. (Na
  // prova do marco 2 o modelo preenchia a unidade sozinho em toda consulta.)
  if (
    contexto &&
    !contexto.sessao.unidadeAtiva &&
    contexto.sessao.unidadesVisiveis.length === 1
  ) {
    contexto =
      (await contextoDoAgente({
        usuarioId: conexao.usuarioId,
        unidadePadraoId: contexto.sessao.unidadesVisiveis[0].id,
        montar: contextoDeFundo,
        agora,
      })) ?? contexto;
  }
  if (!contexto) {
    // Sem sessão: ou o dono perdeu o acesso, ou só a unidade padrão sumiu.
    const naRede = d.unidadePadraoId
      ? await contextoDeFundo(conexao.usuarioId, null)
      : null;
    return naRede
      ? recusar("unidade-indisponivel", AVISOS.semUnidadePadrao)
      : recusar("sem-acesso", AVISOS.semAcesso);
  }
  const { sessao } = contexto;
  if (
    sessao.organizacao.id !== conexao.organizacaoId ||
    !pode(sessao, PERMISSAO_DUKE)
  ) {
    return recusar("sem-acesso", AVISOS.semAcesso);
  }

  const motor =
    d.motor ??
    motorChatgpt({
      modelo: conexao.modelo,
      tokenDeAcesso: (opcoes) => tokenDeAcesso(conexao.id, opcoes),
    });

  const resultado = await executarCiclo({
    motor,
    ferramentas: FERRAMENTAS_DO_AGENTE,
    contexto,
    instrucoes: instrucoesDoDuke({
      dono: sessao.usuario.nome,
      agora: agora(),
      unidadePadrao: sessao.unidadeAtiva?.nome ?? null,
      unidades: sessao.unidadesVisiveis.map((u) => u.nome),
    }),
    entrada: d.entrada,
  });

  // O log diz o que falhou pelo nome e pelo código. Nunca conteúdo.
  for (const passo of resultado.passos) {
    if (passo.tipo === "ferramenta" && passo.erroInterno) {
      console.error(
        `[duke] a ferramenta ${passo.nome} falhou (${passo.erroInterno})`,
      );
    }
  }
  if (resultado.desfecho.tipo === "falha") {
    console.warn(
      `[duke] o motor não respondeu (${resultado.desfecho.falha}: ${resultado.desfecho.detalhe})`,
    );
  }

  return {
    tipo: "atendido",
    texto: textoDoDesfecho(resultado.desfecho),
    resultado,
  };
}
