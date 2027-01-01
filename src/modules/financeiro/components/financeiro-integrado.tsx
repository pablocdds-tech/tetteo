"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { Etiqueta } from "@/design-system/etiqueta";

import { situacaoDoVencimento } from "../schemas/visao-geral";
import type { GrupoDeParcelas } from "../services/parcelas";
import { formatarDia, moedaDeCentavos } from "./formatos";
import { LancamentoRapido } from "./lancamentos/lancamento-rapido";
import {
  ListaDeLancamentos,
  situacaoDoLancamento,
} from "./lancamentos/lista-de-lancamentos";
import type { Prisma } from "@prisma/client";
import type {
  consultarFinanceiro,
  detalheFinanceiro,
} from "../services/integrado";

type Serial<T> = T extends Date
  ? string
  : T extends bigint | Prisma.Decimal
    ? string
    : T extends (infer U)[]
      ? Serial<U>[]
      : T extends object
        ? { [K in keyof T]: Serial<T[K]> }
        : T;
export type DadosFinanceiroIntegrado = Serial<
  Awaited<ReturnType<typeof consultarFinanceiro>>
>;
type Lancamento = Serial<Awaited<ReturnType<typeof detalheFinanceiro>>>;
type Grupo = Serial<GrupoDeParcelas>;
/** As seções que moram atrás de "Cadastros" e ganham o caminho de volta. */
const CADASTROS = [
  "pessoas",
  "planos",
  "centros",
  "contas",
  "transferencias",
  "recebimentos-pdv",
  "integracoes",
];
const chip =
  "focus-visible:outline-accent flex min-h-11 flex-none flex-col items-start justify-center rounded-md border px-3 py-1 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60";
const chipAtivo = "bg-accent-sub text-accent border-accent/40";
const chipInativo = "bg-surface text-ink-2 border-line-2 hover:bg-surface-2";
type Campo = {
  nome: string;
  rotulo: string;
  tipo?: string;
  opcoes?: { id: string; nome: string }[];
  valor?: string | number | boolean | null;
  opcional?: boolean;
};
// No celular: campo com 16 px (o iPhone não dá zoom) e alvo de 44 px.
const input =
  "border-line-2 bg-surface text-ink focus:outline-accent h-11 w-full min-w-0 rounded-md border px-3 text-base focus:outline-2 focus:outline-offset-2 md:h-10 md:text-sm";
const botao =
  "border-line-2 bg-surface hover:bg-surface-2 focus-visible:outline-accent inline-flex min-h-11 items-center justify-center rounded-md border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 md:min-h-9";
const primario =
  "bg-accent text-accent-ink focus-visible:outline-accent inline-flex min-h-11 items-center justify-center rounded-md px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 disabled:opacity-50 md:min-h-9";
const moeda = (v: string | number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(v),
  );
const dia = (v: string | null | undefined) =>
  v
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(new Date(v))
    : "—";
const hoje = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const pagamentos = [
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
].map((id) => ({ id, nome: id.replaceAll("_", " ") }));
const operacoes = [
  { id: "PAGAR", nome: "Despesa" },
  { id: "RECEBER", nome: "Receita" },
];
function dinheiroTexto(v: string) {
  const n = Number(
    v
      .replace(/^R\$\s*/, "")
      .replace(/\./g, "")
      .replace(",", "."),
  );
  return Number.isFinite(n)
    ? n.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : v;
}
function CampoFormulario({ campo }: { campo: Campo }) {
  if (campo.tipo === "checkbox")
    return (
      <label className="flex items-center gap-2 text-sm">
        <input
          name={campo.nome}
          type="checkbox"
          defaultChecked={Boolean(campo.valor)}
        />
        {campo.rotulo}
      </label>
    );
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
      {campo.rotulo}
      {campo.opcoes ? (
        <select
          className={input}
          name={campo.nome}
          required={!campo.opcional}
          defaultValue={String(campo.valor ?? "")}
        >
          <option value="">Selecione</option>
          {campo.opcoes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </select>
      ) : (
        <input
          className={input}
          name={campo.nome}
          type={campo.tipo === "money" ? "text" : (campo.tipo ?? "text")}
          inputMode={campo.tipo === "money" ? "decimal" : undefined}
          required={!campo.opcional}
          maxLength={campo.tipo === "date" ? undefined : 2000}
          defaultValue={
            campo.tipo === "money"
              ? Number(campo.valor ?? 0).toLocaleString("pt-BR", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })
              : String(campo.valor ?? "")
          }
          onBlur={
            campo.tipo === "money"
              ? (e) => {
                  e.target.value = dinheiroTexto(e.target.value);
                }
              : undefined
          }
        />
      )}
    </label>
  );
}
function Formulario({
  campos,
  enviar,
  children,
  rotulo = "Salvar",
}: {
  campos: Campo[];
  enviar: (d: Record<string, unknown>) => Promise<boolean>;
  children?: ReactNode;
  rotulo?: string;
}) {
  const [ocupado, setOcupado] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const dados: Record<string, unknown> = Object.fromEntries(
      new FormData(form),
    );
    for (const c of campos)
      if (c.tipo === "checkbox")
        dados[c.nome] = (
          form.elements.namedItem(c.nome) as HTMLInputElement
        ).checked;
    setOcupado(true);
    try {
      await enviar(dados);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <form className="grid gap-4" onSubmit={submit}>
      <fieldset disabled={ocupado} className="grid gap-4 md:grid-cols-2">
        {campos.map((c) => (
          <CampoFormulario key={c.nome} campo={c} />
        ))}
        {children}
      </fieldset>
      <button className={primario} disabled={ocupado}>
        {ocupado ? "Salvando..." : rotulo}
      </button>
    </form>
  );
}
function Vazio({ children }: { children: ReactNode }) {
  return (
    <p className="text-ink-3 rounded-lg p-8 text-center text-sm">{children}</p>
  );
}
function Tabela({
  colunas,
  children,
}: {
  colunas: string[];
  children: ReactNode;
}) {
  return (
    <div className="border-line bg-surface max-w-full min-w-0 overflow-x-auto rounded-xl border">
      <table className="w-full min-w-[650px] text-left text-sm">
        <thead className="bg-surface-2 text-ink-3">
          <tr>
            {colunas.map((c) => (
              <th className="px-4 py-3 font-semibold" key={c}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-line divide-y [&_td]:px-4 [&_td]:py-3">
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function FinanceiroIntegrado({
  inicial,
  secao = "lancamentos",
  detalheInicial,
  novo = false,
  children,
}: {
  inicial: DadosFinanceiroIntegrado;
  secao?: string;
  detalheInicial?: Lancamento;
  novo?: boolean;
  children?: ReactNode;
}) {
  const [dados, setDados] = useState(inicial);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [form, setForm] = useState(novo ? "lancamento" : "");
  const [selecionado, setSelecionado] = useState<Lancamento | null>(
    detalheInicial ?? null,
  );
  const [edicao, setEdicao] = useState<Record<string, unknown> | null>(null);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [chaveBaixa, setChaveBaixa] = useState(() => crypto.randomUUID());
  const [grupo, setGrupo] = useState<Grupo | null>(null);
  const [confirmandoGrupo, setConfirmandoGrupo] = useState(false);
  const detalheRef = useRef<HTMLElement>(null);
  const avisoRef = useRef<HTMLDivElement>(null);
  const { permissoes: p } = dados;
  // O detalhe abre À VISTA: no topo no celular, ao lado no computador. Depois
  // de desenhado, a tela rola até ele e o foco vai junto.
  const idSelecionado = selecionado?.id;
  useEffect(() => {
    if (!idSelecionado) return;
    detalheRef.current?.scrollIntoView({ block: "nearest" });
    detalheRef.current?.focus({ preventScroll: true });
  }, [idSelecionado]);
  // Aberto direto pelo endereço (link de outra tela), o lançamento chega sem
  // o grupo: busca as parcelas irmãs para o parcelamento aparecer também.
  const grupoDoSelecionado = selecionado?.grupoParcelas ?? null;
  const grupoCarregado = grupo?.grupo ?? null;
  useEffect(() => {
    if (!idSelecionado || !grupoDoSelecionado) return;
    if (grupoCarregado === grupoDoSelecionado) return;
    let vivo = true;
    fetch(`/api/financeiro/grupo/${idSelecionado}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((g) => {
        if (vivo && g) setGrupo(g);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [idSelecionado, grupoDoSelecionado, grupoCarregado]);
  // O aviso de sucesso ou de erro nunca fica fora da tela.
  useEffect(() => {
    if (erro || mensagem)
      avisoRef.current?.scrollIntoView({ block: "nearest" });
  }, [erro, mensagem]);
  /** O filtro mora no endereço: dá para voltar, recarregar e compartilhar. */
  function gravarNoEndereco(filtro: Record<string, unknown>) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(filtro)) {
      if (v === undefined || v === "" || v === null) continue;
      if (k === "pagina" && Number(v) === 1) continue;
      if (k === "baseData" && v === "vencimento") continue;
      qs.set(k, String(v));
    }
    const texto = qs.toString();
    window.history.replaceState(
      null,
      "",
      `/financeiro/lancamentos${texto ? `?${texto}` : ""}`,
    );
  }
  async function filtrar(mudanca: Record<string, unknown>) {
    const filtro = { ...dados.filtro, ...mudanca, pagina: 1 };
    setSelecionado(null);
    setErro("");
    setOcupado(true);
    try {
      await carregar(filtro);
      gravarNoEndereco(filtro);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível filtrar.");
    } finally {
      setOcupado(false);
    }
  }
  function fecharForm() {
    setForm("");
    setEdicao(null);
    if (novo) window.history.replaceState(null, "", "/financeiro/lancamentos");
  }
  const filtrosEspeciais = [
    dados.filtro.pendencia === "sem-categoria" && "sem categoria",
    dados.filtro.pendencia === "sem-empresa" && "sem empresa (CNPJ)",
    dados.filtro.pendencia === "sem-grupo-dre" &&
      "sem classificação no resultado",
    dados.filtro.pendencia === "sem-competencia" && "sem competência",
    dados.filtro.categoriaId &&
      `categoria ${dados.planos.find((x) => x.id === dados.filtro.categoriaId)?.nome ?? ""}`,
    dados.filtro.grupoDre &&
      `grupo do resultado ${dados.filtro.grupoDre.toLowerCase()}`,
    dados.filtro.dre && "o que compõe o resultado",
    dados.filtro.baseData === "competencia" &&
      (dados.filtro.de || dados.filtro.ate) &&
      `competência de ${formatarDia(dados.filtro.de, "ano")} a ${formatarDia(dados.filtro.ate, "ano")}`,
  ].filter((x): x is string => !!x);
  async function carregar(filtro: Record<string, unknown> = dados.filtro) {
    const qs = new URLSearchParams(
      Object.entries(filtro)
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => [k, String(v)]),
    );
    const r = await fetch(`/api/financeiro/base?${qs}`, { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro);
    setDados(d);
    return d as DadosFinanceiroIntegrado;
  }
  async function executar(rota: string, d: unknown) {
    setErro("");
    setMensagem("");
    setOcupado(true);
    try {
      const r = await fetch(
        rota.startsWith("/api/") ? rota : `/api/financeiro/${rota}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(d),
        },
      );
      const json = await r.json();
      if (!r.ok) throw new Error(json.erro ?? "Não foi possível salvar.");
      setMensagem(
        json.mensagem ??
          (json.baixadasAutomatico !== undefined
            ? `${json.baixadasAutomatico} baixas automáticas; ${json.manuaisAmbiguas} ambíguas; ${json.semCorrespondencia} sem lançamento; ${json.jaConciliadas} já processadas.`
            : "Operação concluída."),
      );
      try {
        await carregar();
      } catch {
        setErro(
          "Operação salva. Não foi possível atualizar a lista; atualize a página para conferir.",
        );
      }
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Operação indisponível.");
      return false;
    } finally {
      setOcupado(false);
    }
  }
  async function salvar(rota: string, d: Record<string, unknown>) {
    const ok = await executar(rota, d);
    if (ok) {
      setForm("");
      setEdicao(null);
      setSelecionado(null);
    }
    return ok;
  }
  async function abrir(id: string) {
    setErro("");
    try {
      const r = await fetch(`/api/financeiro/lancamentos/${id}`, {
        cache: "no-store",
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro);
      setSelecionado(d);
      setGrupo(null);
      setConfirmandoGrupo(false);
      setForm((f) => (f === "baixa" ? f : ""));
      setChaveBaixa(crypto.randomUUID());
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível abrir.");
    }
  }
  const titulos: Record<string, string> = {
    lancamentos: "Lançamentos",
    pessoas: "Pessoas",
    planos: "Plano de contas",
    centros: "Centros de custo",
    integracoes: "Integrações bancárias",
    conciliacao: "Conciliação Inter",
    transferencias: "Transferências",
    contas: "Empresas e contas",
    "recebimentos-pdv": "Recebimentos do PDV",
    dre: "Resultado por competência",
    fluxo: "Fluxo de caixa",
    relatorios: "Relatórios",
  };
  function abrirForm(nome: string, linha?: object) {
    setForm(nome);
    setEdicao(linha ? (linha as Record<string, unknown>) : null);
    setSelecionado(null);
    setErro("");
    requestAnimationFrame(() => {
      const el = document.getElementById("financeiro-form");
      el?.scrollIntoView({ block: "start" });
      el?.focus({ preventScroll: true });
    });
  }
  return (
    <div
      className="mx-auto w-full max-w-[1440px] space-y-5"
      aria-busy={ocupado}
    >
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-ink-3 text-sm">Financeiro · {dados.unidade}</p>
          <h1 className="mt-1 text-[24px] leading-[30px] font-semibold tracking-tight md:text-[28px] md:leading-[34px]">
            {titulos[secao] ?? "Financeiro"}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {secao === "lancamentos" && (
            <Link className={botao} href="/financeiro/compras">
              Notas de entrada
            </Link>
          )}
          {secao === "lancamentos" && p.editar && (
            <button
              className={primario}
              onClick={() => abrirForm("lancamento")}
            >
              + Novo lançamento
            </button>
          )}
          {["pessoas", "planos", "centros"].includes(secao) && p.editar && (
            <button className={primario} onClick={() => abrirForm(secao)}>
              + Novo cadastro
            </button>
          )}
          {secao === "integracoes" && p.diretor && (
            <button
              className={primario}
              onClick={() => abrirForm("integracoes")}
            >
              + Integração
            </button>
          )}
          {secao === "transferencias" && p.baixar && (
            <button
              className={primario}
              onClick={() => abrirForm("transferencias")}
            >
              + Transferência
            </button>
          )}
        </div>
      </header>
      {CADASTROS.includes(secao) && (
        <Link
          href="/financeiro/cadastros"
          className="text-accent focus-visible:outline-accent -mt-2 inline-flex min-h-11 items-center self-start text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 md:min-h-8"
        >
          ← Cadastros
        </Link>
      )}
      <div ref={avisoRef} className="scroll-mt-20" aria-live="polite">
        {erro && (
          <p
            role="alert"
            className="bg-bad-sub text-bad rounded-lg p-3 text-sm font-semibold"
          >
            {erro}
          </p>
        )}
        {mensagem && (
          <p
            role="status"
            className="bg-ok-sub text-ok rounded-lg p-3 text-sm font-semibold"
          >
            {mensagem}
          </p>
        )}
      </div>
      {form && form !== "baixa" && (
        <section
          id="financeiro-form"
          tabIndex={-1}
          className="border-line bg-surface scroll-mt-20 rounded-xl border p-4 focus-visible:outline-none md:p-5"
          aria-label="Formulário financeiro"
        >
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">
              {form === "lancamento"
                ? edicao
                  ? "Editar lançamento"
                  : "Novo lançamento"
                : "Cadastro financeiro"}
            </h2>
            <button className={botao} onClick={fecharForm}>
              Fechar
            </button>
          </div>
          {form === "lancamento" && (
            <LancamentoRapido
              key={String(edicao?.id ?? "novo")}
              dados={{
                hoje: dados.hoje,
                empresas: dados.empresas,
                pessoas: dados.pessoas,
                planos: dados.planos,
                centros: dados.centros,
                regrasDeRateio: dados.regrasDeRateio,
                diretor: p.diretor,
              }}
              edicao={edicao?.id ? { ...edicao, id: String(edicao.id) } : null}
              aoCancelar={fecharForm}
              aoSalvar={async ({ mensagem }) => {
                fecharForm();
                setErro("");
                setMensagem(mensagem);
                try {
                  await carregar();
                } catch {
                  setErro(
                    "Lançamento salvo. Não foi possível atualizar a lista; atualize a página para conferir.",
                  );
                }
              }}
            />
          )}
          {form === "pessoas" && (
            <Formulario
              key={String(edicao?.id ?? "novo")}
              campos={[
                {
                  nome: "nome",
                  rotulo: "Nome",
                  valor: String(edicao?.nome ?? ""),
                },
                {
                  nome: "tipoDocumento",
                  rotulo: "Tipo de documento",
                  opcoes: [
                    { id: "cpf", nome: "CPF" },
                    { id: "cnpj", nome: "CNPJ" },
                  ],
                  valor: String(edicao?.tipoDocumento ?? "cnpj"),
                },
                {
                  nome: "documento",
                  rotulo: "Documento",
                  opcional: true,
                  valor: String(edicao?.documento ?? ""),
                },
                ...[
                  "telefone",
                  "email",
                  "categoria",
                  "contato",
                  "endereco",
                  "cidade",
                  "chavePix",
                  "observacoes",
                ].map((nome) => ({
                  nome,
                  rotulo:
                    (
                      {
                        chavePix: "Chave PIX",
                        observacoes: "Observações",
                        endereco: "Endereço",
                      } as Record<string, string>
                    )[nome] ?? nome[0].toUpperCase() + nome.slice(1),
                  opcional: true,
                  valor: String(edicao?.[nome] ?? ""),
                })),
                {
                  nome: "categoriaId",
                  rotulo: "Plano de contas padrão",
                  opcoes: dados.planos,
                  opcional: true,
                  valor: String(edicao?.categoriaId ?? ""),
                },
                {
                  nome: "operacaoPadrao",
                  rotulo: "Operação padrão",
                  opcoes: operacoes,
                  valor: String(edicao?.operacaoPadrao ?? "PAGAR"),
                },
                {
                  nome: "prazoDias",
                  rotulo: "Prazo em dias",
                  tipo: "number",
                  valor: Number(edicao?.prazoDias ?? 0),
                },
                {
                  nome: "ehFuncionario",
                  rotulo: "Funcionário",
                  tipo: "checkbox",
                  valor: Boolean(edicao?.ehFuncionario),
                },
              ]}
              enviar={(d) =>
                salvar("pessoas", { ...d, id: edicao?.id ?? null })
              }
            />
          )}
          {form === "planos" && (
            <Formulario
              key={String(edicao?.id ?? "novo")}
              campos={[
                {
                  nome: "codigo",
                  rotulo: "Código",
                  valor: String(edicao?.codigo ?? ""),
                },
                {
                  nome: "nome",
                  rotulo: "Nome",
                  valor: String(edicao?.nome ?? ""),
                },
                {
                  nome: "tipo",
                  rotulo: "Operação",
                  opcoes: [
                    { id: "DESPESA", nome: "Despesa" },
                    { id: "RECEITA", nome: "Receita" },
                  ],
                  valor: String(edicao?.tipo ?? "DESPESA"),
                },
                {
                  nome: "paiId",
                  rotulo: "Plano pai",
                  opcoes: dados.planos.filter((x) => x.id !== edicao?.id),
                  opcional: true,
                  valor: String(edicao?.paiId ?? ""),
                },
                {
                  nome: "entraDre",
                  rotulo: "Compõe o resultado",
                  tipo: "checkbox",
                  valor:
                    edicao?.entraDre === undefined
                      ? true
                      : Boolean(edicao.entraDre),
                },
              ]}
              enviar={(d) => salvar("planos", { ...d, id: edicao?.id ?? null })}
            />
          )}
          {form === "centros" && (
            <Formulario
              campos={[{ nome: "nome", rotulo: "Nome" }]}
              enviar={(d) => salvar("centros", d)}
            />
          )}
          {form === "integracoes" && (
            <Formulario
              key={String(edicao?.id ?? "novo")}
              campos={[
                {
                  nome: "empresaId",
                  rotulo: "Empresa / CNPJ",
                  opcoes: dados.empresas.map((e) => ({
                    id: e.id,
                    nome: `${e.nome} · ${e.cnpj}`,
                  })),
                  valor: String(edicao?.empresaId ?? ""),
                },
                {
                  nome: "contaId",
                  rotulo: "Conta bancária do sistema",
                  opcoes: dados.contas.filter(
                    (c) => c.tipo === "BANCO" && c.ativa,
                  ),
                  valor: String(edicao?.contaId ?? ""),
                },
                {
                  nome: "envKey",
                  rotulo: "Identificador das credenciais (ex.: LOJA_CENTRO)",
                  valor: String(edicao?.envKey ?? ""),
                },
                {
                  nome: "ambiente",
                  rotulo: "Ambiente",
                  opcoes: [
                    { id: "sandbox", nome: "Sandbox — teste" },
                    { id: "producao", nome: "Produção" },
                  ],
                  valor: String(edicao?.ambiente ?? "sandbox"),
                },
                {
                  nome: "ativa",
                  rotulo: "Integração ativa",
                  tipo: "checkbox",
                  valor:
                    edicao?.ativa === undefined ? true : Boolean(edicao.ativa),
                },
              ]}
              enviar={(d) =>
                salvar("integracoes", { ...d, id: edicao?.id ?? null })
              }
            />
          )}
          {form === "transferencias" && (
            <FormTransferencia
              dados={dados}
              salvar={(d) => salvar("transferencias", d)}
            />
          )}
          {form === "vincular" && edicao && (
            <VincularPendencia
              pendenciaId={String(edicao.id)}
              executar={executar}
              aoSalvar={() => {
                setForm("");
                setEdicao(null);
              }}
            />
          )}
        </section>
      )}
      {secao === "lancamentos" && (
        <>
          <nav
            aria-label="Filtros rápidos"
            className="flex gap-2 overflow-x-auto pb-1 max-md:-mx-4 max-md:px-4 md:flex-wrap"
          >
            {(
              [
                ["vencidos", "Vencidos", "vencido"],
                ["hoje", "Hoje", "hoje"],
                ["7dias", "7 dias", "seteDias"],
              ] as const
            ).map(([id, nome, faixa]) => {
              const lado =
                dados.filtro.direcao === "RECEBER"
                  ? dados.recortes.receber
                  : dados.recortes.pagar;
              const ativo = dados.filtro.recorte === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={ativo}
                  disabled={ocupado}
                  onClick={() => filtrar({ recorte: ativo ? "" : id })}
                  className={`${chip} ${ativo ? chipAtivo : chipInativo}`}
                >
                  <span className="font-semibold">{nome}</span>
                  <span
                    className={`text-xs tabular-nums ${id === "vencidos" && lado[faixa].quantidade && !ativo ? "text-bad font-semibold" : ""}`}
                  >
                    {moedaDeCentavos(lado[faixa].centavos)}{" "}
                    {dados.filtro.direcao === "RECEBER"
                      ? "a receber"
                      : "a pagar"}
                  </span>
                </button>
              );
            })}
            <span aria-hidden className="bg-line w-px flex-none self-stretch" />
            {(
              [
                ["PAGAR", "A pagar", dados.recortes.pagar.emAberto],
                ["RECEBER", "A receber", dados.recortes.receber.emAberto],
              ] as const
            ).map(([id, nome, total]) => {
              const ativo = dados.filtro.direcao === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={ativo}
                  disabled={ocupado}
                  onClick={() => filtrar({ direcao: ativo ? "" : id })}
                  className={`${chip} ${ativo ? chipAtivo : chipInativo}`}
                >
                  <span className="font-semibold">{nome}</span>
                  <span className="text-xs tabular-nums">
                    {moedaDeCentavos(total.centavos)} em aberto
                  </span>
                </button>
              );
            })}
          </nav>
          {filtrosEspeciais.length > 0 && (
            <p className="bg-info-sub text-info flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-3 py-2 text-sm">
              <span>Mostrando só: {filtrosEspeciais.join(" · ")}.</span>
              <button
                type="button"
                className="min-h-11 font-semibold underline underline-offset-2 md:min-h-0"
                onClick={() =>
                  filtrar({
                    pendencia: "",
                    categoriaId: "",
                    grupoDre: "",
                    dre: "",
                    baseData: "vencimento",
                    de: undefined,
                    ate: undefined,
                  })
                }
              >
                Limpar
              </button>
            </p>
          )}
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void filtrar(Object.fromEntries(new FormData(e.currentTarget)));
            }}
          >
            <label className="min-w-0 flex-1 basis-[220px] text-sm font-semibold">
              Buscar
              <input
                className={`${input} mt-1`}
                name="q"
                type="search"
                defaultValue={dados.filtro.q}
                placeholder="Pessoa, descrição, NF, pedido ou valor"
              />
            </label>
            <button className={botao} disabled={ocupado}>
              Buscar
            </button>
            <details className="basis-full">
              <summary className="text-accent focus-visible:outline-accent inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold focus-visible:outline-2 md:min-h-8">
                Mais filtros
              </summary>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <CampoFormulario
                  campo={{
                    nome: "status",
                    rotulo: "Situação",
                    opcional: true,
                    opcoes: [
                      { id: "ABERTO", nome: "Aberto" },
                      { id: "QUITADO", nome: "Baixado" },
                      { id: "CANCELADO", nome: "Cancelado" },
                    ],
                    valor: dados.filtro.status,
                  }}
                />
                <CampoFormulario
                  campo={{
                    nome: "empresaId",
                    rotulo: "Empresa",
                    opcional: true,
                    opcoes: dados.empresas,
                    valor: dados.filtro.empresaId,
                  }}
                />
                <CampoFormulario
                  campo={{
                    nome: "de",
                    rotulo:
                      dados.filtro.baseData === "competencia"
                        ? "Competência de"
                        : "Vence de",
                    tipo: "date",
                    opcional: true,
                    valor: dados.filtro.de,
                  }}
                />
                <CampoFormulario
                  campo={{
                    nome: "ate",
                    rotulo: "Até",
                    tipo: "date",
                    opcional: true,
                    valor: dados.filtro.ate,
                  }}
                />
              </div>
            </details>
          </form>
          <div
            className={`grid min-w-0 grid-cols-1 gap-4 ${selecionado ? "xl:grid-cols-[minmax(0,1fr)_400px]" : ""}`}
          >
            {selecionado && (
              <aside
                ref={detalheRef}
                tabIndex={-1}
                aria-label="Detalhe do lançamento"
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSelecionado(null);
                }}
                className="border-line bg-surface scroll-mt-20 self-start rounded-xl border p-4 focus-visible:outline-none xl:sticky xl:top-4 xl:col-start-2 xl:row-start-1 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg leading-6 font-semibold break-words">
                      {selecionado.descricao}
                    </h2>
                    {selecionado.parcela && selecionado.totalParcelas && (
                      <p className="text-ink-2 text-sm tabular-nums">
                        Parcela {selecionado.parcela} de{" "}
                        {selecionado.totalParcelas}
                      </p>
                    )}
                  </div>
                  <button
                    className={`${botao} flex-none`}
                    onClick={() => setSelecionado(null)}
                  >
                    Fechar
                  </button>
                </div>
                <p className="text-ink-3 mt-1 text-sm">
                  {selecionado.direcao === "PAGAR" ? "A pagar" : "A receber"} ·{" "}
                  {selecionado.empresa?.nome ??
                    "Revise a empresa do lançamento"}{" "}
                  ·{" "}
                  {selecionado.pessoa?.nome ??
                    selecionado.fornecedor?.nome ??
                    "Sem pessoa"}
                </p>
                <p className="mt-2">
                  <Etiqueta
                    tom={situacaoDoLancamento(selecionado, dados.hoje).tom}
                  >
                    {situacaoDoLancamento(selecionado, dados.hoje).texto}
                  </Etiqueta>
                </p>
                <dl className="my-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-ink-3">Em aberto</dt>
                    <dd className="text-lg font-semibold tabular-nums">
                      {moeda(selecionado.saldo)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Valor</dt>
                    <dd className="text-lg font-semibold tabular-nums">
                      {moeda(selecionado.valorLiquido)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Vencimento</dt>
                    <dd className="tabular-nums">
                      {formatarDia(selecionado.diaVencimento, "ano")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Competência</dt>
                    <dd className="tabular-nums">
                      {dia(selecionado.competencia)}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-ink-3">Categoria</dt>
                    <dd>{selecionado.categoria?.nome ?? "Sem categoria"}</dd>
                  </div>
                </dl>
                <p className="text-ink-3 text-sm">
                  {selecionado.composeDre
                    ? "Compõe o resultado"
                    : "Fora do resultado; permanece no caixa"}
                </p>
                {selecionado.observacao && (
                  <p className="mt-3 text-sm">{selecionado.observacao}</p>
                )}
                {(selecionado.notaEntradaId || grupo?.notaEntradaId) && (
                  <p className="mt-3 text-sm">
                    <Link
                      className="text-accent inline-flex min-h-11 items-center font-semibold underline-offset-2 hover:underline md:min-h-0"
                      href={`/financeiro/compras/${selecionado.notaEntradaId ?? grupo?.notaEntradaId}`}
                    >
                      Ver a compra: nota, itens e pagamentos →
                    </Link>
                  </p>
                )}
                {grupo && (
                  <section className="border-line mt-4 border-t pt-4">
                    <h3 className="font-semibold">
                      Parcelamento · {grupo.parcelas.length} parcelas
                    </h3>
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                      <div>
                        <dt className="text-ink-3">Total</dt>
                        <dd className="font-semibold tabular-nums">
                          {moedaDeCentavos(grupo.resumo.totalCentavos)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ink-3">Pago</dt>
                        <dd className="font-semibold tabular-nums">
                          {moedaDeCentavos(grupo.resumo.pagoCentavos)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ink-3">Em aberto</dt>
                        <dd className="font-semibold tabular-nums">
                          {moedaDeCentavos(grupo.resumo.abertoCentavos)}
                        </dd>
                      </div>
                    </dl>
                    <p className="text-ink-2 mt-2 text-sm">
                      {grupo.resumo.proxima
                        ? `Próxima: parcela ${grupo.resumo.proxima.parcela ?? "—"}, ${moedaDeCentavos(grupo.resumo.proxima.centavos)} em ${formatarDia(grupo.resumo.proxima.dia, "ano")}.`
                        : "Nenhuma parcela em aberto."}
                    </p>
                    <ol className="divide-line border-line mt-2 divide-y rounded-md border">
                      {grupo.parcelas.map((x) => (
                        <li key={x.id}>
                          <button
                            type="button"
                            disabled={x.id === selecionado.id}
                            onClick={() => abrir(x.id)}
                            className="hover:bg-surface-2 focus-visible:outline-accent disabled:bg-accent-sub/60 flex min-h-11 w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-2"
                          >
                            <span>
                              <span className="font-semibold">
                                {x.parcela}/{x.totalParcelas}
                              </span>{" "}
                              · {formatarDia(x.dia, "ano")}
                              <span className="text-ink-3 block text-xs">
                                {x.status === "QUITADO"
                                  ? "Baixada"
                                  : x.status === "CANCELADO"
                                    ? "Cancelada"
                                    : x.pagoCentavos > 0
                                      ? `Paga em parte: faltam ${moedaDeCentavos(x.liquidoCentavos - x.pagoCentavos)}`
                                      : situacaoDoVencimento(x.dia, dados.hoje)
                                          .texto}
                              </span>
                            </span>
                            <span className="font-semibold">
                              {moedaDeCentavos(x.liquidoCentavos)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                    {(() => {
                      // Só as parcelas em aberto e sem nenhuma baixa podem
                      // ser canceladas; as demais ficam como estão.
                      const livres = grupo.parcelas.filter(
                        (x) => x.status === "ABERTO" && x.pagoCentavos === 0,
                      );
                      if (!p.editar || !livres.length) return null;
                      const preservadas = grupo.parcelas.filter(
                        (x) =>
                          x.status === "QUITADO" ||
                          (x.status === "ABERTO" && x.pagoCentavos > 0),
                      ).length;
                      const valor = moedaDeCentavos(
                        livres.reduce((t, x) => t + x.liquidoCentavos, 0),
                      );
                      return confirmandoGrupo ? (
                        <div
                          role="alertdialog"
                          aria-label="Confirmar cancelamento das parcelas"
                          className="bg-bad-sub mt-3 rounded-md p-3 text-sm"
                        >
                          <p className="text-bad font-semibold">
                            Cancelar {livres.length}{" "}
                            {livres.length === 1 ? "parcela" : "parcelas"} em
                            aberto ({valor})?
                          </p>
                          <p className="text-ink-2 mt-1">
                            {preservadas
                              ? `${preservadas} ${preservadas === 1 ? "parcela já baixada fica como está" : "parcelas já baixadas ficam como estão"}. `
                              : ""}
                            Não dá para desfazer: para voltar, lance de novo.
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              className={botao}
                              disabled={ocupado}
                              onClick={async () => {
                                if (
                                  await executar("cancelar-grupo", {
                                    id: selecionado.id,
                                    confirmar: true,
                                  })
                                ) {
                                  setConfirmandoGrupo(false);
                                  setSelecionado(null);
                                }
                              }}
                            >
                              Sim, cancelar {livres.length}{" "}
                              {livres.length === 1 ? "parcela" : "parcelas"}
                            </button>
                            <button
                              type="button"
                              className={botao}
                              disabled={ocupado}
                              onClick={() => setConfirmandoGrupo(false)}
                            >
                              Manter as parcelas
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={`${botao} mt-3`}
                          onClick={() => setConfirmandoGrupo(true)}
                        >
                          Cancelar as {livres.length} parcelas em aberto…
                        </button>
                      );
                    })()}
                  </section>
                )}
                <h3 className="mt-5 font-semibold">Histórico de baixas</h3>
                {!selecionado.baixas.length && (
                  <p className="text-ink-3 mt-2 text-sm">
                    {selecionado.valorQuitado
                      ? `Baixa histórica: ${moeda(selecionado.valorQuitado)}`
                      : "Nenhuma baixa registrada."}
                  </p>
                )}
                {selecionado.baixas.map((b) => (
                  <div
                    className="border-line mt-2 border-t py-3 text-sm"
                    key={b.id}
                  >
                    <p className="tabular-nums">
                      {dia(b.dataPagamento)} · {moeda(b.valor)} ·{" "}
                      {b.origem === "inter" ? "Inter" : "Manual"}
                    </p>
                    <p className="text-ink-3">
                      {dados.contas.find((c) => c.id === b.contaId)?.nome} ·{" "}
                      {b.tipoPagamento}
                    </p>
                    {p.diretor && (
                      <button
                        disabled={ocupado}
                        className="text-bad mt-2 min-h-11 font-semibold md:min-h-0"
                        onClick={async () => {
                          if (
                            window.confirm(
                              "Estornar esta baixa? O histórico será preservado.",
                            )
                          ) {
                            if (await executar("estornar", { id: b.id }))
                              await abrir(selecionado.id);
                          }
                        }}
                      >
                        Estornar baixa
                      </button>
                    )}
                  </div>
                ))}
                {selecionado.status === "ABERTO" && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {p.baixar && (
                      <button
                        className={primario}
                        onClick={() => setForm(form === "baixa" ? "" : "baixa")}
                      >
                        Dar baixa
                      </button>
                    )}
                    {p.editar && Number(selecionado.totalPago) === 0 && (
                      <>
                        <button
                          className={botao}
                          onClick={() => abrirForm("lancamento", selecionado)}
                        >
                          Editar
                        </button>
                        <button
                          className={botao}
                          disabled={ocupado}
                          onClick={async () => {
                            if (window.confirm("Cancelar este lançamento?")) {
                              if (
                                await executar("cancelar", {
                                  id: selecionado.id,
                                })
                              )
                                setSelecionado(null);
                            }
                          }}
                        >
                          Cancelar lançamento
                        </button>
                      </>
                    )}
                  </div>
                )}
                {form === "baixa" && p.baixar && (
                  <div className="border-line mt-5 border-t pt-4">
                    <Formulario
                      key={selecionado.id + chaveBaixa}
                      rotulo="Confirmar baixa"
                      campos={[
                        {
                          nome: "contaId",
                          rotulo: "Conta",
                          opcoes: dados.contas.filter(
                            (c) =>
                              c.ativa && c.empresaId === selecionado.empresaId,
                          ),
                        },
                        {
                          nome: "dataPagamento",
                          rotulo: "Data do pagamento",
                          tipo: "date",
                          valor: dados.hoje,
                        },
                        {
                          nome: "valor",
                          rotulo: "Valor pago",
                          tipo: "money",
                          valor: selecionado.saldo,
                        },
                        {
                          nome: "tipoPagamento",
                          rotulo: "Pagamento",
                          opcoes: pagamentos,
                          valor: selecionado.tipoPagamento ?? "PIX",
                        },
                        {
                          nome: "complemento",
                          rotulo: "Complemento",
                          opcional: true,
                        },
                      ]}
                      enviar={async (d) => {
                        const ok = await executar("baixas", {
                          ...d,
                          lancamentoId: selecionado.id,
                          chave: chaveBaixa,
                        });
                        if (ok) {
                          setForm("");
                          await abrir(selecionado.id);
                        }
                        return ok;
                      }}
                    />
                  </div>
                )}
              </aside>
            )}
            <section className="min-w-0 xl:col-start-1 xl:row-start-1">
              <ListaDeLancamentos
                lancamentos={dados.lancamentos}
                hoje={dados.hoje}
                selecionadoId={selecionado?.id ?? null}
                aoAbrir={abrir}
                compacta={!!selecionado}
              />
              {!dados.lancamentos.length && (
                <Vazio>Nenhum lançamento encontrado com estes filtros.</Vazio>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                <span>
                  {dados.total} lançamentos · página {dados.filtro.pagina} de{" "}
                  {Math.max(1, Math.ceil(dados.total / 50))}
                </span>
                <div className="flex gap-2">
                  <button
                    className={botao}
                    disabled={ocupado || dados.filtro.pagina <= 1}
                    onClick={() => {
                      void carregar({
                        ...dados.filtro,
                        pagina: dados.filtro.pagina - 1,
                      }).catch((e) => setErro(String(e)));
                    }}
                  >
                    Anterior
                  </button>
                  <button
                    className={botao}
                    disabled={
                      ocupado || dados.filtro.pagina * 50 >= dados.total
                    }
                    onClick={() => {
                      void carregar({
                        ...dados.filtro,
                        pagina: dados.filtro.pagina + 1,
                      }).catch((e) => setErro(String(e)));
                    }}
                  >
                    Próxima
                  </button>
                </div>
              </div>
            </section>
          </div>
        </>
      )}
      {secao === "pessoas" && (
        <>
          <Tabela
            colunas={[
              "Nome",
              "Documento",
              "Operação padrão",
              "Plano padrão",
              "Ações",
            ]}
          >
            {dados.pessoas.map((x) => (
              <tr key={x.id}>
                <td className="font-semibold">{x.nome}</td>
                <td>{x.documento ?? "—"}</td>
                <td>{x.operacaoPadrao === "PAGAR" ? "Despesa" : "Receita"}</td>
                <td>
                  {dados.planos.find((p) => p.id === x.categoriaId)?.nome ??
                    "Não definido"}
                </td>
                <td>
                  <div className="flex gap-3">
                    {p.editar && (
                      <button
                        className="text-accent"
                        onClick={() => abrirForm("pessoas", x)}
                      >
                        Editar
                      </button>
                    )}
                    <Link
                      className="text-accent"
                      href={`/financeiro/pessoas/${x.id}/documentos`}
                    >
                      Documentos
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </Tabela>
          {!dados.pessoas.length && <Vazio>Nenhuma pessoa cadastrada.</Vazio>}
        </>
      )}
      {secao === "planos" && (
        <>
          <p className="text-ink-3 text-sm">
            Planos compartilhados pela organização. Cada plano pode ter um pai
            da mesma operação.
          </p>
          <Tabela
            colunas={[
              "Código",
              "Nome",
              "Pai",
              "Operação",
              "Resultado",
              "Ações",
            ]}
          >
            {dados.planos.map((x) => (
              <tr key={x.id}>
                <td>{x.codigo ?? "—"}</td>
                <td>{x.nome}</td>
                <td>
                  {dados.planos.find((p) => p.id === x.paiId)?.nome ?? "Raiz"}
                </td>
                <td>{x.tipo === "DESPESA" ? "Despesa" : "Receita"}</td>
                <td>{x.entraDre ? "Incluído" : "Fora"}</td>
                <td>
                  {p.editar && (
                    <button
                      className="text-accent"
                      onClick={() => abrirForm("planos", x)}
                    >
                      Editar
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Tabela>
          {!dados.planos.length && (
            <Vazio>Nenhum plano de contas cadastrado.</Vazio>
          )}
        </>
      )}
      {secao === "centros" && (
        <Tabela colunas={["Centro de custo"]}>
          {dados.centros.map((x) => (
            <tr key={x.id}>
              <td>{x.nome}</td>
            </tr>
          ))}
        </Tabela>
      )}
      {secao === "integracoes" && p.diretor && (
        <>
          <p className="text-ink-3 text-sm">
            Credenciais configuradas somente no host. Comece pelo sandbox;
            testar a conexão apenas consulta o saldo.
          </p>
          <Tabela
            colunas={[
              "Empresa / conta",
              "Ambiente",
              "Credenciais",
              "Última sincronização",
              "Ações",
            ]}
          >
            {dados.integracoes.map((x) => (
              <tr key={x.id}>
                <td>
                  {x.empresa.nome}
                  <p className="text-ink-3 text-xs">{x.conta.nome}</p>
                </td>
                <td>
                  {x.ambiente}
                  {!x.ativa ? " · inativa" : ""}
                </td>
                <td>{x.envKey}</td>
                <td>
                  {dia(x.ultimaSincronizacao)}
                  {x.ultimoErro && (
                    <p className="text-bad mt-1 max-w-xs text-xs">
                      {x.ultimoErro}
                    </p>
                  )}
                </td>
                <td>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={botao}
                      disabled={ocupado || !x.ativa}
                      onClick={() =>
                        executar(`/api/inter/teste?id=${x.id}`, {})
                      }
                    >
                      Testar conexão
                    </button>
                    <button
                      className={botao}
                      disabled={ocupado || !x.ativa}
                      onClick={() => {
                        if (
                          window.confirm(
                            x.ambiente === "sandbox"
                              ? `Simular o extrato de ${x.empresa.nome}? Nenhum lançamento, baixa ou pendência será alterado.`
                              : `Sincronizar ${x.empresa.nome} (${x.ambiente})? Transações compatíveis darão baixa em lançamentos existentes.`,
                          )
                        )
                          void executar(
                            `/api/inter/sincronizar?id=${x.id}`,
                            {},
                          );
                      }}
                    >
                      {x.ambiente === "sandbox"
                        ? "Simular extrato"
                        : "Sincronizar agora"}
                    </button>
                    <button
                      className={botao}
                      onClick={() => abrirForm("integracoes", x)}
                    >
                      Editar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </Tabela>
          {!dados.integracoes.length && (
            <Vazio>
              Nenhuma integração cadastrada. Cadastre a empresa com CNPJ e a
              conta bancária primeiro.
            </Vazio>
          )}
        </>
      )}
      {secao === "conciliacao" && (
        <>
          <p className="text-ink-3 text-sm">
            O extrato não cria lançamentos. Cadastre a obrigação e vincule-a
            aqui, ou reavalie as pendências. Exibidas até 200 por vez.
          </p>
          <div className="flex flex-wrap gap-2">
            {p.baixar && (
              <button
                className={botao}
                disabled={ocupado || !dados.pendencias.length}
                onClick={() =>
                  executar("pendencias", {
                    ids: p.diretor
                      ? dados.pendencias.map((x) => x.id)
                      : dados.pendencias.slice(0, 1).map((x) => x.id),
                    acao: "reavaliar",
                  })
                }
              >
                {p.diretor
                  ? "Reavaliar pendentes"
                  : "Reavaliar primeira pendência"}
              </button>
            )}
            {p.diretor && (
              <>
                <button
                  className={botao}
                  disabled={ocupado || !marcadas.length}
                  onClick={() => {
                    if (window.confirm("Ignorar as transações selecionadas?"))
                      void executar("pendencias", {
                        ids: marcadas,
                        acao: "ignorar",
                      }).then((ok) => {
                        if (ok) setMarcadas([]);
                      });
                  }}
                >
                  Ignorar selecionadas
                </button>
                <button
                  className={botao}
                  disabled={ocupado || !marcadas.length}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Retirar as pendências selecionadas? O histórico e os identificadores serão preservados.",
                      )
                    )
                      void executar("pendencias", {
                        ids: marcadas,
                        acao: "excluir",
                      }).then((ok) => {
                        if (ok) setMarcadas([]);
                      });
                  }}
                >
                  Apagar selecionadas
                </button>
              </>
            )}
          </div>
          <Tabela
            colunas={[
              "Selecionar",
              "Data / contraparte",
              "Transação",
              "Valor",
              "Pendência",
              "Ações",
            ]}
          >
            {dados.pendencias.map((x) => (
              <tr key={x.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Selecionar transação de ${dia(x.data)}`}
                    checked={marcadas.includes(x.id)}
                    onChange={(e) =>
                      setMarcadas(
                        e.target.checked
                          ? [...marcadas, x.id]
                          : marcadas.filter((id) => id !== x.id),
                      )
                    }
                  />
                </td>
                <td>
                  {dia(x.data)}
                  <p className="mt-1 font-semibold">
                    {x.contraparteNome ?? "Contraparte não informada"}
                  </p>
                  <p className="text-ink-3 text-xs">
                    {x.contraparteDocumento ?? "Sem documento"}
                  </p>
                </td>
                <td>
                  {x.tipoTransacao} ·{" "}
                  {x.direcao === "PAGAR" ? "Saída" : "Entrada"}
                  <p className="text-ink-3 max-w-xs text-xs">
                    {x.titulo} {x.descricao}
                  </p>
                </td>
                <td>{moeda(String(x.valor))}</td>
                <td>{x.tipo === "ambiguo" ? "Ambígua" : "Sem lançamento"}</td>
                <td>
                  {p.baixar && (
                    <div className="flex flex-col gap-2">
                      <button
                        className={botao}
                        disabled={ocupado}
                        onClick={() => abrirForm("vincular", x)}
                      >
                        Vincular lançamento
                      </button>
                      <button
                        className={botao}
                        disabled={ocupado}
                        onClick={() => {
                          if (window.confirm("Ignorar esta transação?"))
                            void executar("pendencias", {
                              ids: [x.id],
                              acao: "ignorar",
                            });
                        }}
                      >
                        Ignorar
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </Tabela>
          {!dados.pendencias.length && (
            <Vazio>
              Nenhuma pendência. As transações aparecem após a sincronização do
              Inter.
            </Vazio>
          )}
        </>
      )}
      {secao === "transferencias" && (
        <>
          <p className="text-ink-3 text-sm">
            Movimentações entre contas da unidade ativa, inclusive entre CNPJs.
            Não compõem receitas, despesas ou resultado.
          </p>
          <Tabela colunas={["Data", "Origem", "Destino", "Descrição", "Valor"]}>
            {dados.transferencias.map((x) => (
              <tr key={x.id}>
                <td>{dia(x.data)}</td>
                <td>{dados.contas.find((c) => c.id === x.origemId)?.nome}</td>
                <td>{dados.contas.find((c) => c.id === x.destinoId)?.nome}</td>
                <td>{x.descricao}</td>
                <td>{moeda(String(x.valor))}</td>
              </tr>
            ))}
          </Tabela>
          {!dados.transferencias.length && (
            <Vazio>Nenhuma transferência registrada.</Vazio>
          )}
        </>
      )}
      {secao === "recebimentos-pdv" && children}
      {secao === "contas" && (
        <>
          <Tabela colunas={["Conta", "Empresa", "Tipo", "Saldo do sistema"]}>
            {dados.contas.map((x) => (
              <tr key={x.id}>
                <td>
                  {x.nome}
                  {!x.ativa ? " · inativa" : ""}
                </td>
                <td>
                  {dados.empresas.find((e) => e.id === x.empresaId)?.nome ??
                    "Vínculo pendente"}
                </td>
                <td>{x.tipo === "CAIXA" ? "Caixa" : "Banco"}</td>
                <td>
                  {x.saldo === null ? "Restrito ao diretor" : moeda(x.saldo)}
                </td>
              </tr>
            ))}
          </Tabela>
          {children}
        </>
      )}
      {["dre", "fluxo", "relatorios"].includes(secao) && p.resultado && (
        <>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const d = Object.fromEntries(new FormData(e.currentTarget));
              try {
                await carregar({ ...dados.filtro, ...d, pagina: 1 });
              } catch (e) {
                setErro(e instanceof Error ? e.message : "Falha ao filtrar.");
              }
            }}
          >
            <CampoFormulario
              campo={{
                nome: "de",
                rotulo: secao === "dre" ? "Competência de" : "Pagamento de",
                tipo: "date",
                opcional: true,
                valor: dados.filtro.de,
              }}
            />
            <CampoFormulario
              campo={{
                nome: "ate",
                rotulo: "Até",
                tipo: "date",
                opcional: true,
                valor: dados.filtro.ate,
              }}
            />
            <button className={botao}>Aplicar período</button>
          </form>
          <p className="text-ink-3 text-sm">
            Resumo dos lançamentos{" "}
            {secao === "dre"
              ? "por competência, com as exclusões do plano e do lançamento"
              : "e das baixas registradas"}
            . Não representa lucro contábil nem recalcula o CMV do estoque.
          </p>
          {secao === "dre" ? (
            <ResumoResultado dados={dados} />
          ) : (
            <Tabela colunas={["Movimento de caixa", "Valor"]}>
              <tr>
                <td>Recebimentos (inclui lançamentos fora do resultado)</td>
                <td>{moeda(dados.fluxo.entradas)}</td>
              </tr>
              <tr>
                <td>Pagamentos (inclui baixas parciais)</td>
                <td>{moeda(dados.fluxo.saidas)}</td>
              </tr>
              <tr>
                <td>Movimento líquido</td>
                <td>
                  {moeda(
                    Number(dados.fluxo.entradas) - Number(dados.fluxo.saidas),
                  )}
                </td>
              </tr>
            </Tabela>
          )}
          <Link
            className="text-accent text-sm font-semibold"
            href="/financeiro/lancamentos"
          >
            Consultar lançamentos e histórico →
          </Link>
        </>
      )}
    </div>
  );
}

function FormTransferencia({
  dados,
  salvar,
}: {
  dados: DadosFinanceiroIntegrado;
  salvar: (d: Record<string, unknown>) => Promise<boolean>;
}) {
  const [chave] = useState(() => crypto.randomUUID());
  return (
    <Formulario
      campos={[
        {
          nome: "origemId",
          rotulo: "Conta de origem",
          opcoes: dados.contas.filter((c) => c.ativa),
        },
        {
          nome: "destinoId",
          rotulo: "Conta de destino",
          opcoes: dados.contas.filter((c) => c.ativa),
        },
        { nome: "data", rotulo: "Data", tipo: "date", valor: hoje() },
        { nome: "valor", rotulo: "Valor", tipo: "money" },
        { nome: "descricao", rotulo: "Descrição" },
      ]}
      enviar={(d) => salvar({ ...d, chave })}
    />
  );
}
function VincularPendencia({
  pendenciaId,
  executar,
  aoSalvar,
}: {
  pendenciaId: string;
  executar: (r: string, d: unknown) => Promise<boolean>;
  aoSalvar: () => void;
}) {
  const [linhas, setLinhas] = useState<Lancamento[]>([]);
  const [selecionado, setSelecionado] = useState("");
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-ink-3 text-sm">
        Busque um lançamento existente. A vinculação exige a mesma empresa,
        unidade e direção, e saldo suficiente.
      </p>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          setOcupado(true);
          try {
            const r = await fetch(
              `/api/financeiro/base?status=ABERTO&q=${encodeURIComponent(String(d.get("q")))}`,
            );
            const j = await r.json();
            if (!r.ok) throw new Error(j.erro);
            setLinhas(j.lancamentos);
            setSelecionado("");
          } catch (e) {
            setFalha(
              e instanceof Error ? e.message : "Não foi possível buscar.",
            );
          } finally {
            setOcupado(false);
          }
        }}
      >
        <input
          className={input}
          name="q"
          aria-label="Buscar lançamento para vincular"
          required
          placeholder="Pessoa, complemento, nota ou valor"
        />
        <button className={botao} disabled={ocupado}>
          Buscar
        </button>
      </form>
      {falha && <p role="alert">{falha}</p>}
      <select
        aria-label="Lançamento existente"
        className={input}
        value={selecionado}
        onChange={(e) => setSelecionado(e.target.value)}
      >
        <option value="">Selecione um lançamento</option>
        {linhas.map((l) => (
          <option key={l.id} value={l.id}>
            {l.descricao} · {l.empresa?.nome} · {dia(l.vencimento)} ·{" "}
            {moeda(l.saldo)}
          </option>
        ))}
      </select>
      <button
        disabled={!selecionado || ocupado}
        className={primario}
        onClick={async () => {
          if (
            !window.confirm(
              "Confirmar a baixa deste lançamento com a transação selecionada?",
            )
          )
            return;
          setOcupado(true);
          try {
            if (
              await executar("pendencias", {
                ids: [pendenciaId],
                acao: "vincular",
                lancamentoId: selecionado,
              })
            )
              aoSalvar();
          } finally {
            setOcupado(false);
          }
        }}
      >
        Confirmar vínculo e baixa
      </button>
    </div>
  );
}
function ResumoResultado({ dados }: { dados: DadosFinanceiroIntegrado }) {
  const grupos = dados.grupos.filter(
    (g) => g.status !== "CANCELADO" && g.composeDre,
  );
  const receitas = grupos
      .filter((g) => g.direcao === "RECEBER")
      .reduce((s, g) => s + Number(g.liquido), 0),
    despesas = grupos
      .filter((g) => g.direcao === "PAGAR")
      .reduce((s, g) => s + Number(g.liquido), 0);
  return (
    <Tabela colunas={["Indicador", "Valor"]}>
      <tr>
        <td>Receitas classificadas</td>
        <td>{moeda(receitas)}</td>
      </tr>
      <tr>
        <td>Despesas classificadas</td>
        <td>{moeda(despesas)}</td>
      </tr>
      <tr>
        <td>Resultado dos lançamentos</td>
        <td>{moeda(receitas - despesas)}</td>
      </tr>
    </Tabela>
  );
}
