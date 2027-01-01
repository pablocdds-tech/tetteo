"use client";

import { useActionState } from "react";

import { Botao } from "@/design-system/botao";

import { salvarConfiguracaoAcao } from "../../acoes-do-cmv";

export type ValoresDaConfiguracao = {
  meta: string;
  diaInicialDaSemana: number;
  horaDeCorte: string;
  fuso: string;
  categoriasForaDoCmv: string[];
  categoriasDeEmbalagem: string[];
  embalagensNoCmv: boolean;
  consumoInternoNoCmv: boolean;
  doacoesNoCmv: boolean;
  baseDeReceita: "PRODUTOS" | "TOTAL";
  origemDaReceita: "SAIPOS" | "PDV" | "AMBOS";
  janelaDoInventarioHoras: number;
};

const DIAS = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];
const campo =
  "border-line-2 bg-surface text-ink focus:border-accent h-11 w-full rounded-md border px-3 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

/**
 * Como o CMV desta loja é medido.
 *
 * Cada campo diz o que muda no número — quem configura precisa saber o efeito
 * antes de salvar, não descobrir no fechamento.
 */
export function FormularioDeConfiguracao({
  valores,
  categorias,
  podeSalvar,
}: {
  valores: ValoresDaConfiguracao;
  categorias: string[];
  podeSalvar: boolean;
}) {
  const [estado, acao, salvando] = useActionState(salvarConfiguracaoAcao, null);

  return (
    <form action={acao} className="flex flex-col gap-6">
      <fieldset
        className="border-line bg-surface rounded-xl border p-4 md:p-5"
        disabled={!podeSalvar}
      >
        <legend className="text-ink px-1 text-base leading-6 font-semibold">
          Meta e calendário
        </legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="text-ink flex flex-col gap-1 text-sm leading-5 font-medium">
            Meta de CMV (%)
            <input
              name="meta"
              defaultValue={valores.meta}
              inputMode="decimal"
              className={campo}
            />
            <span className="text-ink-3 text-xs leading-[18px] font-normal">
              Acima dela o número fica âmbar; mais de 2 pontos acima, vermelho.
            </span>
          </label>
          <label className="text-ink flex flex-col gap-1 text-sm leading-5 font-medium">
            A semana começa em
            <select
              name="diaInicialDaSemana"
              defaultValue={valores.diaInicialDaSemana}
              className={campo}
            >
              {DIAS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label className="text-ink flex flex-col gap-1 text-sm leading-5 font-medium">
            Hora em que o dia vira
            <input
              name="horaDeCorte"
              type="time"
              defaultValue={valores.horaDeCorte}
              className={campo}
            />
            <span className="text-ink-3 text-xs leading-[18px] font-normal">
              Venda feita antes dessa hora pertence ao dia anterior.
            </span>
          </label>
          <label className="text-ink flex flex-col gap-1 text-sm leading-5 font-medium">
            Fuso horário
            <input name="fuso" defaultValue={valores.fuso} className={campo} />
            <span className="text-ink-3 text-xs leading-[18px] font-normal">
              Mossoró usa America/Fortaleza.
            </span>
          </label>
          <label className="text-ink flex flex-col gap-1 text-sm leading-5 font-medium">
            Janela do inventário (horas)
            <input
              name="janelaDoInventarioHoras"
              type="number"
              min={1}
              max={72}
              defaultValue={valores.janelaDoInventarioHoras}
              className={campo}
            />
            <span className="text-ink-3 text-xs leading-[18px] font-normal">
              Quanto antes ou depois da virada da semana uma contagem ainda vale
              como o inventário daquela virada.
            </span>
          </label>
        </div>
      </fieldset>

      <fieldset
        className="border-line bg-surface rounded-xl border p-4 md:p-5"
        disabled={!podeSalvar}
      >
        <legend className="text-ink px-1 text-base leading-6 font-semibold">
          Receita
        </legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="text-ink flex flex-col gap-1 text-sm leading-5 font-medium">
            O percentual é medido sobre
            <select
              name="baseDeReceita"
              defaultValue={valores.baseDeReceita}
              className={campo}
            >
              <option value="PRODUTOS">
                Comida e bebida (sem entrega e serviço)
              </option>
              <option value="TOTAL">Total da venda</option>
            </select>
            <span className="text-ink-3 text-xs leading-[18px] font-normal">
              Taxa de entrega e de serviço não são venda de comida. O repasse do
              iFood nunca é usado: vale a venda registrada no PDV.
            </span>
          </label>
          <label className="text-ink flex flex-col gap-1 text-sm leading-5 font-medium">
            De onde vêm as vendas
            <select
              name="origemDaReceita"
              defaultValue={valores.origemDaReceita}
              className={campo}
            >
              <option value="AMBOS">Saipos e PDV do Tetteo</option>
              <option value="SAIPOS">Só Saipos</option>
              <option value="PDV">Só PDV do Tetteo</option>
            </select>
            <span className="text-ink-3 text-xs leading-[18px] font-normal">
              Se a mesma venda é registrada nos dois, escolha um só — senão ela
              conta duas vezes.
            </span>
          </label>
        </div>
      </fieldset>

      <fieldset
        className="border-line bg-surface rounded-xl border p-4 md:p-5"
        disabled={!podeSalvar}
      >
        <legend className="text-ink px-1 text-base leading-6 font-semibold">
          O que entra no número
        </legend>
        <div className="flex flex-col gap-3">
          {(
            [
              [
                "embalagensNoCmv",
                "Embalagens entram no CMV",
                valores.embalagensNoCmv,
                "Desligado, caixas e sacolas aparecem à parte.",
              ],
              [
                "consumoInternoNoCmv",
                "Consumo interno entra no CMV",
                valores.consumoInternoNoCmv,
                "Refeição de funcionário e degustação.",
              ],
              [
                "doacoesNoCmv",
                "Doações e cortesias entram no CMV",
                valores.doacoesNoCmv,
                "Desligado, saem do número e aparecem na conta como linha própria.",
              ],
            ] as const
          ).map(([nome, rotulo, ligado, apoio]) => (
            <label
              key={nome}
              className="text-ink flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-5"
            >
              <input
                type="checkbox"
                name={nome}
                defaultChecked={ligado}
                className="accent-accent mt-0.5 size-5 flex-none"
              />
              <span>
                <span className="font-medium">{rotulo}</span>
                <span className="text-ink-3 block text-xs leading-[18px]">
                  {apoio}
                </span>
              </span>
            </label>
          ))}
        </div>

        {categorias.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(
              [
                [
                  "categoriasDeEmbalagem",
                  "Categorias que são embalagem",
                  valores.categoriasDeEmbalagem,
                ],
                [
                  "categoriasForaDoCmv",
                  "Categorias fora do CMV (limpeza, escritório)",
                  valores.categoriasForaDoCmv,
                ],
              ] as const
            ).map(([nome, titulo, marcadas]) => (
              <div key={nome}>
                <p className="text-ink text-sm leading-5 font-medium">
                  {titulo}
                </p>
                <div className="mt-1 flex flex-col">
                  {categorias.map((c) => (
                    <label
                      key={c}
                      className="text-ink-2 flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5"
                    >
                      <input
                        type="checkbox"
                        name={nome}
                        value={c}
                        defaultChecked={marcadas.includes(c)}
                        className="accent-accent size-5 flex-none"
                      />
                      {c}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </fieldset>

      {estado && !estado.ok && (
        <p
          role="alert"
          className="bg-bad-sub text-bad rounded-md px-3 py-2 text-sm leading-5"
        >
          {estado.erro}
        </p>
      )}
      {estado?.ok && (
        <p
          role="status"
          className="bg-ok-sub text-ok rounded-md px-3 py-2 text-sm leading-5"
        >
          Configuração salva. O CMV já é calculado com ela.
        </p>
      )}

      {podeSalvar ? (
        <Botao type="submit" carregando={salvando} className="h-11 self-start">
          Salvar configuração
        </Botao>
      ) : (
        <p className="text-ink-2 text-sm leading-5">
          Seu perfil vê a configuração, mas só quem confere contagens pode
          alterá-la.
        </p>
      )}
    </form>
  );
}
