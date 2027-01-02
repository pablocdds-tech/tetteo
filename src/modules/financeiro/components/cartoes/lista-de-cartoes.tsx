"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";

import { nomeDaReferencia } from "../../schemas/cartoes";
import type { DadosDosCartoes } from "../../services/cartoes";
import { enviarAoFinanceiro } from "../enviar";
import { formatarDia, moedaDeCentavos } from "../formatos";
import { ETIQUETA_DA_FATURA } from "./situacao";

/**
 * CARTÕES DE CRÉDITO — o índice.
 *
 * Cada cartão diz o que importa antes de abrir: quanto vence, quando, e
 * quanto do limite está tomado. Embaixo, o calendário até a última parcela:
 * quanto sai em cada mês e quanto deixa de vencer.
 */
type Cartao_ = DadosDosCartoes["cartoes"][number];

const campo =
  "border-line-2 bg-surface text-ink focus-visible:outline-accent h-11 w-full min-w-0 rounded-md border px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 md:h-10 md:text-sm";
const rotulo = "flex min-w-0 flex-col gap-1 text-sm font-semibold";

const emTexto = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function ListaDeCartoes({
  dados,
  unidade,
}: {
  dados: DadosDosCartoes;
  unidade: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState<Cartao_ | "novo" | null>(null);
  const [aviso, setAviso] = useState("");
  const formRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (form) {
      formRef.current?.scrollIntoView({ block: "start" });
      formRef.current?.focus({ preventScroll: true });
    }
  }, [form]);
  const podeCadastrar =
    dados.permissoes.lancar &&
    dados.empresas.length > 0 &&
    dados.contas.length > 0;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <CabecalhoDePagina
        titulo="Cartões de crédito"
        contexto={unidade}
        acao={
          podeCadastrar ? (
            <Botao
              className="max-md:h-11"
              onClick={() => {
                setAviso("");
                setForm("novo");
              }}
            >
              Novo cartão
            </Botao>
          ) : undefined
        }
      />
      <p>
        <Link
          href="/financeiro/cadastros"
          className="text-accent inline-flex min-h-11 items-center text-sm font-semibold underline-offset-2 hover:underline md:min-h-0"
        >
          ← Cadastros
        </Link>
      </p>

      {aviso && (
        <p
          role="status"
          className="bg-ok-sub text-ok rounded-lg p-3 text-sm font-semibold"
        >
          {aviso}
        </p>
      )}

      {dados.permissoes.lancar && !podeCadastrar && (
        <p className="bg-warn-sub text-warn rounded-lg p-3 text-sm">
          Falta uma empresa com conta ativa.{" "}
          <Link
            className="font-semibold underline underline-offset-2"
            href="/financeiro/contas"
          >
            Abrir empresas e contas
          </Link>
        </p>
      )}

      {form && (
        <section
          ref={formRef}
          tabIndex={-1}
          aria-label={form === "novo" ? "Novo cartão" : "Editar cartão"}
          className="border-line bg-surface scroll-mt-20 rounded-xl border p-4 focus-visible:outline-none md:p-5"
        >
          <h2 className="mb-4 text-lg font-semibold">
            {form === "novo" ? "Novo cartão" : `Editar · ${form.nome}`}
          </h2>
          <FormularioDoCartao
            key={form === "novo" ? "novo" : form.id}
            dados={dados}
            cartao={form === "novo" ? null : form}
            aoCancelar={() => setForm(null)}
            aoSalvar={(mensagem) => {
              setForm(null);
              setAviso(mensagem);
              router.refresh();
            }}
          />
        </section>
      )}

      {dados.cartoes.length === 0 ? (
        <Cartao>
          <Vazio
            titulo="Nenhum cartão cadastrado"
            explicacao="Cadastre o primeiro cartão."
          />
        </Cartao>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {dados.cartoes.map((c) => (
            <li key={c.id}>
              <Cartao como="article" className="flex h-full flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold break-words">
                      {c.nome}
                    </h2>
                    <p className="text-ink-3 text-sm">
                      {c.titularTipo === "PF" ? `PF · ${c.titularNome}` : "PJ"}
                      {" · "}
                      {c.empresa}
                      {c.final ? ` · final ${c.final}` : ""}
                    </p>
                  </div>
                  {!c.ativo ? (
                    <Etiqueta tom="neutro">Inativo</Etiqueta>
                  ) : (
                    c.aIdentificar > 0 && (
                      <Etiqueta tom="aviso">
                        {c.aIdentificar} a identificar
                      </Etiqueta>
                    )
                  )}
                </div>
                <p className="text-ink-2 text-sm">
                  Fecha dia {c.diaFechamento} · vence dia {c.diaVencimento}
                </p>
                <div className="border-line border-t pt-3">
                  {c.proxima ? (
                    <>
                      <p className="text-ink-3 text-xs font-semibold">
                        Próxima fatura ·{" "}
                        {nomeDaReferencia(c.proxima.referencia)}
                      </p>
                      <p className="mt-0.5 text-2xl font-semibold tabular-nums">
                        {moedaDeCentavos(c.proxima.saldoCentavos)}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                        <Etiqueta
                          tom={ETIQUETA_DA_FATURA[c.proxima.situacao].tom}
                        >
                          {ETIQUETA_DA_FATURA[c.proxima.situacao].texto}
                        </Etiqueta>
                        <span className="text-ink-2 tabular-nums">
                          vence {formatarDia(c.proxima.vencimento, "ano")}
                        </span>
                      </p>
                    </>
                  ) : (
                    <p className="text-ink-2 text-sm">
                      Nenhuma fatura a pagar.
                    </p>
                  )}
                </div>
                <p className="text-ink-2 text-sm tabular-nums">
                  {c.faturasEmAberto > 1
                    ? `${moedaDeCentavos(c.usadoCentavos)} em ${c.faturasEmAberto} faturas`
                    : c.usadoCentavos > 0
                      ? `${moedaDeCentavos(c.usadoCentavos)} em aberto`
                      : "Nada em aberto"}
                  {c.limiteCentavos
                    ? ` · ${
                        c.usadoCentavos > c.limiteCentavos
                          ? `acima do limite em ${moedaDeCentavos(c.usadoCentavos - c.limiteCentavos)}`
                          : `livre ${moedaDeCentavos(c.limiteCentavos - c.usadoCentavos)}`
                      }`
                    : ""}
                </p>
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Link
                    href={`/financeiro/cartoes/${c.id}`}
                    className={`${estiloDeBotao("secundario")} max-md:h-11 max-md:flex-1`}
                  >
                    Ver faturas
                  </Link>
                  {dados.permissoes.lancar && (
                    <Botao
                      peso="fantasma"
                      className="max-md:h-11"
                      onClick={() => {
                        setAviso("");
                        setForm(c);
                      }}
                    >
                      Editar
                    </Botao>
                  )}
                </div>
              </Cartao>
            </li>
          ))}
        </ul>
      )}

      {dados.calendario.length > 0 && (
        <section aria-labelledby="calendario" className="max-w-2xl min-w-0">
          <h2 id="calendario" className="mb-2 text-base font-semibold">
            Próximos meses
          </h2>
          <div className="border-line bg-surface overflow-hidden rounded-lg border">
            <table className="w-full text-sm tabular-nums">
              <thead className="text-ink-3 text-left text-xs">
                <tr className="border-line border-b">
                  <th className="px-3 py-2 font-semibold md:px-4">Mês</th>
                  <th className="px-3 py-2 text-right font-semibold md:px-4">
                    A pagar
                  </th>
                  <th className="px-3 py-2 text-right font-semibold md:px-4">
                    Deixa de vencer
                  </th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {dados.calendario.map((m) => (
                  <tr key={m.referencia}>
                    <td className="px-3 py-2.5 font-semibold md:px-4">
                      {nomeDaReferencia(m.referencia)}
                    </td>
                    <td className="px-3 py-2.5 text-right md:px-4">
                      {m.centavos > 0 ? moedaDeCentavos(m.centavos) : "—"}
                    </td>
                    <td className="text-ok px-3 py-2.5 text-right md:px-4">
                      {m.liberaCentavos > 0
                        ? moedaDeCentavos(m.liberaCentavos)
                        : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function FormularioDoCartao({
  dados,
  cartao,
  aoSalvar,
  aoCancelar,
}: {
  dados: DadosDosCartoes;
  cartao: Cartao_ | null;
  aoSalvar: (mensagem: string) => void;
  aoCancelar: () => void;
}) {
  const [chave] = useState(() => crypto.randomUUID());
  const [empresaId, setEmpresaId] = useState(
    cartao?.empresaId ??
      (dados.empresas.length === 1 ? dados.empresas[0].id : ""),
  );
  const contas = dados.contas.filter((c) => c.empresaId === empresaId);
  const [contaId, setContaId] = useState(cartao?.contaId ?? "");
  const [titularTipo, setTitularTipo] = useState(cartao?.titularTipo ?? "PJ");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const emVoo = useRef(false);
  // Com uma conta só na empresa, ela já vem escolhida.
  const contaEscolhida =
    contas.find((c) => c.id === contaId)?.id ??
    (contas.length === 1 ? contas[0].id : "");

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (emVoo.current) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    emVoo.current = true;
    setOcupado(true);
    setErro("");
    try {
      await enviarAoFinanceiro("cartoes", {
        ...(cartao ? { id: cartao.id, versao: cartao.versao } : { chave }),
        nome: f.nome,
        empresaId,
        contaId: contaEscolhida,
        titularTipo,
        titularNome: f.titularNome ?? "",
        emissor: f.emissor ?? "",
        final: f.final ?? "",
        diaFechamento: f.diaFechamento,
        diaVencimento: f.diaVencimento,
        limite: f.limite ?? "",
        ativo: cartao ? f.ativo === "on" : true,
      });
      aoSalvar(cartao ? "Cartão atualizado." : `Cartão ${f.nome} cadastrado.`);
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
        className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        <label className={rotulo}>
          Nome do cartão
          <input
            className={campo}
            name="nome"
            required
            minLength={2}
            maxLength={60}
            defaultValue={cartao?.nome ?? ""}
            placeholder="Ex.: Nubank da loja"
          />
        </label>
        <label className={rotulo}>
          Titular
          <select
            className={campo}
            value={titularTipo}
            onChange={(e) => setTitularTipo(e.target.value as "PJ" | "PF")}
          >
            <option value="PJ">Empresa (PJ)</option>
            <option value="PF">Pessoa física (PF)</option>
          </select>
        </label>
        {titularTipo === "PF" && (
          <label className={rotulo}>
            Nome do titular
            <input
              className={campo}
              name="titularNome"
              required
              maxLength={120}
              defaultValue={cartao?.titularNome ?? ""}
            />
          </label>
        )}
        <label className={rotulo}>
          Banco — opcional
          <input
            className={campo}
            name="emissor"
            maxLength={60}
            defaultValue={cartao?.emissor ?? ""}
          />
        </label>
        <label className={rotulo}>
          Final — opcional
          <input
            className={`${campo} tabular-nums`}
            name="final"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            title="Os 4 últimos números"
            defaultValue={cartao?.final ?? ""}
            placeholder="1234"
          />
        </label>
        <label className={rotulo}>
          Empresa (CNPJ)
          <select
            className={campo}
            required
            value={empresaId}
            disabled={!!cartao}
            onChange={(e) => {
              setEmpresaId(e.target.value);
              setContaId("");
            }}
          >
            <option value="">Selecione</option>
            {dados.empresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
        </label>
        <label className={rotulo}>
          Conta que paga a fatura
          <select
            className={campo}
            required
            value={contaEscolhida}
            onChange={(e) => setContaId(e.target.value)}
          >
            <option value="">
              {empresaId ? "Selecione" : "Escolha a empresa primeiro"}
            </option>
            {contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <label className={rotulo}>
          Dia do fechamento
          <input
            className={`${campo} tabular-nums`}
            name="diaFechamento"
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            required
            defaultValue={cartao?.diaFechamento ?? ""}
            placeholder="1 a 31"
          />
        </label>
        <label className={rotulo}>
          Dia do vencimento
          <input
            className={`${campo} tabular-nums`}
            name="diaVencimento"
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            required
            defaultValue={cartao?.diaVencimento ?? ""}
            placeholder="1 a 31"
          />
        </label>
        <label className={rotulo}>
          Limite (R$) — opcional
          <input
            className={`${campo} text-right tabular-nums`}
            name="limite"
            inputMode="decimal"
            defaultValue={
              cartao?.limiteCentavos ? emTexto(cartao.limiteCentavos) : ""
            }
            placeholder="0,00"
          />
        </label>
        {cartao && (
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold md:col-span-2 xl:col-span-3">
            <input
              type="checkbox"
              name="ativo"
              defaultChecked={cartao.ativo}
              className="size-5"
            />
            Cartão ativo
          </label>
        )}
      </fieldset>
      {cartao && (
        <p className="text-ink-3 text-sm">
          Novos dias valem só para as próximas faturas.
        </p>
      )}
      {erro && (
        <p role="alert" className="bg-bad-sub text-bad rounded-md p-3 text-sm">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" disabled={ocupado} className="max-md:h-11">
          {ocupado
            ? "Salvando…"
            : cartao
              ? "Salvar cartão"
              : "Cadastrar cartão"}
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
