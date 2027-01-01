"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Botao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import styles from "@/modules/pdv/components/cardapio-online-admin.module.css";
import comum from "@/modules/pdv/components/secoes-pdv.module.css";
import type { RespostaOnline } from "@/modules/pdv/online/resposta";
import {
  cancelarVendaDoPedidoCanceladoAcao,
  encerrarAvisoAcao,
  recusarAcao,
  responderCancelamentoAcao,
  tentarDeNovoAcao,
} from "./aplicativos";
import type { CartaoDeAplicativo } from "./cartoes-aplicativos";
import {
  DecisaoDeAplicativo,
  type Decisao,
  type Escolha,
} from "./decisao-aplicativo";
import proprio from "./painel-aplicativos.module.css";

const SEM_CONFIRMACAO =
  "A confirmação não chegou. Atualize a página para ver como ficou.";
const moeda = (valor: number) =>
  (valor / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
const ETIQUETAS: Record<
  CartaoDeAplicativo["tipo"],
  { texto: string; tom: "aviso" | "ruim" }
> = {
  EQUIPE: { texto: "Esperando você", tom: "aviso" },
  CANCELAMENTO: { texto: "Pedido de cancelamento", tom: "ruim" },
  CANCELADO: { texto: "Cancelado no aplicativo", tom: "ruim" },
  FALHA: { texto: "Aplicativo não foi avisado", tom: "aviso" },
};

/**
 * Pedidos de aplicativos que precisam de alguém: o aceite automático não deu
 * certo, o aplicativo pediu ou fez um cancelamento, ou um aviso não chegou.
 * Só aparece quando há algo a decidir.
 */
export function PainelAplicativos({
  cartoes,
  podeCancelar,
}: {
  cartoes: CartaoDeAplicativo[];
  podeCancelar: boolean;
}) {
  const router = useRouter();
  const [decisao, setDecisao] = useState<Decisao | null>(null);
  const [emCurso, setEmCurso] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [ocupado, iniciar] = useTransition();

  function executar(
    nome: string,
    acao: () => Promise<RespostaOnline<true>>,
    mensagem: string,
  ) {
    if (ocupado) return;
    setErro("");
    setOk("");
    setEmCurso(nome);
    iniciar(async () => {
      try {
        const resposta = await acao();
        if (resposta.erro !== undefined) setErro(resposta.erro);
        else {
          setOk(mensagem);
          setDecisao(null);
        }
        router.refresh();
      } catch {
        setErro(SEM_CONFIRMACAO);
      }
    });
  }
  const abrir = (tipo: Decisao["tipo"], cartao: CartaoDeAplicativo) => {
    setErro("");
    setDecisao({ tipo, cartao });
  };
  function confirmar({ tipo, cartao }: Decisao, escolha: Escolha) {
    const nome = `${cartao.aplicativo} ${cartao.displayId}`;
    if (tipo === "recusar")
      executar(
        cartao.id,
        () => recusarAcao(cartao.id, escolha.motivo, escolha.codigo),
        `Pedido ${nome} recusado. O aplicativo vai avisar o cliente.`,
      );
    else if (tipo === "negar")
      executar(
        cartao.id,
        () =>
          responderCancelamentoAcao(cartao.id, false, {
            motivo: escolha.motivo,
          }),
        `Cancelamento do pedido ${nome} negado. O pedido continua.`,
      );
    else if (tipo === "aceitar")
      executar(
        cartao.id,
        () =>
          responderCancelamentoAcao(cartao.id, true, {
            destino: escolha.destino,
          }),
        `Pedido ${nome} cancelado. A venda foi cancelada no PDV.`,
      );
    else
      executar(
        cartao.id,
        () => cancelarVendaDoPedidoCanceladoAcao(cartao.id, escolha.destino),
        `A venda do pedido ${nome} foi cancelada no PDV.`,
      );
  }

  return (
    <section
      className={`${comum.pagina} ${proprio.painel}`}
      aria-labelledby="pedidos-de-aplicativos"
    >
      <div className={proprio.cabecalho}>
        <h2 id="pedidos-de-aplicativos">Pedidos de aplicativos</h2>
        <p>
          Estes pedidos chegaram por um aplicativo e precisam de uma decisão
          sua.
        </p>
      </div>
      {erro && !decisao && (
        <p role="alert" className={styles.erro}>
          {erro}
        </p>
      )}
      {ok && (
        <p role="status" className={styles.ok}>
          {ok}
        </p>
      )}
      <ul className={styles.pedidos}>
        {cartoes.map((c) => {
          const agindo = ocupado && emCurso === c.id;
          const etiqueta = ETIQUETAS[c.tipo];
          const semCancelar = !podeCancelar && c.vendaAberta;
          return (
            <li key={c.id}>
              <article
                className={styles.pedido}
                aria-label={`Pedido ${c.displayId} do ${c.aplicativo}`}
              >
                <header>
                  <div>
                    <h3 className="text-[17px] font-semibold">
                      {c.aplicativo} · {c.displayId}
                    </h3>
                    <Etiqueta tom={etiqueta.tom} className="mt-1">
                      {etiqueta.texto}
                    </Etiqueta>
                  </div>
                  <div className={styles.espera}>
                    <strong>{hora(c.recebidoEm)}</strong>
                    {c.modalidade && <span>{c.modalidade}</span>}
                  </div>
                </header>
                <p
                  className={proprio.aviso}
                  data-tom={etiqueta.tom === "ruim" ? "ruim" : undefined}
                >
                  {c.aviso}
                </p>
                {c.falhas.length > 0 && (
                  <ul className={proprio.falhas}>
                    {c.falhas.map((falha) => (
                      <li key={falha}>{falha}</li>
                    ))}
                  </ul>
                )}
                {c.itens.length > 0 && (
                  <ul className={styles.itens}>
                    {c.itens.map((item, n) => (
                      <li key={n}>
                        <strong>
                          {item.quantidade} x {item.nome}
                        </strong>
                        <span />
                        {item.opcoes.length > 0 && (
                          <small>{item.opcoes.join(", ")}</small>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <dl
                  className={styles.dados}
                  style={c.itens.length ? undefined : { paddingTop: 16 }}
                >
                  {c.agendadoPara && (
                    <div>
                      <dt>Agendado</dt>
                      <dd>{c.agendadoPara}</dd>
                    </div>
                  )}
                  {c.pagamento && (
                    <div>
                      <dt>Pagamento</dt>
                      <dd>{c.pagamento}</dd>
                    </div>
                  )}
                  {c.totalCentavos !== null && (
                    <div className={styles.total}>
                      <dt>Total</dt>
                      <dd>{moeda(c.totalCentavos)}</dd>
                    </div>
                  )}
                </dl>
                {semCancelar && c.tipo !== "EQUIPE" && c.tipo !== "FALHA" && (
                  <p className={proprio.nota}>
                    Cancelar a venda exige a permissão de cancelar vendas no
                    PDV. Chame quem pode.
                  </p>
                )}
                <footer>
                  {c.tipo === "EQUIPE" && (
                    <>
                      <Botao
                        peso="secundario"
                        disabled={ocupado}
                        onClick={() => abrir("recusar", c)}
                      >
                        Recusar
                      </Botao>
                      <Botao
                        disabled={ocupado}
                        carregando={agindo}
                        onClick={() =>
                          executar(
                            c.id,
                            () => tentarDeNovoAcao(c.id),
                            `Pedido ${c.aplicativo} ${c.displayId} voltou para o aceite automático. Em alguns segundos ele entra na cozinha ou volta para cá com o motivo.`,
                          )
                        }
                      >
                        Tentar de novo
                      </Botao>
                    </>
                  )}
                  {c.tipo === "CANCELAMENTO" && (
                    <>
                      <Botao
                        peso="secundario"
                        disabled={ocupado}
                        onClick={() => abrir("negar", c)}
                      >
                        Negar
                      </Botao>
                      <Botao
                        peso="destrutivo"
                        disabled={ocupado || semCancelar}
                        onClick={() => abrir("aceitar", c)}
                      >
                        Aceitar cancelamento
                      </Botao>
                    </>
                  )}
                  {c.tipo === "CANCELADO" && (
                    <>
                      <Botao
                        peso="secundario"
                        disabled={ocupado}
                        carregando={agindo}
                        onClick={() =>
                          executar(
                            c.id,
                            () => encerrarAvisoAcao(c.id),
                            c.vendaAberta
                              ? `A venda do pedido ${c.aplicativo} ${c.displayId} foi mantida no PDV.`
                              : "Aviso encerrado.",
                          )
                        }
                      >
                        {c.vendaAberta ? "Manter a venda" : "Entendi"}
                      </Botao>
                      {c.vendaAberta && (
                        <Botao
                          peso="destrutivo"
                          disabled={ocupado || semCancelar}
                          onClick={() => abrir("cancelar", c)}
                        >
                          Cancelar a venda
                        </Botao>
                      )}
                    </>
                  )}
                  {c.tipo === "FALHA" && (
                    <>
                      <Botao
                        peso="secundario"
                        disabled={ocupado}
                        onClick={() =>
                          executar(
                            c.id,
                            () => encerrarAvisoAcao(c.id),
                            "Aviso encerrado. Nada mudou no pedido.",
                          )
                        }
                      >
                        Deixar assim
                      </Botao>
                      <Botao
                        disabled={ocupado}
                        carregando={agindo}
                        onClick={() =>
                          executar(
                            c.id,
                            () => tentarDeNovoAcao(c.id),
                            "O Tetteo vai avisar o aplicativo de novo.",
                          )
                        }
                      >
                        Tentar de novo
                      </Botao>
                    </>
                  )}
                </footer>
              </article>
            </li>
          );
        })}
      </ul>
      {decisao && (
        <DecisaoDeAplicativo
          decisao={decisao}
          erro={erro}
          ocupado={ocupado}
          aoFechar={() => setDecisao(null)}
          aoConfirmar={(escolha) => confirmar(decisao, escolha)}
        />
      )}
    </section>
  );
}
