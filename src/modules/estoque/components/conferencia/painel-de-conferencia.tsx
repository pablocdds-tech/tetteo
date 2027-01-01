"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import { percentualDe } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

import {
  aprovarContagemAcao,
  corrigirItemAcao,
  desistirDaRecontagemAcao,
  justificarItemAcao,
  pedirRecontagemAcao,
  type RespostaDeAcao,
} from "../../acoes-da-contagem";
import {
  ROTULO_DA_ORIGEM,
  ROTULO_DO_MOTIVO,
  type MotivoParaOlhar,
} from "../../schemas/conferencia";
import { descreverTolerancia } from "../../schemas/tolerancia";
import type { Conferencia, LinhaDaTela } from "../../services/conferencia";

/**
 * A CONFERÊNCIA — a tela de quem aprova.
 *
 * Quem confere não quer reler a contagem: quer saber onde ela discorda do
 * sistema, e quanto isso vale. Então a tela abre pelas exceções — o que pede
 * decisão, depois o que tem algum motivo para olhar, e a maior diferença em
 * dinheiro no topo. As linhas que batem ficam recolhidas, um toque abaixo.
 *
 * Cada número de dinheiro só aparece para quem pode ver custo. A ordem e as
 * travas são as mesmas para todos.
 *
 * E uma frase fica sempre na tela: DIVERGÊNCIA NÃO É PERDA. Pode ser consumo
 * sem baixa, nota atrasada, embalagem trocada. A tela mede; quem decide o que
 * a diferença foi é quem está olhando.
 */

const qtd = (milesimos: number) => formatarQuantidade(milesimos / 1000);
const moeda = (centavos: number) => formatarMoeda(centavos / 100);

const TOM_DO_MOTIVO: Record<
  MotivoParaOlhar,
  "aviso" | "ruim" | "info" | "neutro"
> = {
  NAO_CONTADO: "info",
  NAO_LOCALIZADO: "aviso",
  A_CONFIRMAR: "aviso",
  RECONTAR: "aviso",
  FORA_DA_TOLERANCIA: "ruim",
  CONVERSAO_SUSPEITA: "ruim",
  SEM_CUSTO: "neutro",
  SEM_REFERENCIA: "neutro",
  AVARIADO: "aviso",
};

type Ordem = "prioridade" | "impacto" | "percentual" | "nome";
type Recorte = "olhar" | "todos";

export function PainelDeConferencia({
  conferencia,
  fuso,
}: {
  conferencia: Conferencia;
  fuso: string;
}) {
  const router = useRouter();
  const c = conferencia;
  const emConferencia = c.status === "ENVIADA" && c.podeConferir;

  const dataHora = useMemo(
    () =>
      new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: fuso,
      }),
    [fuso],
  );
  const dia = useMemo(
    () =>
      new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        timeZone: fuso,
      }),
    [fuso],
  );

  // "Para olhar" é tudo o que não bate: o que pede decisão, o que tem motivo,
  // e qualquer diferença — mesmo sem tolerância cadastrada.
  const aOlhar = c.linhas.filter(
    (l) =>
      l.pedeDecisao ||
      l.motivos.length > 0 ||
      (l.diferencaMilesimos !== null && l.diferencaMilesimos !== 0),
  );
  const [recorte, setRecorte] = useState<Recorte>(
    aOlhar.length > 0 ? "olhar" : "todos",
  );
  const [ordem, setOrdem] = useState<Ordem>("prioridade");
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [aberto, setAberto] = useState<{
    insumoId: string;
    acao: "justificar" | "corrigir";
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [comoZero, setComoZero] = useState<Set<string>>(new Set());

  const emVoo = useRef(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const dialogoRecontagem = useRef<HTMLDialogElement>(null);
  const idAprovar = useId();
  const idRecontar = useId();
  const [motivoDaRecontagem, setMotivoDaRecontagem] = useState("");

  const visiveis = useMemo(() => {
    const base = recorte === "olhar" ? aOlhar : c.linhas;
    if (ordem === "prioridade") return base;
    const copia = [...base];
    if (ordem === "nome") {
      copia.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    } else if (ordem === "impacto") {
      copia.sort(
        (a, b) =>
          Math.abs(b.impactoCentavos ?? 0) - Math.abs(a.impactoCentavos ?? 0),
      );
    } else {
      copia.sort(
        (a, b) => Math.abs(b.diferencaBps ?? 0) - Math.abs(a.diferencaBps ?? 0),
      );
    }
    return copia;
    // `aOlhar` é derivado de `c.linhas`: depender das duas só repetiria a conta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.linhas, recorte, ordem]);

  /** Uma ação por vez; o resultado redesenha a tela com o que o servidor tem. */
  const executar = async (acao: () => Promise<RespostaDeAcao>) => {
    if (emVoo.current) return false;
    emVoo.current = true;
    setOcupado(true);
    setErro(null);
    try {
      const resposta = await acao();
      if (!resposta.ok) {
        setErro(resposta.erro);
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setErro("Sem conexão agora. Nada foi alterado — tente de novo.");
      return false;
    } finally {
      emVoo.current = false;
      setOcupado(false);
    }
  };

  const naoLocalizados = c.linhas.filter(
    (l) => l.marcacao === "NAO_LOCALIZADO",
  );
  const ajustes = c.linhas.filter(
    (l) => l.diferencaMilesimos !== null && l.diferencaMilesimos !== 0,
  ).length;

  const alternar = (insumoId: string) =>
    setSelecionados((s) => {
      const novo = new Set(s);
      if (novo.has(insumoId)) novo.delete(insumoId);
      else novo.add(insumoId);
      return novo;
    });

  return (
    <div className={emConferencia ? "pb-40 sm:pb-28" : ""}>
      {/* ---------------- O que a contagem achou ---------------- */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero
          rotulo="Pedem decisão"
          valor={String(c.resumo.pedemDecisao)}
          tom={c.resumo.pedemDecisao > 0 ? "ruim" : "ok"}
          apoio={
            c.resumo.pedemDecisao > 0
              ? "fora da tolerância, sem justificativa"
              : "nada trava a aprovação"
          }
        />
        <Numero
          rotulo="Falta"
          valor={c.podeVerCustos ? moeda(c.resumo.valorFaltando) : "—"}
          tom={
            c.podeVerCustos && c.resumo.valorFaltando > 0 ? "ruim" : "neutro"
          }
          apoio={
            c.podeVerCustos
              ? "a menos do que o sistema esperava"
              : "seu perfil não vê valores"
          }
        />
        <Numero
          rotulo="Sobra"
          valor={c.podeVerCustos ? moeda(c.resumo.valorSobrando) : "—"}
          tom="neutro"
          apoio={
            c.podeVerCustos
              ? "a mais do que o sistema esperava"
              : "seu perfil não vê valores"
          }
        />
        <Numero
          rotulo="Não contados"
          valor={String(c.resumo.naoContados + c.resumo.naoLocalizados)}
          tom={
            c.resumo.naoContados + c.resumo.naoLocalizados > 0
              ? "aviso"
              : "neutro"
          }
          apoio={
            c.resumo.naoLocalizados > 0
              ? `${c.resumo.naoLocalizados} não ${c.resumo.naoLocalizados === 1 ? "localizado" : "localizados"} · ficam de fora`
              : "ficam de fora — não viram zero"
          }
        />
      </div>

      <p className="border-line-2 bg-surface-2 text-ink-2 mt-3 rounded-lg border border-dashed px-4 py-3 text-sm leading-5">
        Comparado com o saldo do sistema em{" "}
        <strong className="text-ink">
          {dataHora.format(new Date(c.corte))}
        </strong>
        , o instante que a contagem representa — o que entrou e saiu depois
        disso já foi descontado.{" "}
        {c.ajustaPosicao
          ? "Divergência não é perda: pode ser consumo sem baixa, nota atrasada ou embalagem contada na unidade errada."
          : "Esta é uma contagem da loja inteira: entra no CMV, mas não corrige o saldo de cada prateleira."}
        {c.podeVerCustos && c.resumo.semCusto > 0 && (
          <>
            {" "}
            {c.resumo.semCusto === 1
              ? "1 item com diferença está sem custo"
              : `${c.resumo.semCusto} itens com diferença estão sem custo`}{" "}
            e ficou de fora dos valores acima.
          </>
        )}
      </p>

      {c.status === "RECONTAGEM" && (
        <div className="border-warn/30 bg-warn-sub mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
          <p className="text-ink min-w-0 text-sm leading-5">
            <strong className="text-warn font-semibold">
              Aguardando recontagem.
            </strong>{" "}
            Os itens pedidos voltaram para quem contou. A contagem retorna para
            cá quando for enviada de novo.
          </p>
          {c.podeConferir && (
            <Botao
              type="button"
              peso="secundario"
              className="h-11"
              carregando={ocupado}
              onClick={() =>
                void executar(() => desistirDaRecontagemAcao(c.id))
              }
            >
              Desistir da recontagem
            </Botao>
          )}
        </div>
      )}

      {c.status === "ENVIADA" && !c.podeConferir && (
        <p className="border-info/25 bg-info-sub text-ink mt-3 rounded-lg border px-4 py-3 text-sm leading-5">
          <strong className="text-info font-semibold">
            Enviada para conferência.
          </strong>{" "}
          O estoque ainda não mudou. Quem tem a permissão de conferir contagens
          aprova, pede recontagem ou corrige.
        </p>
      )}

      {c.status === "FECHADA" && (
        <p className="border-ok/25 bg-ok-sub text-ink mt-3 rounded-lg border px-4 py-3 text-sm leading-5">
          <strong className="text-ok font-semibold">
            Aprovada e aplicada ao estoque
          </strong>
          {c.aprovadaEm ? ` em ${dataHora.format(new Date(c.aprovadaEm))}` : ""}
          {c.aprovadaPor ? ` por ${c.aprovadaPor}` : ""}. Os números abaixo são
          os que valeram na aprovação e não mudam mais.
        </p>
      )}

      {/* ---------------- Recorte e ordem ---------------- */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Quais itens mostrar"
        >
          {(
            [
              ["olhar", "Para olhar", aOlhar.length],
              ["todos", "Todos", c.linhas.length],
            ] as const
          ).map(([valor, rotulo, quantos]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={recorte === valor}
              onClick={() => setRecorte(valor)}
              className={`h-11 rounded-full border px-4 text-sm font-semibold tabular-nums transition-colors duration-150 ${
                recorte === valor
                  ? "border-accent bg-accent-sub text-accent"
                  : "border-line-2 bg-surface text-ink-2"
              }`}
            >
              {rotulo} {quantos}
            </button>
          ))}
        </div>

        <label className="text-ink-2 flex items-center gap-2 text-sm leading-5">
          Ordenar por
          <select
            value={ordem}
            onChange={(e) => setOrdem(e.target.value as Ordem)}
            className="border-line-2 bg-surface text-ink h-11 rounded-md border px-2 text-base"
          >
            <option value="prioridade">O que pede decisão</option>
            {c.podeVerCustos && (
              <option value="impacto">Maior valor em R$</option>
            )}
            <option value="percentual">Maior diferença em %</option>
            <option value="nome">Nome</option>
          </select>
        </label>
      </div>

      {erro && (
        <p
          role="alert"
          className="bg-bad-sub text-bad mt-3 rounded-md px-3 py-2 text-sm leading-5"
        >
          {erro}
        </p>
      )}

      {/* ---------------- As linhas ---------------- */}
      {visiveis.length === 0 ? (
        <p className="border-line bg-surface text-ink-2 mt-3 rounded-xl border px-4 py-6 text-center text-sm leading-5">
          Nenhuma divergência para olhar: tudo o que foi contado bate com o
          sistema.{" "}
          <button
            type="button"
            className="text-accent font-semibold underline underline-offset-2"
            onClick={() => setRecorte("todos")}
          >
            Ver todos os itens
          </button>
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {visiveis.map((linha) => (
            <Linha
              key={linha.insumoId}
              linha={linha}
              podeVerCustos={c.podeVerCustos}
              temTolerancia={linha.origemDaTolerancia !== null}
              emConferencia={emConferencia}
              selecionado={selecionados.has(linha.insumoId)}
              aoSelecionar={() => alternar(linha.insumoId)}
              aberto={aberto?.insumoId === linha.insumoId ? aberto.acao : null}
              aoAbrir={(acao) =>
                setAberto(acao ? { insumoId: linha.insumoId, acao } : null)
              }
              ocupado={ocupado}
              aoJustificar={async (texto) => {
                const ok = await executar(() =>
                  justificarItemAcao(c.id, linha.insumoId, texto),
                );
                if (ok) setAberto(null);
              }}
              aoCorrigir={async (quantidade, texto) => {
                const ok = await executar(() =>
                  corrigirItemAcao(c.id, linha.insumoId, quantidade, texto),
                );
                if (ok) setAberto(null);
              }}
              dia={dia}
              dataHora={dataHora}
            />
          ))}
        </ul>
      )}

      {/* ---------------- Histórico ---------------- */}
      {c.historico.length > 0 && (
        <details className="border-line mt-6 rounded-xl border">
          <summary className="text-ink flex min-h-11 cursor-pointer items-center px-4 text-sm leading-5 font-semibold">
            Histórico desta contagem ({c.historico.length})
          </summary>
          <ol className="border-line divide-line divide-y border-t">
            {c.historico.map((evento, i) => (
              <li
                key={i}
                className="flex flex-wrap items-baseline gap-x-3 px-4 py-2 text-sm leading-5"
              >
                <span className="text-ink-3 tabular-nums">
                  {dataHora.format(new Date(evento.quando))}
                </span>
                <span className="text-ink">{evento.oQue}</span>
                <span className="text-ink-3">{evento.quem ?? "sistema"}</span>
              </li>
            ))}
          </ol>
        </details>
      )}

      {/* ---------------- As ações da conferência ---------------- */}
      {emConferencia && (
        <div className="border-line bg-surface desk:left-[var(--shell-sidebar)] fixed right-0 bottom-0 left-0 z-40 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <p className="text-ink-2 min-w-0 flex-1 text-sm leading-5">
              {c.resumo.pedemDecisao > 0 ? (
                <>
                  <strong className="text-bad font-semibold">
                    {c.resumo.pedemDecisao}{" "}
                    {c.resumo.pedemDecisao === 1 ? "item pede" : "itens pedem"}{" "}
                    decisão
                  </strong>{" "}
                  antes de aprovar: justifique, corrija ou peça recontagem.
                </>
              ) : selecionados.size > 0 ? (
                `${selecionados.size} ${selecionados.size === 1 ? "item marcado" : "itens marcados"} para recontar.`
              ) : (
                "Pronta para aprovar. O saldo só muda quando você aprovar."
              )}
            </p>
            <div className="grid flex-none grid-cols-2 gap-2 sm:flex">
              <Botao
                type="button"
                peso="secundario"
                className="h-11 px-3"
                disabled={selecionados.size === 0 || ocupado}
                onClick={() => dialogoRecontagem.current?.showModal()}
              >
                Pedir recontagem
                {selecionados.size > 0 ? ` (${selecionados.size})` : ""}
              </Botao>
              <Botao
                type="button"
                className="h-11"
                disabled={c.resumo.pedemDecisao > 0 || ocupado}
                onClick={() => dialogo.current?.showModal()}
              >
                Aprovar
              </Botao>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- Confirmar a aprovação ---------------- */}
      <dialog
        ref={dialogo}
        aria-labelledby={idAprovar}
        className="bg-surface text-ink border-line m-auto w-[min(calc(100%-2rem),32rem)] rounded-2xl border p-0 shadow-[var(--shadow-flutuante)]"
      >
        <div className="p-5">
          <h2
            id={idAprovar}
            className="text-[18px] leading-6 font-semibold tracking-tight"
          >
            Aprovar e aplicar ao estoque?
          </h2>
          <ul className="text-ink-2 mt-3 flex list-disc flex-col gap-2 pl-5 text-sm leading-5">
            <li>
              {c.ajustaPosicao ? (
                <>
                  <strong className="text-ink">
                    {ajustes} {ajustes === 1 ? "ajuste" : "ajustes"}
                  </strong>{" "}
                  {ajustes === 1 ? "será lançado" : "serão lançados"} em
                  Movimentos, e o saldo de{" "}
                  <strong className="text-ink">{c.local}</strong> passa a
                  refletir a contagem.
                </>
              ) : (
                "É uma contagem da loja inteira: ela passa a valer para o CMV, mas não altera o saldo de nenhuma prateleira."
              )}
            </li>
            {c.podeVerCustos &&
              (c.resumo.valorFaltando > 0 || c.resumo.valorSobrando > 0) && (
                <li>
                  Falta {moeda(c.resumo.valorFaltando)} e sobra{" "}
                  {moeda(c.resumo.valorSobrando)} em relação ao sistema.
                </li>
              )}
            {c.resumo.naoContados > 0 && (
              <li>
                {c.resumo.naoContados === 1
                  ? "1 item não contado fica"
                  : `${c.resumo.naoContados} itens não contados ficam`}{" "}
                de fora: não viram zero e não mexem no saldo.
              </li>
            )}
            <li>
              Depois de aprovada, a contagem não muda mais. O custo de cada item
              é congelado agora.
            </li>
          </ul>

          {naoLocalizados.length > 0 && (
            <fieldset className="border-line mt-4 rounded-lg border p-3">
              <legend className="text-ink px-1 text-sm leading-5 font-semibold">
                Não localizados — o que fazer?
              </legend>
              <p className="text-ink-2 text-sm leading-5">
                Sem marcar, o item fica sem contagem. Marque só o que você tem
                certeza de que acabou.
              </p>
              {naoLocalizados.map((l) => (
                <label
                  key={l.insumoId}
                  className="text-ink flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5"
                >
                  <input
                    type="checkbox"
                    checked={comoZero.has(l.insumoId)}
                    onChange={() =>
                      setComoZero((s) => {
                        const novo = new Set(s);
                        if (novo.has(l.insumoId)) novo.delete(l.insumoId);
                        else novo.add(l.insumoId);
                        return novo;
                      })
                    }
                    className="accent-accent size-5 flex-none"
                  />
                  Baixar {l.nome} como zero
                </label>
              ))}
            </fieldset>
          )}
        </div>
        <div className="border-line bg-surface-2 flex flex-wrap justify-end gap-2 border-t px-5 py-3">
          <Botao
            type="button"
            peso="secundario"
            className="h-11"
            disabled={ocupado}
            onClick={() => dialogo.current?.close()}
          >
            Voltar
          </Botao>
          <Botao
            type="button"
            className="h-11"
            carregando={ocupado}
            onClick={async () => {
              const ok = await executar(() =>
                aprovarContagemAcao(c.id, [...comoZero]),
              );
              // Com erro, a janela sai da frente para a mensagem aparecer.
              dialogo.current?.close();
              if (ok) setSelecionados(new Set());
            }}
          >
            Aprovar e aplicar
          </Botao>
        </div>
      </dialog>

      {/* ---------------- Pedir recontagem ---------------- */}
      <dialog
        ref={dialogoRecontagem}
        aria-labelledby={idRecontar}
        className="bg-surface text-ink border-line m-auto w-[min(calc(100%-2rem),30rem)] rounded-2xl border p-0 shadow-[var(--shadow-flutuante)]"
      >
        <div className="p-5">
          <h2
            id={idRecontar}
            className="text-[18px] leading-6 font-semibold tracking-tight"
          >
            Pedir recontagem de {selecionados.size}{" "}
            {selecionados.size === 1 ? "item" : "itens"}?
          </h2>
          <p className="text-ink-2 mt-2 text-sm leading-5">
            Só esses itens voltam para quem contou. O resto da contagem fica
            como foi enviado, e a primeira resposta de cada item é guardada.
          </p>
          <label
            htmlFor={`${idRecontar}-motivo`}
            className="text-ink mt-4 block text-sm leading-5 font-medium"
          >
            Recado para quem vai recontar (opcional)
          </label>
          <textarea
            id={`${idRecontar}-motivo`}
            value={motivoDaRecontagem}
            onChange={(e) => setMotivoDaRecontagem(e.target.value)}
            rows={2}
            maxLength={400}
            placeholder="Ex.: confira se contou o fardo fechado como unidade"
            className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent mt-1 w-full rounded-md border px-3 py-2 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
          />
        </div>
        <div className="border-line bg-surface-2 flex flex-wrap justify-end gap-2 border-t px-5 py-3">
          <Botao
            type="button"
            peso="secundario"
            className="h-11"
            disabled={ocupado}
            onClick={() => dialogoRecontagem.current?.close()}
          >
            Voltar
          </Botao>
          <Botao
            type="button"
            className="h-11"
            carregando={ocupado}
            onClick={async () => {
              const ok = await executar(() =>
                pedirRecontagemAcao(
                  c.id,
                  [...selecionados].map((insumoId) => ({
                    insumoId,
                    motivo: motivoDaRecontagem,
                  })),
                ),
              );
              dialogoRecontagem.current?.close();
              if (ok) {
                setSelecionados(new Set());
                setMotivoDaRecontagem("");
              }
            }}
          >
            Pedir recontagem
          </Botao>
        </div>
      </dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Numero({
  rotulo,
  valor,
  apoio,
  tom,
}: {
  rotulo: string;
  valor: string;
  apoio: string;
  tom: "ok" | "aviso" | "ruim" | "neutro";
}) {
  const cor =
    tom === "ruim"
      ? "text-bad"
      : tom === "aviso"
        ? "text-warn"
        : tom === "ok"
          ? "text-ok"
          : "text-ink";
  return (
    <div className="border-line bg-surface rounded-xl border px-4 py-3">
      <p className="text-ink-2 text-sm leading-5 font-semibold">{rotulo}</p>
      <p
        className={`mt-1 text-[24px] leading-[30px] font-semibold tracking-tight tabular-nums ${cor}`}
      >
        {valor}
      </p>
      <p className="text-ink-3 mt-0.5 text-xs leading-[18px]">{apoio}</p>
    </div>
  );
}

function Linha({
  linha,
  podeVerCustos,
  temTolerancia,
  emConferencia,
  selecionado,
  aoSelecionar,
  aberto,
  aoAbrir,
  ocupado,
  aoJustificar,
  aoCorrigir,
  dia,
  dataHora,
}: {
  linha: LinhaDaTela;
  podeVerCustos: boolean;
  /**
   * Sem tolerância que valha para ESTE item (nem do insumo, nem da categoria,
   * nem da contagem), diferença é informação — não alarme.
   */
  temTolerancia: boolean;
  emConferencia: boolean;
  selecionado: boolean;
  aoSelecionar: () => void;
  aberto: "justificar" | "corrigir" | null;
  aoAbrir: (acao: "justificar" | "corrigir" | null) => void;
  ocupado: boolean;
  aoJustificar: (texto: string) => Promise<void>;
  aoCorrigir: (quantidade: string, texto: string) => Promise<void>;
  dia: Intl.DateTimeFormat;
  dataHora: Intl.DateTimeFormat;
}) {
  const un = sigla(linha.unidade);
  const id = useId();
  const [texto, setTexto] = useState(linha.justificativa ?? "");
  const [quantidade, setQuantidade] = useState("");

  const diferenca = linha.diferencaMilesimos;
  const corDaDiferenca =
    diferenca === null || diferenca === 0
      ? "text-ink-2"
      : !temTolerancia || linha.dentroDaTolerancia
        ? "text-ink"
        : "text-bad";

  return (
    <li
      className={`bg-surface rounded-xl border ${
        linha.pedeDecisao ? "border-bad/40" : "border-line"
      }`}
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3 p-4">
        {emConferencia && (
          <label className="flex min-h-11 flex-none cursor-pointer items-center gap-2 text-sm leading-5">
            <input
              type="checkbox"
              checked={selecionado}
              onChange={aoSelecionar}
              className="accent-accent size-5"
              aria-label={`Marcar ${linha.nome} para recontagem`}
            />
          </label>
        )}

        <div className="min-w-0 flex-1 basis-56">
          <h3 className="text-ink text-base leading-6 font-semibold">
            {linha.nome}
          </h3>
          <p className="text-ink-3 text-xs leading-[18px]">
            {linha.categoria ?? "Sem categoria"}
            {linha.contadoPor && linha.contadoEm
              ? ` · contado por ${linha.contadoPor}, ${dataHora.format(new Date(linha.contadoEm))}`
              : ""}
          </p>
          {linha.motivos.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-1.5">
              {linha.motivos.map((m) => (
                <Etiqueta key={m} tom={TOM_DO_MOTIVO[m]}>
                  {ROTULO_DO_MOTIVO[m]}
                </Etiqueta>
              ))}
            </p>
          )}
          {/* A régua que vale para este item, e de onde ela veio: quem vê
              "fora da tolerância" precisa saber de QUAL tolerância. */}
          {linha.origemDaTolerancia !== null &&
            diferenca !== null &&
            diferenca !== 0 && (
              <p className="text-ink-2 mt-1.5 text-xs leading-[18px]">
                Tolerância {ROTULO_DA_ORIGEM[linha.origemDaTolerancia]}:{" "}
                {descreverTolerancia(linha.tolerancia, un)}
              </p>
            )}
        </div>

        <dl className="grid min-w-0 flex-[2] basis-72 grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          <Medida
            rotulo="Esperado"
            valor={
              linha.esperadoMilesimos === null
                ? "—"
                : `${qtd(linha.esperadoMilesimos)} ${un}`
            }
            apoio={
              linha.movimentosDepoisDoCorte > 0
                ? `${linha.movimentosDepoisDoCorte} mov. depois do corte`
                : "no instante do corte"
            }
          />
          <Medida
            rotulo="Contado"
            valor={
              linha.contadoMilesimos === null
                ? linha.marcacao === "NAO_LOCALIZADO"
                  ? "Não achou"
                  : "Não contado"
                : `${qtd(linha.contadoMilesimos)} ${un}`
            }
            apoio={
              linha.avariadoMilesimos > 0
                ? `+ ${qtd(linha.avariadoMilesimos)} ${un} avariado`
                : linha.originalMilesimos !== null
                  ? `antes: ${qtd(linha.originalMilesimos)} ${un}`
                  : undefined
            }
          />
          <Medida
            rotulo="Diferença"
            valor={
              diferenca === null
                ? "—"
                : diferenca === 0
                  ? "Bate"
                  : `${diferenca > 0 ? "+" : "−"}${qtd(Math.abs(diferenca))} ${un}`
            }
            apoio={
              diferenca !== null &&
              diferenca !== 0 &&
              linha.diferencaBps !== null
                ? `${diferenca > 0 ? "+" : "−"}${percentualDe(Math.abs(linha.diferencaBps))}%`
                : undefined
            }
            cor={corDaDiferenca}
          />
          <Medida
            rotulo="Em reais"
            valor={
              !podeVerCustos
                ? "—"
                : linha.impactoCentavos === null
                  ? diferenca
                    ? "Sem custo"
                    : "—"
                  : linha.impactoCentavos === 0
                    ? "R$ 0,00"
                    : `${linha.impactoCentavos > 0 ? "+" : "−"}${moeda(Math.abs(linha.impactoCentavos))}`
            }
            apoio={
              podeVerCustos && linha.custoExato
                ? `${formatarMoeda(linha.custoExato / 10_000)}/${un}`
                : undefined
            }
            cor={corDaDiferenca}
          />
        </dl>
      </div>

      {(linha.memoria ||
        linha.observacao ||
        linha.avisoDeConversao ||
        linha.justificativa ||
        linha.motivoRecontagem ||
        linha.ultimaContagem) && (
        <div className="border-line text-ink-2 flex flex-col gap-1 border-t px-4 py-3 text-sm leading-5">
          {linha.avisoDeConversao && (
            <p className="text-bad font-medium">{linha.avisoDeConversao}</p>
          )}
          {linha.memoria && (
            <p className="tabular-nums">
              <span className="text-ink-3">Como foi contado: </span>
              {linha.memoria}
            </p>
          )}
          {linha.observacao && (
            <p>
              <span className="text-ink-3">Observação de quem contou: </span>
              {linha.observacao}
            </p>
          )}
          {linha.motivoRecontagem && (
            <p>
              <span className="text-ink-3">Recado da recontagem: </span>
              {linha.motivoRecontagem}
            </p>
          )}
          {linha.justificativa && (
            <p>
              <span className="text-ink-3">
                {linha.corrigidoPor
                  ? `Corrigido por ${linha.corrigidoPor}: `
                  : "Justificativa: "}
              </span>
              {linha.justificativa}
            </p>
          )}
          {linha.ultimaContagem && (
            <p className="tabular-nums">
              <span className="text-ink-3">Contagem anterior: </span>
              {qtd(linha.ultimaContagem.milesimos)} {un} em{" "}
              {dia.format(new Date(linha.ultimaContagem.em))}
            </p>
          )}
        </div>
      )}

      <div className="border-line flex flex-wrap items-center gap-x-1 border-t px-2 py-1">
        <Link
          href={`/estoque/movimentos?insumo=${encodeURIComponent(linha.insumoId)}`}
          className={`${estiloDeBotao("fantasma", "pequeno")} h-11 px-2`}
        >
          Ver movimentos
        </Link>
        {emConferencia && diferenca !== null && diferenca !== 0 && (
          <button
            type="button"
            onClick={() =>
              aoAbrir(aberto === "justificar" ? null : "justificar")
            }
            aria-expanded={aberto === "justificar"}
            className={`${estiloDeBotao("fantasma", "pequeno")} h-11 px-2`}
          >
            {linha.justificativa ? "Editar justificativa" : "Justificar"}
          </button>
        )}
        {emConferencia && (
          <button
            type="button"
            onClick={() => aoAbrir(aberto === "corrigir" ? null : "corrigir")}
            aria-expanded={aberto === "corrigir"}
            className={`${estiloDeBotao("fantasma", "pequeno")} h-11 px-2`}
          >
            Corrigir número
          </button>
        )}
      </div>

      {aberto === "justificar" && (
        <form
          className="border-line flex flex-col gap-3 border-t p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void aoJustificar(texto);
          }}
        >
          <label
            htmlFor={`${id}-just`}
            className="text-ink text-sm leading-5 font-medium"
          >
            Por que esta diferença é aceita?
          </label>
          <textarea
            id={`${id}-just`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={2}
            maxLength={400}
            placeholder="Ex.: consumo do fim de semana ainda sem baixa"
            className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent w-full rounded-md border px-3 py-2 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <Botao type="submit" className="h-11" carregando={ocupado}>
              Salvar justificativa
            </Botao>
            <Botao
              type="button"
              peso="secundario"
              className="h-11"
              onClick={() => aoAbrir(null)}
            >
              Cancelar
            </Botao>
          </div>
        </form>
      )}

      {aberto === "corrigir" && (
        <form
          className="border-line flex flex-col gap-3 border-t p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void aoCorrigir(quantidade, texto);
          }}
        >
          <p className="text-ink-2 text-sm leading-5">
            Use só para erro de lançamento — digitou 42, era 24. O número que
            foi contado fica guardado ao lado do corrigido.
          </p>
          <div>
            <label
              htmlFor={`${id}-qtd`}
              className="text-ink text-sm leading-5 font-medium"
            >
              Quantidade correta ({un})
            </label>
            <input
              id={`${id}-qtd`}
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              inputMode="decimal"
              autoComplete="off"
              className="border-line-2 bg-surface text-ink focus:border-accent mt-1 h-12 w-full max-w-48 rounded-md border px-3 text-right text-base tabular-nums focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor={`${id}-porque`}
              className="text-ink text-sm leading-5 font-medium"
            >
              Por que o número está sendo corrigido?
            </label>
            <textarea
              id={`${id}-porque`}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={2}
              maxLength={400}
              className="border-line-2 bg-surface text-ink focus:border-accent mt-1 w-full rounded-md border px-3 py-2 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Botao type="submit" className="h-11" carregando={ocupado}>
              Corrigir
            </Botao>
            <Botao
              type="button"
              peso="secundario"
              className="h-11"
              onClick={() => aoAbrir(null)}
            >
              Cancelar
            </Botao>
          </div>
        </form>
      )}
    </li>
  );
}

function Medida({
  rotulo,
  valor,
  apoio,
  cor = "text-ink",
}: {
  rotulo: string;
  valor: string;
  apoio?: string;
  cor?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-ink-3 text-xs leading-[18px]">{rotulo}</dt>
      <dd className={`text-base leading-6 font-semibold tabular-nums ${cor}`}>
        {valor}
      </dd>
      {apoio && (
        <dd className="text-ink-3 text-xs leading-[18px] tabular-nums">
          {apoio}
        </dd>
      )}
    </div>
  );
}
