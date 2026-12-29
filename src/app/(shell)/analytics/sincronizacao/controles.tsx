"use client";
import { useActionState } from "react";
import { Botao } from "@/design-system/botao";
import {
  importarHistorico,
  reprocessar,
  testarConexao,
  type Resposta,
} from "./acoes";

function Retorno({ resposta }: { resposta: Resposta }) {
  return (
    <p
      role="status"
      className={`text-sm ${resposta ? (resposta.ok ? "text-ok" : "text-bad") : ""}`}
    >
      {resposta?.mensagem}
    </p>
  );
}
export function TestarConexao() {
  const [resposta, acao, pendente] = useActionState(testarConexao, null);
  return (
    <form action={acao} className="flex flex-col items-start gap-2">
      <Botao type="submit" peso="secundario" disabled={pendente}>
        {pendente ? "Testando…" : "Testar conexão"}
      </Botao>
      <Retorno resposta={resposta} />
    </form>
  );
}
export function ImportarHistorico({
  ontem,
  sugestao,
}: {
  ontem: string;
  sugestao: string;
}) {
  const [resposta, acao, pendente] = useActionState(importarHistorico, null);
  return (
    <form action={acao} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          Importar desde
          <input
            type="date"
            name="de"
            required
            max={ontem}
            defaultValue={sugestao}
            className="border-line-2 bg-surface mt-1 block min-h-11 rounded-md border px-3 py-2"
          />
        </label>
        <Botao type="submit" disabled={pendente}>
          {pendente ? "Enviando…" : "Importar histórico"}
        </Botao>
      </div>
      <Retorno resposta={resposta} />
    </form>
  );
}
export function Reprocessar({ id, periodo }: { id: string; periodo: string }) {
  const [resposta, acao, pendente] = useActionState(reprocessar, null);
  return (
    <form action={acao}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pendente}
        aria-label={`Reprocessar ${periodo}`}
        className="text-accent min-h-11 text-sm underline underline-offset-2 disabled:opacity-60"
      >
        {pendente ? "Enviando…" : "Reprocessar"}
      </button>
      {resposta && !resposta.ok && <Retorno resposta={resposta} />}
    </form>
  );
}
