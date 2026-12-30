"use client";

import { useRef, useState } from "react";
import type { ProdutoPublico } from "../../online/cardapio";
import {
  alternarOpcao,
  escolhidasDoGrupo,
  faltaEscolher,
  LIMITE_DA_QUANTIDADE,
  precoDaEscolha,
  tamanhoDaPizza,
  trocarTamanho,
} from "../../online/sacola";
import type { ItemCarrinho } from "../../types";
import styles from "./cardapio-online.module.css";
import { Folha, Foto, Quantidade, reais } from "./comum";
import { PizzaMontada } from "./pizza-montada";

export const grupoDeSabores = (p: ProdutoPublico) =>
  p.grupos.find((g) => g.calculo === "MEDIA");

export function MontarItem({
  produtos,
  produtoId,
  opcaoId,
  aoFechar,
  aoPor,
}: {
  /** O produto e, no caso da pizza, os outros tamanhos dela. */
  produtos: ProdutoPublico[];
  produtoId: string;
  opcaoId: string | null;
  aoFechar: () => void;
  aoPor: (item: ItemCarrinho, nome: string) => void;
}) {
  const [atualId, setAtualId] = useState(produtoId);
  const [escolhidas, setEscolhidas] = useState(opcaoId ? [opcaoId] : []);
  const [quantidade, setQuantidade] = useState(1);
  const [observacao, setObservacao] = useState("");
  const [cobrar, setCobrar] = useState(false);
  const corpo = useRef<HTMLDivElement>(null);
  const produto = produtos.find((p) => p.id === atualId) ?? produtos[0];
  const sabores = grupoDeSabores(produto);
  const saboresEscolhidos = sabores
    ? escolhidasDoGrupo(sabores, escolhidas).map((o) => o.nome)
    : [];
  const borda = produto.grupos
    .filter((g) => /borda/i.test(g.nome))
    .flatMap((g) => escolhidasDoGrupo(g, escolhidas))
    .find((o) => o.precoCentavos > 0)?.nome;
  const falta = faltaEscolher(produto, escolhidas);
  const total = precoDaEscolha(produto, escolhidas) * quantidade;

  function mudarTamanho(id: string) {
    const novo = produtos.find((p) => p.id === id)!;
    setEscolhidas(trocarTamanho(produto, novo, escolhidas));
    setAtualId(id);
  }
  function por() {
    if (falta) {
      setCobrar(true);
      const grupo = corpo.current?.querySelector<HTMLElement>(
        `[data-grupo="${CSS.escape(falta.id)}"]`,
      );
      grupo?.scrollIntoView({ block: "start" });
      grupo
        ?.querySelector<HTMLElement>("input:not(:disabled)")
        ?.focus({ preventScroll: true });
      return;
    }
    aoPor(
      {
        produtoId: produto.id,
        quantidade,
        opcoes: escolhidas,
        observacao: observacao.trim(),
      },
      saboresEscolhidos.join(" e ") || produto.nome,
    );
  }

  return (
    <Folha
      titulo={sabores ? "Monte a sua pizza" : produto.nome}
      aoFechar={aoFechar}
      rodape={
        <div className={styles.acaoComQuantidade}>
          <Quantidade
            nome="Quantidade"
            valor={quantidade}
            maximo={LIMITE_DA_QUANTIDADE}
            aoMudar={setQuantidade}
          />
          <button type="button" className={styles.botao} onClick={por}>
            <span>Pôr na sacola</span>
            <span className={styles.valorNoBotao}>
              {falta && !total ? "" : reais(total)}
            </span>
          </button>
        </div>
      }
    >
      <div ref={corpo} className={styles.pilha}>
        {sabores ? (
          <div className={styles.pizzaNaFolha}>
            <PizzaMontada
              sabores={saboresEscolhidos}
              borda={borda}
              fatias={tamanhoDaPizza(produto.nome).fatias ?? 8}
            />
            <p>
              <strong>
                {saboresEscolhidos.join(" e ") || "Escolha os sabores"}
              </strong>
              <span>
                {[
                  produtos.length > 1 ? tamanhoDaPizza(produto.nome).curto : "",
                  borda ?? "",
                ]
                  .filter(Boolean)
                  .join(", ")}
              </span>
            </p>
          </div>
        ) : produto.foto || produto.descricao ? (
          <div className={styles.campo}>
            {produto.foto ? <Foto id={produto.foto} grande /> : null}
            {produto.descricao ? <p>{produto.descricao}</p> : null}
          </div>
        ) : null}

        {produtos.length > 1 ? (
          <fieldset className={styles.grupo}>
            <legend>
              <b>Tamanho</b>
            </legend>
            <div className={styles.tamanhos}>
              {produtos.map((p) => {
                const { curto, fatias } = tamanhoDaPizza(p.nome);
                const maximo = grupoDeSabores(p)?.maximo ?? 1;
                return (
                  <label key={p.id} className={styles.escolha}>
                    <input
                      type="radio"
                      name="tamanho"
                      checked={p.id === produto.id}
                      disabled={p.emFalta}
                      onChange={() => mudarTamanho(p.id)}
                    />
                    {curto}
                    {fatias ? <small>{fatias} fatias</small> : null}
                    <small>
                      {maximo > 1 ? `até ${maximo} sabores` : "1 sabor"}
                    </small>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        {produto.grupos.map((g) => {
          const unica = g.maximo === 1 && g.minimo === 1;
          const pendente =
            cobrar && escolhidasDoGrupo(g, escolhidas).length < g.minimo;
          return (
            <fieldset key={g.id} className={styles.grupo} data-grupo={g.id}>
              <legend>
                <b>{g.nome}</b>
                <span>
                  {g.minimo === 0
                    ? "Opcional"
                    : g.maximo === 1
                      ? "1 opção"
                      : g.minimo === g.maximo
                        ? `${g.maximo} opções`
                        : `Até ${g.maximo}`}
                </span>
              </legend>
              {pendente ? (
                <p className={styles.erro} role="alert">
                  Escolha uma opção para continuar.
                </p>
              ) : null}
              {g.opcoes.map((o) => (
                <label key={o.id} className={styles.opcao}>
                  <input
                    type={unica ? "radio" : "checkbox"}
                    name={g.id}
                    checked={escolhidas.includes(o.id)}
                    disabled={o.emFalta}
                    onChange={() =>
                      setEscolhidas((e) => alternarOpcao(g, e, o.id))
                    }
                  />
                  <span className={styles.itemTexto}>
                    <span className={styles.itemNome}>{o.nome}</span>
                    {o.emFalta ? (
                      <span>Acabou por hoje</span>
                    ) : o.descricao ? (
                      <span className={styles.itemDescricao}>
                        {o.descricao}
                      </span>
                    ) : null}
                  </span>
                  {o.precoCentavos ? (
                    <span className={styles.preco}>
                      {g.calculo === "MEDIA" ? "" : "+ "}
                      {reais(o.precoCentavos)}
                    </span>
                  ) : null}
                </label>
              ))}
            </fieldset>
          );
        })}

        <label className={styles.campo}>
          <span>Alguma observação?</span>
          <textarea
            rows={2}
            maxLength={140}
            placeholder="Ex.: sem cebola"
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
          />
        </label>
      </div>
    </Folha>
  );
}
