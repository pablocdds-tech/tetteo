"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Botao } from "@/design-system/botao";
import { enviarImagemAcao } from "../../acoes";

const LADO = 1400;

/** Reduz no aparelho: foto de celular passa do limite de envio. */
export async function reduzir(arquivo: File): Promise<Blob | null> {
  const imagem = await createImageBitmap(arquivo).catch(() => null);
  if (!imagem) return null;
  const escala = Math.min(1, LADO / Math.max(imagem.width, imagem.height));
  const tela = document.createElement("canvas");
  tela.width = Math.max(1, Math.round(imagem.width * escala));
  tela.height = Math.max(1, Math.round(imagem.height * escala));
  tela.getContext("2d")?.drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close();
  // WebP guarda o fundo transparente do logo; quem não gera WebP devolve PNG.
  return new Promise((pronto) => tela.toBlob(pronto, "image/webp", 0.85));
}

export function Imagens({
  imagens,
  podeEditar,
}: {
  imagens: { id: string; tamanho: number }[];
  podeEditar: boolean;
}) {
  const router = useRouter();
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();

  const enviar = (arquivo: File | undefined) => {
    if (!arquivo) return;
    iniciar(async () => {
      setErro("");
      setAviso("");
      const pronta = await reduzir(arquivo);
      if (!pronta)
        return setErro(
          "Não conseguimos abrir esta imagem. Envie um arquivo JPG, PNG ou WebP.",
        );
      const dados = new FormData();
      dados.set("imagem", new File([pronta], "imagem"));
      try {
        const r = await enviarImagemAcao(dados);
        if ("erros" in r) return setErro(r.erros[0]);
        setAviso("Imagem enviada. Copie o endereço e cole no campo de foto.");
        router.refresh();
      } catch {
        setErro(
          "Não deu para confirmar o envio. Recarregue a página e confira.",
        );
      }
    });
  };
  const copiar = async (endereco: string) => {
    try {
      await navigator.clipboard.writeText(endereco);
      setErro("");
      setAviso("Endereço copiado.");
    } catch {
      setErro(`Não deu para copiar. O endereço é ${endereco}`);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {podeEditar && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Enviar imagem
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={ocupado}
            onChange={(e) => {
              enviar(e.target.files?.[0]);
              e.target.value = "";
            }}
            className="text-ink-2 font-normal"
          />
        </label>
      )}
      <p role="status" className="text-ok text-sm">
        {ocupado ? "Enviando..." : aviso}
      </p>
      {erro && (
        <p role="alert" className="text-bad text-sm">
          {erro}
        </p>
      )}
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {imagens.map(({ id, tamanho }) => (
          <li key={id} className="flex flex-col gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- arquivo privado, servido com a sessão da pessoa */}
            <img
              src={`/api/arquivos/${id}`}
              alt=""
              loading="lazy"
              className="bg-surface-2 aspect-square w-full rounded-md object-contain"
            />
            <Botao
              type="button"
              peso="secundario"
              tamanho="pequeno"
              onClick={() => copiar(`/foto/${id}`)}
            >
              Copiar endereço
            </Botao>
            <span className="text-ink-3 text-xs">
              {Math.ceil(tamanho / 1024)} KB
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
