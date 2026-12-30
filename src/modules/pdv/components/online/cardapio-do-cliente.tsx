"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { ProdutoPublico } from "../../online/cardapio";
import {
  limparSacola,
  LIMITE_DE_ITENS,
  porNaSacola,
  precoDaEscolha,
  resumoDaSacola,
  tamanhoDaPizza,
} from "../../online/sacola";
import type { PaginaDoCardapio } from "../../services/cardapio-online";
import styles from "./cardapio-online.module.css";
import { Foto, guardar, linkWhatsapp, reais, useGuardado } from "./comum";
import { grupoDeSabores, MontarItem } from "./montar-item";
import { PizzaMontada } from "./pizza-montada";
import { SacolaDoCliente } from "./sacola-do-cliente";

type Tela =
  | { tipo: "item"; produtoId: string; opcaoId: string | null }
  | { tipo: "sacola" };
type LinhaDoCardapio = {
  produtoId: string;
  opcaoId: string | null;
  nome: string;
  detalhe?: string;
  descricao: string;
  foto: string | null;
  preco: string;
  emFalta: boolean;
};
const TRES_HORAS = 3 * 3_600_000;

/** Pizza é um produto por tamanho; o maior dá os preços da lista. */
const tamanhosDe = (produtos: ProdutoPublico[]) =>
  produtos
    .filter((p) => grupoDeSabores(p))
    .sort(
      (a, b) =>
        (tamanhoDaPizza(a.nome).fatias ?? 0) -
          (tamanhoDaPizza(b.nome).fatias ?? 0) ||
        a.precoCentavos - b.precoCentavos,
    );

export function CardapioDoCliente({ pagina }: { pagina: PaginaDoCardapio }) {
  const { loja, cardapio, cobertura, situacaoTexto } = pagina;
  const router = useRouter();
  const [tela, setTela] = useState<Tela | null>(null);
  const [aviso, setAviso] = useState("");
  const [visivel, setVisivel] = useState(0);
  const guardada = useGuardado("sacola");
  const ultimo = useGuardado("ultimo-pedido") as {
    codigo: string;
    em: number;
  } | null;
  const { itens, tirados } = useMemo(
    () => limparSacola(cardapio, guardada),
    [cardapio, guardada],
  );
  const sacola = resumoDaSacola(cardapio, itens);

  // O botão de voltar do celular fecha a tela de cima, sem sair do cardápio.
  useEffect(() => {
    const voltar = () => setTela(null);
    window.addEventListener("popstate", voltar);
    return () => window.removeEventListener("popstate", voltar);
  }, []);
  // Quem volta para a aba depois de um tempo vê preço e horário de agora.
  useEffect(() => {
    const conferir = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", conferir);
    return () => document.removeEventListener("visibilitychange", conferir);
  }, [router]);
  const secoes = cardapio.categorias.length;
  useEffect(() => {
    const observador = new IntersectionObserver(
      (vistos) => {
        const visto = vistos.find((v) => v.isIntersecting);
        if (visto) setVisivel(Number((visto.target as HTMLElement).dataset.n));
      },
      { rootMargin: "-30% 0px -65% 0px" },
    );
    document
      .querySelectorAll("[data-secao]")
      .forEach((s) => observador.observe(s));
    return () => observador.disconnect();
  }, [secoes]);

  function abrir(nova: Tela) {
    if (!tela) window.history.pushState({ folha: true }, "");
    setAviso("");
    setTela(nova);
    if (nova.tipo === "sacola") router.refresh();
  }
  const fechar = () => window.history.back();

  const todos = cardapio.categorias.flatMap((c) => c.produtos);
  const pizzas = tamanhosDe(todos);
  const maior = pizzas.filter((p) => !p.emFalta).at(-1);
  const favoritos = maior
    ? cardapio.destaques
        .filter((d) => d.produtoId === maior.id && d.opcaoId)
        .slice(0, 2)
    : [];
  const metades =
    maior && grupoDeSabores(maior)!.maximo > 1 && favoritos.length === 2
      ? {
          nomes: favoritos.map((f) => f.nome),
          preco: precoDaEscolha(
            maior,
            favoritos.map((f) => f.opcaoId!),
          ),
        }
      : null;

  const linha = (l: LinhaDoCardapio) => (
    <li key={`${l.produtoId}-${l.opcaoId}`}>
      <button
        type="button"
        className={styles.item}
        disabled={l.emFalta}
        onClick={() =>
          abrir({ tipo: "item", produtoId: l.produtoId, opcaoId: l.opcaoId })
        }
      >
        <span className={styles.itemTexto}>
          <span className={styles.itemNome}>{l.nome}</span>
          {l.descricao ? (
            <span className={styles.itemDescricao}>{l.descricao}</span>
          ) : null}
          <span className={styles.preco}>
            {l.emFalta ? "Acabou por hoje" : l.preco}
          </span>
        </span>
        {l.foto ? <Foto id={l.foto} /> : null}
      </button>
    </li>
  );
  const linhaDoProduto = (p: ProdutoPublico) =>
    linha({
      ...p,
      produtoId: p.id,
      opcaoId: null,
      preco: `${p.aPartir ? "A partir de " : ""}${reais(p.precoCentavos)}`,
    });

  const menorFrete = cobertura
    ? Math.min(
        ...cobertura.bairros.map((b) => b.freteCentavos),
        cobertura.outros?.freteCentavos ?? Infinity,
      )
    : Infinity;
  const modos = [
    Number.isFinite(menorFrete)
      ? `Entrega a partir de ${reais(menorFrete)}`
      : "",
    loja.aceitaRetirada ? `Retirada em ${loja.retiradaMinutos} min` : "",
  ].filter(Boolean);
  const aberto =
    tela?.tipo === "item" ? todos.find((p) => p.id === tela.produtoId) : null;

  return (
    <>
      <header className={styles.topo}>
        <div className={styles.largura}>
          <div className={styles.marca}>
            {loja.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- já sai pequena do servidor
              <img src={`/foto/${loja.logo}`} alt="" width="48" height="48" />
            ) : null}
            <div>
              <h1>{loja.nome}</h1>
              <p className={styles.situacao}>
                <strong>{situacaoTexto}</strong>
                {modos.length ? (
                  <>
                    <br />
                    {modos.join(" · ")}
                  </>
                ) : null}
              </p>
            </div>
          </div>
          {maior ? (
            <div className={styles.chamada}>
              <div className={styles.chamadaTexto}>
                <h2>
                  {metades
                    ? `Metade ${metades.nomes[0].toLocaleLowerCase("pt-BR")}, metade ${metades.nomes[1].toLocaleLowerCase("pt-BR")}`
                    : "Monte a pizza do seu jeito"}
                </h2>
                {metades ? (
                  <p>
                    {tamanhoDaPizza(maior.nome).curto} por{" "}
                    {reais(metades.preco)}
                  </p>
                ) : null}
                <button
                  type="button"
                  className={styles.botaoClaro}
                  onClick={() =>
                    abrir({ tipo: "item", produtoId: maior.id, opcaoId: null })
                  }
                >
                  Montar minha pizza
                </button>
              </div>
              <PizzaMontada
                sabores={metades?.nomes ?? ["Calabresa", "Frango"]}
                fatias={tamanhoDaPizza(maior.nome).fatias ?? 8}
              />
            </div>
          ) : null}
        </div>
      </header>

      {ultimo && pagina.geradoEm - ultimo.em < TRES_HORAS ? (
        <div className={styles.faixa}>
          <div className={styles.largura}>
            <span>Você fez um pedido há pouco.</span>
            <a href={`/pedido/${ultimo.codigo}`}>Acompanhar</a>
          </div>
        </div>
      ) : null}

      <nav className={styles.secoes} aria-label="Partes do cardápio">
        <ul className={styles.largura}>
          {cardapio.categorias.map((c, i) => (
            <li key={c.nome}>
              <a href={`#secao-${i}`} aria-current={visivel === i}>
                {c.nome}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <main className={styles.largura}>
        {cardapio.destaques.length ? (
          <section className={styles.secao}>
            <h2>As mais pedidas</h2>
            <ul className={styles.itens}>
              {cardapio.destaques.map((d) =>
                linha({
                  ...d,
                  emFalta: false,
                  preco: d.detalhe
                    ? `${reais(d.precoCentavos)} a ${tamanhoDaPizza(d.detalhe).curto.toLocaleLowerCase("pt-BR")}`
                    : reais(d.precoCentavos),
                }),
              )}
            </ul>
          </section>
        ) : null}
        {cardapio.categorias.map((c, i) => {
          const tamanhos = tamanhosDe(c.produtos);
          const referencia = tamanhos.at(-1);
          const sabores = referencia && grupoDeSabores(referencia);
          return (
            <section
              key={c.nome}
              id={`secao-${i}`}
              data-secao
              data-n={i}
              className={styles.secao}
            >
              <h2>{c.nome}</h2>
              {referencia && sabores ? (
                <>
                  <p className={styles.secaoNota}>
                    {tamanhos.length > 1
                      ? `Preços da ${tamanhoDaPizza(referencia.nome).curto.toLocaleLowerCase("pt-BR")}. ${tamanhos
                          .slice(0, -1)
                          .map(
                            (t) =>
                              `${tamanhoDaPizza(t.nome).curto} a partir de ${reais(t.precoCentavos)}`,
                          )
                          .join(", ")}.`
                      : referencia.nome}
                  </p>
                  <ul className={styles.itens}>
                    {sabores.opcoes.map((o) =>
                      linha({
                        ...o,
                        produtoId: referencia.id,
                        opcaoId: o.id,
                        preco: reais(referencia.baseCentavos + o.precoCentavos),
                        emFalta: o.emFalta || referencia.emFalta,
                      }),
                    )}
                  </ul>
                </>
              ) : null}
              <ul className={styles.itens}>
                {c.produtos
                  .filter((p) => !tamanhos.includes(p))
                  .map(linhaDoProduto)}
              </ul>
            </section>
          );
        })}
      </main>

      <footer className={`${styles.rodape} ${styles.largura}`}>
        <div>
          <p>{loja.nome}</p>
          {loja.endereco ? <p>{loja.endereco}</p> : null}
          {loja.whatsapp ? (
            <a
              href={linkWhatsapp(loja.whatsapp, "Oi! Vim pelo cardápio.")}
              target="_blank"
              rel="noreferrer"
            >
              Falar no WhatsApp
            </a>
          ) : null}
        </div>
      </footer>

      <p className={styles.soLeitor} role="status">
        {aviso}
      </p>
      {sacola.quantidade ? (
        <div className={styles.barra}>
          <div className={styles.largura}>
            <button
              type="button"
              className={styles.botao}
              onClick={() => abrir({ tipo: "sacola" })}
            >
              <span>
                Ver sacola ({sacola.quantidade}{" "}
                {sacola.quantidade === 1 ? "item" : "itens"})
              </span>
              <span className={styles.valorNoBotao}>
                {reais(sacola.subtotalCentavos)}
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {tela?.tipo === "item" && aberto ? (
        <MontarItem
          produtos={
            pizzas.includes(aberto)
              ? tamanhosDe(
                  cardapio.categorias.find((c) => c.produtos.includes(aberto))!
                    .produtos,
                )
              : [aberto]
          }
          produtoId={aberto.id}
          opcaoId={tela.opcaoId}
          aoFechar={fechar}
          aoPor={(item, nome) => {
            guardar(
              "sacola",
              porNaSacola(itens, item).slice(0, LIMITE_DE_ITENS),
            );
            fechar();
            setAviso(`${nome} na sacola.`);
          }}
        />
      ) : null}
      {tela?.tipo === "sacola" ? (
        <SacolaDoCliente
          pagina={pagina}
          itens={itens}
          tirados={tirados}
          aoMudar={(novos) => guardar("sacola", novos)}
          aoFechar={fechar}
        />
      ) : null}
    </>
  );
}
