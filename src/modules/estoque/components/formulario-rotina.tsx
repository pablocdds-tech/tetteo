"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { Botao } from "@/design-system/botao";
import { Campo } from "@/design-system/campo";

import { criarRotinaAcao, type EstadoFormulario } from "../acoes";

import { SelecaoDeProdutos } from "./selecao-de-produtos";

const DIAS = [
  { valor: 1, nome: "Segunda" },
  { valor: 2, nome: "Terça" },
  { valor: 3, nome: "Quarta" },
  { valor: 4, nome: "Quinta" },
  { valor: 5, nome: "Sexta" },
  { valor: 6, nome: "Sábado" },
  { valor: 0, nome: "Domingo" },
];

const ESTILO_SELECT =
  "border-line-2 bg-surface text-ink focus:border-accent h-11 w-full rounded-md border px-3 text-base md:h-10 focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

/**
 * Criar uma rotina de contagem.
 *
 * O campo que muda conforme a frequência (dia da semana / dia do mês) troca
 * na hora — mostrar os dois sempre faria metade do formulário ser ruído.
 *
 * DIVULGAÇÃO PROGRESSIVA: nome, frequência e lugar bastam para criar uma
 * rotina. Quem conta, quem confere, prazo, tolerância e produtos escolhidos
 * ficam em "Regras da contagem", fechado por padrão — os padrões (cega,
 * obrigatória, sem tolerância) servem à maioria, e um formulário de quinze
 * campos abertos faz a primeira rotina nunca ser criada.
 */
export function FormularioRotina({
  locais,
  categorias,
  pessoas = [],
  insumos = [],
}: {
  locais: { id: string; nome: string }[];
  categorias: string[];
  pessoas?: { id: string; nome: string }[];
  insumos?: { id: string; nome: string; categoria: string | null }[];
}) {
  const [estado, acao, enviando] = useActionState<EstadoFormulario, FormData>(
    criarRotinaAcao,
    {},
  );
  const [recorrencia, setRecorrencia] = useState("DIARIA");

  return (
    <form action={acao} className="flex max-w-[520px] flex-col gap-4">
      <Campo
        rotulo="Nome da rotina"
        name="nome"
        placeholder="Ex.: Contagem da praça"
        erro={estado.erros?.nome}
        required
        autoFocus
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex w-full flex-col gap-1.5">
          <label
            htmlFor="recorrencia"
            className="text-ink-2 text-sm font-semibold"
          >
            Frequência
          </label>
          <select
            id="recorrencia"
            name="recorrencia"
            value={recorrencia}
            onChange={(e) => setRecorrencia(e.target.value)}
            className={ESTILO_SELECT}
          >
            <option value="DIARIA">Todo dia</option>
            <option value="SEMANAL">Toda semana</option>
            <option value="MENSAL">Todo mês</option>
          </select>
        </div>

        {recorrencia === "SEMANAL" && (
          <div className="flex w-full flex-col gap-1.5">
            <label
              htmlFor="diaDaSemana"
              className="text-ink-2 text-sm font-semibold"
            >
              Em qual dia
            </label>
            <select
              id="diaDaSemana"
              name="diaDaSemana"
              defaultValue="1"
              className={ESTILO_SELECT}
            >
              {DIAS.map((d) => (
                <option key={d.valor} value={d.valor}>
                  {d.nome}
                </option>
              ))}
            </select>
            {estado.erros?.diaDaSemana && (
              <span className="text-bad text-sm">
                {estado.erros.diaDaSemana}
              </span>
            )}
          </div>
        )}

        {recorrencia === "MENSAL" && (
          <Campo
            rotulo="Em qual dia (1 a 28)"
            name="diaDoMes"
            inputMode="numeric"
            defaultValue="1"
            erro={estado.erros?.diaDoMes}
          />
        )}

        {recorrencia === "DIARIA" && (
          <Campo
            rotulo="Horário"
            name="horario"
            type="time"
            erro={estado.erros?.horario}
            ajuda="Opcional. Só aparece na agenda."
          />
        )}
      </div>

      {recorrencia !== "DIARIA" && (
        <Campo
          rotulo="Horário"
          name="horario"
          type="time"
          erro={estado.erros?.horario}
          ajuda="Opcional. Só aparece na agenda — o atraso é cobrado por dia."
        />
      )}

      <div className="flex w-full flex-col gap-1.5">
        <label htmlFor="localId" className="text-ink-2 text-sm font-semibold">
          Onde contar
        </label>
        <select id="localId" name="localId" className={ESTILO_SELECT}>
          <option value="">A loja inteira</option>
          {locais.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nome}
            </option>
          ))}
        </select>
        <span className="text-ink-3 text-sm">
          Escolher um lugar faz a folha ter só o que existe nele — é o que deixa
          a contagem diária rápida.
        </span>
      </div>

      {categorias.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-ink-2 text-sm font-semibold">
            Limitar a categorias
          </legend>
          <p className="text-ink-3 -mt-1 text-sm">
            Opcional. Não marque nada para contar todas.
          </p>
          <div className="border-line divide-line mt-1 max-h-56 divide-y overflow-y-auto rounded-xl border">
            {categorias.map((categoria) => (
              <label
                key={categoria}
                className="hover:bg-surface-2 flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm"
              >
                <input
                  type="checkbox"
                  name="categorias"
                  value={categoria}
                  className="accent-accent size-4"
                />
                {categoria}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <details
        className="border-line bg-surface group rounded-xl border"
        // Um erro num campo daqui de dentro abre o bloco: erro escondido é
        // formulário que "não salva e não diz por quê".
        open={
          estado.erros?.conferenteId ||
          estado.erros?.responsavelId ||
          estado.erros?.horarioLimite ||
          estado.erros?.toleranciaPercentual ||
          estado.erros?.toleranciaValor ||
          estado.erros?.insumoIds
            ? true
            : undefined
        }
      >
        <summary className="text-ink focus-visible:outline-accent flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm leading-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 [&::-webkit-details-marker]:hidden">
          <span>
            Regras da contagem
            <span className="text-ink-3 block text-xs leading-[18px] font-normal">
              Quem conta, quem confere, prazo, tolerância e produtos
            </span>
          </span>
          <span
            aria-hidden
            className="text-ink-3 text-xs leading-[18px] font-normal group-open:hidden"
          >
            Abrir
          </span>
          <span
            aria-hidden
            className="text-ink-3 hidden text-xs leading-[18px] font-normal group-open:inline"
          >
            Fechar
          </span>
        </summary>

        <div className="border-line flex flex-col gap-4 border-t p-4">
          <input type="hidden" name="temRegras" value="1" />

          <div className="grid gap-4 sm:grid-cols-2">
            <SeletorDePessoa
              id="responsavelId"
              rotulo="Quem conta"
              pessoas={pessoas}
              erro={estado.erros?.responsavelId}
            />
            <SeletorDePessoa
              id="conferenteId"
              rotulo="Quem confere"
              pessoas={pessoas}
              erro={estado.erros?.conferenteId}
            />
          </div>

          <Campo
            rotulo="Enviar até"
            name="horarioLimite"
            type="time"
            erro={estado.erros?.horarioLimite}
            ajuda="Opcional. Depois dessa hora a contagem do dia aparece como atrasada."
          />

          <div className="flex flex-col gap-2">
            <label className="text-ink flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5">
              <input
                type="checkbox"
                name="cega"
                defaultChecked
                className="accent-accent size-5 flex-none"
              />
              <span>
                Contagem cega
                <span className="text-ink-3 block text-xs leading-[18px]">
                  Quem conta não vê o saldo do sistema — conta o que há, não o
                  que devia haver.
                </span>
              </span>
            </label>
            <label className="text-ink flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5">
              <input
                type="checkbox"
                name="obrigatoria"
                defaultChecked
                className="accent-accent size-5 flex-none"
              />
              <span>
                Obrigatória
                <span className="text-ink-3 block text-xs leading-[18px]">
                  Sem ela, o dia fica com pendência na lista de cobrança.
                </span>
              </span>
            </label>
          </div>

          <fieldset>
            <legend className="text-ink-2 text-sm font-semibold">
              Tolerância de diferença
            </legend>
            <p className="text-ink-3 mt-0.5 text-sm">
              Opcional. Item com diferença acima disso pede justificativa,
              correção ou recontagem antes de aprovar. Em branco, nada trava.
            </p>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              <Campo
                rotulo="Em percentual (%)"
                name="toleranciaPercentual"
                inputMode="decimal"
                placeholder="Ex.: 5"
                erro={estado.erros?.toleranciaPercentual}
              />
              <Campo
                rotulo="Em valor (R$)"
                name="toleranciaValor"
                inputMode="decimal"
                placeholder="Ex.: 20,00"
                erro={estado.erros?.toleranciaValor}
              />
            </div>
          </fieldset>

          {insumos.length > 0 && (
            <SelecaoDeProdutos
              insumos={insumos}
              erro={estado.erros?.insumoIds}
            />
          )}
        </div>
      </details>

      {estado.erro && (
        <p
          role="alert"
          className="bg-bad-sub text-bad rounded-md px-3 py-2 text-sm"
        >
          {estado.erro}
        </p>
      )}

      <div className="mt-2 flex items-center gap-2">
        <Botao type="submit" carregando={enviando}>
          Criar rotina
        </Botao>
        <Link href="/estoque/contagens">
          <Botao type="button" peso="fantasma">
            Cancelar
          </Botao>
        </Link>
      </div>
    </form>
  );
}

function SeletorDePessoa({
  id,
  rotulo,
  pessoas,
  erro,
}: {
  id: string;
  rotulo: string;
  pessoas: { id: string; nome: string }[];
  erro?: string;
}) {
  return (
    <div className="flex w-full flex-col gap-1.5">
      <label htmlFor={id} className="text-ink-2 text-sm font-semibold">
        {rotulo}
      </label>
      <select
        id={id}
        name={id}
        defaultValue=""
        aria-invalid={erro ? true : undefined}
        className={ESTILO_SELECT}
      >
        <option value="">Qualquer pessoa</option>
        {pessoas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nome}
          </option>
        ))}
      </select>
      {erro && <span className="text-bad text-sm">{erro}</span>}
    </div>
  );
}
