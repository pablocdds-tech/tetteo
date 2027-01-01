"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";

import { Botao } from "@/design-system/botao";

import { fecharSemanaAcao, reabrirSemanaAcao } from "../../acoes-do-cmv";

/**
 * Fechar e reabrir a semana.
 *
 * As duas ações pedem confirmação: fechar congela o número; reabrir desfaz
 * isso e exige o porquê. Um `ref` trava o segundo clique antes de o React
 * redesenhar o botão.
 */
export function FecharSemana({
  semana,
  situacao,
  estimado,
  travado,
}: {
  semana: string;
  situacao: "ABERTA" | "FECHADA" | "REABERTA" | "EM_ANDAMENTO";
  /** O CMV desta semana é estimado: fechar pede ciência disso. */
  estimado: boolean;
  /** Há pendência que impede fechar. */
  travado: boolean;
}) {
  const router = useRouter();
  const dialogo = useRef<HTMLDialogElement>(null);
  const emVoo = useRef(false);
  const id = useId();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ciente, setCiente] = useState(false);
  const [motivo, setMotivo] = useState("");

  const executar = async (
    acao: () => Promise<{ ok: true } | { ok: false; erro: string }>,
  ) => {
    if (emVoo.current) return;
    emVoo.current = true;
    setOcupado(true);
    setErro(null);
    try {
      const r = await acao();
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      dialogo.current?.close();
      router.refresh();
    } catch {
      setErro("Sem conexão agora. Nada foi alterado.");
    } finally {
      emVoo.current = false;
      setOcupado(false);
    }
  };

  if (situacao === "EM_ANDAMENTO") {
    return (
      <p className="text-ink-2 text-sm leading-5">
        A semana ainda está em andamento. Ela pode ser fechada depois da virada.
      </p>
    );
  }

  const fechada = situacao === "FECHADA";

  return (
    <div>
      <Botao
        type="button"
        peso={fechada ? "secundario" : "primario"}
        className="h-11"
        disabled={!fechada && travado}
        onClick={() => dialogo.current?.showModal()}
      >
        {fechada ? "Reabrir a semana" : "Aprovar o fechamento"}
      </Botao>
      {!fechada && travado && (
        <p className="text-ink-2 mt-2 text-sm leading-5">
          Resolva as pendências marcadas acima para liberar o fechamento.
        </p>
      )}

      <dialog
        ref={dialogo}
        aria-labelledby={id}
        className="bg-surface text-ink border-line m-auto w-[min(calc(100%-2rem),30rem)] rounded-2xl border p-0 shadow-[var(--shadow-flutuante)]"
      >
        <div className="p-5">
          <h2
            id={id}
            className="text-[18px] leading-6 font-semibold tracking-tight"
          >
            {fechada ? "Reabrir esta semana?" : "Fechar esta semana?"}
          </h2>
          {fechada ? (
            <>
              <p className="text-ink-2 mt-2 text-sm leading-5">
                O número fechado fica guardado no histórico. A semana volta a
                mostrar o cálculo de agora, e fecha de novo como uma versão
                nova.
              </p>
              <label
                htmlFor={`${id}-motivo`}
                className="text-ink mt-4 block text-sm leading-5 font-medium"
              >
                Por que está sendo reaberta?
              </label>
              <textarea
                id={`${id}-motivo`}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                rows={2}
                maxLength={400}
                placeholder="Ex.: nota do fornecedor lançada com atraso"
                className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent mt-1 w-full rounded-md border px-3 py-2 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
              />
            </>
          ) : (
            <>
              <p className="text-ink-2 mt-2 text-sm leading-5">
                O CMV desta semana fica registrado como está. O que for lançado
                depois aparece como diferença, e só entra se a semana for
                reaberta.
              </p>
              {estimado && (
                <label className="border-warn/30 bg-warn-sub text-ink mt-4 flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm leading-5">
                  <input
                    type="checkbox"
                    checked={ciente}
                    onChange={(e) => setCiente(e.target.checked)}
                    className="accent-accent mt-0.5 size-5 flex-none"
                  />
                  <span>
                    Sei que este CMV é <strong>estimado</strong> — falta
                    contagem de alguns itens — e quero fechar assim. Ele fica
                    registrado como estimado, não como real.
                  </span>
                </label>
              )}
            </>
          )}
          {erro && (
            <p
              role="alert"
              className="bg-bad-sub text-bad mt-3 rounded-md px-3 py-2 text-sm leading-5"
            >
              {erro}
            </p>
          )}
        </div>
        <div className="border-line bg-surface-2 flex flex-wrap justify-end gap-2 border-t px-5 py-3">
          <Botao
            type="button"
            peso="secundario"
            className="h-11"
            disabled={ocupado}
            onClick={() => dialogo.current?.close()}
          >
            Voltar
          </Botao>
          <Botao
            type="button"
            className="h-11"
            carregando={ocupado}
            disabled={fechada ? motivo.trim().length < 5 : estimado && !ciente}
            onClick={() =>
              void executar(() =>
                fechada
                  ? reabrirSemanaAcao(semana, motivo)
                  : fecharSemanaAcao(semana, ciente),
              )
            }
          >
            {fechada ? "Reabrir" : "Fechar a semana"}
          </Botao>
        </div>
      </dialog>
    </div>
  );
}
