"use client";

import { useId, useMemo, useState } from "react";

/**
 * ESCOLHER VÁRIOS PRODUTOS, COM BUSCA.
 *
 * Para a rotina dos "críticos do dia": dez produtos entre trezentos. A busca
 * filtra a lista; o que já foi marcado fica num resumo em cima, para a
 * pessoa ver o que escolheu mesmo depois de trocar a busca.
 *
 * Os escolhidos viajam como campos ocultos (`insumoIds`), e não como as
 * caixas da lista: a lista mostra só o que a busca deixou passar, e um item
 * marcado que saiu da vista não pode sair do envio.
 */

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();

const MAXIMO = 40;

export function SelecaoDeProdutos({
  insumos,
  erro,
  nome = "insumoIds",
}: {
  insumos: { id: string; nome: string; categoria: string | null }[];
  erro?: string;
  nome?: string;
}) {
  const id = useId();
  const [busca, setBusca] = useState("");
  const [escolhidos, setEscolhidos] = useState<ReadonlySet<string>>(new Set());

  const visiveis = useMemo(() => {
    const termo = normalizar(busca);
    return insumos.filter(
      (i) =>
        termo === "" ||
        normalizar(i.nome).includes(termo) ||
        normalizar(i.categoria ?? "").includes(termo),
    );
  }, [insumos, busca]);

  const alternar = (insumoId: string) =>
    setEscolhidos((atual) => {
      const novo = new Set(atual);
      if (novo.has(insumoId)) novo.delete(insumoId);
      else novo.add(insumoId);
      return novo;
    });

  const nomes = insumos.filter((i) => escolhidos.has(i.id));

  return (
    <fieldset className="min-w-0">
      <legend className="text-ink-2 text-sm font-semibold">
        Produtos escolhidos
      </legend>
      <p className="text-ink-3 mt-0.5 text-sm">
        Opcional. Marcando produtos, a folha tem exatamente eles — ignora o
        lugar e as categorias.
      </p>

      {[...escolhidos].map((insumoId) => (
        <input key={insumoId} type="hidden" name={nome} value={insumoId} />
      ))}

      <p
        aria-live="polite"
        className="text-ink mt-2 text-sm leading-5 font-medium"
      >
        {nomes.length === 0
          ? "Nenhum produto marcado."
          : `${nomes.length} ${nomes.length === 1 ? "marcado" : "marcados"}: ${nomes
              .slice(0, 6)
              .map((i) => i.nome)
              .join(
                ", ",
              )}${nomes.length > 6 ? ` e mais ${nomes.length - 6}` : ""}`}
        {nomes.length > 0 && (
          <>
            {" "}
            <button
              type="button"
              onClick={() => setEscolhidos(new Set())}
              className="text-accent focus-visible:outline-accent rounded-sm font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
            >
              Limpar
            </button>
          </>
        )}
      </p>

      <label htmlFor={`${id}-busca`} className="sr-only">
        Buscar produto para marcar
      </label>
      <input
        id={`${id}-busca`}
        type="search"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        // Enter na busca não envia a rotina pela metade.
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        autoComplete="off"
        placeholder="Buscar por nome ou categoria"
        className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent mt-2 h-11 w-full rounded-md border px-3 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none md:h-10"
      />

      <div className="border-line divide-line mt-2 max-h-64 divide-y overflow-y-auto rounded-xl border">
        {visiveis.length === 0 ? (
          <p className="text-ink-3 px-3 py-3 text-sm">
            Nenhum produto com esse nome.
          </p>
        ) : (
          visiveis.slice(0, MAXIMO).map((i) => (
            <label
              key={i.id}
              className="hover:bg-surface-2 flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm leading-5"
            >
              <input
                type="checkbox"
                checked={escolhidos.has(i.id)}
                onChange={() => alternar(i.id)}
                className="accent-accent size-5 flex-none"
              />
              <span className="min-w-0">
                <span className="text-ink block truncate">{i.nome}</span>
                {i.categoria && (
                  <span className="text-ink-3 block truncate text-xs leading-[18px]">
                    {i.categoria}
                  </span>
                )}
              </span>
            </label>
          ))
        )}
        {visiveis.length > MAXIMO && (
          <p className="text-ink-3 px-3 py-2 text-xs leading-[18px]">
            Mostrando {MAXIMO} de {visiveis.length}. Use a busca para achar os
            demais.
          </p>
        )}
      </div>

      {erro && <p className="text-bad mt-1.5 text-sm">{erro}</p>}
    </fieldset>
  );
}
