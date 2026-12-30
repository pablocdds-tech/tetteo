"use client";

import { useEffect, useState } from "react";
import { NOME_FORMA } from "../../online/formas";
import type {
  AcompanhamentoOnline,
  EtapaDoCliente,
} from "../../services/pedidos-online";
import styles from "./cardapio-online.module.css";
import { linkWhatsapp, reais } from "./comum";

const INTERVALO = 15_000;
const FIM: EtapaDoCliente[] = ["ENTREGUE", "RECUSADO", "CANCELADO"];
const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });

function manchete(p: AcompanhamentoOnline): [string, string] {
  const entrega = p.modalidade === "ENTREGA";
  const previsao = p.previstoEm
    ? `Previsão: ${hora(p.previstoEm)}.`
    : "Já já fica pronto.";
  switch (p.etapa) {
    case "RECEBIDO":
      return [
        `Pedido enviado, ${p.nome}`,
        "A loja está conferindo. Deixe esta página aberta: ela avisa quando aceitarem.",
      ];
    case "PREPARO":
      return ["Seu pedido está no forno", previsao];
    case "PRONTO":
      return entrega
        ? ["Pronto, esperando o entregador", previsao]
        : [
            "Pode vir buscar",
            p.loja.endereco || "Seu pedido está pronto na loja.",
          ];
    case "A_CAMINHO":
      return ["Seu pedido está a caminho", previsao];
    case "ENTREGUE":
      return [
        "Bom apetite!",
        "Pedido entregue. Obrigado por pedir com a gente.",
      ];
    case "RECUSADO":
      return [
        "A loja não conseguiu aceitar",
        `${p.motivo ?? ""} Nada foi cobrado.`.trim(),
      ];
    case "CANCELADO":
      return [
        "Este pedido foi cancelado",
        "Se você não pediu o cancelamento, fale com a loja.",
      ];
  }
}

export function AcompanharPedido({
  codigo,
  inicial,
}: {
  codigo: string;
  inicial: AcompanhamentoOnline;
}) {
  const [pedido, setPedido] = useState(inicial);
  const acabou = FIM.includes(pedido.etapa);
  useEffect(() => {
    if (acabou) return;
    let parado = false;
    const conferir = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/pedido/${codigo}`, { cache: "no-store" });
        if (r.ok && !parado) setPedido(await r.json());
      } catch {
        // Sem internet agora: a próxima volta tenta de novo.
      }
    };
    const relogio = setInterval(conferir, INTERVALO);
    document.addEventListener("visibilitychange", conferir);
    return () => {
      parado = true;
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", conferir);
    };
  }, [codigo, acabou]);

  const [titulo, texto] = manchete(pedido);
  const entrega = pedido.modalidade === "ENTREGA";
  const etapas: [EtapaDoCliente, string][] = [
    ["RECEBIDO", "Pedido enviado"],
    ["PREPARO", "Aceito, em preparo"],
    ["PRONTO", entrega ? "Pronto" : "Pronto para retirar"],
    ...(entrega
      ? ([["A_CAMINHO", "Saiu para entrega"]] as [EtapaDoCliente, string][])
      : []),
    ["ENTREGUE", entrega ? "Entregue" : "Retirado"],
  ];
  const atual = etapas.findIndex(([e]) => e === pedido.etapa);

  return (
    <>
      <div className={styles.topo}>
        <div className={`${styles.largura} ${styles.marca}`}>
          <strong>{pedido.loja.nome}</strong>
        </div>
      </div>
      <main className={`${styles.largura} ${styles.acompanhar}`}>
        <header aria-live="polite">
          <h1>{titulo}</h1>
          <p>{texto}</p>
          {pedido.numero ? <p>Pedido nº {pedido.numero}</p> : null}
        </header>
        {atual >= 0 ? (
          <ol className={styles.etapas}>
            {etapas.map(([etapa, nome], i) => (
              <li
                key={etapa}
                data-feita={i <= atual || undefined}
                aria-current={i === atual ? "step" : undefined}
              >
                {nome}
              </li>
            ))}
          </ol>
        ) : null}
        <section>
          <h2 className={styles.itemNome}>O que você pediu</h2>
          <ul>
            {pedido.itens.map((i, n) => (
              <li key={n} className={styles.linhaSacola}>
                <div style={{ alignItems: "flex-start" }}>
                  <span className={styles.itemTexto}>
                    <span>
                      {i.quantidade} x {i.nome}
                    </span>
                    {i.opcoes.length ? (
                      <span className={styles.secaoNota}>
                        {i.opcoes.join(", ")}
                      </span>
                    ) : null}
                  </span>
                  <span className={styles.preco}>{reais(i.totalCentavos)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <div className={styles.totais}>
          {entrega ? (
            <div>
              <span>Entrega</span>
              <span>{reais(pedido.freteCentavos)}</span>
            </div>
          ) : null}
          <div>
            <span>Pagamento na {entrega ? "entrega" : "retirada"}</span>
            <span>
              {NOME_FORMA[pedido.pagamento]}
              {pedido.trocoParaCentavos
                ? `, troco para ${reais(pedido.trocoParaCentavos)}`
                : ""}
            </span>
          </div>
          <div>
            <span>Total</span>
            <span>{reais(pedido.totalCentavos)}</span>
          </div>
        </div>
        <div className={styles.tamanhos}>
          {pedido.loja.whatsapp ? (
            <a
              className={styles.botaoQuieto}
              href={linkWhatsapp(
                pedido.loja.whatsapp,
                pedido.numero
                  ? `Oi! É sobre o meu pedido nº ${pedido.numero}, feito pelo cardápio.`
                  : `Oi! Aqui é ${pedido.nome}. É sobre o pedido que fiz pelo cardápio às ${hora(pedido.criadoEm)}.`,
              )}
              target="_blank"
              rel="noreferrer"
            >
              Falar com a loja
            </a>
          ) : null}
          {/* Navegação inteira: preço e horário são consultados de novo. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className={styles.botaoQuieto} href="/">
            Voltar ao cardápio
          </a>
        </div>
      </main>
    </>
  );
}
