"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { Botao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";

import {
  cicloDaReferencia,
  faturaDaCompra,
  nomeDaReferencia,
  planejarCompraNoCartao,
  planejarParcelasRestantes,
  type Finalidade,
  type TipoNoCartao,
} from "../../schemas/cartoes";
import type { DadosDoCartao } from "../../services/cartoes";
import { enviarAoFinanceiro } from "../enviar";
import { formatarDia, moedaDeCentavos, plural } from "../formatos";
import { lerCentavos } from "../lancamentos/lancamento-rapido";
import { ETIQUETA_DA_FATURA } from "./situacao";

/**
 * UM CARTÃO — as faturas, mês a mês, e a fatura escolhida por dentro.
 *
 * A pergunta da tela é "quanto vou pagar, quando, e por quê": o total e o
 * vencimento vêm primeiro, depois as compras que formam o total. A faixa de
 * faturas é o calendário até a última parcela.
 *
 * Duas ações, em formulários que abrem à vista: lançar no cartão (com a
 * prévia de em qual fatura cai cada parcela) e pagar a fatura.
 */
type Fatura = NonNullable<DadosDoCartao["fatura"]>;
type Compra = Fatura["compras"][number];

const TIPO: Record<TipoNoCartao, string> = {
  COMPRA: "Compra",
  EM_ANDAMENTO: "Compra já em andamento",
  ENCARGO: "Juros ou encargo",
  ESTORNO: "Estorno",
  PAGO_ANTES: "Pagamento anterior ao controle",
};
const FINALIDADE: Record<Finalidade, string> = {
  OPERACAO: "Operação",
  PESSOAL: "Pessoal",
  A_IDENTIFICAR: "A identificar",
};

const campo =
  "border-line-2 bg-surface text-ink focus-visible:outline-accent h-11 w-full min-w-0 rounded-md border px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 md:h-10 md:text-sm";
const rotulo = "flex min-w-0 flex-col gap-1 text-sm font-semibold";

const emTexto = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function FaturaDoCartao({
  dados,
  unidade,
}: {
  dados: DadosDoCartao;
  unidade: string;
}) {
  const router = useRouter();
  const { cartao, fatura } = dados;
  const [form, setForm] = useState<"compra" | "pagamento" | null>(null);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [classificando, setClassificando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const formRef = useRef<HTMLElement>(null);
  const avisoRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (form) {
      formRef.current?.scrollIntoView({ block: "start" });
      formRef.current?.focus({ preventScroll: true });
    }
  }, [form]);
  useEffect(() => {
    if (aviso || erro) avisoRef.current?.scrollIntoView({ block: "nearest" });
  }, [aviso, erro]);

  const concluir = (mensagem: string, referencia?: string) => {
    setForm(null);
    setErro("");
    setAviso(mensagem);
    if (referencia && referencia !== fatura?.referencia)
      router.push(`/financeiro/cartoes/${cartao.id}?fatura=${referencia}`);
    router.refresh();
  };

  async function cancelarCompra(compraId: string) {
    setOcupado(true);
    setErro("");
    try {
      const r = await enviarAoFinanceiro<{
        canceladas: number;
        preservadas: number;
      }>("cancelar-compra-no-cartao", { id: compraId });
      setConfirmando(null);
      concluir(
        r.canceladas
          ? `Compra cancelada: ${plural(r.canceladas, "parcela saiu", "parcelas saíram")} das faturas${r.preservadas ? `; ${plural(r.preservadas, "parcela de fatura já paga ficou", "parcelas de faturas já pagas ficaram")}` : ""}.`
          : "Nada a cancelar: as parcelas desta compra estão em faturas que já receberam pagamento.",
      );
    } catch (falha) {
      setConfirmando(null);
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível cancelar.",
      );
    } finally {
      setOcupado(false);
    }
  }

  const podeLancar = dados.permissoes.lancar && cartao.ativo;
  const podePagar =
    dados.permissoes.quitar && !!fatura && fatura.saldoCentavos > 0;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <CabecalhoDePagina
        titulo={cartao.nome}
        contexto={`${unidade} · ${cartao.titularTipo === "PF" ? `PF ${cartao.titularNome}` : cartao.empresa}${cartao.final ? ` · final ${cartao.final}` : ""}`}
        acao={
          podeLancar ? (
            <Botao
              className="max-md:h-11"
              onClick={() => {
                setAviso("");
                setErro("");
                setForm("compra");
              }}
            >
              Lançar no cartão
            </Botao>
          ) : undefined
        }
      />
      <p>
        <Link
          href="/financeiro/cartoes"
          className="text-accent inline-flex min-h-11 items-center text-sm font-semibold underline-offset-2 hover:underline md:min-h-0"
        >
          ← Cartões
        </Link>
      </p>

      {!cartao.ativo && (
        <p className="bg-surface-2 text-ink-2 rounded-lg p-3 text-sm">
          Cartão inativo: não aceita novas compras.
        </p>
      )}

      {(aviso || erro) && (
        <p
          ref={avisoRef}
          role={erro ? "alert" : "status"}
          className={`scroll-mt-20 rounded-lg p-3 text-sm font-semibold ${erro ? "bg-bad-sub text-bad" : "bg-ok-sub text-ok"}`}
        >
          {erro || aviso}
        </p>
      )}

      {form === "compra" && (
        <section
          ref={formRef}
          tabIndex={-1}
          aria-label="Lançar no cartão"
          className="border-line bg-surface scroll-mt-20 rounded-xl border p-4 focus-visible:outline-none md:p-5"
        >
          <h2 className="mb-4 text-lg font-semibold">Lançar no cartão</h2>
          <FormularioDeCompra
            dados={dados}
            aoCancelar={() => setForm(null)}
            aoSalvar={concluir}
          />
        </section>
      )}
      {form === "pagamento" && fatura && (
        <section
          ref={formRef}
          tabIndex={-1}
          aria-label="Pagar fatura"
          className="border-line bg-surface scroll-mt-20 rounded-xl border p-4 focus-visible:outline-none md:p-5"
        >
          <h2 className="mb-4 text-lg font-semibold">
            Pagar a fatura de {nomeDaReferencia(fatura.referencia)}
          </h2>
          <FormularioDePagamento
            key={fatura.id + fatura.saldoCentavos}
            dados={dados}
            fatura={fatura}
            aoCancelar={() => setForm(null)}
            aoSalvar={concluir}
          />
        </section>
      )}

      {dados.faturas.length === 0 || !fatura ? (
        <Cartao>
          <Vazio
            titulo="Nenhuma compra neste cartão"
            explicacao="Lance a primeira compra."
          />
        </Cartao>
      ) : (
        <>
          <nav aria-label="Faturas do cartão">
            <h2 className="text-ink-2 mb-2 text-sm font-semibold">
              Faturas · {plural(dados.faturas.length, "mês", "meses")}
              {cartao.usadoCentavos > 0 &&
                ` · ${moedaDeCentavos(cartao.usadoCentavos)} em aberto`}
              {cartao.limiteCentavos
                ? ` · limite de ${moedaDeCentavos(cartao.limiteCentavos)}`
                : ""}
            </h2>
            <ul className="flex gap-2 overflow-x-auto pb-1">
              {dados.faturas.map((f) => {
                const atual = f.referencia === fatura.referencia;
                return (
                  <li key={f.id} className="flex-none">
                    <Link
                      href={`/financeiro/cartoes/${cartao.id}?fatura=${f.referencia}`}
                      aria-current={atual ? "page" : undefined}
                      scroll={false}
                      className={`focus-visible:outline-accent flex min-h-[64px] min-w-[132px] flex-col justify-center rounded-lg border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                        atual
                          ? "border-accent bg-accent-sub"
                          : "border-line bg-surface hover:bg-surface-2"
                      }`}
                    >
                      <span className="text-sm font-semibold">
                        {nomeDaReferencia(f.referencia)}
                      </span>
                      <span className="text-sm tabular-nums">
                        {moedaDeCentavos(f.totalCentavos)}
                      </span>
                      <span className="text-ink-2 text-xs">
                        {ETIQUETA_DA_FATURA[f.situacao].texto}
                        {f.situacao !== "PAGA" && f.pagoCentavos > 0
                          ? ", paga em parte"
                          : ""}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <Cartao como="section" className="p-4 md:p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-ink-2 text-sm font-semibold">
                  Fatura de {nomeDaReferencia(fatura.referencia)}
                </h2>
                <p className="mt-1 text-3xl font-semibold tabular-nums">
                  {moedaDeCentavos(fatura.totalCentavos)}
                </p>
                <p className="mt-2">
                  <Etiqueta tom={ETIQUETA_DA_FATURA[fatura.situacao].tom}>
                    {ETIQUETA_DA_FATURA[fatura.situacao].texto}
                  </Etiqueta>
                </p>
              </div>
              {podePagar && (
                <Botao
                  peso={form === "compra" ? "secundario" : "primario"}
                  className="max-md:h-11 max-md:w-full"
                  onClick={() => {
                    setAviso("");
                    setErro("");
                    setForm("pagamento");
                  }}
                >
                  Pagar fatura
                </Botao>
              )}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm md:grid-cols-4">
              <div>
                <dt className="text-ink-3">Fecha em</dt>
                <dd className="font-semibold tabular-nums">
                  {formatarDia(fatura.fechamento, "ano")}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">Vence em</dt>
                <dd className="font-semibold tabular-nums">
                  {formatarDia(fatura.vencimento, "ano")}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">Pago</dt>
                <dd className="font-semibold tabular-nums">
                  {moedaDeCentavos(fatura.pagoCentavos)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">Falta pagar</dt>
                <dd className="font-semibold tabular-nums">
                  {moedaDeCentavos(fatura.saldoCentavos)}
                </dd>
              </div>
              {fatura.encargosCentavos > 0 && (
                <div>
                  <dt className="text-ink-3">Juros e encargos</dt>
                  <dd className="text-bad font-semibold tabular-nums">
                    {moedaDeCentavos(fatura.encargosCentavos)}
                  </dd>
                </div>
              )}
            </dl>
            <p className="mt-3 text-sm">
              <Link
                className="text-accent font-semibold underline-offset-2 hover:underline"
                href={`/financeiro/lancamentos/${fatura.lancamentoId}`}
              >
                Ver a conta a pagar
              </Link>
            </p>
          </Cartao>

          <section aria-labelledby="compras-da-fatura">
            <h2
              id="compras-da-fatura"
              className="text-ink-2 mb-2 text-sm font-semibold"
            >
              Lançamentos
            </h2>
            <ul className="border-line bg-surface divide-line divide-y rounded-lg border">
              {fatura.compras.map((c) => (
                <li
                  key={c.parcelaId}
                  className="flex flex-col gap-2 p-3 md:flex-row md:flex-wrap md:items-center md:gap-4 md:px-4"
                >
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-base font-semibold break-words md:text-sm ${c.cancelada ? "text-ink-3 line-through" : ""}`}
                    >
                      {c.descricao}
                    </p>
                    <p className="text-ink-3 text-sm tabular-nums md:text-xs">
                      {formatarDia(c.data, "ano")}
                      {c.tipo === "EM_ANDAMENTO"
                        ? " · já em andamento"
                        : c.finalidade === "OPERACAO" &&
                          c.tipo !== "PAGO_ANTES" &&
                          ` · ${c.categoria}`}
                      {c.origem && ` · estorno de ${c.origem}`}
                      {c.tipo === "ENCARGO" &&
                        c.observacao &&
                        ` · ${c.observacao}`}
                    </p>
                    {c.vezes > 1 && !c.cancelada && (
                      <p className="text-ink-3 text-sm tabular-nums md:text-xs">
                        Parcela {c.numero}/{c.vezes}
                        {c.andamento.faltam > 0 && c.andamento.ultima
                          ? ` · faltam ${c.andamento.faltam}, ${moedaDeCentavos(c.andamento.centavos)} até ${nomeDaReferencia(c.andamento.ultima)}`
                          : " · quitada"}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 md:justify-end max-md:[&>span:last-of-type]:mr-auto">
                    {c.cancelada ? (
                      <Etiqueta tom="neutro">Cancelada</Etiqueta>
                    ) : c.finalidade === "A_IDENTIFICAR" ? (
                      <Etiqueta tom="aviso">A identificar</Etiqueta>
                    ) : c.finalidade === "PESSOAL" ? (
                      <Etiqueta tom="neutro">Pessoal</Etiqueta>
                    ) : null}
                    <span
                      className={`text-base font-semibold tabular-nums md:text-sm ${c.cancelada ? "text-ink-3 line-through" : ""}`}
                    >
                      {moedaDeCentavos(c.centavos)}
                    </span>
                    {!c.cancelada &&
                      dados.permissoes.lancar &&
                      (c.tipo === "COMPRA" ||
                        c.tipo === "EM_ANDAMENTO" ||
                        c.tipo === "ENCARGO") &&
                      classificando !== c.parcelaId && (
                        <Botao
                          peso="fantasma"
                          tamanho="pequeno"
                          className="max-md:h-11"
                          onClick={() => setClassificando(c.parcelaId)}
                        >
                          Classificar
                        </Botao>
                      )}
                    {!c.cancelada &&
                      dados.permissoes.lancar &&
                      fatura.pagoCentavos === 0 &&
                      confirmando !== c.compraId && (
                        <Botao
                          peso="fantasma"
                          tamanho="pequeno"
                          className="max-md:h-11"
                          onClick={() => setConfirmando(c.compraId)}
                        >
                          Cancelar…
                        </Botao>
                      )}
                  </div>
                  {classificando === c.parcelaId && !c.cancelada && (
                    <Classificar
                      compra={c}
                      dados={dados}
                      aoCancelar={() => setClassificando(null)}
                      aoSalvar={(m) => {
                        setClassificando(null);
                        concluir(m);
                      }}
                    />
                  )}
                  {confirmando === c.compraId && !c.cancelada && (
                    <div
                      role="alertdialog"
                      aria-label="Confirmar cancelamento"
                      className="bg-bad-sub rounded-md p-3 text-sm md:basis-full"
                    >
                      <p className="text-bad font-semibold">
                        Cancelar “{c.descricao}”
                        {c.vezes > 1
                          ? ` (${c.vezes} parcelas, ${moedaDeCentavos(c.totalDaCompraCentavos)})`
                          : ""}
                        ?
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Botao
                          peso="destrutivo"
                          disabled={ocupado}
                          className="max-md:h-11"
                          onClick={() => cancelarCompra(c.compraId)}
                        >
                          Sim, cancelar
                        </Botao>
                        <Botao
                          peso="secundario"
                          disabled={ocupado}
                          className="max-md:h-11"
                          onClick={() => setConfirmando(null)}
                        >
                          Manter
                        </Botao>
                      </div>
                    </div>
                  )}
                </li>
              ))}
              {fatura.restritoCentavos !== 0 && (
                <li className="text-ink-2 flex items-center justify-between gap-3 p-3 text-sm md:px-4">
                  <span>Itens pessoais</span>
                  <span className="tabular-nums">
                    {moedaDeCentavos(fatura.restritoCentavos)}
                  </span>
                </li>
              )}
              <li className="flex items-center justify-between gap-3 p-3 text-sm font-semibold md:px-4">
                <span>Total da fatura</span>
                <span className="tabular-nums">
                  {moedaDeCentavos(fatura.totalCentavos)}
                </span>
              </li>
            </ul>
          </section>

          <section aria-labelledby="pagamentos-da-fatura">
            <h2
              id="pagamentos-da-fatura"
              className="text-ink-2 mb-2 text-sm font-semibold"
            >
              Pagamentos
            </h2>
            {fatura.pagamentos.length === 0 ? (
              <p className="text-ink-2 text-sm">Nenhum pagamento.</p>
            ) : (
              <ul className="border-line bg-surface divide-line divide-y rounded-lg border">
                {fatura.pagamentos.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-3 p-3 text-sm md:px-4"
                  >
                    <span className="tabular-nums">
                      {formatarDia(p.data, "ano")} · {p.conta}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {moedaDeCentavos(p.centavos)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* A regra do cartão fica recolhida, num lugar só. */}
          <details className="text-ink-3 text-xs leading-[18px]">
            <summary className="focus-visible:outline-accent flex min-h-11 w-fit cursor-pointer items-center font-semibold focus-visible:outline-2 md:min-h-8">
              Como foi calculado
            </summary>
            <p className="max-w-[72ch]">
              A compra é despesa na data em que foi feita. A fatura só sai do
              caixa: pagar não cria outra despesa. Gasto pessoal, a identificar
              ou anterior ao controle fica fora do resultado. Para desfazer um
              pagamento, estorne a baixa na conta a pagar.
            </p>
          </details>
        </>
      )}
    </div>
  );
}

function FormularioDeCompra({
  dados,
  aoSalvar,
  aoCancelar,
}: {
  dados: DadosDoCartao;
  aoSalvar: (mensagem: string, referencia?: string) => void;
  aoCancelar: () => void;
}) {
  const { cartao } = dados;
  const [chave] = useState(() => crypto.randomUUID());
  const [tipo, setTipo] = useState<TipoNoCartao>("COMPRA");
  const [finalidade, setFinalidade] = useState<Finalidade>("OPERACAO");
  const [parcelaAtual, setParcelaAtual] = useState(1);
  const [valor, setValor] = useState("");
  const [vezes, setVezes] = useState(1);
  const parcelavel = tipo === "COMPRA" || tipo === "EM_ANDAMENTO";
  const [data, setData] = useState(dados.hoje);
  const [primeira, setPrimeira] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const emVoo = useRef(false);

  const naTela = dados.fatura?.referencia;
  // As faturas possíveis para a 1ª parcela: a do ciclo e as vizinhas.
  const opcoes = useMemo(() => {
    try {
      const natural = faturaDaCompra(
        data,
        cartao.diaFechamento,
        cartao.diaVencimento,
      );
      const [ano, mes] = natural.referencia.split("-").map(Number);
      const vizinha = (n: number) => {
        const i = ano * 12 + (mes - 1) + n;
        return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
      };
      // Fora da compra nova, a pessoa está com uma fatura na mão: a sugerida é
      // a que está aberta na tela, e as vizinhas de hoje também servem.
      const sugerida =
        tipo === "COMPRA" ? natural.referencia : (naTela ?? natural.referencia);
      const refs =
        tipo === "COMPRA"
          ? [vizinha(-1), natural.referencia, vizinha(1)]
          : [
              ...new Set([
                ...[-2, -1, 0, 1, 2].map(vizinha),
                sugerida,
                ...dados.faturas.map((f) => f.referencia),
              ]),
            ].sort();
      return {
        natural: sugerida,
        todas: refs.map((r) =>
          cicloDaReferencia(r, cartao.diaFechamento, cartao.diaVencimento),
        ),
      };
    } catch {
      return null;
    }
  }, [
    data,
    tipo,
    naTela,
    dados.faturas,
    cartao.diaFechamento,
    cartao.diaVencimento,
  ]);
  const primeiraValida =
    opcoes?.todas.find((o) => o.referencia === primeira)?.referencia ??
    opcoes?.natural ??
    "";

  const pedeCategoria = tipo === "COMPRA" && finalidade === "OPERACAO";
  const centavos = lerCentavos(valor);
  const previa = useMemo(() => {
    if (!centavos || !opcoes || !parcelavel) return null;
    try {
      if (tipo === "EM_ANDAMENTO")
        return planejarParcelasRestantes({
          parcelaCentavos: centavos,
          parcelaAtual,
          vezes,
          referencia: primeiraValida,
          diaFechamento: cartao.diaFechamento,
          diaVencimento: cartao.diaVencimento,
        });
      return planejarCompraNoCartao({
        totalCentavos: centavos,
        vezes,
        dia: data,
        diaFechamento: cartao.diaFechamento,
        diaVencimento: cartao.diaVencimento,
        primeiraReferencia: primeiraValida,
      });
    } catch {
      return null;
    }
  }, [
    centavos,
    vezes,
    data,
    opcoes,
    primeiraValida,
    cartao,
    tipo,
    parcelavel,
    parcelaAtual,
  ]);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (emVoo.current) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    if (centavos === null || centavos <= 0) {
      setErro("Informe o valor, como 129,90.");
      return;
    }
    emVoo.current = true;
    setOcupado(true);
    setErro("");
    try {
      await enviarAoFinanceiro("compras-no-cartao", {
        chave,
        cartaoId: cartao.id,
        tipo,
        finalidade,
        parcelaAtual,
        compraDeOrigemId: f.compraDeOrigemId ?? null,
        observacao: f.observacao ?? "",
        descricao: f.descricao || TIPO[tipo],
        valor: emTexto(centavos),
        vezes: parcelavel ? vezes : 1,
        data,
        categoriaId: f.categoriaId ?? "",
        // A caixa só existe na compra da operação.
        composeDre: pedeCategoria ? f.composeDre === "on" : true,
        primeiraReferencia: primeiraValida || null,
      });
      aoSalvar(
        previa && previa.length > 1
          ? `Lançado em ${previa.length} parcelas: de ${nomeDaReferencia(previa[0].referencia)} a ${nomeDaReferencia(previa.at(-1)!.referencia)}.`
          : `Lançado na fatura de ${nomeDaReferencia(previa?.[0].referencia ?? primeiraValida)}.`,
        previa?.[0].referencia ?? primeiraValida,
      );
    } catch (falha) {
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível salvar.",
      );
    } finally {
      emVoo.current = false;
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <fieldset
        disabled={ocupado}
        className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-4"
      >
        <label className={`${rotulo} md:col-span-2`}>
          Tipo
          <select
            className={campo}
            value={tipo}
            onChange={(e) => {
              const novo = e.target.value as TipoNoCartao;
              setTipo(novo);
              setPrimeira("");
              setVezes(novo === "EM_ANDAMENTO" ? 10 : 1);
              setParcelaAtual(1);
            }}
          >
            {(Object.keys(TIPO) as TipoNoCartao[]).map((t) => (
              <option key={t} value={t}>
                {TIPO[t]}
              </option>
            ))}
          </select>
        </label>
        {tipo === "ESTORNO" && (
          <label className={`${rotulo} md:col-span-2`}>
            Compra estornada
            <select
              className={campo}
              name="compraDeOrigemId"
              required
              defaultValue=""
            >
              <option value="">Selecione</option>
              {dados.estornaveis.map((c) => (
                <option key={c.id} value={c.id}>
                  {formatarDia(c.data, "ano")} · {c.descricao} ·{" "}
                  {moedaDeCentavos(c.totalCentavos)}
                </option>
              ))}
            </select>
          </label>
        )}
        {(parcelavel || tipo === "ENCARGO") && (
          <label className={`${rotulo} md:col-span-2`}>
            Descrição
            <input
              className={campo}
              name="descricao"
              required
              minLength={2}
              maxLength={300}
              placeholder={
                tipo === "ENCARGO"
                  ? "Ex.: juros do rotativo"
                  : "Ex.: conserto do forno"
              }
            />
          </label>
        )}
        {tipo === "ENCARGO" && (
          <label className={`${rotulo} md:col-span-2`}>
            Onde aparece na fatura
            <input
              className={campo}
              name="observacao"
              required
              maxLength={300}
              placeholder="Ex.: página 2, encargos do mês"
            />
          </label>
        )}
        {(parcelavel || tipo === "ENCARGO") && (
          <label className={rotulo}>
            De quem é
            <select
              className={campo}
              value={finalidade}
              onChange={(e) => setFinalidade(e.target.value as Finalidade)}
            >
              {(Object.keys(FINALIDADE) as Finalidade[])
                .filter((x) => x !== "PESSOAL" || dados.permissoes.pessoal)
                .map((x) => (
                  <option key={x} value={x}>
                    {FINALIDADE[x]}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label className={rotulo}>
          {tipo === "EM_ANDAMENTO"
            ? "Valor da parcela (R$)"
            : vezes > 1
              ? "Valor total (R$)"
              : "Valor (R$)"}
          <input
            className={`${campo} text-right tabular-nums`}
            inputMode="decimal"
            required
            value={valor}
            placeholder="0,00"
            onChange={(e) => setValor(e.target.value)}
            onBlur={() => {
              const c = lerCentavos(valor);
              if (c !== null) setValor(emTexto(c));
            }}
          />
        </label>
        {tipo === "EM_ANDAMENTO" && (
          <label className={rotulo}>
            Parcela atual
            <select
              className={campo}
              value={parcelaAtual}
              onChange={(e) => setParcelaAtual(Number(e.target.value))}
            >
              {Array.from({ length: vezes }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        {parcelavel && (
          <label className={rotulo}>
            {tipo === "EM_ANDAMENTO" ? "Total de parcelas" : "Parcelas"}
            <select
              className={campo}
              value={vezes}
              onChange={(e) => {
                const n = Number(e.target.value);
                setVezes(n);
                setParcelaAtual((p) => Math.min(p, n));
              }}
            >
              <option value={1}>À vista (1×)</option>
              {Array.from(
                { length: tipo === "EM_ANDAMENTO" ? 59 : 23 },
                (_, i) => i + 2,
              ).map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={rotulo}>
          {parcelavel ? "Data da compra" : "Data"}
          <input
            className={campo}
            type="date"
            required
            value={data}
            onChange={(e) => {
              setData(e.target.value);
              setPrimeira("");
            }}
          />
        </label>
        {pedeCategoria && (
          <label className={rotulo}>
            Categoria
            <select
              className={campo}
              name="categoriaId"
              required
              defaultValue=""
            >
              <option value="">Selecione</option>
              {dados.categorias.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo ? `${p.codigo} ` : ""}
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={rotulo}>
          {tipo === "EM_ANDAMENTO"
            ? "Fatura da parcela atual"
            : vezes > 1
              ? "Fatura da 1ª parcela"
              : "Fatura"}
          <select
            className={campo}
            value={primeiraValida}
            onChange={(e) => setPrimeira(e.target.value)}
          >
            {opcoes?.todas.map((o) => (
              <option key={o.referencia} value={o.referencia}>
                {nomeDaReferencia(o.referencia)} — vence{" "}
                {formatarDia(o.vencimento, "ano")}
              </option>
            ))}
          </select>
        </label>
        {pedeCategoria && (
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold md:col-span-2 xl:col-span-4">
            <input
              type="checkbox"
              name="composeDre"
              defaultChecked
              className="size-5"
            />
            Compõe o resultado
          </label>
        )}
      </fieldset>

      {previa && (
        <div className="bg-surface-2 rounded-md p-3 text-sm">
          <p className="font-semibold">
            {previa.length > 1
              ? `${previa.length} ${tipo === "EM_ANDAMENTO" ? "parcelas a vencer" : "parcelas"}`
              : "Fatura"}
          </p>
          <ol className="mt-1 grid gap-x-6 gap-y-0.5 tabular-nums sm:grid-cols-2 xl:grid-cols-3">
            {previa.map((p) => (
              <li key={p.numero} className="flex justify-between gap-3">
                <span>
                  {vezes > 1 ? `${p.numero}/${vezes} · ` : ""}
                  {nomeDaReferencia(p.referencia)}
                  <span className="text-ink-3">
                    {" "}
                    · vence {formatarDia(p.vencimento)}
                  </span>
                </span>
                <span className="font-semibold">
                  {moedaDeCentavos(p.centavos)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {erro && (
        <p role="alert" className="bg-bad-sub text-bad rounded-md p-3 text-sm">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" disabled={ocupado} className="max-md:h-11">
          {ocupado ? "Salvando…" : "Lançar"}
        </Botao>
        <Botao
          type="button"
          peso="secundario"
          disabled={ocupado}
          onClick={aoCancelar}
          className="max-md:h-11"
        >
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

/** De quem é o gasto e, na operação, em que categoria ele entra. */
function Classificar({
  compra,
  dados,
  aoSalvar,
  aoCancelar,
}: {
  compra: Compra;
  dados: DadosDoCartao;
  aoSalvar: (mensagem: string) => void;
  aoCancelar: () => void;
}) {
  const [finalidade, setFinalidade] = useState<Finalidade>(compra.finalidade);
  const [categoriaId, setCategoriaId] = useState(
    dados.categorias.some((c) => c.id === compra.categoriaId)
      ? compra.categoriaId
      : "",
  );
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const pedeCategoria = compra.tipo === "COMPRA" && finalidade === "OPERACAO";
  async function salvar() {
    setOcupado(true);
    setErro("");
    try {
      await enviarAoFinanceiro("classificar-no-cartao", {
        compraId: compra.compraId,
        finalidade,
        categoriaId: pedeCategoria ? categoriaId : "",
      });
      aoSalvar("Classificação salva.");
    } catch (falha) {
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível salvar.",
      );
      setOcupado(false);
    }
  }
  return (
    <div className="bg-surface-2 flex flex-col gap-3 rounded-md p-3 md:basis-full md:flex-row md:items-end">
      <label className={`${rotulo} md:w-44`}>
        De quem é
        <select
          className={campo}
          value={finalidade}
          onChange={(e) => setFinalidade(e.target.value as Finalidade)}
        >
          {(Object.keys(FINALIDADE) as Finalidade[])
            .filter((x) => x !== "PESSOAL" || dados.permissoes.pessoal)
            .map((x) => (
              <option key={x} value={x}>
                {FINALIDADE[x]}
              </option>
            ))}
        </select>
      </label>
      {pedeCategoria && (
        <label className={`${rotulo} md:w-64`}>
          Categoria
          <select
            className={campo}
            value={categoriaId}
            onChange={(e) => setCategoriaId(e.target.value)}
          >
            <option value="">Selecione</option>
            {dados.categorias.map((p) => (
              <option key={p.id} value={p.id}>
                {p.codigo ? `${p.codigo} ` : ""}
                {p.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex gap-2">
        <Botao
          className="max-md:h-11"
          disabled={ocupado || (pedeCategoria && !categoriaId)}
          onClick={salvar}
        >
          Salvar
        </Botao>
        <Botao
          peso="secundario"
          className="max-md:h-11"
          disabled={ocupado}
          onClick={aoCancelar}
        >
          Voltar
        </Botao>
      </div>
      {erro && (
        <p role="alert" className="text-bad text-sm">
          {erro}
        </p>
      )}
    </div>
  );
}

function FormularioDePagamento({
  dados,
  fatura,
  aoSalvar,
  aoCancelar,
}: {
  dados: DadosDoCartao;
  fatura: Fatura;
  aoSalvar: (mensagem: string) => void;
  aoCancelar: () => void;
}) {
  const [chave] = useState(() => crypto.randomUUID());
  const [valor, setValor] = useState(emTexto(fatura.saldoCentavos));
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const emVoo = useRef(false);
  const centavos = lerCentavos(valor);
  const resta =
    centavos !== null && centavos > 0 && centavos <= fatura.saldoCentavos
      ? fatura.saldoCentavos - centavos
      : null;

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (emVoo.current) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    if (centavos === null || centavos <= 0) {
      setErro("Informe o valor pago, como 1.300,00.");
      return;
    }
    if (centavos > fatura.saldoCentavos) {
      setErro(
        `O pagamento não pode passar do que falta: ${moedaDeCentavos(fatura.saldoCentavos)}.`,
      );
      return;
    }
    emVoo.current = true;
    setOcupado(true);
    setErro("");
    try {
      await enviarAoFinanceiro("pagar-fatura", {
        chave,
        faturaId: fatura.id,
        contaId: f.contaId,
        valor: emTexto(centavos),
        dataPagamento: f.dataPagamento,
      });
      aoSalvar(
        centavos === fatura.saldoCentavos
          ? `Fatura paga: ${moedaDeCentavos(centavos)}.`
          : `Pagamento de ${moedaDeCentavos(centavos)} registrado. Faltam ${moedaDeCentavos(fatura.saldoCentavos - centavos)}.`,
      );
    } catch (falha) {
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível salvar.",
      );
    } finally {
      emVoo.current = false;
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <fieldset
        disabled={ocupado}
        className="grid min-w-0 gap-4 md:grid-cols-3"
      >
        <label className={rotulo}>
          Conta de onde sai
          <select
            className={campo}
            name="contaId"
            required
            defaultValue={
              dados.contas.some((c) => c.id === dados.cartao.contaId)
                ? dados.cartao.contaId
                : ""
            }
          >
            <option value="">Selecione</option>
            {dados.contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <label className={rotulo}>
          Data do pagamento
          <input
            className={campo}
            name="dataPagamento"
            type="date"
            required
            max={dados.hoje}
            defaultValue={dados.hoje}
          />
        </label>
        <label className={rotulo}>
          Valor pago (R$)
          <input
            className={`${campo} text-right tabular-nums`}
            inputMode="decimal"
            required
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            onBlur={() => {
              const c = lerCentavos(valor);
              if (c !== null) setValor(emTexto(c));
            }}
          />
        </label>
      </fieldset>
      {resta !== null && (
        <p className="text-ink-2 text-sm">
          {resta === 0
            ? "Quita a fatura."
            : `Ficam ${moedaDeCentavos(resta)} a pagar.`}
        </p>
      )}
      {erro && (
        <p role="alert" className="bg-bad-sub text-bad rounded-md p-3 text-sm">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" disabled={ocupado} className="max-md:h-11">
          {ocupado ? "Registrando…" : "Confirmar pagamento"}
        </Botao>
        <Botao
          type="button"
          peso="secundario"
          disabled={ocupado}
          onClick={aoCancelar}
          className="max-md:h-11"
        >
          Cancelar
        </Botao>
      </div>
    </form>
  );
}
