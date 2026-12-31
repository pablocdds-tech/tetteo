import "server-only";

import { redirect } from "next/navigation";

import { obterContexto, type ContextoSessao } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Vazio } from "@/design-system/vazio";
import {
  acessoAoDuke,
  type AcessoAoDuke,
} from "@/modules/duke/services/painel";

/**
 * A PORTA DA TELA DO DUKE — as duas páginas entram por aqui.
 *
 * Quem não é o dono não recebe nenhum dado do Duke: nem a conta, nem o
 * número, nem a contagem de conversas.
 */
export async function abrirDuke(): Promise<{
  sessao: ContextoSessao;
  acesso: AcessoAoDuke;
}> {
  const sessao = await obterContexto();
  if (!sessao) redirect("/login");
  return { sessao, acesso: await acessoAoDuke(sessao) };
}

/** O que outro diretor encontra: a explicação, e mais nada. */
export function DukeDeOutraPessoa() {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <CabecalhoDePagina titulo="Duke" />
      <Cartao className="mt-6">
        <Vazio
          icone="cadeado"
          titulo="O Duke é pessoal"
          explicacao="Só o dono do Duke abre este painel. A conexão, o número e as conversas dele não aparecem para mais ninguém, nem para outro diretor."
        />
      </Cartao>
    </div>
  );
}

const COMANDO = "npx tsx scripts/chatgpt-plano/duke.ts";

/**
 * O passo a passo de entrar. O login é feito no computador do dono, na página
 * da OpenAI: o Tetteo nunca vê a senha, e nenhum token passa pelo navegador.
 */
export function ComoEntrar({
  email,
  aberto,
}: {
  email: string;
  aberto: boolean;
}) {
  return (
    <details className="border-line border-t px-4 py-3" open={aberto}>
      <summary className="cursor-pointer text-sm font-semibold">
        Continuar com ChatGPT: como entrar
      </summary>
      <ol className="text-ink-2 mt-3 list-decimal space-y-3 pl-5 text-sm leading-5">
        <li>
          No seu computador, na pasta do Tetteo, rode:
          <Codigo>{`${COMANDO} entrar`}</Codigo>A página da OpenAI abre no
          navegador. Quem entra e autoriza é você; o Tetteo nunca vê a sua
          senha. Se a sua conta do ChatGPT está aberta em outro navegador,
          acrescente <code className="font-mono">--navegador chrome</code> ou{" "}
          <code className="font-mono">--navegador edge</code>.
        </li>
        <li>
          Entregue a credencial ao servidor:
          <Codigo>{`${COMANDO} enviar --email ${email}`}</Codigo>
          Ela vai cifrada para o banco e é apagada do computador. Daí em diante
          só o servidor renova o acesso.
        </li>
        <li>
          Volte a esta tela e atualize a página: a conexão aparece como
          conectada.
        </li>
      </ol>
    </details>
  );
}

function Codigo({ children }: { children: string }) {
  return (
    <code className="bg-surface-2 border-line my-1.5 block overflow-x-auto rounded-md border px-3 py-2 font-mono text-[13px] leading-5 whitespace-pre">
      {children}
    </code>
  );
}
