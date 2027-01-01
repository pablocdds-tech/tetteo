"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Botao } from "@/design-system/botao";
import { Icone } from "@/design-system/icones";

import { salvarToleranciaAcao } from "../../acoes-dos-cadastros";
import type { Tolerancia } from "../../schemas/conferencia";
import {
  descreverTolerancia,
  lerTolerancia,
  toleranciaParaCampos,
} from "../../schemas/tolerancia";

/**
 * A TOLERÂNCIA DE UM INSUMO OU DE UMA CATEGORIA.
 *
 * Três campos opcionais — quantidade, % e R$. Vazio é "este limite não
 * existe", e a tela diz isso: um campo em branco não é zero. Os três vazios
 * apagam a regra, e o item volta a seguir o nível de baixo.
 *
 * Quem não pode cadastrar (`estoque.conferir`) vê a regra escrita, sem campos.
 */

const CAMPO =
  "border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-11 w-full rounded-md border px-3 text-base tabular-nums focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

export function FormularioDeTolerancia({
  alvo,
  atual,
  unidade,
  herdada,
  podeEditar,
}: {
  alvo: { insumoId: string } | { categoria: string };
  atual: Tolerancia | null;
  /** A sigla do insumo ("kg"). `null` na categoria: cada insumo tem a sua. */
  unidade: string | null;
  /** O que vale quando esta regra está vazia — uma frase pronta. */
  herdada: string;
  podeEditar: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const inicial = toleranciaParaCampos(atual);
  const [quantidade, setQuantidade] = useState(inicial.quantidade);
  const [percentual, setPercentual] = useState(inicial.percentual);
  const [valor, setValor] = useState(inicial.valor);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  if (!podeEditar) {
    return (
      <p className="text-ink-2 text-sm leading-5">
        {atual ? descreverTolerancia(atual, unidade) : herdada}
      </p>
    );
  }

  const lida = lerTolerancia({ quantidade, percentual, valor });
  const vazia = quantidade.trim() + percentual.trim() + valor.trim() === "";

  async function salvar() {
    setSalvo(false);
    if (!lida.ok) {
      setErro(lida.erro);
      return;
    }
    setSalvando(true);
    setErro(null);
    const resposta = await salvarToleranciaAcao({
      alvo,
      quantidade,
      percentual,
      valor,
    });
    setSalvando(false);
    if (!resposta.ok) {
      setErro(resposta.erro);
      return;
    }
    setSalvo(true);
    router.refresh();
  }

  const campo = (
    chave: string,
    rotulo: string,
    sufixo: string,
    valorDoCampo: string,
    mudar: (v: string) => void,
  ) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label
        htmlFor={`${id}-${chave}`}
        className="text-ink-2 text-sm leading-5 font-semibold"
      >
        {rotulo}
      </label>
      <div className="relative">
        <input
          id={`${id}-${chave}`}
          value={valorDoCampo}
          onChange={(e) => {
            mudar(e.target.value);
            setSalvo(false);
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder="sem limite"
          className={`${CAMPO} pr-12`}
        />
        <span className="text-ink-2 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm font-semibold">
          {sufixo}
        </span>
      </div>
    </div>
  );

  return (
    <form
      noValidate
      onSubmit={(evento) => {
        evento.preventDefault();
        void salvar();
      }}
      className="flex min-w-0 flex-col gap-3"
    >
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
        {campo(
          "quantidade",
          "Em quantidade",
          unidade ?? "un.",
          quantidade,
          setQuantidade,
        )}
        {campo("percentual", "Em percentual", "%", percentual, setPercentual)}
        {campo("valor", "Em reais", "R$", valor, setValor)}
      </div>

      <p className="text-ink-2 text-sm leading-5">
        {!lida.ok ? (
          <span className="text-bad">{lida.erro}</span>
        ) : vazia ? (
          <>Sem regra própria. {herdada}</>
        ) : (
          <>
            Diferença aceita sem justificativa:{" "}
            <strong className="text-ink font-semibold">
              {descreverTolerancia(lida.tolerancia, unidade)}
            </strong>
            . Precisa caber em todos os limites preenchidos.
          </>
        )}
      </p>

      {erro && (
        <p role="alert" className="text-bad text-sm leading-5">
          {erro}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Botao type="submit" carregando={salvando} className="h-11">
          {vazia && atual ? "Remover a regra" : "Salvar tolerância"}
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
