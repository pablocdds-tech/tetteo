"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import {
  LinkIntegrado as Link,
  useAmbienteProprio,
} from "@/core/shell/link-integrado";
import { Botao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";
import {
  marcarEmFaltaAcao,
  pausarCardapioAcao,
  recusarPedidoOnlineAcao,
} from "../acoes-online";
import { chaveOpcao, chaveProduto, nomeBonito } from "../online/cardapio";
import { NOME_FORMA } from "../online/formas";
import type { RespostaOnline } from "../online/resposta";
import type { ConfigOnline } from "../services/cardapio-online";
import type { PedidoOnlineNaTela } from "../services/pedidos-online";
import styles from "./cardapio-online-admin.module.css";
import { ModalPdv } from "./modal-pdv";
import comum from "./secoes-pdv.module.css";

const moeda = (valor: number) =>
  (valor / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
const telefoneNaTela = (t: string) =>
  t.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
const MOTIVOS = [
  "Estamos com muitos pedidos agora e não conseguimos atender.",
  "Um item do pedido acabou.",
  "Não conseguimos entregar neste endereço.",
  "Já estamos fechando.",
];
const SEM_CONFIRMACAO =
  "A confirmação não chegou. Atualize a página para ver como ficou.";

/** Minuto corrente; zero no servidor, onde ainda não há o que contar. */
const useMinuto = () =>
  useSyncExternalStore(
    (avisar) => {
      const relogio = setInterval(avisar, 15_000);
      return () => clearInterval(relogio);
    },
    () => Math.floor(Date.now() / 60_000),
    () => 0,
  );

export function PedidosOnline({
  pedidos,
  loja,
  endereco,
  podeOperar,
  podeConfigurar,
  aceitar,
}: {
  pedidos: { novos: PedidoOnlineNaTela[]; decididos: PedidoOnlineNaTela[] };
  loja: ConfigOnline;
  endereco: string | null;
  podeOperar: boolean;
  podeConfigurar: boolean;
  aceitar: (id: string) => Promise<RespostaOnline<{ vendaId: string }>>;
}) {
  const router = useRouter();
  const proprio = useAmbienteProprio();
  const minuto = useMinuto();
  const [recusando, setRecusando] = useState<PedidoOnlineNaTela | null>(null);
  const [faltas, setFaltas] = useState(false);
  const [emCurso, setEmCurso] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [ocupado, iniciar] = useTransition();

  function executar<T>(
    nome: string,
    acao: () => Promise<RespostaOnline<T>>,
    mensagem: string,
    depois?: () => void,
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
          depois?.();
        }
        router.refresh();
      } catch {
        setErro(SEM_CONFIRMACAO);
      }
    });
  }
  const pausar = (minutos: number | "HOJE", mensagem: string) =>
    executar("pausa", () => pausarCardapioAcao({ minutos }), mensagem);

  return (
    <div className={comum.pagina}>
      <h1 className={proprio ? "sr-only" : comum.titulo}>Pedidos online</h1>
      <div className={comum.barra}>
        <div className={comum.acoes}>
          <Etiqueta
            tom={
              !loja.publicada ? "neutro" : loja.pausadaAte ? "aviso" : "info"
            }
          >
            {loja.publicada ? loja.situacao : "Cardápio fora do ar"}
          </Etiqueta>
          {loja.publicada && endereco && (
            <a
              className={comum.link}
              href={endereco}
              target="_blank"
              rel="noreferrer"
            >
              Ver cardápio
            </a>
          )}
        </div>
        <div className={comum.acoes}>
          {podeOperar && loja.publicada && (
            <>
              {loja.pausadaAte ? (
                <Botao
                  tamanho="pequeno"
                  carregando={ocupado && emCurso === "pausa"}
                  onClick={() => pausar(0, "Pedidos liberados de novo.")}
                >
                  Voltar a receber
                </Botao>
              ) : (
                <label className={styles.pausa}>
                  <span className="sr-only">Pausar os pedidos online</span>
                  <select
                    value=""
                    disabled={ocupado}
                    onChange={(e) =>
                      pausar(
                        e.target.value === "HOJE"
                          ? "HOJE"
                          : Number(e.target.value),
                        "Pedidos pausados. O cliente vê o cardápio, mas não consegue enviar.",
                      )
                    }
                  >
                    <option value="" disabled>
                      Pausar pedidos
                    </option>
                    <option value="15">Por 15 minutos</option>
                    <option value="30">Por 30 minutos</option>
                    <option value="60">Por 1 hora</option>
                    <option value="120">Por 2 horas</option>
                    <option value="HOJE">Até o fim de hoje</option>
                  </select>
                </label>
              )}
              <Botao
                peso="secundario"
                tamanho="pequeno"
                onClick={() => setFaltas(true)}
              >
                {loja.emFalta.length
                  ? `Em falta (${loja.emFalta.length})`
                  : "Marcar em falta"}
              </Botao>
            </>
          )}
          {podeConfigurar && (
            <Link className={comum.link} href="/pdv/cardapio-online">
              Configurar
            </Link>
          )}
        </div>
      </div>
      {erro && !recusando && (
        <p role="alert" className={styles.erro}>
          {erro}
        </p>
      )}
      {ok && (
        <p role="status" className={styles.ok}>
          {ok}
        </p>
      )}

      {pedidos.novos.length ? (
        <ul className={styles.pedidos}>
          {pedidos.novos.map((p) => (
            <li key={p.id}>
              <CartaoPedido
                pedido={p}
                espera={
                  minuto
                    ? Math.max(
                        0,
                        minuto - Math.floor(Date.parse(p.criadoEm) / 60_000),
                      )
                    : null
                }
              >
                <Botao
                  peso="secundario"
                  disabled={ocupado}
                  onClick={() => {
                    setErro("");
                    setRecusando(p);
                  }}
                >
                  Recusar
                </Botao>
                <Botao
                  disabled={ocupado}
                  carregando={ocupado && emCurso === p.id}
                  onClick={() =>
                    executar(
                      p.id,
                      () => aceitar(p.id),
                      `Pedido de ${p.nome} aceito. Ele já está na cozinha.`,
                    )
                  }
                >
                  Aceitar pedido
                </Botao>
              </CartaoPedido>
            </li>
          ))}
        </ul>
      ) : (
        <div className={`${comum.superficie} ${comum.vazio}`}>
          <h2>Nenhum pedido esperando</h2>
          <p>
            {loja.publicada
              ? "Quando um cliente enviar um pedido pelo cardápio, ele aparece aqui e o PDV toca um aviso."
              : podeConfigurar
                ? "O cardápio online ainda não está no ar. Abra Configurar para preparar e publicar."
                : "O cardápio online ainda não está no ar."}
          </p>
        </div>
      )}

      {pedidos.decididos.length > 0 && (
        <section className={comum.superficie} aria-labelledby="decididos">
          <h2 id="decididos" className={styles.subtitulo}>
            Últimas 12 horas
          </h2>
          <ul className={styles.decididos}>
            {pedidos.decididos.map((p) => (
              <li key={p.id}>
                <span>{hora(p.criadoEm)}</span>
                <strong>{p.nome}</strong>
                <span>{moeda(p.totalCentavos)}</span>
                <Etiqueta tom={p.status === "ACEITO" ? "ok" : "ruim"}>
                  {p.status === "ACEITO" ? "Aceito" : "Recusado"}
                </Etiqueta>
                <small>
                  {p.motivoRecusa ? `${p.motivoRecusa} ` : ""}
                  {p.decididoPor ? `Por ${p.decididoPor}` : ""}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}

      {recusando && (
        <RecusarPedido
          pedido={recusando}
          erro={erro}
          ocupado={ocupado}
          aoFechar={() => setRecusando(null)}
          aoConfirmar={(motivo) =>
            executar(
              recusando.id,
              () => recusarPedidoOnlineAcao({ id: recusando.id, motivo }),
              `Pedido de ${recusando.nome} recusado. O cliente vê o motivo na página do pedido.`,
              () => setRecusando(null),
            )
          }
        />
      )}
      {faltas && <EmFalta loja={loja} aoFechar={() => setFaltas(false)} />}
    </div>
  );
}

function CartaoPedido({
  pedido: p,
  espera,
  children,
}: {
  pedido: PedidoOnlineNaTela;
  espera: number | null;
  children: React.ReactNode;
}) {
  const e = p.entrega?.endereco;
  return (
    <article className={styles.pedido} aria-label={`Pedido de ${p.nome}`}>
      <header>
        <div>
          <h2>{p.nome}</h2>
          <a
            className={comum.link}
            href={`https://wa.me/${p.telefone}`}
            target="_blank"
            rel="noreferrer"
          >
            {telefoneNaTela(p.telefone)}
          </a>
        </div>
        <div className={styles.espera} data-demora={(espera ?? 0) >= 5}>
          <strong>
            {espera === null
              ? hora(p.criadoEm)
              : espera
                ? `há ${espera} min`
                : "agora"}
          </strong>
          <span>{p.modalidade === "ENTREGA" ? "Entrega" : "Retirada"}</span>
        </div>
      </header>
      <ul className={styles.itens}>
        {p.itens.map((i, n) => (
          <li key={n}>
            <strong>
              {i.quantidade} x {nomeBonito(i.nome)}
            </strong>
            <span>{moeda(i.totalCentavos)}</span>
            {i.complementos.length > 0 && (
              <small>
                {i.complementos.map((c) => nomeBonito(c.nome)).join(", ")}
              </small>
            )}
            {i.observacao && <small>Obs.: {i.observacao}</small>}
          </li>
        ))}
      </ul>
      {p.observacao && <p className={styles.recado}>{p.observacao}</p>}
      <dl className={styles.dados}>
        {e && (
          <div>
            <dt>Endereço</dt>
            <dd>
              {e.logradouro}, {e.numero}
              {e.complemento && `, ${e.complemento}`}
              <br />
              {e.bairro}, {e.cidade}
              {e.referencia && (
                <>
                  <br />
                  {e.referencia}
                </>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>Pagamento</dt>
          <dd>
            {nomeBonito(NOME_FORMA[p.pagamento])}
            {p.trocoParaCentavos !== null &&
              `, troco para ${moeda(p.trocoParaCentavos)}`}
          </dd>
        </div>
        {p.freteCentavos > 0 && (
          <div>
            <dt>Entrega</dt>
            <dd>{moeda(p.freteCentavos)}</dd>
          </div>
        )}
        <div className={styles.total}>
          <dt>Total</dt>
          <dd>{moeda(p.totalCentavos)}</dd>
        </div>
      </dl>
      <footer>{children}</footer>
    </article>
  );
}

function RecusarPedido({
  pedido,
  erro,
  ocupado,
  aoFechar,
  aoConfirmar,
}: {
  pedido: PedidoOnlineNaTela;
  erro: string;
  ocupado: boolean;
  aoFechar: () => void;
  aoConfirmar: (motivo: string) => void;
}) {
  const [motivo, setMotivo] = useState("");
  return (
    <ModalPdv
      aberto
      titulo={`Recusar o pedido de ${pedido.nome}`}
      aoFechar={aoFechar}
      ocupado={ocupado}
      rodape={
        <>
          <Botao peso="secundario" disabled={ocupado} onClick={aoFechar}>
            Voltar
          </Botao>
          <Botao
            peso="destrutivo"
            type="submit"
            form="recusar-pedido-online"
            carregando={ocupado}
          >
            Recusar pedido
          </Botao>
        </>
      }
    >
      <form
        id="recusar-pedido-online"
        className={styles.recusa}
        onSubmit={(e) => {
          e.preventDefault();
          aoConfirmar(motivo.trim());
        }}
      >
        <p>O cliente lê este motivo na página do pedido.</p>
        <div className={styles.motivos}>
          {MOTIVOS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={motivo === m}
              onClick={() => setMotivo(m)}
            >
              {m}
            </button>
          ))}
        </div>
        <label className={comum.campo}>
          Motivo
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            required
            minLength={3}
            maxLength={200}
            rows={3}
          />
        </label>
        {erro && (
          <p role="alert" className={styles.erro}>
            {erro}
          </p>
        )}
      </form>
    </ModalPdv>
  );
}

function EmFalta({
  loja,
  aoFechar,
}: {
  loja: ConfigOnline;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const [emFalta, setEmFalta] = useState(loja.emFalta);
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();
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
  const lista = [...itens]
    .filter(([, i]) =>
      `${i.nome} ${i.detalhe}`.toLocaleLowerCase("pt-BR").includes(termo),
    )
    .sort(
      ([a, x], [b, y]) =>
        Number(emFalta.includes(b)) - Number(emFalta.includes(a)) ||
        x.nome.localeCompare(y.nome, "pt-BR"),
    );
  const mudar = (chave: string, falta: boolean) =>
    iniciar(async () => {
      setErro("");
      try {
        const r = await marcarEmFaltaAcao({ chave, emFalta: falta });
        if (r.erro !== undefined) setErro(r.erro);
        else setEmFalta(r.valor);
        router.refresh();
      } catch {
        setErro(SEM_CONFIRMACAO);
      }
    });
  return (
    <ModalPdv aberto titulo="Em falta no cardápio online" aoFechar={aoFechar}>
      <div className={styles.recusa}>
        <p>
          O que está em falta aparece apagado para o cliente. Um sabor em falta
          vale para todos os tamanhos. O caixa continua vendendo normalmente.
        </p>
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
        {erro && (
          <p role="alert" className={styles.erro}>
            {erro}
          </p>
        )}
        <ul className={styles.faltas}>
          {lista.map(([chave, i]) => (
            <li key={chave}>
              <label>
                <input
                  type="checkbox"
                  checked={emFalta.includes(chave)}
                  disabled={ocupado}
                  onChange={(e) => mudar(chave, e.target.checked)}
                />
                <span>
                  {i.nome}
                  <small>{i.detalhe}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </ModalPdv>
  );
}
