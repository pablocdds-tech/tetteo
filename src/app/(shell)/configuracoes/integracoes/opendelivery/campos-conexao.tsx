import { Campo } from "@/design-system/campo";
import type { ConexaoOdDaTela } from "@/connectors/opendelivery/servico";

/**
 * Os campos de um aplicativo, iguais para ligar um novo e para alterar um que
 * já existe. A senha de acesso nunca volta do servidor: o campo nasce vazio.
 */
export function CamposDaConexao({ atual }: { atual?: ConexaoOdDaTela }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Campo
        rotulo="Nome do aplicativo"
        name="nome"
        defaultValue={atual?.nome}
        required
        maxLength={80}
        ajuda="Como a equipe vai ver nos pedidos. Ex.: Aplicativo do bairro."
      />
      <Campo
        rotulo="Identificação do aplicativo (AppId, opcional)"
        name="appId"
        defaultValue={atual?.appId ?? ""}
        maxLength={100}
        autoComplete="off"
        ajuda="Preencha se o aplicativo informar. O Tetteo passa a conferir em cada aviso."
      />
      <Campo
        rotulo="Endereço do aplicativo"
        name="baseUrl"
        type="url"
        inputMode="url"
        defaultValue={atual?.baseUrl}
        required
        maxLength={500}
        placeholder="https://"
        autoComplete="off"
        ajuda="O endereço que o aplicativo entrega para consultar os pedidos. Começa com https://."
      />
      <Campo
        rotulo="Endereço de autorização (opcional)"
        name="authBaseUrl"
        type="url"
        inputMode="url"
        defaultValue={atual?.authBaseUrl ?? ""}
        maxLength={500}
        placeholder="https://"
        autoComplete="off"
        ajuda="Só se o aplicativo usar um endereço diferente para o token."
      />
      <Campo
        rotulo="Código de acesso (Client ID)"
        name="clientId"
        defaultValue={atual?.clientId}
        required
        maxLength={200}
        autoComplete="off"
      />
      <Campo
        rotulo={
          atual
            ? "Nova senha de acesso (Client Secret, opcional)"
            : "Senha de acesso (Client Secret)"
        }
        name="clientSecret"
        type="password"
        required={!atual}
        maxLength={2000}
        autoComplete="off"
        ajuda={
          atual
            ? "Deixe em branco para manter a atual. Se você mudar um dos endereços acima, precisa informar a senha de novo."
            : "Fica guardada protegida no servidor e não é mostrada de novo."
        }
      />
      <label className="flex cursor-pointer items-start gap-3 text-sm sm:col-span-2">
        <input
          type="checkbox"
          name="usarPolling"
          defaultChecked={atual?.usarPolling ?? false}
          className="accent-accent mt-0.5 size-4 flex-none"
        />
        <span>
          Este aplicativo não envia avisos; consultar de tempos em tempos.
          <span className="text-ink-3 block">
            Marque só se o aplicativo pedir. O Tetteo passa a perguntar por
            pedidos novos a cada 30 segundos.
          </span>
        </span>
      </label>
    </div>
  );
}
