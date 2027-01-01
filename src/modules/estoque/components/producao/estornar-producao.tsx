"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";

import { Botao } from "@/design-system/botao";

import { estornarProducaoAcao } from "../../acoes-da-producao";

/**
 * ESTORNAR UMA PRODUÇÃO.
 *
 * Estornar mexe no saldo e no custo de dois insumos de uma vez, então pede
 * duas coisas antes: uma janela que diz o que vai acontecer, e o motivo por
 * escrito. Nada é apagado — o histórico mostra a produção como estornada.
 *
 * `<dialog>` nativo: prende o foco, fecha no Esc e devolve o foco ao botão
 * sem uma linha de código para isso.
 */
export function EstornarProducao({
  producaoId,
  resumo,
}: {
  producaoId: string;
  resumo: string;
}) {
  const id = useId();
  const router = useRouter();
  const dialogo = useRef<HTMLDialogElement>(null);
  const enviando = useRef(false);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function estornar() {
    if (enviando.current) return;
    if (motivo.trim().length < 3) {
      setErro("Diga por que a produção está sendo estornada.");
      return;
    }
    enviando.current = true;
    setSalvando(true);
    setErro(null);
    try {
      const resposta = await estornarProducaoAcao(producaoId, motivo);
      if (!resposta.ok) {
        setErro(resposta.erro);
        return;
      }
      dialogo.current?.close();
      router.refresh();
    } catch {
      setErro("Sem resposta do servidor. Tente de novo.");
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  return (
    <>
      <Botao
        type="button"
        peso="secundario"
        tamanho="pequeno"
        className="max-md:h-11"
        onClick={() => {
          setErro(null);
          dialogo.current?.showModal();
        }}
      >
        Estornar
      </Botao>

      <dialog
        ref={dialogo}
        aria-labelledby={id}
        className="bg-surface text-ink border-line m-auto w-[min(calc(100%-2rem),28rem)] rounded-2xl border p-0 shadow-[var(--shadow-flutuante)]"
      >
        <form
          onSubmit={(evento) => {
            evento.preventDefault();
            void estornar();
          }}
        >
          <div className="p-5">
            <h2
              id={id}
              className="text-[18px] leading-6 font-semibold tracking-tight"
            >
              Estornar esta produção?
            </h2>
            <p className="text-ink-2 mt-2 text-sm leading-5">
              {resumo}. O que entrou volta para o estoque, o que saiu é
              retirado, e o custo médio é recalculado. A produção continua no
              histórico, marcada como estornada.
            </p>

            <label
              htmlFor={`${id}-motivo`}
              className="text-ink-2 mt-4 block text-sm leading-5 font-semibold"
            >
              Por quê
            </label>
            <textarea
              id={`${id}-motivo`}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={2}
              maxLength={400}
              placeholder="Ex.: lançada duas vezes"
              className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent mt-1.5 w-full rounded-md border px-3 py-2 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
            />
            {erro && (
              <p role="alert" className="text-bad mt-2 text-sm leading-5">
                {erro}
              </p>
            )}
          </div>

          <div className="border-line bg-surface-2 flex flex-wrap justify-end gap-2 border-t px-5 py-3">
            <Botao
              type="button"
              peso="secundario"
              className="max-md:h-11"
              onClick={() => dialogo.current?.close()}
            >
              Voltar
            </Botao>
            <Botao
              type="submit"
              peso="destrutivo"
              className="max-md:h-11"
              carregando={salvando}
            >
              Estornar produção
            </Botao>
          </div>
        </form>
      </dialog>
    </>
  );
}
