"use client";

import { useId, useState, useTransition } from "react";
import { enviarImagemAcao } from "../../acoes";
import { reduzir } from "./imagens";

/** Escolhe a foto e já vê como ficou. Só vale depois de salvar o formulário. */
export function CampoDeFoto({
  nome,
  rotulo,
  valor = "",
}: {
  nome: string;
  rotulo: string;
  valor?: string;
}) {
  const id = useId();
  const [endereco, setEndereco] = useState(valor);
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();
  const enviada = /^\/foto\/([a-z0-9]+)$/.exec(endereco)?.[1];

  const enviar = (arquivo: File | undefined) => {
    if (!arquivo) return;
    iniciar(async () => {
      setErro("");
      const pronta = await reduzir(arquivo);
      if (!pronta) return setErro("Envie uma foto em JPG, PNG ou WebP.");
      const dados = new FormData();
      dados.set("imagem", new File([pronta], "imagem"));
      try {
        const r = await enviarImagemAcao(dados);
        if ("erros" in r) setErro(r.erros[0]);
        else setEndereco(`/foto/${r.valor}`);
      } catch {
        setErro("Não deu para enviar. Confira a internet e tente de novo.");
      }
    });
  };

  return (
    <div className="flex items-center gap-3 sm:col-span-2">
      <input type="hidden" name={nome} value={endereco} />
      {endereco ? (
        // eslint-disable-next-line @next/next/no-img-element -- arquivo privado, servido com a sessão da pessoa
        <img
          src={enviada ? `/api/arquivos/${enviada}` : endereco}
          alt="Foto escolhida"
          className="bg-surface-2 size-20 flex-none rounded-md object-cover"
        />
      ) : (
        <span
          aria-hidden
          className="bg-surface-2 size-20 flex-none rounded-md"
        />
      )}
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={id} className="text-ink-2 text-sm font-semibold">
          {rotulo}
        </label>
        <input
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={ocupado}
          onChange={(e) => {
            enviar(e.target.files?.[0]);
            e.target.value = "";
          }}
          className="text-ink-3 file:border-line-2 file:bg-surface file:text-ink w-full cursor-pointer text-sm file:mr-3 file:h-10 file:cursor-pointer file:rounded-md file:border file:px-3 file:font-semibold"
        />
        <span
          role={erro ? "alert" : "status"}
          className={erro ? "text-bad text-sm" : "text-ink-3 text-sm"}
        >
          {erro || (ocupado ? "Enviando..." : "")}
        </span>
      </div>
    </div>
  );
}
