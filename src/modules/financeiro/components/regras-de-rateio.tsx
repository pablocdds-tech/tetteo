"use client";

import { useActionState, useMemo, useRef, useState } from "react";

import { Botao } from "@/design-system/botao";
import { Campo } from "@/design-system/campo";

import {
  desativarRegraRateioAcao,
  salvarRegraRateioAcao,
  type EstadoRateio,
} from "../acoes-rateio";

const ESTILO_SELECT =
  "border-line-2 bg-surface text-ink focus:border-accent h-10 w-full rounded-md border px-3 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

type Centro = { id: string; nome: string };

type LinhaExibida = {
  id: string;
  pontosBase: number;
  centroCusto: { id: string; nome: string };
};

type Regra = {
  id: string;
  nome: string;
  ativa: boolean;
  linhas: LinhaExibida[];
};

type LinhaDoForm = {
  centroId: string;
  /** O que o usuário digita: porcentagem (70 ou 33,33). */
  percentualTexto: string;
};

function linhaVazia(): LinhaDoForm {
  return { centroId: "", percentualTexto: "" };
}

function somaPontos(linhas: LinhaDoForm[]): number {
  let soma = 0;
  for (const l of linhas) {
    const n = Number(l.percentualTexto.replace(",", "."));
    if (Number.isFinite(n) && n > 0) soma += Math.round(n * 100);
  }
  return soma;
}

/**
 * O cadastro das regras de rateio: lista as que já existem e um formulário
 * para criar uma nova. A soma dos % aparece em tempo real porque errar em
 * 1 centavo faz a regra ser recusada — avisar antes do envio economiza um
 * ciclo de erro.
 */
export function RegrasDeRateio({
  regras,
  centros,
}: {
  regras: Regra[];
  centros: Centro[];
}) {
  const [estado, salvar, salvando] = useActionState<EstadoRateio, FormData>(
    salvarRegraRateioAcao,
    {},
  );
  const form = useRef<HTMLFormElement>(null);

  const [linhas, setLinhas] = useState<LinhaDoForm[]>([
    linhaVazia(),
    linhaVazia(),
  ]);

  const pontosTotais = useMemo(() => somaPontos(linhas), [linhas]);
  const totalExato = pontosTotais === 10_000;

  function atualizarLinha(i: number, campo: keyof LinhaDoForm, valor: string) {
    setLinhas((atual) => {
      const copia = [...atual];
      copia[i] = { ...copia[i], [campo]: valor };
      return copia;
    });
  }

  function adicionarLinha() {
    setLinhas((atual) => [...atual, linhaVazia()]);
  }

  function removerLinha(i: number) {
    setLinhas((atual) =>
      atual.length <= 2 ? atual : atual.filter((_, j) => j !== i),
    );
  }

  return (
    <section>
      <h2 className="font-semibold">Regras de rateio</h2>
      <p className="text-ink-3 mt-1 text-sm">
        Divida uma despesa entre vários centros de custo pela mesma receita.
        Energia 70% cozinha / 30% salão vira uma regra reaproveitada em todo
        lançamento de energia.
      </p>

      {!centros.length && (
        <p className="bg-warn-sub text-warn mt-3 rounded-md px-3 py-2 text-sm">
          Cadastre pelo menos dois centros de custo antes de criar uma regra.
        </p>
      )}

      <div className="border-line divide-line mt-3 max-h-96 divide-y overflow-y-auto rounded-xl border">
        {regras.length === 0 && (
          <div className="text-ink-3 px-4 py-6 text-center text-sm">
            Nenhuma regra cadastrada ainda.
          </div>
        )}
        {regras.map((r) => (
          <div key={r.id} className="flex items-start gap-3 px-4 py-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{r.nome}</span>
              <span className="text-ink-3 mt-0.5 block text-xs">
                {r.linhas
                  .map(
                    (l) =>
                      `${l.centroCusto.nome} ${(l.pontosBase / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`,
                  )
                  .join(" · ")}
              </span>
            </span>
            {!r.ativa && (
              <span className="bg-surface-3 text-ink-2 rounded-full px-2 py-0.5 text-[10px] font-semibold">
                inativa
              </span>
            )}
            {r.ativa && (
              <form action={desativarRegraRateioAcao}>
                <input type="hidden" name="id" value={r.id} />
                <Botao peso="fantasma" tamanho="pequeno" type="submit">
                  ✕
                </Botao>
              </form>
            )}
          </div>
        ))}
      </div>

      <form
        ref={form}
        action={(d) => {
          salvar(d);
          if (estado.ok === undefined) {
            // Será preenchido pelo useActionState após a ação; o reset vem
            // depois do próximo render via effect — aqui só preparamos para
            // ele acontecer.
          }
          form.current?.reset();
          setLinhas([linhaVazia(), linhaVazia()]);
        }}
        className="border-line bg-surface-2 mt-3 flex flex-col gap-3 rounded-xl border p-4"
      >
        <Campo
          rotulo="Nome da regra"
          name="nome"
          placeholder="Ex.: Energia elétrica 70/30"
          required
        />

        <div className="flex flex-col gap-2">
          <span className="text-ink-2 text-sm font-semibold">Como dividir</span>
          {linhas.map((linha, i) => (
            <div key={i} className="flex items-end gap-2">
              <div className="flex-1">
                <label
                  htmlFor={`centro-${i}`}
                  className="text-ink-3 mb-1 block text-xs"
                >
                  Centro de custo
                </label>
                <select
                  id={`centro-${i}`}
                  name="centroCustoId"
                  value={linha.centroId}
                  onChange={(e) =>
                    atualizarLinha(i, "centroId", e.target.value)
                  }
                  className={ESTILO_SELECT}
                  required
                >
                  <option value="">Escolha...</option>
                  {centros.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-28">
                <label
                  htmlFor={`pontos-${i}`}
                  className="text-ink-3 mb-1 block text-xs"
                >
                  % da regra
                </label>
                <input
                  id={`pontos-${i}`}
                  name="pontosBase"
                  value={linha.percentualTexto}
                  onChange={(e) =>
                    atualizarLinha(i, "percentualTexto", e.target.value)
                  }
                  inputMode="decimal"
                  placeholder="Ex.: 70"
                  className={ESTILO_SELECT}
                  required
                />
              </div>
              <Botao
                peso="fantasma"
                tamanho="pequeno"
                type="button"
                onClick={() => removerLinha(i)}
                disabled={linhas.length <= 2}
              >
                ✕
              </Botao>
            </div>
          ))}
          <div>
            <Botao
              peso="fantasma"
              tamanho="pequeno"
              type="button"
              onClick={adicionarLinha}
            >
              + outro centro
            </Botao>
          </div>
          <div
            className={`text-sm font-semibold ${totalExato ? "text-ok" : "text-warn"}`}
            aria-live="polite"
          >
            Soma:{" "}
            {(pontosTotais / 100).toLocaleString("pt-BR", {
              maximumFractionDigits: 2,
            })}
            %{totalExato ? " ✓" : " — precisa dar 100% exato"}
          </div>
        </div>

        {estado.erro && (
          <p className="bg-bad-sub text-bad rounded-md px-3 py-2 text-sm">
            {estado.erro}
          </p>
        )}
        {estado.ok && (
          <p className="bg-ok-sub text-ok rounded-md px-3 py-2 text-sm">
            {estado.ok}
          </p>
        )}

        <div>
          <Botao
            type="submit"
            peso="secundario"
            tamanho="pequeno"
            carregando={salvando}
            disabled={!centros.length || !totalExato}
          >
            Salvar regra
          </Botao>
        </div>
      </form>
    </section>
  );
}
