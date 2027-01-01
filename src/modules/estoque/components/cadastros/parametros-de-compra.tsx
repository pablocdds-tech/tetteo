"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Botao } from "@/design-system/botao";
import { Icone } from "@/design-system/icones";

import { salvarParametrosDeCompraAcao } from "../../acoes-dos-cadastros";
import { PADROES_DE_COMPRA } from "../../schemas/sugestao-de-compra";

/**
 * PRAZO DE ENTREGA E COBERTURA — os dois números que a sugestão de compra
 * pergunta a cada insumo. Em branco vale o padrão, e o campo mostra qual é.
 */

const CAMPO =
  "border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-11 w-full rounded-md border px-3 text-base tabular-nums focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

export function ParametrosDeCompra({
  insumoId,
  atual,
  podeEditar,
}: {
  insumoId: string;
  atual: { prazoEntregaDias: number | null; coberturaDias: number | null };
  podeEditar: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [prazo, setPrazo] = useState(atual.prazoEntregaDias?.toString() ?? "");
  const [cobertura, setCobertura] = useState(
    atual.coberturaDias?.toString() ?? "",
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  const prazoEmUso =
    atual.prazoEntregaDias ?? PADROES_DE_COMPRA.prazoEntregaDias;
  const coberturaEmUso = atual.coberturaDias ?? PADROES_DE_COMPRA.coberturaDias;

  if (!podeEditar) {
    return (
      <p className="text-ink-2 text-sm leading-5">
        Entrega em {prazoEmUso} {prazoEmUso === 1 ? "dia" : "dias"}
        {atual.prazoEntregaDias === null ? " (padrão)" : ""} · estoque para{" "}
        {coberturaEmUso} {coberturaEmUso === 1 ? "dia" : "dias"}
        {atual.coberturaDias === null ? " (padrão)" : ""}.
      </p>
    );
  }

  const ler = (texto: string) => {
    const limpo = texto.trim();
    if (limpo === "") return null;
    return /^\d{1,3}$/.test(limpo) ? Number(limpo) : Number.NaN;
  };

  async function salvar() {
    setSalvo(false);
    const prazoEntregaDias = ler(prazo);
    const coberturaDias = ler(cobertura);
    if (Number.isNaN(prazoEntregaDias) || Number.isNaN(coberturaDias)) {
      setErro(
        "Use números inteiros de dias, ou deixe em branco para o padrão.",
      );
      return;
    }
    setSalvando(true);
    setErro(null);
    const resposta = await salvarParametrosDeCompraAcao(insumoId, {
      prazoEntregaDias,
      coberturaDias,
    });
    setSalvando(false);
    if (!resposta.ok) {
      setErro(resposta.erro);
      return;
    }
    setSalvo(true);
    router.refresh();
  }

  return (
    <form
      noValidate
      onSubmit={(evento) => {
        evento.preventDefault();
        void salvar();
      }}
      className="flex min-w-0 flex-col gap-3"
    >
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor={`${id}-prazo`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Prazo de entrega (dias)
          </label>
          <input
            id={`${id}-prazo`}
            value={prazo}
            onChange={(e) => {
              setPrazo(e.target.value);
              setSalvo(false);
            }}
            inputMode="numeric"
            autoComplete="off"
            placeholder={`padrão: ${PADROES_DE_COMPRA.prazoEntregaDias}`}
            className={CAMPO}
          />
          <span className="text-ink-3 text-xs leading-[18px]">
            Do pedido até a mercadoria chegar.
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor={`${id}-cobertura`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Cobertura desejada (dias)
          </label>
          <input
            id={`${id}-cobertura`}
            value={cobertura}
            onChange={(e) => {
              setCobertura(e.target.value);
              setSalvo(false);
            }}
            inputMode="numeric"
            autoComplete="off"
            placeholder={`padrão: ${PADROES_DE_COMPRA.coberturaDias}`}
            className={CAMPO}
          />
          <span className="text-ink-3 text-xs leading-[18px]">
            Para quantos dias de consumo se quer estoque depois que chega.
          </span>
        </div>
      </div>

      {erro && (
        <p role="alert" className="text-bad text-sm leading-5">
          {erro}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Botao type="submit" carregando={salvando} className="h-11">
          Salvar prazo e cobertura
        </Botao>
        <span role="status" className="text-sm leading-5">
          {salvo && (
            <span className="text-ok inline-flex items-center gap-1.5 font-semibold">
              <Icone nome="check" tamanho={16} /> Salvo
            </span>
          )}
        </span>
      </div>
    </form>
  );
}
