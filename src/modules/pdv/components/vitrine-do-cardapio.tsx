"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Botao, estiloDeBotao } from "@/design-system/botao";
import { Icone } from "@/design-system/icones";
import { enviarFotoDaVitrineAcao, salvarVitrineAcao } from "../acoes-online";
import {
  chaveOpcao,
  chaveProduto,
  nomeBonito,
  type ItemVitrine,
} from "../online/cardapio";
import type { RespostaOnline } from "../online/resposta";
import type { ConfigOnline } from "../services/cardapio-online";
import styles from "./cardapio-online-admin.module.css";
import comum from "./secoes-pdv.module.css";

const SEM_CONFIRMACAO =
  "A confirmação não chegou. Atualize a página para ver como ficou.";
const LADO_ENVIADO = 1200;

/**
 * Reduz a foto no próprio aparelho: a foto do celular tem vários megabytes, e
 * o cardápio usa 900 pixels. O servidor confere e reescreve de novo.
 */
async function reduzirFoto(arquivo: File, transparente: boolean) {
  const imagem = await createImageBitmap(arquivo).catch(() => null);
  if (!imagem) return null;
  const lado = transparente ? 400 : LADO_ENVIADO;
  const escala = Math.min(1, lado / Math.max(imagem.width, imagem.height));
  const tela = document.createElement("canvas");
  tela.width = Math.max(1, Math.round(imagem.width * escala));
  tela.height = Math.max(1, Math.round(imagem.height * escala));
  tela.getContext("2d")?.drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close();
  return new Promise<Blob | null>((pronto) =>
    tela.toBlob(pronto, transparente ? "image/png" : "image/jpeg", 0.85),
  );
}

/** Uma linha: foto à esquerda, texto à direita. Cada mudança salva na hora. */
export function ItemDaVitrine({
  chave,
  nome,
  detalhe,
  item,
  semTexto = false,
}: {
  chave: string;
  nome: string;
  detalhe: string;
  item?: ItemVitrine;
  semTexto?: boolean;
}) {
  const router = useRouter();
  const [texto, setTexto] = useState(item?.descricao ?? "");
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();
  const executar = (acao: () => Promise<RespostaOnline<unknown> | string>) =>
    iniciar(async () => {
      setErro("");
      try {
        const r = await acao();
        if (typeof r === "string") setErro(r);
        else if (r.erro !== undefined) setErro(r.erro);
        else router.refresh();
      } catch {
        setErro(SEM_CONFIRMACAO);
      }
    });
  const enviar = (arquivo: File | undefined) => {
    if (!arquivo) return;
    executar(async () => {
      const foto = await reduzirFoto(arquivo, semTexto);
      if (!foto)
        return "Não conseguimos abrir esta foto. Envie um arquivo JPG, PNG ou WebP.";
      const formulario = new FormData();
      formulario.set("chave", chave);
      formulario.set("foto", foto);
      return enviarFotoDaVitrineAcao(formulario);
    });
  };
  return (
    <li>
      <div className={styles.miniatura}>
        {item?.arquivoId ? (
          // eslint-disable-next-line @next/next/no-img-element -- arquivo privado, servido com a sessão da pessoa
          <img src={`/api/arquivos/${item.arquivoId}`} alt="" loading="lazy" />
        ) : (
          "Sem foto"
        )}
      </div>
      <div className={styles.texto}>
        <h3>
          {nome}
          <small>{detalhe}</small>
        </h3>
        {!semTexto && (
          <textarea
            aria-label={`Descrição de ${nome}`}
            placeholder="Ingredientes ou o que vem no prato"
            rows={2}
            maxLength={400}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        )}
        {erro && (
          <p role="alert" className="text-bad text-sm">
            {erro}
          </p>
        )}
        <div className={comum.acoes}>
          <label
            className={`${estiloDeBotao("secundario", "pequeno")} ${styles.arquivo}`}
          >
            {ocupado
              ? "Salvando"
              : item?.arquivoId
                ? "Trocar foto"
                : "Enviar foto"}
            <input
              type="file"
              accept="image/*"
              disabled={ocupado}
              aria-label={`Foto de ${nome}`}
              onChange={(e) => {
                enviar(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {item?.arquivoId && (
            <Botao
              peso="fantasma"
              tamanho="pequeno"
              disabled={ocupado}
              onClick={() =>
                executar(() => salvarVitrineAcao({ chave, arquivoId: null }))
              }
            >
              Tirar foto
            </Botao>
          )}
          {!semTexto && texto.trim() !== (item?.descricao ?? "") && (
            <Botao
              tamanho="pequeno"
              disabled={ocupado}
              onClick={() =>
                executar(() => salvarVitrineAcao({ chave, descricao: texto }))
              }
            >
              Salvar texto
            </Botao>
          )}
        </div>
      </div>
    </li>
  );
}

export function VitrineDoCardapio({
  loja,
  trazer,
}: {
  loja: ConfigOnline;
  trazer: (
    texto: string,
  ) => Promise<
    RespostaOnline<{ textos: number; fotos: number; falhas: number }>
  >;
}) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [soSemFoto, setSoSemFoto] = useState(false);
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(
    null,
  );
  const [ocupado, iniciar] = useTransition();
  const vitrine = new Map(loja.vitrine.map((v) => [v.chave, v]));
  const itens = new Map<string, { nome: string; detalhe: string }>();
  for (const p of loja.produtos)
    itens.set(chaveProduto(p.id), {
      nome: nomeBonito(p.nome),
      detalhe: p.categoria,
    });
  for (const g of loja.produtos.flatMap((p) => p.grupos))
    for (const o of g.opcoes)
      if (!itens.has(chaveOpcao(o.nome)))
        itens.set(chaveOpcao(o.nome), {
          nome: nomeBonito(o.nome),
          detalhe: nomeBonito(g.nome),
        });
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const lista = [...itens].filter(
    ([chave, i]) =>
      (!soSemFoto || !vitrine.get(chave)?.arquivoId) &&
      `${i.nome} ${i.detalhe}`.toLocaleLowerCase("pt-BR").includes(termo),
  );
  const comFoto = [...itens.keys()].filter(
    (c) => vitrine.get(c)?.arquivoId,
  ).length;

  function trazerArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setAviso(null);
    iniciar(async () => {
      try {
        const r = await trazer(await arquivo.text());
        if (r.erro !== undefined) setAviso({ erro: true, texto: r.erro });
        else {
          const { textos, fotos, falhas } = r.valor;
          setAviso({
            erro: false,
            texto: `${textos} ${textos === 1 ? "texto" : "textos"} e ${fotos} ${fotos === 1 ? "foto" : "fotos"} chegaram.${falhas ? ` ${falhas} ${falhas === 1 ? "foto não veio" : "fotos não vieram"}: escolha o arquivo de novo para tentar.` : ""}`,
          });
          router.refresh();
        }
      } catch {
        setAviso({ erro: true, texto: SEM_CONFIRMACAO });
      }
    });
  }
  return (
    <>
      <h2>Fotos e textos</h2>
      <p className={comum.legenda}>
        {comFoto} de {itens.size} itens têm foto. A foto e o texto de um sabor
        valem para todos os tamanhos.
      </p>
      <div className={styles.estado}>
        <div>
          <h2>Trazer do Cardápio Web</h2>
          <p>
            Use o mesmo arquivo .json da importação de produtos. Só o que está
            vazio aqui é preenchido.
          </p>
        </div>
        <label className={`${estiloDeBotao("secundario")} ${styles.arquivo}`}>
          {ocupado ? "Trazendo fotos" : "Escolher arquivo"}
          <input
            type="file"
            accept=".json,application/json"
            disabled={ocupado}
            aria-label="Arquivo do cardápio do Cardápio Web"
            onChange={(e) => {
              trazerArquivo(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {aviso && (
        <p
          role={aviso.erro ? "alert" : "status"}
          className={aviso.erro ? styles.erro : styles.ok}
        >
          {aviso.texto}
        </p>
      )}
      <div className={comum.acoes}>
        <label className={comum.busca}>
          <Icone nome="lupa" tamanho={18} />
          <input
            type="search"
            aria-label="Buscar produto ou sabor"
            placeholder="Buscar produto ou sabor"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <label className={styles.marca}>
          <input
            type="checkbox"
            checked={soSemFoto}
            onChange={(e) => setSoSemFoto(e.target.checked)}
          />
          Só o que está sem foto
        </label>
      </div>
      <ul className={styles.vitrine}>
        {lista.map(([chave, i]) => {
          const item = vitrine.get(chave);
          return (
            <ItemDaVitrine
              // O texto trazido de fora precisa aparecer no campo.
              key={`${chave}:${item?.descricao ?? ""}`}
              chave={chave}
              nome={i.nome}
              detalhe={i.detalhe}
              item={item}
            />
          );
        })}
      </ul>
    </>
  );
}
