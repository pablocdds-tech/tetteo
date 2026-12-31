import { contextoDeFundo } from "@/core/sessao/nucleo";
import { mascararTelefone } from "@/lib/telefone";
import {
  canalDoDono,
  contasParticularesDoDono,
  ligarCanal,
  type CanalDoDuke,
} from "@/modules/duke/services/canal";
import { aparelhoPareado } from "@/modules/duke/services/pareamento";
import type { ConexaoDoDuke } from "@/server/ia/chatgpt-plano/conexao";

import {
  enderecoDoWebhook,
  EVENTOS_DO_DUKE,
  type ProvedorDoCanal,
} from "./provedor";

/**
 * O NÚMERO DO DUKE — a situação dele e a ligação a uma instância.
 *
 * As duas coisas falam com o Evolution, e são pedidas por dois caminhos: o
 * comando que o dono roda do computador (`POST /api/duke/canal`) e a tela do
 * Duke. Moram aqui para os dois fazerem exatamente o mesmo.
 *
 * Quem chama já sabe que a conexão é do dono. Nada aqui devolve o segredo do
 * webhook nem o telefone inteiro.
 */

type Ambiente = Record<string, string | undefined>;

export type SituacaoDoNumero = {
  canal: {
    instancia: string;
    pausado: boolean;
    unidadePadrao: string | null;
    ultimaMensagemRecebidaEm: string | null;
    /** `null`: o Evolution não respondeu. */
    numeroConectado: boolean | null;
    /** As mensagens do número estão sendo entregues ao Duke? */
    webhookNoDuke: boolean | null;
  } | null;
  /** Só os últimos dígitos: o telefone inteiro não sai do servidor. */
  aparelho: string | null;
  contasParticulares: { nome: string; instancia: string; atendendo: boolean }[];
};

export async function situacaoDoNumero(d: {
  conexao: ConexaoDoDuke;
  canal: CanalDoDuke | null;
  provedor: ProvedorDoCanal;
  env: Ambiente;
}): Promise<SituacaoDoNumero> {
  const { conexao, canal } = d;
  const provedor = canal ? d.provedor(canal) : null;
  const [conexaoDoNumero, webhook, aparelho, contas, sessao] =
    await Promise.all([
      provedor?.consultarConexao() ?? null,
      provedor?.lerEventos() ?? null,
      canal ? aparelhoPareado(canal.id) : null,
      contasParticularesDoDono(conexao.organizacaoId, conexao.usuarioId),
      contextoDeFundo(conexao.usuarioId, null),
    ]);
  return {
    canal: canal
      ? {
          instancia: canal.instancia,
          pausado: canal.pausado,
          unidadePadrao:
            sessao?.unidadesVisiveis.find((u) => u.id === canal.unidadePadraoId)
              ?.nome ?? null,
          ultimaMensagemRecebidaEm: canal.webhookVistoEm?.toISOString() ?? null,
          numeroConectado:
            conexaoDoNumero?.tipo === "ok"
              ? conexaoDoNumero.estado === "CONECTADO"
              : null,
          webhookNoDuke:
            webhook?.ok === true
              ? webhook.valor.ativo &&
                webhook.valor.url === enderecoDoWebhook(canal.id, d.env)
              : null,
        }
      : null,
    aparelho: aparelho ? mascararTelefone(aparelho.telefone) : null,
    contasParticulares: contas,
  };
}

export type LigacaoDoNumero =
  | { ok: true; instancia: string; criado: boolean }
  | { ok: false; status: number; erro: string };

const recusa = (status: number, erro: string): LigacaoDoNumero => ({
  ok: false,
  status,
  erro,
});

/**
 * Liga o Duke a uma instância do Evolution e aponta o webhook dela para o
 * Duke. Uma instância que já entrega as mensagens a outro sistema só é
 * trocada com a confirmação (`substituir`).
 */
export async function ligarNumero(d: {
  conexao: ConexaoDoDuke;
  instancia: string;
  substituir: boolean;
  provedor: ProvedorDoCanal;
  env: Ambiente;
}): Promise<LigacaoDoNumero> {
  const { conexao, env } = d;
  const provedor = d.provedor({ instancia: d.instancia });
  if (!provedor) {
    return recusa(503, "o Evolution não está configurado no servidor");
  }
  // Antes de gravar: a instância já entrega mensagens a outro sistema?
  const atual = await provedor.lerEventos();
  if (!atual.ok) {
    return recusa(502, "o Evolution não respondeu sobre essa instância");
  }
  const existente = await canalDoDono(conexao.usuarioId);
  const jaEhDoDuke =
    !!existente &&
    atual.valor.url !== null &&
    atual.valor.url === enderecoDoWebhook(existente.id, env);
  if (atual.valor.ativo && atual.valor.url && !jaEhDoDuke && !d.substituir) {
    return recusa(
      409,
      "essa instância já entrega as mensagens a outro sistema: repita confirmando a troca",
    );
  }

  const ligacao = await ligarCanal({ conexao, instancia: d.instancia, env });
  if (!ligacao.ok) {
    console.warn(`[duke] canal recusado (${ligacao.status})`);
    return recusa(ligacao.status, ligacao.erro);
  }
  const url = enderecoDoWebhook(ligacao.canal.id, env);
  if (!url) {
    return recusa(
      503,
      "o endereço público do Tetteo (APP_URL) precisa ser https",
    );
  }
  const configurado = await provedor.configurarEventos({
    url,
    senha: ligacao.segredo,
    eventos: EVENTOS_DO_DUKE,
  });
  if (!configurado.ok) {
    return recusa(
      502,
      "o canal foi gravado, mas o Evolution não aceitou o webhook: repita o comando",
    );
  }
  console.info("[duke] canal ligado");
  return {
    ok: true,
    instancia: ligacao.canal.instancia,
    criado: ligacao.criado,
  };
}
