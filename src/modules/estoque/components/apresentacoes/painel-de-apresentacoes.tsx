"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";

import { Botao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import { formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

import {
  definirApresentacaoAtivaAcao,
  salvarApresentacaoAcao,
  salvarOrdemNaContagemAcao,
} from "../../acoes-das-apresentacoes";
import { exemploDeConversao, lerFator } from "../../schemas/apresentacao";
import type {
  ApresentacaoDoInsumo,
  InsumoComApresentacoes,
} from "../../services/apresentacoes";

/**
 * COMO ESTE INSUMO É CONTADO.
 *
 * A lista responde "de que jeitos dá para contar isto?", e o formulário
 * abaixo dela cadastra mais um jeito. Enquanto a pessoa digita, a tela mostra
 * a CONTA com o fator informado ("2 × Fardo c/ 12 + 5 un = 29 un") — é ali
 * que um fator errado aparece, antes de alguém contar com ele.
 *
 * Nada é apagado: apresentação que não serve mais é desativada, porque notas
 * e contagens antigas continuam apontando para ela.
 */

const CAMPO =
  "border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-12 w-full rounded-md border px-3 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none md:h-10";

type Rascunho = {
  id: string | null;
  nome: string;
  fator: string;
  usoNaCompra: boolean;
  usoNaContagem: boolean;
  ordem: string;
};

const EM_BRANCO: Rascunho = {
  id: null,
  nome: "",
  fator: "",
  usoNaCompra: false,
  usoNaContagem: true,
  ordem: "0",
};

const usos = (a: { usoNaCompra: boolean; usoNaContagem: boolean }) =>
  a.usoNaCompra && a.usoNaContagem
    ? "Compra e contagem"
    : a.usoNaCompra
      ? "Só na compra"
      : "Só na contagem";

export function PainelDeApresentacoes({
  insumo,
  podeEditar,
}: {
  insumo: InsumoComApresentacoes;
  podeEditar: boolean;
}) {
  const idBase = useId();
  const router = useRouter();
  const ocupado = useRef(false);
  const formulario = useRef<HTMLFormElement>(null);

  const [rascunho, setRascunho] = useState<Rascunho>(EM_BRANCO);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const un = sigla(insumo.rotulo);
  const fator = rascunho.fator.trim() === "" ? null : lerFator(rascunho.fator);
  const exemplo =
    fator && fator.ok
      ? exemploDeConversao(rascunho.nome, fator.decimal, insumo.unidadeMedida)
      : null;

  async function executar(
    operacao: () => Promise<{ ok: true } | { ok: false; erro: string }>,
    mensagem: string,
  ) {
    if (ocupado.current) return false;
    ocupado.current = true;
    setSalvando(true);
    setErro(null);
    setAviso(null);
    try {
      const resposta = await operacao();
      if (!resposta.ok) {
        setErro(resposta.erro);
        return false;
      }
      setAviso(mensagem);
      router.refresh();
      return true;
    } catch {
      setErro("Sem resposta do servidor. Tente de novo.");
      return false;
    } finally {
      ocupado.current = false;
      setSalvando(false);
    }
  }

  async function salvar() {
    const ordem = Number(rascunho.ordem.trim() || "0");
    if (!Number.isInteger(ordem) || ordem < 0 || ordem > 999) {
      setErro("A ordem precisa ser um número de 0 a 999.");
      return;
    }
    if (!fator || !fator.ok) {
      setErro(fator?.erro ?? "Informe quanto cabe nesta apresentação.");
      return;
    }
    const nome = rascunho.nome.trim();
    const feito = await executar(
      () =>
        salvarApresentacaoAcao(insumo.id, {
          id: rascunho.id,
          nome,
          fator: rascunho.fator,
          usoNaCompra: rascunho.usoNaCompra,
          usoNaContagem: rascunho.usoNaContagem,
          ordem,
        }),
      rascunho.id ? `"${nome}" atualizada.` : `"${nome}" cadastrada.`,
    );
    if (feito) setRascunho(EM_BRANCO);
  }

  function editar(a: ApresentacaoDoInsumo) {
    setErro(null);
    setAviso(null);
    setRascunho({
      id: a.id,
      nome: a.nome,
      fator: a.fator.replace(".", ","),
      usoNaCompra: a.usoNaCompra,
      usoNaContagem: a.usoNaContagem,
      ordem: String(a.ordem),
    });
    formulario.current?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
    formulario.current?.querySelector<HTMLInputElement>("input")?.focus();
  }

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby={`${idBase}-lista`}>
        <h2
          id={`${idBase}-lista`}
          className="text-ink text-[18px] leading-6 font-semibold"
        >
          Apresentações
        </h2>
        <p className="text-ink-3 mt-1 text-sm leading-5">
          Além de {un} solto, este insumo pode ser comprado e contado assim:
        </p>

        {insumo.apresentacoes.length === 0 ? (
          <p className="border-line-2 text-ink-2 mt-3 rounded-xl border border-dashed px-4 py-6 text-sm leading-5">
            Nenhuma apresentação cadastrada. Hoje ele só é contado em {un}. Se
            chega em fardo, caixa ou bisnaga — ou é porcionado —, cadastre
            abaixo: a contagem passa a aceitar “2 fardos + 5 soltas”.
          </p>
        ) : (
          <ul className="border-line bg-surface divide-line mt-3 divide-y rounded-xl border">
            {insumo.apresentacoes.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p
                    className={`text-sm leading-5 font-medium ${a.ativo ? "text-ink" : "text-ink-3"}`}
                  >
                    {a.nome}{" "}
                    <span className="font-normal tabular-nums">
                      = {formatarQuantidade(a.fator)} {un}
                    </span>
                  </p>
                  <p className="text-ink-3 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-[18px]">
                    <span>{usos(a)}</span>
                    <span>· ordem {a.ordem}</span>
                    {a.padrao && <span>· padrão da compra</span>}
                  </p>
                </div>
                <div className="flex flex-none flex-wrap items-center gap-2">
                  <Etiqueta tom={a.ativo ? "ok" : "neutro"}>
                    {a.ativo ? "Ativa" : "Desativada"}
                  </Etiqueta>
                  {podeEditar && (
                    <>
                      <Botao
                        type="button"
                        peso="secundario"
                        tamanho="pequeno"
                        className="max-md:h-11"
                        aria-label={`Editar ${a.nome}`}
                        onClick={() => editar(a)}
                      >
                        Editar
                      </Botao>
                      <Botao
                        type="button"
                        peso="fantasma"
                        tamanho="pequeno"
                        className="max-md:h-11"
                        aria-label={`${a.ativo ? "Desativar" : "Reativar"} ${a.nome}`}
                        disabled={salvando}
                        onClick={() =>
                          void executar(
                            () =>
                              definirApresentacaoAtivaAcao(
                                insumo.id,
                                a.id,
                                !a.ativo,
                              ),
                            a.ativo
                              ? `"${a.nome}" desativada. Ela continua nas notas e contagens antigas.`
                              : `"${a.nome}" reativada.`,
                          )
                        }
                      >
                        {a.ativo ? "Desativar" : "Reativar"}
                      </Botao>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {podeEditar && (
        <form
          ref={formulario}
          noValidate
          onSubmit={(evento) => {
            evento.preventDefault();
            void salvar();
          }}
          aria-labelledby={`${idBase}-form`}
          className="border-line bg-surface scroll-mt-24 rounded-xl border p-4"
        >
          <h2
            id={`${idBase}-form`}
            className="text-ink text-[16px] leading-6 font-semibold"
          >
            {rascunho.id ? "Editar apresentação" : "Nova apresentação"}
          </h2>

          <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,1fr)_12rem]">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={`${idBase}-nome`}
                className="text-ink-2 text-sm leading-5 font-semibold"
              >
                Nome
              </label>
              <input
                id={`${idBase}-nome`}
                value={rascunho.nome}
                onChange={(e) =>
                  setRascunho({ ...rascunho, nome: e.target.value })
                }
                maxLength={60}
                placeholder="Ex.: Fardo c/ 12, Bisnaga 1,5 kg, Porção 80 g"
                className={CAMPO}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={`${idBase}-fator`}
                className="text-ink-2 text-sm leading-5 font-semibold"
              >
                Quanto cabe
              </label>
              <div className="relative">
                <input
                  id={`${idBase}-fator`}
                  value={rascunho.fator}
                  onChange={(e) =>
                    setRascunho({ ...rascunho, fator: e.target.value })
                  }
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  aria-invalid={fator && !fator.ok ? true : undefined}
                  aria-describedby={`${idBase}-exemplo`}
                  className={`${CAMPO} pr-12 text-right tabular-nums`}
                />
                <span className="text-ink-2 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm font-semibold">
                  {un}
                </span>
              </div>
            </div>
          </div>

          <p
            id={`${idBase}-exemplo`}
            aria-live="polite"
            className={`mt-3 rounded-md px-3 py-2 text-sm leading-5 ${
              fator && !fator.ok
                ? "bg-bad-sub text-bad"
                : "bg-surface-2 text-ink-2"
            }`}
          >
            {fator && !fator.ok ? (
              fator.erro
            ) : exemplo ? (
              <>
                Exemplo de contagem:{" "}
                <strong className="text-ink font-semibold tabular-nums">
                  {exemplo}
                </strong>
              </>
            ) : (
              `Diga quantos ${un} cabem em uma. O exemplo da conta aparece aqui.`
            )}
          </p>

          <fieldset className="mt-4">
            <legend className="text-ink-2 text-sm leading-5 font-semibold">
              Onde vale
            </legend>
            <div className="mt-1 flex flex-wrap gap-x-6">
              <label className="text-ink flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5">
                <input
                  type="checkbox"
                  checked={rascunho.usoNaContagem}
                  onChange={(e) =>
                    setRascunho({
                      ...rascunho,
                      usoNaContagem: e.target.checked,
                    })
                  }
                  className="accent-accent size-5 flex-none"
                />
                Na contagem
              </label>
              <label className="text-ink flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5">
                <input
                  type="checkbox"
                  checked={rascunho.usoNaCompra}
                  onChange={(e) =>
                    setRascunho({ ...rascunho, usoNaCompra: e.target.checked })
                  }
                  className="accent-accent size-5 flex-none"
                />
                Na compra (nota de entrada)
              </label>
            </div>
          </fieldset>

          <div className="mt-3 flex max-w-[12rem] flex-col gap-1.5">
            <label
              htmlFor={`${idBase}-ordem`}
              className="text-ink-2 text-sm leading-5 font-semibold"
            >
              Ordem na tela
            </label>
            <input
              id={`${idBase}-ordem`}
              value={rascunho.ordem}
              onChange={(e) =>
                setRascunho({ ...rascunho, ordem: e.target.value })
              }
              inputMode="numeric"
              autoComplete="off"
              className={`${CAMPO} text-right tabular-nums`}
            />
            <span className="text-ink-3 text-xs leading-[18px]">
              Menor aparece primeiro ao contar.
            </span>
          </div>

          {erro && (
            <p
              role="alert"
              className="bg-bad-sub text-bad mt-4 rounded-md px-3 py-2 text-sm leading-5"
            >
              {erro}
            </p>
          )}
          {aviso && (
            <p
              role="status"
              className="bg-ok-sub text-ok mt-4 rounded-md px-3 py-2 text-sm leading-5"
            >
              {aviso}
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Botao type="submit" carregando={salvando} className="max-md:h-12">
              {rascunho.id ? "Salvar alteração" : "Cadastrar apresentação"}
            </Botao>
            {rascunho.id && (
              <Botao
                type="button"
                peso="secundario"
                className="max-md:h-12"
                onClick={() => {
                  setRascunho(EM_BRANCO);
                  setErro(null);
                }}
              >
                Cancelar edição
              </Botao>
            )}
          </div>
        </form>
      )}

      <OrdemNaContagem insumo={insumo} podeEditar={podeEditar} />
    </div>
  );
}

/** Saldo por lugar e a posição do insumo na folha de contagem de cada um. */
function OrdemNaContagem({
  insumo,
  podeEditar,
}: {
  insumo: InsumoComApresentacoes;
  podeEditar: boolean;
}) {
  const idBase = useId();
  const router = useRouter();
  const ocupado = useRef(false);
  const un = sigla(insumo.rotulo);

  const [ordens, setOrdens] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      insumo.lugares.map((l) => [
        l.localId,
        l.ordemNaContagem === null ? "" : String(l.ordemNaContagem),
      ]),
    ),
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function salvar() {
    if (ocupado.current) return;
    const lidas: { localId: string; ordem: number | null }[] = [];
    for (const lugar of insumo.lugares) {
      const texto = (ordens[lugar.localId] ?? "").trim();
      const ordem = texto === "" ? null : Number(texto);
      if (
        ordem !== null &&
        (!Number.isInteger(ordem) || ordem < 0 || ordem > 9999)
      ) {
        setErro(
          `Em ${lugar.local}, a ordem precisa ser um número de 0 a 9999.`,
        );
        return;
      }
      lidas.push({ localId: lugar.localId, ordem });
    }

    ocupado.current = true;
    setSalvando(true);
    setErro(null);
    setAviso(null);
    try {
      const resposta = await salvarOrdemNaContagemAcao(insumo.id, lidas);
      if (!resposta.ok) setErro(resposta.erro);
      else {
        setAviso("Ordem salva. Vale a partir da próxima contagem aberta.");
        router.refresh();
      }
    } catch {
      setErro("Sem resposta do servidor. Tente de novo.");
    } finally {
      ocupado.current = false;
      setSalvando(false);
    }
  }

  return (
    <section aria-labelledby={`${idBase}-titulo`}>
      <h2
        id={`${idBase}-titulo`}
        className="text-ink text-[18px] leading-6 font-semibold"
      >
        Onde está e em que ordem é contado
      </h2>
      <p className="text-ink-3 mt-1 text-sm leading-5">
        A folha de contagem segue o caminho de quem conta. O número diz em que
        posição este insumo aparece em cada lugar; vazio vai para o fim.
      </p>

      {insumo.lugares.length === 0 ? (
        <p className="border-line-2 text-ink-2 mt-3 rounded-xl border border-dashed px-4 py-6 text-sm leading-5">
          Este insumo ainda não tem posição em nenhum lugar desta loja. Ele
          ganha uma quando entrar por nota ou aparecer numa contagem aprovada.
        </p>
      ) : (
        <form
          noValidate
          onSubmit={(evento) => {
            evento.preventDefault();
            void salvar();
          }}
        >
          <ul className="border-line bg-surface divide-line mt-3 divide-y rounded-xl border">
            {insumo.lugares.map((lugar) => (
              <li
                key={lugar.localId}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-ink text-sm leading-5 font-medium">
                    {lugar.local}
                  </p>
                  <p className="text-ink-3 text-xs leading-[18px] tabular-nums">
                    Saldo: {formatarQuantidade(lugar.milesimos / 1000)} {un}
                  </p>
                </div>
                <div className="flex flex-none items-center gap-2">
                  <label
                    htmlFor={`${idBase}-${lugar.localId}`}
                    className="text-ink-2 text-sm leading-5"
                  >
                    Ordem
                    <span className="sr-only"> em {lugar.local}</span>
                  </label>
                  <input
                    id={`${idBase}-${lugar.localId}`}
                    value={ordens[lugar.localId] ?? ""}
                    onChange={(e) =>
                      setOrdens({ ...ordens, [lugar.localId]: e.target.value })
                    }
                    disabled={!podeEditar}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="—"
                    className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent disabled:bg-surface-2 disabled:text-ink-3 h-12 w-20 flex-none rounded-md border px-3 text-right text-base tabular-nums focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none md:h-10"
                  />
                </div>
              </li>
            ))}
          </ul>

          {erro && (
            <p
              role="alert"
              className="bg-bad-sub text-bad mt-3 rounded-md px-3 py-2 text-sm leading-5"
            >
              {erro}
            </p>
          )}
          {aviso && (
            <p
              role="status"
              className="bg-ok-sub text-ok mt-3 rounded-md px-3 py-2 text-sm leading-5"
            >
              {aviso}
            </p>
          )}

          {podeEditar && (
            <div className="mt-3">
              <Botao
                type="submit"
                peso="secundario"
                carregando={salvando}
                className="max-md:h-12"
              >
                Salvar ordem
              </Botao>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
