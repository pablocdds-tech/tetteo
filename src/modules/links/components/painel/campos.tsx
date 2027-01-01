import { useId, type ReactNode } from "react";
import { Campo } from "@/design-system/campo";

/**
 * Os campos do editor. O `nome` é o caminho que `aplicarSecao` lê, por isso os
 * formulários são do navegador, sem estado: o que não mudou volta como estava.
 */
type Base = {
  nome: string;
  rotulo: string;
  valor?: string | number;
  dica?: string;
};
const CONTROLE =
  "bg-surface text-ink border-line-2 hover:border-ink-3 focus:border-accent w-full rounded-md border px-3 text-base transition-[border-color,box-shadow] duration-150 focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

export function Texto({
  nome,
  rotulo,
  valor,
  dica,
  tipo = "text",
  max,
  exemplo,
}: Base & { tipo?: string; max?: number; exemplo?: string }) {
  return (
    <Campo
      name={nome}
      rotulo={rotulo}
      ajuda={dica}
      type={tipo}
      defaultValue={valor ?? ""}
      maxLength={max}
      placeholder={exemplo}
      // O navegador trata campo de cor como "só leitura"; aqui ele é editável.
      className={
        tipo === "color"
          ? "read-only:bg-surface p-1 read-only:border-solid"
          : ""
      }
    />
  );
}

function Moldura({
  id,
  rotulo,
  dica,
  children,
}: {
  id: string;
  rotulo: string;
  dica?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex w-full flex-col gap-1.5">
      <label htmlFor={id} className="text-ink-2 text-sm font-semibold">
        {rotulo}
      </label>
      {children}
      {dica && <span className="text-ink-3 text-sm">{dica}</span>}
    </div>
  );
}

export function Area({
  nome,
  rotulo,
  valor,
  dica,
  max,
}: Base & { max?: number }) {
  const id = useId();
  return (
    <Moldura id={id} rotulo={rotulo} dica={dica}>
      <textarea
        id={id}
        name={nome}
        rows={3}
        defaultValue={valor ?? ""}
        maxLength={max}
        className={`${CONTROLE} py-2`}
      />
    </Moldura>
  );
}

export function Selecao({
  nome,
  rotulo,
  valor,
  opcoes,
}: Base & { opcoes: [string, string][] }) {
  const id = useId();
  return (
    <Moldura id={id} rotulo={rotulo}>
      <select
        id={id}
        name={nome}
        defaultValue={valor ?? ""}
        className={`${CONTROLE} h-10`}
      >
        {opcoes.map(([v, r]) => (
          <option key={v} value={v}>
            {r}
          </option>
        ))}
      </select>
    </Moldura>
  );
}

export function Caixa({
  nome,
  rotulo,
  marcada,
}: {
  nome: string;
  rotulo: string;
  marcada?: boolean;
}) {
  return (
    <label className="flex min-h-10 items-center gap-2.5 text-sm">
      <input
        type="checkbox"
        name={nome}
        value="sim"
        defaultChecked={marcada}
        className="accent-accent size-4 flex-none"
      />
      {rotulo}
    </label>
  );
}

/** Um item de uma lista editável, com a caixa de remover. */
export function Linha({
  prefixo,
  i,
  nova,
  children,
}: {
  prefixo: string;
  i: number;
  nova?: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset className="border-line grid gap-4 border-t pt-4 sm:grid-cols-2">
      <legend className="text-ink-3 pr-2 text-xs font-semibold">
        {nova ? "Novo" : `Item ${i + 1}`}
      </legend>
      {children}
      {!nova && (
        <Caixa nome={`${prefixo}.${i}.remover`} rotulo="Remover este item" />
      )}
    </fieldset>
  );
}

/** Uma parte do editor. Fechada por padrão: a lista de partes é o índice da tela. */
export function Secao({
  titulo,
  apoio,
  id,
  children,
}: {
  titulo: string;
  apoio?: ReactNode;
  id: string;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      className="bg-surface border-line group scroll-mt-20 rounded-lg border"
    >
      <summary className="flex min-h-12 cursor-pointer items-center px-4 py-3 text-[15px] font-semibold">
        {titulo}
      </summary>
      <div className="border-line flex flex-col gap-4 border-t px-4 py-4">
        {apoio && <p className="text-ink-3 text-sm">{apoio}</p>}
        {children}
      </div>
    </details>
  );
}
