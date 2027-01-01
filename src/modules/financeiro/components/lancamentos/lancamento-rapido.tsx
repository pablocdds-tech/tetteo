"use client";

import { useId, useMemo, useRef, useState, type FormEvent } from "react";

import { Botao } from "@/design-system/botao";

import { planejarParcelas } from "../../schemas/parcelas";
import { formatarDia, moedaDeCentavos } from "../formatos";

/**
 * O LANÇAMENTO RÁPIDO.
 *
 * Sete campos resolvem quase todo lançamento: a pagar ou a receber, quem, o
 * quê, quanto, quando vence, em que categoria e de qual empresa. O resto —
 * centro de custo, competência, nota fiscal, desconto, multa, juros,
 * histórico — fica um toque abaixo, em "Mais detalhes", já preenchido com o
 * padrão.
 *
 * Escolher a pessoa sugere a operação e a categoria do cadastro dela; com uma
 * empresa só, ela já vem escolhida.
 *
 * PARCELAS: "em N vezes" divide o valor em centavos (a soma fecha) e vence no
 * mesmo dia dos meses seguintes. A prévia aparece antes de salvar. A
 * competência é uma só — a da compra.
 *
 * O formulário se salva sozinho e mostra o próprio erro ao lado do botão, à
 * vista; o sucesso é devolvido a quem o abriu.
 */

type Opcao = { id: string; nome: string };
export type DadosDoLancamentoRapido = {
  hoje: string;
  empresas: Opcao[];
  pessoas: (Opcao & {
    categoriaId: string | null;
    operacaoPadrao: string;
    ativa?: boolean;
  })[];
  planos: (Opcao & { codigo: string | null; tipo: string })[];
  centros: Opcao[];
  regrasDeRateio: Opcao[];
  diretor: boolean;
};

/** Um lançamento já gravado, para editar. */
export type EdicaoDeLancamento = Record<string, unknown> & { id: string };

/** O que já se sabe ao abrir (por exemplo, vindo de uma nota de entrada). */
export type PreenchimentoInicial = {
  notaEntradaId?: string;
  direcao?: "PAGAR" | "RECEBER";
  pessoaId?: string | null;
  categoriaId?: string | null;
  descricao?: string;
  valorCentavos?: number;
  vencimento?: string;
  competencia?: string;
  numeroNotaFiscal?: string;
  composeDre?: boolean;
  /** Uma frase sobre a origem, mostrada no topo do formulário. */
  origem?: string;
};

const campo =
  "border-line-2 bg-surface text-ink focus-visible:outline-accent h-11 w-full min-w-0 rounded-md border px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 md:h-10 md:text-sm";
const rotulo = "flex min-w-0 flex-col gap-1 text-sm font-semibold";

const PAGAMENTOS = [
  "PIX",
  "BOLETO",
  "DINHEIRO",
  "CREDITO",
  "DEBITO",
  "TED",
  "DEBITO_CONTA",
  "VA",
  "VR",
  "OUTRO",
];
const ROTULO_DO_PAGAMENTO: Record<string, string> = {
  PIX: "Pix",
  BOLETO: "Boleto",
  DINHEIRO: "Dinheiro",
  CREDITO: "Cartão de crédito",
  DEBITO: "Cartão de débito",
  TED: "TED",
  DEBITO_CONTA: "Débito em conta",
  VA: "Vale-alimentação",
  VR: "Vale-refeição",
  OUTRO: "Outro",
};

/** "3.400,00", "3400", "R$ 12,5" → centavos; `null` quando não é um valor. */
export function lerCentavos(texto: string): number | null {
  const limpo = texto.trim().replace(/^R\$\s*/, "");
  const normal = limpo.includes(",")
    ? limpo.replace(/\./g, "").replace(",", ".")
    : limpo;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(normal)) return null;
  return Math.round(Number(normal) * 100);
}
const emTexto = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function LancamentoRapido({
  dados,
  edicao,
  inicial,
  aoSalvar,
  aoCancelar,
}: {
  dados: DadosDoLancamentoRapido;
  edicao?: EdicaoDeLancamento | null;
  inicial?: PreenchimentoInicial;
  aoSalvar: (resultado: { ids: string[]; mensagem: string }) => void;
  aoCancelar: () => void;
}) {
  const id = useId();
  const [chave] = useState(() => crypto.randomUUID());
  const texto = (nome: string, padrao = "") =>
    edicao?.[nome] == null ? padrao : String(edicao[nome]);
  const daNota = !!inicial?.notaEntradaId;

  const [direcao, setDirecao] = useState<string>(
    texto("direcao", inicial?.direcao ?? "PAGAR"),
  );
  const [pessoaId, setPessoaId] = useState(
    texto("pessoaId", inicial?.pessoaId ?? ""),
  );
  const [busca, setBusca] = useState(
    () => dados.pessoas.find((p) => p.id === pessoaId)?.nome ?? "",
  );
  const [categoriaId, setCategoriaId] = useState(
    texto("categoriaId", inicial?.categoriaId ?? ""),
  );
  const [sugerida, setSugerida] = useState(
    !edicao && !!inicial?.categoriaId && !!inicial?.pessoaId,
  );
  const [valor, setValor] = useState(
    edicao
      ? emTexto(Math.round(Number(texto("valor", "0")) * 100))
      : inicial?.valorCentavos
        ? emTexto(inicial.valorCentavos)
        : "",
  );
  const [vencimento, setVencimento] = useState(
    texto("vencimento", inicial?.vencimento ?? dados.hoje).slice(0, 10),
  );
  const [vezes, setVezes] = useState(1);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const emVoo = useRef(false);

  const planos = dados.planos.filter(
    (p) => p.tipo === (direcao === "PAGAR" ? "DESPESA" : "RECEITA"),
  );
  const pessoas = dados.pessoas.filter((p) => p.ativa !== false);
  const centavos = lerCentavos(valor);
  const previa = useMemo(() => {
    if (vezes < 2 || centavos === null) return null;
    try {
      return planejarParcelas(centavos, vezes, vencimento);
    } catch {
      return null;
    }
  }, [vezes, centavos, vencimento]);

  function escolherPessoa(nome: string) {
    setBusca(nome);
    const p = pessoas.find((x) => x.nome === nome);
    setPessoaId(p?.id ?? "");
    if (!p || edicao) return;
    if (!daNota) setDirecao(p.operacaoPadrao);
    const operacao = daNota ? "PAGAR" : p.operacaoPadrao;
    const plano = dados.planos.find(
      (x) =>
        x.id === p.categoriaId &&
        x.tipo === (operacao === "PAGAR" ? "DESPESA" : "RECEITA"),
    );
    if (plano) {
      setCategoriaId(plano.id);
      setSugerida(true);
    }
  }

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (emVoo.current) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    const marcado = (nome: string) =>
      (e.currentTarget.elements.namedItem(nome) as HTMLInputElement | null)
        ?.checked ?? false;
    if (busca.trim() && !pessoaId) {
      setErro(
        "Escolha a pessoa na lista, ou deixe o campo em branco. Pessoa nova se cadastra em Cadastros › Pessoas.",
      );
      return;
    }
    const comum = {
      empresaId: f.empresaId,
      pessoaId: pessoaId || null,
      categoriaId,
      centroCustoId: f.centroCustoId || null,
      regraRateioId: f.regraRateioId || null,
      direcao,
      descricao: f.descricao,
      valor: f.valor,
      vencimento: f.vencimento,
      competencia: f.competencia,
      tipoPagamento: f.tipoPagamento,
      historico: f.historico,
      numeroPedido: f.numeroPedido ?? "",
      numeroNotaFiscal: f.numeroNotaFiscal ?? "",
      observacao: f.observacao ?? "",
      composeDre: marcado("composeDre"),
      restritoMaster: dados.diretor ? marcado("restritoMaster") : false,
    };
    const parcelado = !edicao && (vezes > 1 || daNota);
    const corpo = parcelado
      ? {
          ...comum,
          vezes,
          chave,
          notaEntradaId: inicial?.notaEntradaId ?? null,
        }
      : {
          ...comum,
          desconto: f.desconto || "0",
          multa: f.multa || "0",
          juros: f.juros || "0",
          id: edicao?.id ?? null,
          versao: edicao?.versao ?? 0,
          ...(edicao ? {} : { chave }),
        };
    emVoo.current = true;
    setOcupado(true);
    setErro("");
    try {
      const r = await fetch(
        `/api/financeiro/${parcelado ? "parcelas" : "lancamentos"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(corpo),
        },
      );
      const json = await r.json();
      if (!r.ok) throw new Error(json.erro ?? "Não foi possível salvar.");
      const ids: string[] = json.ids ?? [json.id];
      aoSalvar({
        ids,
        mensagem: edicao
          ? "Lançamento atualizado."
          : previa
            ? `${previa.length} parcelas criadas: ${previa
                .map((p) => moedaDeCentavos(p.centavos))
                .join(
                  " + ",
                )}. A primeira vence em ${formatarDia(previa[0].vencimento, "ano")}.`
            : daNota
              ? "Conta a pagar criada para a nota."
              : "Lançamento salvo.",
      });
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível salvar. Confira a conexão e tente de novo.",
      );
    } finally {
      emVoo.current = false;
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" noValidate={false}>
      {inicial?.origem && (
        <p className="bg-info-sub text-info rounded-md px-3 py-2 text-sm">
          {inicial.origem}
        </p>
      )}
      <fieldset
        disabled={ocupado}
        className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-4"
      >
        {!daNota && (
          <div
            role="radiogroup"
            aria-label="Operação"
            className="border-line-2 grid grid-cols-2 overflow-hidden rounded-md border md:col-span-2 xl:col-span-4 xl:max-w-sm"
          >
            {[
              ["PAGAR", "A pagar"],
              ["RECEBER", "A receber"],
            ].map(([v, nome]) => (
              <label
                key={v}
                className={`has-focus-visible:outline-accent flex h-11 cursor-pointer items-center justify-center text-base font-semibold has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 md:h-10 md:text-sm ${
                  direcao === v
                    ? "bg-accent-sub text-accent"
                    : "bg-surface text-ink-2 hover:bg-surface-2"
                }`}
              >
                <input
                  type="radio"
                  name="direcao"
                  value={v}
                  checked={direcao === v}
                  disabled={!!edicao}
                  onChange={() => {
                    setDirecao(v);
                    setCategoriaId("");
                    setSugerida(false);
                  }}
                  className="sr-only"
                />
                {nome}
              </label>
            ))}
          </div>
        )}

        <label className={`${rotulo} xl:col-span-2`}>
          Pessoa (fornecedor ou cliente)
          <input
            className={campo}
            list={`${id}-pessoas`}
            value={busca}
            autoComplete="off"
            placeholder="Digite para buscar"
            onChange={(e) => escolherPessoa(e.target.value)}
          />
          <datalist id={`${id}-pessoas`}>
            {pessoas.map((p) => (
              <option key={p.id} value={p.nome} />
            ))}
          </datalist>
        </label>

        <label className={`${rotulo} xl:col-span-2`}>
          Descrição
          <input
            className={campo}
            name="descricao"
            required
            minLength={2}
            maxLength={300}
            defaultValue={texto("descricao", inicial?.descricao ?? "")}
            placeholder={
              direcao === "PAGAR" ? "Ex.: compra de queijo" : "Ex.: evento"
            }
          />
        </label>

        <label className={rotulo}>
          {vezes > 1 ? "Valor total (R$)" : "Valor (R$)"}
          <input
            className={`${campo} text-right tabular-nums`}
            name="valor"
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
          {vezes > 1 ? "Vencimento da 1ª parcela" : "Vencimento"}
          <input
            className={campo}
            name="vencimento"
            type="date"
            required
            value={vencimento}
            onChange={(e) => setVencimento(e.target.value)}
          />
        </label>

        <label className={rotulo}>
          Categoria
          <select
            className={campo}
            required
            value={categoriaId}
            onChange={(e) => {
              setCategoriaId(e.target.value);
              setSugerida(false);
            }}
          >
            <option value="">Selecione</option>
            {planos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.codigo ? `${p.codigo} ` : ""}
                {p.nome}
              </option>
            ))}
          </select>
          {sugerida && categoriaId && (
            <span className="text-ink-3 text-xs font-normal">
              Sugerida pelo cadastro da pessoa.
            </span>
          )}
        </label>

        <label className={rotulo}>
          Empresa (CNPJ)
          <select
            className={campo}
            name="empresaId"
            required
            defaultValue={texto(
              "empresaId",
              dados.empresas.length === 1 ? dados.empresas[0].id : "",
            )}
          >
            <option value="">Selecione</option>
            {dados.empresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
          {dados.empresas.length === 0 && (
            <span className="text-bad text-xs font-normal">
              Nenhuma empresa cadastrada. Cadastre em Cadastros › Empresas e
              contas.
            </span>
          )}
        </label>

        {!edicao && (
          <div className="md:col-span-2 xl:col-span-4">
            <label className={`${rotulo} max-w-[220px]`}>
              Parcelar em
              <span className="flex items-center gap-2">
                <input
                  className={`${campo} w-24 text-right tabular-nums`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={60}
                  value={vezes}
                  onChange={(e) =>
                    setVezes(
                      Math.max(
                        1,
                        Math.min(60, Math.trunc(+e.target.value) || 1),
                      ),
                    )
                  }
                />
                <span className="text-ink-2 font-normal">
                  {vezes === 1 ? "vez (à vista)" : "vezes, mensais"}
                </span>
              </span>
            </label>
            {vezes > 1 && (
              <div
                className="border-line mt-3 rounded-md border"
                aria-live="polite"
              >
                <p className="text-ink-2 border-line border-b px-3 py-2 text-sm font-semibold">
                  Prévia das parcelas
                </p>
                {previa ? (
                  <>
                    <ol className="divide-line max-h-56 divide-y overflow-y-auto">
                      {previa.map((p) => (
                        <li
                          key={p.numero}
                          className="flex items-baseline justify-between gap-3 px-3 py-1.5 text-sm tabular-nums"
                        >
                          <span>
                            <span className="text-ink-3">
                              {p.numero}/{previa.length}
                            </span>{" "}
                            · vence {formatarDia(p.vencimento, "ano")}
                          </span>
                          <span className="font-semibold">
                            {moedaDeCentavos(p.centavos)}
                          </span>
                        </li>
                      ))}
                    </ol>
                    <p className="text-ink-3 border-line border-t px-3 py-2 text-xs">
                      Soma: {moedaDeCentavos(centavos ?? 0)}. A despesa é uma
                      só: todas as parcelas ficam na competência da compra; o
                      caixa sai em {previa.length} datas.
                    </p>
                  </>
                ) : (
                  <p className="text-ink-3 px-3 py-2 text-sm">
                    Informe o valor e o primeiro vencimento para ver as
                    parcelas.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <details
          className="border-line rounded-md border md:col-span-2 xl:col-span-4"
          open={!!edicao}
        >
          <summary className="focus-visible:outline-accent flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2">
            Mais detalhes
            <span className="text-ink-3 ml-2 font-normal">
              centro de custo, competência, nota fiscal, desconto e juros
            </span>
          </summary>
          <div className="border-line grid gap-4 border-t p-3 md:grid-cols-2 xl:grid-cols-4">
            <label className={rotulo}>
              Competência
              <input
                className={campo}
                name="competencia"
                type="date"
                required
                defaultValue={texto(
                  "competencia",
                  inicial?.competencia ?? dados.hoje,
                ).slice(0, 10)}
              />
              <span className="text-ink-3 text-xs font-normal">
                O mês a que a despesa ou receita pertence.
              </span>
            </label>
            <label className={rotulo}>
              Forma de pagamento
              <select
                className={campo}
                name="tipoPagamento"
                defaultValue={texto("tipoPagamento", "PIX")}
              >
                {PAGAMENTOS.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_DO_PAGAMENTO[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className={rotulo}>
              Centro de custo
              <select
                className={campo}
                name="centroCustoId"
                defaultValue={texto("centroCustoId")}
              >
                <option value="">Nenhum</option>
                {dados.centros.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className={rotulo}>
              Regra de rateio
              <select
                className={campo}
                name="regraRateioId"
                defaultValue={texto("regraRateioId")}
              >
                <option value="">Nenhuma</option>
                {dados.regrasDeRateio.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
              <span className="text-ink-3 text-xs font-normal">
                Em vez do centro único, não junto.
              </span>
            </label>
            <label className={rotulo}>
              Nota fiscal
              <input
                className={campo}
                name="numeroNotaFiscal"
                maxLength={100}
                defaultValue={texto(
                  "numeroNotaFiscal",
                  inicial?.numeroNotaFiscal ?? "",
                )}
              />
            </label>
            <label className={rotulo}>
              Número do pedido
              <input
                className={campo}
                name="numeroPedido"
                maxLength={100}
                defaultValue={texto("numeroPedido")}
              />
            </label>
            <label className={rotulo}>
              Histórico
              <select
                className={campo}
                name="historico"
                key={direcao}
                defaultValue={texto(
                  "historico",
                  direcao === "PAGAR" ? "Pagamento" : "Recebimento",
                )}
              >
                {[
                  "Pagamento",
                  "Recebimento",
                  "Sangria",
                  "Transferência",
                  "Suprimento",
                ].map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </label>
            {vezes === 1 && !daNota ? (
              ["desconto", "multa", "juros"].map((nome) => (
                <label key={nome} className={rotulo}>
                  {nome[0].toUpperCase() + nome.slice(1)} (R$)
                  <input
                    className={`${campo} text-right tabular-nums`}
                    name={nome}
                    inputMode="decimal"
                    defaultValue={emTexto(
                      Math.round(Number(texto(nome, "0")) * 100),
                    )}
                  />
                </label>
              ))
            ) : (
              <p className="text-ink-3 self-end text-xs md:col-span-2 xl:col-span-1">
                Desconto, multa e juros entram na baixa de cada parcela, não
                aqui.
              </p>
            )}
            <label className={`${rotulo} md:col-span-2 xl:col-span-4`}>
              Observação
              <input
                className={campo}
                name="observacao"
                maxLength={2000}
                defaultValue={texto("observacao")}
              />
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm md:col-span-2">
              <input
                type="checkbox"
                name="composeDre"
                className="size-4"
                defaultChecked={
                  edicao
                    ? Boolean(edicao.composeDre)
                    : (inicial?.composeDre ?? true)
                }
              />
              <span>
                Compõe o resultado
                {daNota && (
                  <span className="text-ink-3 block text-xs">
                    Desmarcado para nota de entrada: o custo da mercadoria entra
                    no resultado pelo CMV, quando ela é consumida.
                  </span>
                )}
              </span>
            </label>
            {dados.diretor && (
              <label className="flex min-h-11 items-center gap-2 text-sm md:col-span-2">
                <input
                  type="checkbox"
                  name="restritoMaster"
                  className="size-4"
                  defaultChecked={Boolean(edicao?.restritoMaster)}
                />
                Restrito ao diretor
              </label>
            )}
          </div>
        </details>
      </fieldset>

      {erro && (
        <p
          role="alert"
          className="bg-bad-sub text-bad rounded-md px-3 py-2 text-sm font-semibold"
        >
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2 max-md:flex-col-reverse">
        <Botao
          type="button"
          peso="secundario"
          className="max-md:h-11"
          onClick={aoCancelar}
          disabled={ocupado}
        >
          Cancelar
        </Botao>
        <Botao type="submit" carregando={ocupado} className="max-md:h-11">
          {ocupado
            ? "Salvando…"
            : edicao
              ? "Salvar alterações"
              : previa
                ? `Criar ${previa.length} parcelas`
                : daNota
                  ? "Gerar conta a pagar"
                  : "Salvar lançamento"}
        </Botao>
      </div>
    </form>
  );
}
