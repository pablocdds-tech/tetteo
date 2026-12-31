"use client";

import { useActionState, useTransition, type ReactNode } from "react";

import { Botao } from "@/design-system/botao";

import type { Retorno } from "./acoes";

/**
 * OS CONTROLES DA TELA DO DUKE.
 *
 * Um formulário, um botão e a frase que a ação devolveu. Quem decide se a
 * pessoa pode é o servidor: aqui só se pede.
 */

type Acao = (anterior: Retorno, dados: FormData) => Promise<Retorno>;

export function AcaoDoDuke({
  acao,
  rotulo,
  peso = "secundario",
  tamanho = "pequeno",
  confirmar,
  campos,
  children,
  emLinha = false,
}: {
  acao: Acao;
  rotulo: string;
  peso?: "primario" | "secundario" | "fantasma" | "destrutivo";
  tamanho?: "pequeno" | "medio";
  /** A pergunta do navegador, para o que não tem desfazer. */
  confirmar?: string;
  campos?: Record<string, string>;
  /** Os campos visíveis: uma lista, uma caixa de marcar. */
  children?: ReactNode;
  /** Campo e botão na mesma linha. */
  emLinha?: boolean;
}) {
  const [retorno, enviar, pendente] = useActionState(acao, null);
  const [, iniciar] = useTransition();
  return (
    <form
      action={enviar}
      onSubmit={(evento) => {
        // O envio é feito daqui, e não pela ação do formulário: o React zera
        // os campos quando uma ação de formulário termina, e a lista voltaria
        // a mostrar o valor antigo logo depois de salvar o novo.
        evento.preventDefault();
        if (confirmar && !window.confirm(confirmar)) return;
        const dados = new FormData(evento.currentTarget);
        iniciar(() => enviar(dados));
      }}
      className="flex min-w-0 flex-col items-start gap-2"
    >
      {campos &&
        Object.entries(campos).map(([nome, valor]) => (
          <input key={nome} type="hidden" name={nome} value={valor} />
        ))}
      <div
        className={
          emLinha
            ? "flex max-w-full flex-wrap items-end gap-3"
            : "flex max-w-full flex-col items-start gap-3"
        }
      >
        {children}
        <Botao
          type="submit"
          peso={peso}
          tamanho={tamanho}
          carregando={pendente}
        >
          {rotulo}
        </Botao>
      </div>
      {retorno?.mensagem && (
        <p
          role="status"
          className={`text-sm ${retorno.ok ? "text-ok" : "text-bad"}`}
        >
          {retorno.mensagem}
        </p>
      )}
    </form>
  );
}

/**
 * O código de pareamento. Aparece uma vez, aqui, e some ao sair da tela: o
 * dono o envia do WhatsApp dele para o número do Duke.
 */
export function GerarCodigo({
  acao,
  temAparelho,
}: {
  acao: Acao;
  temAparelho: boolean;
}) {
  const [retorno, enviar, pendente] = useActionState(acao, null);
  return (
    <div className="flex min-w-0 flex-col items-start gap-3">
      <form action={enviar}>
        <Botao
          type="submit"
          peso="secundario"
          tamanho="pequeno"
          carregando={pendente}
        >
          {temAparelho ? "Parear outro aparelho" : "Gerar código de pareamento"}
        </Botao>
      </form>
      {retorno?.codigo ? (
        <div
          role="status"
          className="border-line bg-surface-2 rounded-lg border p-4"
        >
          <p className="text-ink-2 text-sm">
            Envie este código, do seu WhatsApp, para o número do Duke:
          </p>
          <p className="mt-2 font-mono text-[28px] leading-9 font-semibold tracking-[0.3em] tabular-nums">
            {retorno.codigo}
          </p>
          <p className="text-ink-3 mt-2 text-xs leading-[18px]">
            {retorno.validoAte
              ? `Vale até ${new Date(retorno.validoAte).toLocaleTimeString(
                  "pt-BR",
                  { hour: "2-digit", minute: "2-digit" },
                )}, `
              : "Vale por 10 minutos, "}
            uma vez só. Cinco tentativas erradas invalidam o código. Quando ele
            chegar, o Duke responde no WhatsApp que o aparelho foi pareado.
            {temAparelho &&
              " O aparelho atual continua valendo até o novo ser pareado."}
          </p>
        </div>
      ) : (
        retorno?.mensagem && (
          <p role="status" className="text-bad text-sm">
            {retorno.mensagem}
          </p>
        )
      )}
    </div>
  );
}
