"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";

import {
  definirLugarAtivoAcao,
  moverLugarAcao,
  salvarLugarAcao,
  type RespostaDoCadastro,
} from "../../acoes-dos-cadastros";
import type { LugarDoEstoque } from "../../services/lugares";

/**
 * O CADASTRO DOS LUGARES DO ESTOQUE, na ordem em que se conta.
 *
 * Mover é por botão, e não por arraste: no celular o arraste disputa com a
 * rolagem, e pelo teclado ele não existe.
 */

const CAMPO =
  "border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-11 w-full rounded-md border px-3 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

const BOTAO_DE_MOVER =
  "text-ink-2 hover:bg-surface-2 hover:text-ink focus-visible:outline-accent grid size-11 place-items-center rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] disabled:cursor-not-allowed disabled:opacity-30 md:size-9";

export function CadastroDeLugares({
  lugares,
  podeEditar,
}: {
  lugares: LugarDoEstoque[];
  podeEditar: boolean;
}) {
  const router = useRouter();
  /** O id em edição; "" é o formulário de lugar novo. */
  const [editando, setEditando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const ativos = lugares.filter((l) => l.ativo);

  async function fazer(chave: string, acao: Promise<RespostaDoCadastro>) {
    setErro(null);
    setOcupado(chave);
    try {
      const resposta = await acao;
      if (!resposta.ok) setErro(resposta.erro);
      else router.refresh();
    } catch {
      setErro("Sem resposta do servidor. Tente de novo.");
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {erro && (
        <p
          role="alert"
          className="bg-bad-sub text-bad rounded-md px-3 py-2 text-sm leading-5"
        >
          {erro}
        </p>
      )}

      {lugares.length > 0 && (
        <ol className="border-line bg-surface divide-line divide-y rounded-lg border">
          {lugares.map((lugar) => {
            const posicao = ativos.findIndex((l) => l.id === lugar.id);
            return (
              <li key={lugar.id} className="min-w-0 px-4 py-3">
                {editando === lugar.id ? (
                  <Formulario
                    lugar={lugar}
                    aoFechar={(salvou) => {
                      setEditando(null);
                      if (salvou) router.refresh();
                    }}
                  />
                ) : (
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                    {podeEditar && lugar.ativo && (
                      <div className="-ml-2 flex flex-none">
                        <button
                          type="button"
                          aria-label={`Contar ${lugar.nome} antes`}
                          disabled={posicao === 0 || ocupado !== null}
                          onClick={() =>
                            void fazer(
                              lugar.id,
                              moverLugarAcao({
                                id: lugar.id,
                                sentido: "subir",
                              }),
                            )
                          }
                          className={BOTAO_DE_MOVER}
                        >
                          <span className="rotate-180">
                            <Icone nome="seta-baixo" tamanho={18} />
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Contar ${lugar.nome} depois`}
                          disabled={
                            posicao === ativos.length - 1 || ocupado !== null
                          }
                          onClick={() =>
                            void fazer(
                              lugar.id,
                              moverLugarAcao({
                                id: lugar.id,
                                sentido: "descer",
                              }),
                            )
                          }
                          className={BOTAO_DE_MOVER}
                        >
                          <Icone nome="seta-baixo" tamanho={18} />
                        </button>
                      </div>
                    )}
                    <div className="min-w-0 flex-1 basis-40">
                      <p
                        className={`text-sm leading-5 font-semibold break-words ${lugar.ativo ? "text-ink" : "text-ink-3"}`}
                      >
                        {lugar.nome}
                      </p>
                      <p className="text-ink-3 text-xs leading-[18px] tabular-nums">
                        {lugar.insumos}{" "}
                        {lugar.insumos === 1 ? "insumo" : "insumos"}
                      </p>
                    </div>
                    {!lugar.ativo && <Etiqueta>Desativado</Etiqueta>}
                    {podeEditar && (
                      <div className="flex flex-wrap gap-2">
                        {lugar.ativo && (
                          <button
                            type="button"
                            onClick={() => {
                              setErro(null);
                              setEditando(lugar.id);
                            }}
                            aria-label={`Renomear ${lugar.nome}`}
                            className={`${estiloDeBotao("secundario", "medio")} h-11 md:h-9 md:text-sm`}
                          >
                            Renomear
                          </button>
                        )}
                        <Botao
                          type="button"
                          peso="fantasma"
                          disabled={ocupado !== null}
                          onClick={() =>
                            void fazer(
                              lugar.id,
                              definirLugarAtivoAcao({
                                id: lugar.id,
                                ativo: !lugar.ativo,
                              }),
                            )
                          }
                          aria-label={`${lugar.ativo ? "Desativar" : "Reativar"} ${lugar.nome}`}
                          className="h-11 md:h-9 md:text-sm"
                        >
                          {lugar.ativo ? "Desativar" : "Reativar"}
                        </Botao>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {podeEditar &&
        (editando === "" ? (
          <div className="border-line bg-surface rounded-lg border p-4">
            <Formulario
              lugar={null}
              aoFechar={(salvou) => {
                setEditando(null);
                if (salvou) router.refresh();
              }}
            />
          </div>
        ) : (
          <Botao
            type="button"
            onClick={() => {
              setErro(null);
              setEditando("");
            }}
            className="h-11 self-start"
          >
            Novo lugar
          </Botao>
        ))}
    </div>
  );
}

function Formulario({
  lugar,
  aoFechar,
}: {
  lugar: LugarDoEstoque | null;
  aoFechar: (salvou: boolean) => void;
}) {
  const id = useId();
  const [nome, setNome] = useState(lugar?.nome ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      const resposta = await salvarLugarAcao({ id: lugar?.id ?? null, nome });
      if (resposta.ok) {
        aoFechar(true);
        return;
      }
      setErro(resposta.erro);
    } catch {
      setErro("Sem resposta do servidor. Tente de novo.");
    }
    setSalvando(false);
  }

  return (
    <form
      noValidate
      onSubmit={(evento) => {
        evento.preventDefault();
        void salvar();
      }}
      onKeyDown={(evento) => {
        if (evento.key === "Escape") aoFechar(false);
      }}
      className="flex min-w-0 flex-col gap-3"
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <label
          htmlFor={id}
          className="text-ink-2 text-sm leading-5 font-semibold"
        >
          {lugar ? "Nome do lugar" : "Nome do novo lugar"}
        </label>
        <input
          id={id}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={40}
          autoFocus
          autoComplete="off"
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          placeholder="Ex.: Câmara fria"
          className={CAMPO}
        />
      </div>
      {erro && (
        <p
          id={`${id}-erro`}
          role="alert"
          className="text-bad text-sm leading-5"
        >
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" carregando={salvando} className="h-11">
          Salvar
        </Botao>
        <button
          type="button"
          onClick={() => aoFechar(false)}
          className={`${estiloDeBotao("fantasma", "medio")} h-11`}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
