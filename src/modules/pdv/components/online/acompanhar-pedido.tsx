"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Icone, type NomeDeIcone } from "@/design-system/icones";
import { NOME_FORMA } from "../../online/formas";
import { quantoFalta } from "../../online/quanto-falta";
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

const ICONE: Partial<Record<EtapaDoCliente, NomeDeIcone>> = {
  RECEBIDO: "check",
  PREPARO: "prato",
  PRONTO: "caixa",
  A_CAMINHO: "entrega",
};

/**
 * O relógio do aparelho pode estar errado: a conta parte da hora do servidor.
 * A diferença fica guardada por página montada porque voltar e avançar no
 * navegador reaproveita a mesma `agoraInicial`, que então já é passado.
 */
const diferencas = new Map<string, number>();
const horaDoServidor = (agoraInicial: string) => {
  const diferenca = diferencas.get(agoraInicial);
  return diferenca === undefined
    ? Date.parse(agoraInicial)
    : Date.now() + diferenca;
};

function Linha({
  icone,
  texto,
  nota,
  valor,
  href,
  novaAba,
  children,
}: {
  icone: NomeDeIcone;
  texto: string;
  nota?: string;
  valor?: string;
  href?: string;
  novaAba?: boolean;
  children?: ReactNode;
}) {
  const conteudo = (
    <>
      <Icone nome={icone} tamanho={22} />
      <span className={styles.itemTexto}>
        <span>{texto}</span>
        {nota ? <span className={styles.linhaNota}>{nota}</span> : null}
      </span>
      {valor ? <span className={styles.preco}>{valor}</span> : null}
      {novaAba ? <Icone nome="seta-direita" tamanho={22} /> : null}
    </>
  );
  return (
    <li>
      {href ? (
        <a
          className={styles.linha}
          href={href}
          {...(novaAba ? { target: "_blank", rel: "noreferrer" } : {})}
        >
          {conteudo}
        </a>
      ) : (
        <div className={styles.linha}>{conteudo}</div>
      )}
      {children}
    </li>
  );
}

export function AcompanharPedido({
  codigo,
  inicial,
  agoraInicial,
}: {
  codigo: string;
  inicial: AcompanhamentoOnline;
  /** A hora do servidor quando a página foi montada. */
  agoraInicial: string;
}) {
  const [pedido, setPedido] = useState(inicial);
  const [agora, setAgora] = useState(() => horaDoServidor(agoraInicial));
  const acabou = FIM.includes(pedido.etapa);
  useEffect(() => {
    if (acabou) return;
    let parado = false;
    if (!diferencas.has(agoraInicial))
      diferencas.set(agoraInicial, Date.parse(agoraInicial) - Date.now());
    const conferir = async () => {
      if (document.visibilityState !== "visible") return;
      setAgora(horaDoServidor(agoraInicial));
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
  }, [codigo, acabou, agoraInicial]);

  const entrega = pedido.modalidade === "ENTREGA";
  const etapas: [EtapaDoCliente, string][] = [
    ["RECEBIDO", "Pedido enviado"],
    ["PREPARO", "Aceito, em preparo"],
    ["PRONTO", entrega ? "Pronto, esperando o entregador" : "Pode vir buscar"],
    ...(entrega
      ? ([["A_CAMINHO", "Saiu para entrega"]] as [EtapaDoCliente, string][])
      : []),
    ["ENTREGUE", entrega ? "Entregue" : "Retirado"],
  ];
  const atual = etapas.findIndex(([e]) => e === pedido.etapa);
  const situacao = etapas[atual]?.[1];

  // Enquanto há o que esperar, o título é o tempo; depois, é o que aconteceu.
  const esperando =
    pedido.etapa === "PREPARO" ||
    pedido.etapa === "A_CAMINHO" ||
    (pedido.etapa === "PRONTO" && entrega);
  const falta = esperando ? quantoFalta(pedido.previstoEm, agora) : null;
  const previsao =
    esperando && pedido.previstoEm ? hora(pedido.previstoEm) : null;
  const aviso =
    pedido.etapa === "RECEBIDO"
      ? "Esperando a loja aceitar"
      : pedido.etapa === "RECUSADO"
        ? "A loja não conseguiu aceitar"
        : pedido.etapa === "CANCELADO"
          ? "Este pedido foi cancelado"
          : situacao;

  return (
    <main className={`${styles.largura} ${styles.acompanhar}`}>
      <h1>
        {falta ? (
          <>
            <span className={styles.tempoRotulo}>
              {entrega ? "Chega em" : "Fica pronto em"}
            </span>{" "}
            <span className={styles.tempo}>
              {falta.horas ? (
                <span>
                  {falta.horas} <small>h</small>{" "}
                </span>
              ) : null}
              {falta.minutos ? (
                <span>
                  {falta.minutos} <small>min</small>
                </span>
              ) : null}
            </span>
          </>
        ) : previsao ? (
          <>
            <span className={styles.tempoRotulo}>Previsto para</span>{" "}
            <span className={styles.tempo}>{previsao}</span>
          </>
        ) : (
          aviso
        )}
      </h1>
      {/* A contagem muda todo minuto; o leitor de tela só ouve a etapa. */}
      <p className={styles.soLeitor} role="status">
        {previsao ? situacao : aviso}
      </p>
      <ul className={styles.linhas}>
        {pedido.etapa === "RECUSADO" ? (
          <Linha
            icone="alerta"
            texto={pedido.motivo || "Nada foi cobrado."}
            nota={pedido.motivo ? "Nada foi cobrado." : undefined}
          />
        ) : null}
        {situacao && (previsao || pedido.etapa === "RECEBIDO") ? (
          <Linha
            icone={ICONE[pedido.etapa] ?? "check"}
            texto={situacao}
            nota={`Etapa ${atual + 1} de ${etapas.length}`}
          />
        ) : null}
        {falta && previsao ? (
          <Linha icone="relogio" texto="Previsão" valor={previsao} />
        ) : null}
        {pedido.etapa === "PRONTO" && !entrega && pedido.loja.endereco ? (
          <Linha icone="casa" texto={pedido.loja.endereco} />
        ) : null}
        <Linha
          icone="moeda"
          texto="Total"
          nota={`Pagamento na ${entrega ? "entrega" : "retirada"}: ${NOME_FORMA[pedido.pagamento]}${
            pedido.trocoParaCentavos
              ? `, troco para ${reais(pedido.trocoParaCentavos)}`
              : ""
          }`}
          valor={reais(pedido.totalCentavos)}
        />
        {pedido.loja.whatsapp ? (
          <Linha
            icone="conversa"
            texto="Falar com a loja"
            nota={pedido.loja.nome}
            novaAba
            href={linkWhatsapp(
              pedido.loja.whatsapp,
              pedido.numero
                ? `Oi! É sobre o meu pedido nº ${pedido.numero}, feito pelo cardápio.`
                : `Oi! Aqui é ${pedido.nome}. É sobre o pedido que fiz pelo cardápio às ${hora(pedido.criadoEm)}.`,
            )}
          />
        ) : (
          <Linha icone="casa" texto={pedido.loja.nome} />
        )}
        <Linha
          icone="lista-conferida"
          texto={
            pedido.numero ? `Pedido nº ${pedido.numero}` : "O que você pediu"
          }
        >
          <ul className={styles.sublinhas}>
            {pedido.itens.map((i, n) => (
              <li key={n}>
                <span className={styles.itemTexto}>
                  <span>
                    {i.quantidade} x {i.nome}
                  </span>
                  {i.opcoes.length ? (
                    <span className={styles.linhaNota}>
                      {i.opcoes.join(", ")}
                    </span>
                  ) : null}
                </span>
                <span>{reais(i.totalCentavos)}</span>
              </li>
            ))}
            {entrega ? (
              <li>
                <span>Entrega</span>
                <span>{reais(pedido.freteCentavos)}</span>
              </li>
            ) : null}
          </ul>
        </Linha>
        {/* Navegação inteira: preço e horário são consultados de novo. */}
        <Linha icone="seta-esquerda" texto="Voltar ao cardápio" href="/" />
      </ul>
    </main>
  );
}
