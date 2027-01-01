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
 * Duas ações, em formulários que abrem à vista: lançar uma compra (com a
 * prévia de em qual fatura cai cada parcela) e pagar a fatura.
 */
type Fatura = NonNullable<DadosDoCartao["fatura"]>;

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
        contexto={`Financeiro · ${unidade} · ${cartao.empresa} · fecha no dia ${cartao.diaFechamento}, vence no dia ${cartao.diaVencimento}`}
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
              Lançar compra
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
          Cartão inativo: não aceita novas compras. As faturas continuam aqui
          para pagar.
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
          aria-label="Lançar compra no cartão"
          className="border-line bg-surface scroll-mt-20 rounded-xl border p-4 focus-visible:outline-none md:p-5"
        >
          <h2 className="mb-4 text-lg font-semibold">Compra no cartão</h2>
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
            explicacao="Lance a primeira compra: ela cai na fatura do ciclo e, se for parcelada, cada parcela na fatura do seu mês."
          />
        </Cartao>
      ) : (
        <>
          <nav aria-label="Faturas do cartão">
            <h2 className="text-ink-2 mb-2 text-sm font-semibold">
              Faturas · {plural(dados.faturas.length, "mês", "meses")}
              {cartao.usadoCentavos > 0 &&
                ` · ${moedaDeCentavos(cartao.usadoCentavos)} a pagar no total`}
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
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <Etiqueta tom={ETIQUETA_DA_FATURA[fatura.situacao].tom}>
                    {ETIQUETA_DA_FATURA[fatura.situacao].texto}
                  </Etiqueta>
                  <span className="text-ink-2">
                    {ETIQUETA_DA_FATURA[fatura.situacao].explicacao}
                  </span>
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
            </dl>
            <p className="text-ink-3 mt-3 text-sm">
              A fatura é uma conta a pagar que não entra no resultado: a despesa
              já entrou pela data de cada compra.{" "}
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
              Compras desta fatura ·{" "}
              {plural(
                fatura.compras.filter((c) => !c.cancelada).length,
                "lançamento",
                "lançamentos",
              )}
            </h2>
            <ul className="border-line bg-surface divide-line divide-y rounded-lg border">
              {fatura.compras.map((c) => (
                <li
                  key={c.parcelaId}
                  className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:gap-4 md:px-4"
                >
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-base font-semibold break-words md:text-sm ${c.cancelada ? "text-ink-3 line-through" : ""}`}
                    >
                      {c.descricao}
                    </p>
                    <p className="text-ink-3 text-sm tabular-nums md:text-xs">
                      {formatarDia(c.data, "ano")} · {c.categoria}
                      {c.vezes > 1
                        ? ` · parcela ${c.numero} de ${c.vezes} (compra de ${moedaDeCentavos(c.totalDaCompraCentavos)})`
                        : " · à vista"}
                      {!c.composeDre && " · fora do resultado"}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3 md:justify-end">
                    {c.cancelada && <Etiqueta tom="neutro">Cancelada</Etiqueta>}
                    <span
                      className={`text-base font-semibold tabular-nums md:text-sm ${c.cancelada ? "text-ink-3 line-through" : ""}`}
                    >
                      {moedaDeCentavos(c.centavos)}
                    </span>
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
                          Cancelar compra…
                        </Botao>
                      )}
                  </div>
                  {confirmando === c.compraId && !c.cancelada && (
                    <div
                      role="alertdialog"
                      aria-label="Confirmar cancelamento da compra"
                      className="bg-bad-sub rounded-md p-3 text-sm md:basis-full"
                    >
                      <p className="text-bad font-semibold">
                        Cancelar a compra “{c.descricao}”
                        {c.vezes > 1
                          ? ` (${c.vezes} parcelas, ${moedaDeCentavos(c.totalDaCompraCentavos)})`
                          : ""}
                        ?
                      </p>
                      <p className="text-ink-2 mt-1">
                        Ela sai das faturas que ainda não receberam pagamento e
                        do resultado. Parcelas de faturas já pagas ficam.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Botao
                          peso="destrutivo"
                          disabled={ocupado}
                          className="max-md:h-11"
                          onClick={() => cancelarCompra(c.compraId)}
                        >
                          Sim, cancelar a compra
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
              <p className="text-ink-2 text-sm">
                Nenhum pagamento registrado nesta fatura.
              </p>
            ) : (
              <ul className="border-line bg-surface divide-line divide-y rounded-lg border">
                {fatura.pagamentos.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-3 p-3 text-sm md:px-4"
                  >
                    <span className="tabular-nums">
                      {formatarDia(p.data, "ano")} · saiu de {p.conta}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {moedaDeCentavos(p.centavos)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {fatura.pagamentos.length > 0 && (
              <p className="text-ink-3 mt-2 text-sm">
                Para desfazer um pagamento, estorne a baixa na{" "}
                <Link
                  className="text-accent font-semibold underline-offset-2 hover:underline"
                  href={`/financeiro/lancamentos/${fatura.lancamentoId}`}
                >
                  conta a pagar da fatura
                </Link>
                .
              </p>
            )}
          </section>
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
  const [valor, setValor] = useState("");
  const [vezes, setVezes] = useState(1);
  const [data, setData] = useState(dados.hoje);
  const [primeira, setPrimeira] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const emVoo = useRef(false);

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
      return {
        natural: natural.referencia,
        todas: [vizinha(-1), natural.referencia, vizinha(1)].map((r) =>
          cicloDaReferencia(r, cartao.diaFechamento, cartao.diaVencimento),
        ),
      };
    } catch {
      return null;
    }
  }, [data, cartao.diaFechamento, cartao.diaVencimento]);
  const primeiraValida =
    opcoes?.todas.find((o) => o.referencia === primeira)?.referencia ??
    opcoes?.natural ??
    "";

  const centavos = lerCentavos(valor);
  const previa = useMemo(() => {
    if (!centavos || !opcoes) return null;
    try {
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
  }, [centavos, vezes, data, opcoes, primeiraValida, cartao]);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (emVoo.current) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    if (centavos === null || centavos <= 0) {
      setErro("Informe o valor da compra, como 129,90.");
      return;
    }
    emVoo.current = true;
    setOcupado(true);
    setErro("");
    try {
      await enviarAoFinanceiro("compras-no-cartao", {
        chave,
        cartaoId: cartao.id,
        descricao: f.descricao,
        valor: emTexto(centavos),
        vezes,
        data,
        categoriaId: f.categoriaId,
        composeDre: f.composeDre === "on",
        primeiraReferencia: primeiraValida || null,
      });
      aoSalvar(
        previa && previa.length > 1
          ? `Compra lançada em ${previa.length} parcelas: de ${nomeDaReferencia(previa[0].referencia)} a ${nomeDaReferencia(previa.at(-1)!.referencia)}.`
          : `Compra lançada na fatura de ${nomeDaReferencia(previa?.[0].referencia ?? primeiraValida)}.`,
        previa?.[0].referencia,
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
        <label className={`${rotulo} xl:col-span-2`}>
          O que foi comprado
          <input
            className={campo}
            name="descricao"
            required
            minLength={2}
            maxLength={300}
            placeholder="Ex.: conserto do forno"
          />
        </label>
        <label className={rotulo}>
          {vezes > 1 ? "Valor total (R$)" : "Valor (R$)"}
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
        <label className={rotulo}>
          Parcelas
          <select
            className={campo}
            value={vezes}
            onChange={(e) => setVezes(Number(e.target.value))}
          >
            <option value={1}>À vista (1×)</option>
            {Array.from({ length: 23 }, (_, i) => i + 2).map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
        </label>
        <label className={rotulo}>
          Data da compra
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
          <span className="text-ink-3 text-xs font-normal">
            É a data em que a despesa entra no resultado.
          </span>
        </label>
        <label className={rotulo}>
          Categoria
          <select className={campo} name="categoriaId" required defaultValue="">
            <option value="">Selecione</option>
            {dados.categorias.map((p) => (
              <option key={p.id} value={p.id}>
                {p.codigo ? `${p.codigo} ` : ""}
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label className={`${rotulo} xl:col-span-2`}>
          {vezes > 1 ? "Fatura da 1ª parcela" : "Fatura"}
          <select
            className={campo}
            value={primeiraValida}
            onChange={(e) => setPrimeira(e.target.value)}
          >
            {opcoes?.todas.map((o) => (
              <option key={o.referencia} value={o.referencia}>
                {nomeDaReferencia(o.referencia)} — vence em{" "}
                {formatarDia(o.vencimento, "ano")}
                {o.referencia === opcoes.natural ? " (pelo fechamento)" : ""}
              </option>
            ))}
          </select>
          <span className="text-ink-3 text-xs font-normal">
            Sugerida pelo dia do fechamento. Mude se o banco colocou a compra em
            outra fatura.
          </span>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold md:col-span-2 xl:col-span-4">
          <input
            type="checkbox"
            name="composeDre"
            defaultChecked
            className="size-5"
          />
          Compõe o resultado (desmarque para gasto que não é da operação)
        </label>
      </fieldset>

      {previa && (
        <div className="bg-surface-2 rounded-md p-3 text-sm">
          <p className="font-semibold">
            {previa.length > 1
              ? `${previa.length} parcelas — uma em cada fatura`
              : "Cai em uma fatura"}
          </p>
          <ol className="mt-1 grid gap-x-6 gap-y-0.5 tabular-nums sm:grid-cols-2 xl:grid-cols-3">
            {previa.map((p) => (
              <li key={p.numero} className="flex justify-between gap-3">
                <span>
                  {previa.length > 1 ? `${p.numero}/${previa.length} · ` : ""}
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
          {ocupado ? "Salvando…" : "Lançar compra"}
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
          ? `Fatura paga: ${moedaDeCentavos(centavos)} saíram da conta. Nenhuma despesa nova no resultado.`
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
      <p className="text-ink-2 text-sm">
        Falta pagar {moedaDeCentavos(fatura.saldoCentavos)}.{" "}
        {resta === null
          ? ""
          : resta === 0
            ? "Este pagamento quita a fatura."
            : `Depois deste pagamento ficam ${moedaDeCentavos(resta)}.`}{" "}
        O pagamento é uma saída da conta; a despesa já está no resultado pelas
        compras.
      </p>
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
