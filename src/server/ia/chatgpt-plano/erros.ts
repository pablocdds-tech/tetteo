import { FalhaDoMotor, type TipoDeFalha } from "../../agente/tipos";

/**
 * O MAPA DE ERROS da rota do plano do ChatGPT.
 *
 * Vem da página "Errors and recovery" da documentação. A regra que governa o
 * mapa: nenhum erro leva a outro caminho de cobrança. O motor para e diz o
 * que houve; quem decide o que fazer é o dono.
 */

const POR_CODIGO: Record<string, TipoDeFalha> = {
  subscription_sharing_usage_limit_exceeded: "limite-do-plano",
  subscription_sharing_usage_unavailable: "indisponivel",
  subscription_sharing_user_unavailable: "indisponivel",
  subscription_sharing_user_not_eligible: "nao-elegivel",
  subscription_sharing_unsupported_capability: "capacidade-nao-suportada",
  // Rota ou método errados: é defeito nosso, não da conta.
  subscription_sharing_route_not_supported: "defeito",
  subscription_sharing_invalid_user: "acesso-recusado",
  chatpass_v2_scope_not_authorized: "acesso-recusado",
  chatpass_v2_invalid_authorization_context: "acesso-recusado",
  server_error: "indisponivel",
  rate_limit_exceeded: "indisponivel",
};

const POR_STATUS: Record<number, TipoDeFalha> = {
  401: "acesso-recusado",
  // Política ou região: a documentação manda mostrar a restrição.
  403: "nao-elegivel",
  // 429 SEM o código do plano é o servidor pedindo calma, não o plano no fim.
  429: "indisponivel",
  503: "indisponivel",
};

export function falhaPor(
  status: number | null,
  codigo: string | null,
): FalhaDoMotor {
  const peloCodigo = codigo ? POR_CODIGO[codigo] : undefined;
  const peloStatus =
    status === null
      ? undefined
      : (POR_STATUS[status] ?? (status >= 500 ? "indisponivel" : undefined));
  return new FalhaDoMotor(
    peloCodigo ?? peloStatus ?? "defeito",
    codigo ?? (status === null ? "sem_codigo" : `http_${status}`),
  );
}

const SEM_CONEXAO = new Set([
  "APIConnectionError",
  "APIConnectionTimeoutError",
]);
const INTERROMPIDO = new Set([
  "AbortError",
  "TimeoutError",
  "APIUserAbortError",
]);

/**
 * Traduz o que quer que tenha sido lançado. Lê o erro pelo FORMATO (status,
 * code, name) em vez de pela classe do SDK: assim o teste não precisa do SDK,
 * e uma troca de versão que renomeie uma classe não muda o comportamento.
 */
export function falhaDe(erro: unknown): FalhaDoMotor {
  if (erro instanceof FalhaDoMotor) return erro;
  if (typeof erro === "object" && erro !== null) {
    const e = erro as { status?: unknown; code?: unknown; name?: unknown };
    const status = typeof e.status === "number" ? e.status : null;
    const codigo = typeof e.code === "string" ? e.code : null;
    if (status !== null || codigo !== null) return falhaPor(status, codigo);
    const nome = typeof e.name === "string" ? e.name : "";
    if (INTERROMPIDO.has(nome)) {
      return new FalhaDoMotor("resposta-incompleta", "interrompida");
    }
    if (SEM_CONEXAO.has(nome) || erro instanceof TypeError) {
      return new FalhaDoMotor("indisponivel", "sem_conexao");
    }
  }
  return new FalhaDoMotor("defeito", "erro_desconhecido");
}
