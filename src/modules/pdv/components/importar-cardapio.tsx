"use client";

import { useRef, useState, useTransition } from "react";

import {
  LinkIntegrado as Link,
  useAmbienteProprio,
} from "@/core/shell/link-integrado";
import { Botao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";

import type {
  ImportacaoConferida,
  ItemConferido,
  ResultadoConferencia,
  ResultadoImportacao,
} from "../importacao-types";
import { precoMinimo } from "../schemas/preco-minimo";
import styles from "./importar-cardapio.module.css";
import comum from "./secoes-pdv.module.css";

/** Bem abaixo do limite de 1 MB de uma ação do servidor. */
const TAMANHO_MAXIMO = 700_000;
const moeda = (valor: number) =>
  (valor / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const produtos = (n: number) => `${n} ${n === 1 ? "produto" : "produtos"}`;
const SITUACOES = {
  NOVO: { nome: "Novo", tom: "info" },
  MUDOU: { nome: "Mudou", tom: "aviso" },
  IGUAL: { nome: "Já está igual", tom: "neutro" },
} as const;
const podeMarcar = (item: ItemConferido) =>
  item.situacao === "NOVO" || item.situacao === "MUDOU";

export function ImportarCardapio({
  conferir,
  importar,
}: {
  conferir: (texto: string) => Promise<ResultadoConferencia>;
  importar: (
    texto: string,
    escolhidos: { origem: string; assinatura: string }[],
  ) => Promise<ResultadoImportacao>;
}) {
  const proprio = useAmbienteProprio();
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<{
    nome: string;
    texto: string;
  } | null>(null);
  const [conferencia, setConferencia] = useState<ImportacaoConferida | null>(
    null,
  );
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [ocupado, iniciar] = useTransition();

  function escolherArquivo(escolhido: File | undefined) {
    if (!escolhido) return;
    setErro("");
    setOk("");
    setConferencia(null);
    if (escolhido.size > TAMANHO_MAXIMO) {
      setErro("O arquivo é grande demais para ser um cardápio.");
      return;
    }
    iniciar(async () => {
      try {
        const texto = await escolhido.text();
        const resultado = await conferir(texto);
        if (resultado.erro || !resultado.conferencia) {
          setErro(resultado.erro ?? "Não foi possível conferir o cardápio.");
          return;
        }
        setArquivo({ nome: escolhido.name, texto });
        setConferencia(resultado.conferencia);
        setMarcados(
          new Set(
            resultado.conferencia.itens
              .filter(podeMarcar)
              .map((item) => item.origem),
          ),
        );
      } catch {
        setErro("Não foi possível conferir o cardápio. Tente novamente.");
      }
    });
  }

  function confirmar() {
    if (!arquivo || !conferencia || ocupado) return;
    const escolhidos = conferencia.itens
      .filter((item) => marcados.has(item.origem))
      .map(({ origem, assinatura }) => ({ origem, assinatura }));
    setErro("");
    iniciar(async () => {
      try {
        const resultado = await importar(arquivo.texto, escolhidos);
        if (resultado.erro) {
          setErro(resultado.erro);
          return;
        }
        setOk(resultado.ok ?? "Produtos importados.");
        setConferencia(null);
        setArquivo(null);
      } catch {
        setErro(
          "Não foi possível confirmar a importação. Escolha o arquivo de novo: os produtos que já entraram aparecem como “Já está igual”.",
        );
      }
    });
  }

  const itens = conferencia?.itens ?? [];
  const disponiveis = itens.filter((item) => item.situacao !== "FORA");
  const marcaveis = disponiveis.filter(podeMarcar);
  const fora = itens.filter((item) => item.situacao === "FORA");
  const categorias = [...new Set(disponiveis.map((item) => item.categoria))];

  return (
    <div className={comum.pagina}>
      <header className={comum.barra}>
        <div>
          <h1 className={proprio ? "sr-only" : comum.titulo}>
            Importar do Cardápio Web
          </h1>
          <p className="text-ink-3 mt-1 max-w-2xl text-sm">
            Traz nomes, preços, sabores e bordas do que está à venda. Você
            confere a lista antes de gravar, e pode importar de novo quando
            mudar algum preço.
          </p>
        </div>
        <Link className={comum.botao} href="/pdv/catalogo">
          Voltar ao catálogo
        </Link>
      </header>

      <section className={styles.arquivo} aria-label="Arquivo do cardápio">
        <div>
          <strong>
            {arquivo ? arquivo.nome : "Escolha o arquivo do cardápio"}
          </strong>
          <p>
            {arquivo
              ? `${produtos(itens.length)} à venda no arquivo.`
              : "É o arquivo .json do cardápio completo. O Claude ou o Codex gera esse arquivo a partir da sua conta do Cardápio Web."}
          </p>
        </div>
        <input
          ref={entrada}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          tabIndex={-1}
          aria-label="Arquivo do cardápio"
          disabled={ocupado}
          onChange={(evento) => {
            escolherArquivo(evento.target.files?.[0]);
            // Permite escolher o mesmo arquivo outra vez.
            evento.target.value = "";
          }}
        />
        <Botao
          peso={conferencia ? "secundario" : "primario"}
          onClick={() => entrada.current?.click()}
          carregando={ocupado && !conferencia}
          disabled={ocupado}
        >
          {arquivo ? "Trocar arquivo" : "Escolher arquivo"}
        </Botao>
      </section>

      <div aria-live="polite" className={styles.recados}>
        {erro && (
          <p role="alert" className={styles.erro}>
            <Icone nome="alerta" tamanho={18} />
            {erro}
          </p>
        )}
        {ok && (
          <p className={styles.ok}>
            <Icone nome="check" tamanho={18} />
            <span>
              {ok}{" "}
              <Link className={comum.link} href="/pdv/catalogo">
                Ver no catálogo
              </Link>
            </span>
          </p>
        )}
      </div>

      {conferencia && (
        <>
          {itens.some((item) => item.situacao === "NOVO") && (
            <p className={styles.aviso}>
              <Icone nome="info" tamanho={18} />
              Produto novo entra sem ficha técnica: vende normalmente, mas não
              baixa o estoque nem entra no custo até você preencher a ficha.
            </p>
          )}

          {categorias.map((categoria) => (
            <fieldset key={categoria} className={styles.categoria}>
              <legend>{categoria}</legend>
              {disponiveis
                .filter((item) => item.categoria === categoria)
                .map((item) => (
                  <ItemDaLista
                    key={item.origem}
                    item={item}
                    marcado={marcados.has(item.origem)}
                    ocupado={ocupado}
                    aoMarcar={(marcado) =>
                      setMarcados((atuais) => {
                        const novos = new Set(atuais);
                        if (marcado) novos.add(item.origem);
                        else novos.delete(item.origem);
                        return novos;
                      })
                    }
                  />
                ))}
            </fieldset>
          ))}

          {(fora.length > 0 || conferencia.sairam.length > 0) && (
            <section className={styles.categoria} aria-label="Ficam de fora">
              <h2>Ficam de fora</h2>
              {fora.map((item) => (
                <div key={item.origem} className={styles.fora}>
                  <strong>{item.nome}</strong>
                  <p>{item.motivo}</p>
                </div>
              ))}
              {conferencia.sairam.map((nome) => (
                <div key={nome} className={styles.fora}>
                  <strong>{nome}</strong>
                  <p>
                    Não está mais à venda no Cardápio Web, mas continua no PDV.
                    Desative a ficha se não quiser mais vender.
                  </p>
                </div>
              ))}
            </section>
          )}

          <footer className={styles.rodape}>
            <span>
              {marcaveis.length
                ? `${marcados.size} de ${produtos(marcaveis.length)} para importar`
                : "O PDV já está igual ao cardápio."}
            </span>
            {marcaveis.length > 0 && (
              <div className={comum.acoes}>
                <Botao
                  peso="fantasma"
                  disabled={ocupado}
                  onClick={() =>
                    setMarcados(
                      marcados.size
                        ? new Set()
                        : new Set(marcaveis.map((item) => item.origem)),
                    )
                  }
                >
                  {marcados.size ? "Desmarcar todos" : "Marcar todos"}
                </Botao>
                <Botao
                  onClick={confirmar}
                  carregando={ocupado}
                  disabled={ocupado || !marcados.size}
                >
                  Importar {produtos(marcados.size)}
                </Botao>
              </div>
            )}
          </footer>
        </>
      )}
    </div>
  );
}

function ItemDaLista({
  item,
  marcado,
  ocupado,
  aoMarcar,
}: {
  item: ItemConferido;
  marcado: boolean;
  ocupado: boolean;
  aoMarcar: (marcado: boolean) => void;
}) {
  if (item.situacao === "FORA") return null;
  const situacao = SITUACOES[item.situacao];
  return (
    <div className={styles.item}>
      <label>
        <input
          type="checkbox"
          checked={marcado}
          disabled={ocupado || !podeMarcar(item)}
          onChange={(evento) => aoMarcar(evento.target.checked)}
        />
        <span className={styles.nome}>{item.nome}</span>
        <Etiqueta tom={situacao.tom}>{situacao.nome}</Etiqueta>
        <span className={styles.preco}>
          {item.grupos.some((g) => g.minimo > 0) ? "A partir de " : ""}
          {moeda(precoMinimo(item))}
        </span>
      </label>
      {item.mudancas.length > 0 && (
        <ul className={styles.mudancas}>
          {item.mudancas.map((mudanca) => (
            <li key={mudanca}>{mudanca}</li>
          ))}
        </ul>
      )}
      {item.grupos.length > 0 && (
        <details className={styles.opcoes}>
          <summary>
            {item.grupos
              .map(
                (g) =>
                  `${g.nome} (${g.opcoes.length} ${g.opcoes.length === 1 ? "opção" : "opções"})`,
              )
              .join(" · ")}
          </summary>
          {item.grupos.map((grupo) => (
            <div key={grupo.id}>
              <h3>{grupo.nome}</h3>
              <p>
                {grupo.minimo === grupo.maximo
                  ? `Escolhe ${grupo.maximo}`
                  : `Escolhe de ${grupo.minimo} a ${grupo.maximo}`}
                {grupo.calculo === "MEDIA" && grupo.maximo > 1
                  ? ", e o preço é a média dos escolhidos"
                  : ""}
              </p>
              <ul>
                {grupo.opcoes.map((opcao) => (
                  <li key={opcao.id}>
                    <span>{opcao.nome}</span>
                    <span>{moeda(opcao.precoCentavos)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
