/** Campos simples dos formulários do painel. O `name` é o caminho que o servidor lê. */
import { useId } from "react";

type Base = {
  nome: string;
  rotulo: string;
  valor?: string | number;
  dica?: string;
};

export function Texto({
  nome,
  rotulo,
  valor,
  dica,
  tipo = "text",
  max,
  exemplo,
}: Base & { tipo?: string; max?: number; exemplo?: string }) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <input
        id={id}
        name={nome}
        type={tipo}
        defaultValue={valor ?? ""}
        maxLength={max}
        placeholder={exemplo}
      />
      {dica && <small>{dica}</small>}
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
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <textarea
        id={id}
        name={nome}
        defaultValue={valor ?? ""}
        maxLength={max}
      />
      {dica && <small>{dica}</small>}
    </div>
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
    <label className="marcar">
      <input type="checkbox" name={nome} value="sim" defaultChecked={marcada} />
      {rotulo}
    </label>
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
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <select id={id} name={nome} defaultValue={valor ?? ""}>
        {opcoes.map(([v, r]) => (
          <option key={v} value={v}>
            {r}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Uma linha de uma lista editável: os campos lado a lado e a caixa de remover. */
export function Linha({
  prefixo,
  i,
  nova,
  children,
}: {
  prefixo: string;
  i: number;
  nova?: boolean;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="painel-item" data-linha={`${prefixo}.${i}`}>
      <legend>{nova ? "Novo" : `Item ${i + 1}`}</legend>
      {children}
      {!nova && (
        <label className="marcar">
          <input type="checkbox" name={`${prefixo}.${i}.remover`} value="sim" />
          Remover este item
        </label>
      )}
    </fieldset>
  );
}

/** Seção recolhível do painel de conteúdo. */
export function Secao({
  titulo,
  id,
  aberta,
  children,
}: {
  titulo: string;
  id: string;
  aberta?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="cartao painel-secao" id={id} open={aberta}>
      <summary>{titulo}</summary>
      {children}
    </details>
  );
}
