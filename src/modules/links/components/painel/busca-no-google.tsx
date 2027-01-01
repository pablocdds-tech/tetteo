"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Botao } from "@/design-system/botao";
import { Campo } from "@/design-system/campo";
import { escolherLugarAcao, procurarNoGoogleAcao } from "../../acoes";

type Lugar = { id: string; nome: string; endereco: string };

export function BuscaNoGoogle({ temChave }: { temChave: boolean }) {
  const router = useRouter();
  const [lugares, setLugares] = useState<Lugar[]>([]);
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();
  const tentar = (f: () => Promise<void>) =>
    iniciar(async () => {
      setErro("");
      try {
        await f();
      } catch {
        setErro("Não deu para confirmar. Recarregue a página e confira.");
      }
    });
  const procurar = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const dados = new FormData(ev.currentTarget);
    tentar(async () => {
      setLugares([]);
      const r = await procurarNoGoogleAcao(dados);
      if ("erros" in r) setErro(r.erros[0]);
      else setLugares(r.valor);
    });
  };
  const escolher = (l: Lugar) =>
    tentar(async () => {
      const dados = new FormData();
      dados.set("lugarId", l.id);
      dados.set("rotulo", [l.nome, l.endereco].filter(Boolean).join(", "));
      const r = await escolherLugarAcao(dados);
      if ("erros" in r) return setErro(r.erros[0]);
      setLugares([]);
      router.refresh();
    });
  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={procurar} noValidate className="flex flex-col gap-4">
        <Campo
          name="chave"
          rotulo={temChave ? "Trocar a chave do Google" : "Chave do Google"}
          type="password"
          autoComplete="off"
          ajuda={
            temChave
              ? "Vazio: continua a que está guardada."
              : "Da Places API (New), no Google Cloud. Fica cifrada e não aparece de novo."
          }
        />
        <Campo
          name="busca"
          rotulo="Nome da pizzaria e cidade"
          ajuda="Como aparece no Google Maps."
        />
        <div>
          <Botao type="submit" peso="secundario" carregando={ocupado}>
            Procurar
          </Botao>
        </div>
      </form>
      {erro && (
        <p role="alert" className="text-bad text-sm">
          {erro}
        </p>
      )}
      {lugares.length > 0 && (
        <ul className="divide-line divide-y" aria-label="Lugares encontrados">
          {lugares.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <b className="block text-sm font-semibold">{l.nome}</b>
                <span className="text-ink-3 text-sm">{l.endereco}</span>
              </div>
              <Botao
                type="button"
                peso="secundario"
                tamanho="pequeno"
                disabled={ocupado}
                onClick={() => escolher(l)}
              >
                É este
              </Botao>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
