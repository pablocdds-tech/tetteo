"use client";

import { useId, useMemo, useRef, useState } from "react";

import { Icone } from "@/design-system/icones";
import { formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

/**
 * BUSCAR UM PRODUTO DIGITANDO.
 *
 * A lista da loja tem centenas de insumos, e um `<select>` com centenas de
 * linhas é uma roleta no celular. Aqui a pessoa digita "mus" e toca em
 * "Mussarela" — dois gestos, com o teclado que ela já abriu.
 *
 * É uma caixa de combinação de verdade (`role="combobox"` + `listbox`): anda
 * pelas setas, escolhe com Enter, fecha com Esc, e o leitor de tela anuncia
 * a opção ativa. A busca ignora acento e maiúscula — ninguém digita "açúcar"
 * com cedilha no balcão.
 */

export type InsumoDaBusca = {
  id: string;
  nome: string;
  categoria: string | null;
  rotulo: string;
  /** Saldo por lugar, em milésimos. */
  saldos?: Record<string, number>;
};

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();

/** Quantas opções aparecem de uma vez. Mais que isso, a pessoa digita mais. */
const MAXIMO = 8;

export function BuscaDeInsumo({
  rotulo,
  rotuloOculto = false,
  insumos,
  valor,
  aoEscolher,
  ocultar,
  localId,
  placeholder = "Digite para buscar",
  erro,
  focarAoMontar = false,
}: {
  rotulo: string;
  /** O rótulo continua existindo para o leitor de tela; só não ocupa a linha. */
  rotuloOculto?: boolean;
  insumos: InsumoDaBusca[];
  valor: string | null;
  aoEscolher: (id: string | null) => void;
  /** Insumos que não podem ser escolhidos aqui (já estão em outra linha). */
  ocultar?: ReadonlySet<string>;
  /** Com o lugar, cada opção mostra quanto o sistema acha que há ali. */
  localId?: string | null;
  placeholder?: string;
  erro?: string;
  focarAoMontar?: boolean;
}) {
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);
  const escolhido = valor ? insumos.find((i) => i.id === valor) : undefined;

  const [texto, setTexto] = useState("");
  const [aberta, setAberta] = useState(false);
  const [ativa, setAtiva] = useState(0);

  // Com um insumo escolhido e a lista fechada, o campo mostra o nome dele.
  // Ao digitar, a escolha é desfeita e o texto volta a ser uma busca.
  const exibido = escolhido && !aberta ? escolhido.nome : texto;

  const opcoes = useMemo(() => {
    const termo = normalizar(texto);
    return insumos
      .filter((i) => !ocultar?.has(i.id) || i.id === valor)
      .filter((i) => termo === "" || normalizar(i.nome).includes(termo))
      .slice(0, MAXIMO);
  }, [insumos, ocultar, texto, valor]);

  const total = useMemo(() => {
    const termo = normalizar(texto);
    return insumos.filter(
      (i) =>
        (!ocultar?.has(i.id) || i.id === valor) &&
        (termo === "" || normalizar(i.nome).includes(termo)),
    ).length;
  }, [insumos, ocultar, texto, valor]);

  function escolher(insumoId: string) {
    aoEscolher(insumoId);
    setTexto("");
    setAberta(false);
  }

  const idDaOpcao = (indice: number) => `${id}-opcao-${indice}`;

  return (
    <div className="relative flex w-full min-w-0 flex-col gap-1.5">
      <label
        htmlFor={id}
        className={
          rotuloOculto
            ? "sr-only"
            : "text-ink-2 text-sm leading-5 font-semibold"
        }
      >
        {rotulo}
      </label>

      <div className="relative">
        <Icone
          nome="lupa"
          tamanho={18}
          className="text-ink-3 pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
        />
        <input
          id={id}
          ref={campo}
          role="combobox"
          aria-expanded={aberta}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={
            aberta && opcoes.length > 0 ? idDaOpcao(ativa) : undefined
          }
          aria-invalid={erro ? true : undefined}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          autoFocus={focarAoMontar}
          value={exibido}
          placeholder={placeholder}
          onFocus={(evento) => {
            setAberta(true);
            setAtiva(0);
            evento.currentTarget.select();
          }}
          // O clique numa opção acontece ANTES deste blur fechar a lista: as
          // opções seguram o foco no campo com `onMouseDown`.
          onBlur={() => {
            setAberta(false);
            setTexto("");
          }}
          onChange={(evento) => {
            if (valor) aoEscolher(null);
            setTexto(evento.target.value);
            setAberta(true);
            setAtiva(0);
          }}
          onKeyDown={(evento) => {
            if (evento.key === "ArrowDown") {
              evento.preventDefault();
              setAberta(true);
              setAtiva((a) => Math.min(a + 1, Math.max(opcoes.length - 1, 0)));
            } else if (evento.key === "ArrowUp") {
              evento.preventDefault();
              setAtiva((a) => Math.max(a - 1, 0));
            } else if (evento.key === "Enter") {
              // Enter com a lista aberta ESCOLHE; nunca envia o formulário
              // com meio nome digitado.
              if (aberta && opcoes[ativa]) {
                evento.preventDefault();
                escolher(opcoes[ativa].id);
              }
            } else if (evento.key === "Escape" && aberta) {
              evento.preventDefault();
              setAberta(false);
              setTexto("");
            }
          }}
          className={`bg-surface text-ink placeholder:text-ink-3 h-12 w-full rounded-md border pr-3 pl-10 text-base transition-[border-color,box-shadow] duration-150 focus:outline-none ${
            erro
              ? "border-bad focus:shadow-[0_0_0_3px_var(--bad-sub)]"
              : "border-line-2 focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-sub)]"
          }`}
        />
      </div>

      {aberta && (
        <ul
          id={`${id}-lista`}
          role="listbox"
          aria-label={rotulo}
          className="border-line-2 bg-surface absolute top-full right-0 left-0 z-30 mt-1 max-h-[60vh] overflow-y-auto rounded-lg border py-1 shadow-[var(--shadow-flutuante)]"
        >
          {opcoes.length === 0 ? (
            <li className="text-ink-3 px-3 py-3 text-sm leading-5">
              Nenhum produto com esse nome. Confira a grafia ou cadastre o
              insumo no Cardápio.
            </li>
          ) : (
            opcoes.map((opcao, indice) => {
              const saldo =
                localId && opcao.saldos ? opcao.saldos[localId] : undefined;
              return (
                <li
                  key={opcao.id}
                  id={idDaOpcao(indice)}
                  role="option"
                  aria-selected={indice === ativa}
                  onMouseDown={(evento) => evento.preventDefault()}
                  onMouseEnter={() => setAtiva(indice)}
                  onClick={() => escolher(opcao.id)}
                  className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 ${
                    indice === ativa ? "bg-accent-sub" : ""
                  }`}
                >
                  <span className="min-w-0">
                    <span className="text-ink block truncate text-base leading-6 md:text-sm md:leading-5">
                      {opcao.nome}
                    </span>
                    {opcao.categoria && (
                      <span className="text-ink-3 block truncate text-xs leading-[18px]">
                        {opcao.categoria}
                      </span>
                    )}
                  </span>
                  <span className="text-ink-3 flex-none text-xs leading-[18px] tabular-nums">
                    {saldo === undefined
                      ? sigla(opcao.rotulo)
                      : `${formatarQuantidade(saldo / 1000)} ${sigla(opcao.rotulo)}`}
                  </span>
                </li>
              );
            })
          )}
          {total > opcoes.length && (
            <li className="text-ink-3 border-line border-t px-3 py-2 text-xs leading-[18px]">
              Mostrando {opcoes.length} de {total}. Continue digitando.
            </li>
          )}
        </ul>
      )}

      {erro && <span className="text-bad text-sm leading-5">{erro}</span>}
    </div>
  );
}
