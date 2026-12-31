"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { novoCodigo } from "../../online/codigo";
import { NOME_FORMA } from "../../online/formas";
import {
  corpoDoPedido,
  erroNosDados,
  freteDoBairro,
  LIMITE_DA_QUANTIDADE,
  resumoDaSacola,
  type CampoDoPedido,
  type DadosDoCliente,
} from "../../online/sacola";
import type { PaginaDoCardapio } from "../../services/cardapio-online";
import type { ItemCarrinho } from "../../types";
import styles from "./cardapio-online.module.css";
import { Folha, guardar, lerGuardado, Quantidade, reais } from "./comum";

const OUTRO = "__outro";
const VAZIO: DadosDoCliente = {
  nome: "",
  telefone: "",
  modalidade: "ENTREGA",
  logradouro: "",
  numero: "",
  complemento: "",
  bairro: "",
  referencia: "",
  pagamento: "",
  troco: "",
  observacao: "",
};
type Tentativa = { codigo: string; resumo: string };

/** Compara tentativas sem deixar nome e endereço guardados no aparelho. */
async function resumir(texto: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(texto),
  );
  return [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
/** Uma resposta perdida no 4G não pode virar duas pizzas. */
const jaChegou = async (codigo: string) =>
  (await fetch(`/api/pedido/${codigo}`, { cache: "no-store" })).ok;

export function SacolaDoCliente({
  pagina,
  itens,
  tirados,
  aoMudar,
  aoFechar,
}: {
  pagina: PaginaDoCardapio;
  itens: ItemCarrinho[];
  tirados: number;
  aoMudar: (itens: ItemCarrinho[]) => void;
  aoFechar: () => void;
}) {
  const { loja, cardapio, cobertura, situacao, situacaoTexto } = pagina;
  const router = useRouter();
  const [dados, setDados] = useState<DadosDoCliente>(() => {
    const guardados = lerGuardado("dados") as Partial<DadosDoCliente> | null;
    const juntos = { ...VAZIO, ...guardados };
    return {
      ...juntos,
      modalidade: !cobertura
        ? "RETIRADA"
        : loja.aceitaRetirada
          ? juntos.modalidade
          : "ENTREGA",
      pagamento:
        juntos.pagamento && loja.formas.includes(juntos.pagamento)
          ? juntos.pagamento
          : "",
      troco: "",
      observacao: "",
    };
  });
  const bairros = cobertura?.bairros ?? [];
  const [digitarBairro, setDigitarBairro] = useState(
    () =>
      !bairros.length ||
      (!!dados.bairro && !bairros.some((b) => b.nome === dados.bairro)),
  );
  const [lembrar, setLembrar] = useState(true);
  const [erro, setErro] = useState<{
    campo?: CampoDoPedido;
    texto: string;
  } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const corpo = useRef<HTMLFormElement>(null);

  const resumo = resumoDaSacola(cardapio, itens);
  const entrega = dados.modalidade === "ENTREGA";
  const taxa =
    entrega && cobertura ? freteDoBairro(cobertura, dados.bairro) : null;
  const total = resumo.subtotalCentavos + (taxa?.freteCentavos ?? 0);
  const faltaMinimo = loja.minimoCentavos - resumo.subtotalCentavos;

  const mudar = (campo: CampoDoPedido, valor: string) => {
    setErro(null);
    setDados((d) => ({ ...d, [campo]: valor }));
  };
  /** Rótulo, valor e erro de um campo de texto. */
  const texto = (
    campo: CampoDoPedido,
    rotulo: string,
    extra: React.InputHTMLAttributes<HTMLInputElement> = {},
    classe = "",
  ) => (
    <label className={`${styles.campo} ${classe}`}>
      <span>{rotulo}</span>
      <input
        name={campo}
        value={dados[campo]}
        onChange={(e) => mudar(campo, e.target.value)}
        aria-invalid={erro?.campo === campo}
        {...extra}
      />
      {doCampo(campo)}
    </label>
  );
  const doCampo = (campo: CampoDoPedido) =>
    erro?.campo === campo ? (
      <span className={styles.erro} role="alert">
        {erro.texto}
      </span>
    ) : null;

  function concluir(codigo: string) {
    guardar("tentativa", null);
    guardar("sacola", null);
    guardar("ultimo-pedido", { codigo, em: Date.now() });
    guardar("dados", lembrar ? { ...dados, troco: "", observacao: "" } : null);
    router.push(`/pedido/${codigo}`);
  }
  async function enviar() {
    const problema = erroNosDados(dados, cobertura, total);
    if (problema) {
      setErro(problema);
      corpo.current
        ?.querySelector<HTMLElement>(`[name="${problema.campo}"]`)
        ?.focus();
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      const conteudo = await resumir(
        JSON.stringify(corpoDoPedido("", dados, itens, total)),
      );
      const anterior = lerGuardado("tentativa") as Tentativa | null;
      let codigo = novoCodigo();
      if (anterior?.resumo === conteudo) codigo = anterior.codigo;
      else if (anterior && (await jaChegou(anterior.codigo)))
        return concluir(anterior.codigo);
      guardar("tentativa", { codigo, resumo: conteudo });
      const resposta = await fetch("/api/pedido", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpoDoPedido(codigo, dados, itens, total)),
      });
      if (resposta.ok) return concluir(codigo);
      // Recusado pelo servidor: nada foi gravado, a próxima é outra tentativa.
      if (resposta.status < 500) guardar("tentativa", null);
      const { mensagem } = (await resposta.json().catch(() => ({}))) as {
        mensagem?: string;
      };
      setErro({
        texto: mensagem ?? "Não conseguimos enviar agora. Tente de novo.",
      });
    } catch {
      setErro({
        texto:
          "A internet falhou no envio. Toque de novo: se o pedido já chegou, ele não se repete.",
      });
    }
    setEnviando(false);
  }

  if (!itens.length)
    return (
      <Folha titulo="Sacola" aoFechar={aoFechar}>
        <div className={styles.foraDoAr}>
          <p>
            {tirados
              ? "O que estava na sacola saiu do cardápio."
              : "Sua sacola está vazia."}
          </p>
          <button type="button" className={styles.botao} onClick={aoFechar}>
            Ver o cardápio
          </button>
        </div>
      </Folha>
    );

  return (
    <Folha
      titulo="Sacola"
      aoFechar={aoFechar}
      rodape={
        <div className={styles.campo}>
          {erro && !erro.campo ? (
            <p className={styles.erro} role="alert">
              {erro.texto}
            </p>
          ) : null}
          <button
            type="submit"
            form="pedido"
            className={styles.botao}
            disabled={!situacao.aberta || faltaMinimo > 0 || enviando}
          >
            {!situacao.aberta ? (
              situacaoTexto
            ) : faltaMinimo > 0 ? (
              `Faltam ${reais(faltaMinimo)} para o pedido mínimo`
            ) : (
              <>
                <span>{enviando ? "Enviando…" : "Enviar pedido"}</span>
                <span className={styles.valorNoBotao}>{reais(total)}</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <form
        id="pedido"
        ref={corpo}
        className={styles.pilha}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!enviando) void enviar();
        }}
      >
        <div>
          {tirados ? (
            <p className={styles.recado}>
              Tiramos da sacola o que saiu do cardápio.
            </p>
          ) : null}
          <ul>
            {resumo.linhas.map((l, i) => (
              <li key={i} className={styles.linhaSacola}>
                <div style={{ alignItems: "flex-start" }}>
                  <span className={styles.itemTexto}>
                    <span className={styles.itemNome}>{l.nome}</span>
                    {l.escolhas.length ? (
                      <span>{l.escolhas.join(", ")}</span>
                    ) : null}
                    {l.observacao ? <span>Obs.: {l.observacao}</span> : null}
                  </span>
                  <span className={styles.preco}>{reais(l.totalCentavos)}</span>
                </div>
                <div>
                  <Quantidade
                    nome={`Quantidade de ${l.nome}`}
                    valor={l.quantidade}
                    maximo={LIMITE_DA_QUANTIDADE}
                    aoMudar={(quantidade) =>
                      aoMudar(
                        itens.map((x, n) =>
                          n === i ? { ...x, quantidade } : x,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className={styles.tirar}
                    onClick={() => aoMudar(itens.filter((_, n) => n !== i))}
                  >
                    Tirar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {cobertura && loja.aceitaRetirada ? (
          <fieldset className={styles.grupo}>
            <legend>
              <b>Como você quer receber?</b>
            </legend>
            <div className={styles.tamanhos}>
              {(["ENTREGA", "RETIRADA"] as const).map((m) => (
                <label key={m} className={styles.escolha}>
                  <input
                    type="radio"
                    name="modalidade"
                    checked={dados.modalidade === m}
                    onChange={() => mudar("modalidade", m)}
                  />
                  {m === "ENTREGA" ? "Entrega" : "Retirar na loja"}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        {entrega ? (
          <fieldset className={styles.grupo}>
            <legend>
              <b>Endereço da entrega</b>
            </legend>
            <div className={styles.campos}>
              {bairros.length ? (
                <label className={`${styles.campo} ${styles.inteiro}`}>
                  <span>Bairro</span>
                  <select
                    name={digitarBairro ? undefined : "bairro"}
                    value={digitarBairro ? OUTRO : dados.bairro}
                    aria-invalid={erro?.campo === "bairro" && !digitarBairro}
                    onChange={(e) => {
                      const outro = e.target.value === OUTRO;
                      setDigitarBairro(outro);
                      mudar("bairro", outro ? "" : e.target.value);
                    }}
                  >
                    <option value="" disabled>
                      Escolha o seu bairro
                    </option>
                    {bairros.map((b) => (
                      <option key={b.nome} value={b.nome}>
                        {b.nome} (entrega {reais(b.freteCentavos)})
                      </option>
                    ))}
                    <option value={OUTRO}>Meu bairro não está na lista</option>
                  </select>
                  {digitarBairro ? null : doCampo("bairro")}
                </label>
              ) : null}
              {digitarBairro
                ? texto(
                    "bairro",
                    bairros.length ? "Qual é o bairro?" : "Bairro",
                    { maxLength: 80, autoComplete: "address-level3" },
                    styles.inteiro,
                  )
                : null}
              {texto(
                "logradouro",
                "Rua ou avenida",
                { maxLength: 150, autoComplete: "address-line1" },
                styles.inteiro,
              )}
              {texto("numero", "Número", { maxLength: 20 })}
              {texto("complemento", "Complemento", {
                maxLength: 150,
                placeholder: "Apto, bloco",
              })}
              {texto(
                "referencia",
                "Ponto de referência (opcional)",
                { maxLength: 300 },
                styles.inteiro,
              )}
            </div>
            {taxa ? (
              <p className={styles.secaoNota}>
                Entrega por {reais(taxa.freteCentavos)}, em cerca de{" "}
                {taxa.prazoMinutos} minutos depois que a loja aceitar.
              </p>
            ) : null}
          </fieldset>
        ) : (
          <p className={styles.recado}>
            Retire{loja.endereco ? ` em ${loja.endereco}` : " na loja"}, cerca
            de {loja.retiradaMinutos} minutos depois que a loja aceitar.
          </p>
        )}

        <fieldset className={styles.grupo}>
          <legend>
            <b>Seus dados</b>
          </legend>
          <div className={styles.campos}>
            {texto(
              "nome",
              "Nome",
              { maxLength: 80, autoComplete: "name" },
              styles.inteiro,
            )}
            {texto(
              "telefone",
              "WhatsApp, com DDD",
              {
                type: "tel",
                inputMode: "tel",
                maxLength: 25,
                autoComplete: "tel-national",
                placeholder: "(84) 99999-9999",
              },
              styles.inteiro,
            )}
          </div>
        </fieldset>

        <fieldset className={styles.grupo}>
          <legend>
            <b>Pagamento</b>
            <span>
              {entrega ? "Você paga na entrega" : "Você paga na retirada"}
            </span>
          </legend>
          <div className={styles.campo}>
            <div className={styles.tamanhos}>
              {loja.formas.map((f) => (
                <label key={f} className={styles.escolha}>
                  <input
                    type="radio"
                    name="pagamento"
                    checked={dados.pagamento === f}
                    onChange={() => mudar("pagamento", f)}
                  />
                  {NOME_FORMA[f].charAt(0).toUpperCase() +
                    NOME_FORMA[f].slice(1)}
                </label>
              ))}
            </div>
            {doCampo("pagamento")}
            {dados.pagamento === "DINHEIRO"
              ? texto("troco", "Troco para quanto? (opcional)", {
                  inputMode: "decimal",
                  maxLength: 12,
                  placeholder: "Ex.: 100",
                })
              : null}
          </div>
        </fieldset>

        <label className={styles.campo}>
          <span>Recado para a loja (opcional)</span>
          <textarea
            rows={2}
            maxLength={300}
            value={dados.observacao}
            onChange={(e) => mudar("observacao", e.target.value)}
          />
        </label>

        <div>
          <label className={styles.lembrar}>
            <input
              type="checkbox"
              checked={lembrar}
              onChange={(e) => setLembrar(e.target.checked)}
            />
            Lembrar meus dados neste aparelho
          </label>
          <p className={styles.secaoNota}>
            Usamos nome, WhatsApp e endereço para preparar e entregar o seu
            pedido, e guardamos seu cadastro na loja.
          </p>
        </div>

        <div className={styles.totais}>
          <div>
            <span>Itens</span>
            <span>{reais(resumo.subtotalCentavos)}</span>
          </div>
          {entrega ? (
            <div>
              <span>Entrega</span>
              <span>
                {taxa ? reais(taxa.freteCentavos) : "Escolha o bairro"}
              </span>
            </div>
          ) : null}
          <div>
            <span>Total</span>
            <span>{reais(total)}</span>
          </div>
        </div>
      </form>
    </Folha>
  );
}
