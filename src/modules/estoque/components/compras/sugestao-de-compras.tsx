"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useActionState,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";
import { emReais, valorDaQuantidade } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade } from "@/lib/numero";

import { salvarParametrosDeCompraAcao } from "../../acoes-dos-cadastros";
import { lerQuantidade } from "../../schemas/conversao";
import {
  JANELAS_DE_CONSUMO,
  listaEmTexto,
  PADROES_DE_COMPRA,
  ROTULO_DA_SITUACAO,
  type SituacaoDaSugestao,
} from "../../schemas/sugestao-de-compra";
import type {
  LinhaDaSugestao,
  SugestoesDeCompra,
} from "../../services/sugestao-de-compra";
import type { EstadoDaCotacao } from "../lista-de-compras";

/**
 * A SUGESTÃO DE COMPRA — com a conta à vista.
 *
 * Cada insumo mostra o que o sistema propõe E por quê: a memória de cálculo
 * vem escrita embaixo do nome, com os mesmos números que a conta usou. Quem
 * discorda muda a quantidade no campo — a partir daí o número é da pessoa, e
 * a tela para de dizer que foi o sistema.
 *
 * O que não tem consumo medido aparece como "Sem histórico", com o campo
 * VAZIO. O sistema não escreve zero onde não sabe.
 *
 * ---------------------------------------------------------------------------
 * NADA É ENVIADO A FORNECEDOR.
 *
 * A tela gera uma LISTA. Ela pode ser copiada como texto (e colada onde a
 * pessoa quiser) ou levada para a requisição da loja, em Compras — que tem o
 * seu próprio fluxo de revisão e envio. Nenhum dos dois caminhos fala com
 * fornecedor sozinho.
 * ---------------------------------------------------------------------------
 *
 * A ação de levar para a requisição chega por propriedade: um App não
 * importa de outro, quem junta Estoque e Compras é a camada de rota.
 */

type Recorte = "comprar" | "sem-historico" | "todos";

const TOM: Record<SituacaoDaSugestao, "aviso" | "ok" | "neutro" | "info"> = {
  COMPRAR: "aviso",
  SUFICIENTE: "ok",
  SEM_HISTORICO: "neutro",
  SEM_SALDO: "info",
};

const CAMPO =
  "border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-11 w-full rounded-md border px-3 text-base tabular-nums focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

const qtd = (milesimos: number, unidade: string) =>
  `${formatarQuantidade(milesimos / 1000)} ${unidade}`;

/** Milésimos como se digita: "25" ou "2,5" — sem separador de milhar. */
const paraCampo = (milesimos: number) =>
  String(milesimos / 1000).replace(".", ",");

export function SugestaoDeCompras({
  sugestoes,
  unidade,
  podeEditarParametros,
  podeCotar,
  acaoDeCotar,
}: {
  sugestoes: SugestoesDeCompra;
  /** O nome da loja, para o título da lista. */
  unidade: string;
  podeEditarParametros: boolean;
  podeCotar: boolean;
  acaoDeCotar?: (
    estado: EstadoDaCotacao,
    dados: FormData,
  ) => Promise<EstadoDaCotacao>;
}) {
  const router = useRouter();
  const idLista = useId();
  const { linhas, resumo, janelaDias } = sugestoes;

  const [recorte, setRecorte] = useState<Recorte>(
    resumo.comprar > 0 ? "comprar" : "todos",
  );
  // O que a pessoa escreveu em cada campo. Ausente = vale a sugestão.
  const [digitadas, setDigitadas] = useState<Record<string, string>>({});
  // Quem entra na lista. Começa com tudo o que o sistema sugere comprar —
  // menos o que é produzido na casa, que a pessoa inclui se for o caso.
  const [incluidos, setIncluidos] = useState<Set<string>>(
    () =>
      new Set(
        linhas
          .filter((l) => l.situacao === "COMPRAR" && !l.produzidoNaLoja)
          .map((l) => l.insumoId),
      ),
  );
  const [texto, setTexto] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const areaDoTexto = useRef<HTMLTextAreaElement>(null);

  const visiveis = useMemo(
    () =>
      linhas.filter((l) =>
        recorte === "todos"
          ? true
          : recorte === "comprar"
            ? l.situacao === "COMPRAR"
            : l.situacao === "SEM_HISTORICO" || l.situacao === "SEM_SALDO",
      ),
    [linhas, recorte],
  );

  const valorDoCampo = (l: LinhaDaSugestao) =>
    digitadas[l.insumoId] ??
    (l.compraMilesimos !== null ? paraCampo(l.compraMilesimos) : "");

  const escolhidas = linhas
    .filter((l) => incluidos.has(l.insumoId))
    .map((l) => {
      const campo = valorDoCampo(l);
      const lida = lerQuantidade(campo);
      const milesimos = lida.ok ? lida.milesimos : null;
      const mudou = l.insumoId in digitadas && milesimos !== l.compraMilesimos;
      return { linha: l, campo, milesimos, mudou };
    });
  const invalidas = escolhidas.filter((e) => !e.milesimos);
  const prontas = escolhidas.filter((e) => e.milesimos);

  const temCusto = linhas.some((l) => l.custoUnitarioExato !== null);
  const totalEstimado = prontas.reduce(
    (soma, e) =>
      soma +
      (e.linha.custoUnitarioExato !== null
        ? valorDaQuantidade(e.milesimos!, e.linha.custoUnitarioExato)
        : 0),
    0,
  );
  const semCustoNaLista = prontas.filter(
    (e) => e.linha.custoUnitarioExato === null,
  ).length;

  function alternar(insumoId: string) {
    setTexto(null);
    setIncluidos((atual) => {
      const novo = new Set(atual);
      if (novo.has(insumoId)) novo.delete(insumoId);
      else novo.add(insumoId);
      return novo;
    });
  }

  function mudarQuantidade(insumoId: string, valor: string) {
    setTexto(null);
    setDigitadas((atual) => ({ ...atual, [insumoId]: valor }));
    // Escreveu uma quantidade: quer o item na lista.
    if (valor.trim() !== "") {
      setIncluidos((atual) =>
        atual.has(insumoId) ? atual : new Set(atual).add(insumoId),
      );
    }
  }

  function gerarTexto() {
    const hoje = new Date().toLocaleDateString("pt-BR");
    const gerado = listaEmTexto(
      `Lista de compras — ${unidade} — ${hoje}`,
      prontas.map((e) => ({
        nome: e.linha.nome,
        quantidade: formatarQuantidade(e.milesimos! / 1000),
        unidade: e.linha.unidade,
        // A embalagem só acompanha a quantidade que o sistema arredondou
        // para ela; se a pessoa mudou o número, a nota deixaria de ser verdade.
        nota:
          !e.mudou && e.linha.embalagens !== null && e.linha.embalagem
            ? `${e.linha.embalagens} × ${e.linha.embalagem.nome}`
            : undefined,
      })),
    );
    setTexto(gerado);
    setCopiado(false);
    requestAnimationFrame(() => {
      areaDoTexto.current?.focus();
      areaDoTexto.current?.select();
    });
  }

  async function copiar() {
    if (!texto) return;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
    } catch {
      // Sem permissão de área de transferência: o texto fica selecionado
      // para a pessoa copiar com o gesto do aparelho.
      areaDoTexto.current?.focus();
      areaDoTexto.current?.select();
    }
  }

  // ---- Levar para a requisição da loja (Compras) ----
  const emVoo = useRef(false);
  const [estado, despachar, enviando] = useActionState<
    EstadoDaCotacao,
    FormData
  >(async (anterior, dados) => {
    try {
      const resultado: EstadoDaCotacao = acaoDeCotar
        ? await acaoDeCotar(anterior, dados)
        : {};
      if (resultado.cotacaoId) {
        router.push(`/compras/requisicao?rodada=${resultado.cotacaoId}`);
      }
      return resultado;
    } finally {
      emVoo.current = false;
    }
  }, {});

  function levar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (emVoo.current) return;
    emVoo.current = true;
    const dados = new FormData(evento.currentTarget);
    startTransition(() => despachar(dados));
  }

  const paraRequisicao = prontas.map((e) => ({
    insumoId: e.linha.insumoId,
    quantidade: e.campo,
    // A origem viaja com o item: quem revisar a requisição lê de onde saiu o
    // número. Se a pessoa mudou, a conta do sistema não é mais a origem.
    origem: e.mudou ? null : e.linha.memoria.slice(0, 240),
  }));
  const recusadas = new Set(estado.invalidos ?? []);

  return (
    <div className="flex min-w-0 flex-col gap-4 pb-44 md:pb-0">
      {/* ---------------- O resumo e os controles ---------------- */}
      <div className="border-line bg-surface flex min-w-0 flex-col gap-3 rounded-xl border p-4">
        <p className="text-ink text-sm leading-5">
          <strong className="font-semibold tabular-nums">
            {resumo.comprar}
          </strong>{" "}
          para comprar ·{" "}
          <span className="tabular-nums">{resumo.suficiente}</span> com estoque
          suficiente ·{" "}
          <span className="tabular-nums">{resumo.semHistorico}</span> sem
          histórico de consumo ·{" "}
          <span className="tabular-nums">{resumo.semSaldo}</span> nunca{" "}
          {resumo.semSaldo === 1 ? "contado" : "contados"}
        </p>

        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-ink-2 text-sm leading-5 font-semibold">
            Consumo medido nos últimos
          </span>
          <div
            role="group"
            aria-label="Janela de consumo"
            className="flex flex-wrap gap-1.5"
          >
            {JANELAS_DE_CONSUMO.map((dias) => {
              const atual = dias === janelaDias;
              return (
                <Link
                  key={dias}
                  href={
                    dias === PADROES_DE_COMPRA.janelaDias
                      ? "/estoque/compras"
                      : `/estoque/compras?janela=${dias}`
                  }
                  aria-current={atual ? "true" : undefined}
                  className={`focus-visible:outline-accent inline-flex h-11 min-w-14 items-center justify-center gap-1 rounded-md border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 ${
                    atual
                      ? "border-accent bg-accent-sub text-ink"
                      : "border-line-2 bg-surface text-ink-2 hover:bg-surface-2"
                  }`}
                >
                  {atual && <Icone nome="check" tamanho={14} />}
                  {dias} dias
                </Link>
              );
            })}
          </div>
        </div>

        <div
          role="group"
          aria-label="O que mostrar"
          className="flex flex-wrap gap-1.5"
        >
          {(
            [
              ["comprar", `Para comprar (${resumo.comprar})`],
              [
                "sem-historico",
                `Sem histórico ou saldo (${resumo.semHistorico + resumo.semSaldo})`,
              ],
              ["todos", `Todos (${linhas.length})`],
            ] as const
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={recorte === valor}
              onClick={() => setRecorte(valor)}
              className={`focus-visible:outline-accent inline-flex h-11 items-center gap-1 rounded-md border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 ${
                recorte === valor
                  ? "border-accent bg-accent-sub text-ink"
                  : "border-line-2 bg-surface text-ink-2 hover:bg-surface-2"
              }`}
            >
              {recorte === valor && <Icone nome="check" tamanho={14} />}
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {/* ---------------- As linhas ---------------- */}
      {visiveis.length === 0 ? (
        <p className="border-line bg-surface text-ink-2 rounded-xl border px-4 py-6 text-sm leading-5">
          {recorte === "comprar"
            ? "Nada para comprar pela conta do sistema. Veja “Sem histórico ou saldo”: ali estão os insumos que o sistema não consegue avaliar."
            : "Nenhum insumo neste recorte."}
        </p>
      ) : (
        <ul className="flex min-w-0 flex-col gap-3">
          {visiveis.map((l) => (
            <Linha
              key={l.insumoId}
              linha={l}
              incluido={incluidos.has(l.insumoId)}
              aoAlternar={() => alternar(l.insumoId)}
              valor={valorDoCampo(l)}
              mudou={l.insumoId in digitadas}
              aoMudar={(v) => mudarQuantidade(l.insumoId, v)}
              recusada={recusadas.has(l.insumoId)}
              podeEditarParametros={podeEditarParametros}
            />
          ))}
        </ul>
      )}

      {/* ---------------- A lista gerada ---------------- */}
      {texto !== null && (
        <section
          aria-labelledby={`${idLista}-titulo`}
          className="border-line bg-surface min-w-0 scroll-mb-48 rounded-xl border p-4"
        >
          <h2
            id={`${idLista}-titulo`}
            className="text-ink text-base leading-6 font-semibold"
          >
            Lista em texto
          </h2>
          <p className="text-ink-2 mt-1 text-sm leading-5">
            Copie e cole onde quiser. O Tetteo não envia esta lista a nenhum
            fornecedor.
          </p>
          <textarea
            ref={areaDoTexto}
            readOnly
            value={texto}
            rows={Math.min(14, texto.split("\n").length + 1)}
            aria-label="Lista de compras em texto"
            className="border-line-2 bg-surface-2 text-ink mt-3 w-full rounded-md border px-3 py-2 font-mono text-sm leading-5 focus:outline-none"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Botao type="button" onClick={copiar} className="h-11">
              Copiar texto
            </Botao>
            <span role="status" className="text-ok text-sm leading-5">
              {copiado && (
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Icone nome="check" tamanho={16} /> Copiado
                </span>
              )}
            </span>
          </div>
        </section>
      )}

      {/* ---------------- A barra da lista ---------------- */}
      <div className="border-line bg-surface desk:left-[var(--shell-sidebar)] fixed right-0 bottom-0 left-0 z-20 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:sticky md:bottom-4 md:rounded-xl md:border md:p-4 md:shadow-sm">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-ink min-w-0 flex-1 basis-full text-sm leading-5 md:basis-48">
            <strong className="font-semibold tabular-nums">
              {prontas.length}
            </strong>{" "}
            {prontas.length === 1 ? "item na lista" : "itens na lista"}
            {temCusto && prontas.length > 0 && (
              <span className="text-ink-2">
                {" "}
                · cerca de {formatarMoeda(emReais(totalEstimado))} pelo último
                custo
                {semCustoNaLista > 0
                  ? ` (${semCustoNaLista} sem custo ${semCustoNaLista === 1 ? "ficou" : "ficaram"} de fora)`
                  : ""}
              </span>
            )}
            {invalidas.length > 0 && (
              <span className="text-bad block">
                {invalidas.length === 1
                  ? "1 item marcado está sem quantidade."
                  : `${invalidas.length} itens marcados estão sem quantidade.`}{" "}
                Preencha ou desmarque.
              </span>
            )}
          </p>

          {/* No celular os dois botões dividem uma linha só: a barra fica
              presa embaixo e não pode cobrir meia tela. */}
          <div className="flex w-full min-w-0 gap-2 md:w-auto">
            <Botao
              type="button"
              peso={podeCotar && acaoDeCotar ? "secundario" : "primario"}
              onClick={gerarTexto}
              disabled={prontas.length === 0 || invalidas.length > 0}
              className="h-11 min-w-0 flex-1 px-3 text-sm md:flex-none md:px-4 md:text-base"
            >
              Gerar lista em texto
            </Botao>
            {podeCotar && acaoDeCotar && (
              <form
                onSubmit={levar}
                className="flex min-w-0 flex-1 md:flex-none"
              >
                <input
                  type="hidden"
                  name="itens"
                  value={JSON.stringify(paraRequisicao)}
                />
                <Botao
                  type="submit"
                  carregando={enviando}
                  disabled={prontas.length === 0 || invalidas.length > 0}
                  className="h-11 w-full min-w-0 px-3 text-sm md:px-4 md:text-base"
                >
                  Levar para a requisição
                </Botao>
              </form>
            )}
          </div>
        </div>
        {estado.erro && (
          <p role="alert" className="text-bad mt-2 text-sm leading-5">
            {estado.erro}
          </p>
        )}
        {podeCotar && acaoDeCotar && (
          <p className="text-ink-3 mt-2 text-xs leading-[18px] max-md:hidden">
            “Levar para a requisição” põe os itens na requisição desta loja, em
            Compras, para revisão. Nada vai a fornecedor por aqui.
          </p>
        )}
      </div>
    </div>
  );
}

function Linha({
  linha,
  incluido,
  aoAlternar,
  valor,
  mudou,
  aoMudar,
  recusada,
  podeEditarParametros,
}: {
  linha: LinhaDaSugestao;
  incluido: boolean;
  aoAlternar: () => void;
  valor: string;
  mudou: boolean;
  aoMudar: (valor: string) => void;
  recusada: boolean;
  podeEditarParametros: boolean;
}) {
  const id = useId();
  const un = linha.unidade;
  const lida = lerQuantidade(valor);
  const erro = !lida.ok
    ? lida.erro
    : recusada || (incluido && !lida.milesimos)
      ? "Informe a quantidade ou desmarque."
      : undefined;

  const sugerido = linha.compraMilesimos;
  const apoio =
    sugerido === null
      ? "Sem sugestão do sistema: o número, se houver, é seu."
      : mudou && lida.ok && lida.milesimos !== sugerido
        ? `Você mudou. O sistema sugeria ${qtd(sugerido, un)}.`
        : linha.embalagens !== null && linha.embalagem
          ? `Sugerido: ${linha.embalagens} × ${linha.embalagem.nome}`
          : "Sugerido pelo sistema, sem embalagem cadastrada.";

  return (
    <li
      className={`bg-surface min-w-0 rounded-xl border p-4 ${
        incluido ? "border-accent/50" : "border-line"
      }`}
    >
      <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-ink min-w-0 text-base leading-6 font-semibold break-words">
              {linha.nome}
            </h3>
            <Etiqueta tom={TOM[linha.situacao]}>
              {ROTULO_DA_SITUACAO[linha.situacao]}
            </Etiqueta>
          </div>
          <p className="text-ink-3 text-xs leading-[18px]">
            {linha.categoria ?? "Sem categoria"}
          </p>

          {/* A MEMÓRIA: a conta inteira, com os números que ela usou. */}
          <p className="bg-surface-2 text-ink mt-2 rounded-md px-3 py-2 text-sm leading-5 break-words">
            <span className="text-ink-2 font-semibold">Conta: </span>
            {linha.memoria}
          </p>
          {linha.avisos.map((aviso) => (
            <p
              key={aviso}
              className="text-warn mt-1.5 flex items-start gap-1.5 text-sm leading-5"
            >
              <Icone nome="alerta" tamanho={16} className="mt-0.5 flex-none" />
              <span>
                <span className="font-semibold">Atenção: </span>
                {aviso}
              </span>
            </p>
          ))}

          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            <Medida
              rotulo="Consumo"
              valor={
                linha.consumoDiarioMilesimos === null
                  ? "sem histórico"
                  : `${qtd(linha.consumoDiarioMilesimos, un)}/dia`
              }
              apoio={
                linha.consumoDiarioMilesimos === null
                  ? undefined
                  : `média de ${linha.diasMedidos} ${linha.diasMedidos === 1 ? "dia" : "dias"}`
              }
            />
            <Medida
              rotulo="Em estoque"
              valor={
                linha.saldoMilesimos === null
                  ? "nunca contado"
                  : qtd(linha.saldoMilesimos, un)
              }
              apoio={
                linha.diasDeEstoque === null
                  ? undefined
                  : `dá para ${linha.diasDeEstoque} ${linha.diasDeEstoque === 1 ? "dia" : "dias"}`
              }
            />
            <Medida
              rotulo="Mínimo"
              valor={
                linha.minimoMilesimos === null
                  ? "não cadastrado"
                  : qtd(linha.minimoMilesimos, un)
              }
            />
            <Medida
              rotulo="Entrega + cobertura"
              valor={`${linha.prazoEntregaDias} + ${linha.coberturaDias} dias`}
              apoio={
                linha.parametrosProprios.prazo ||
                linha.parametrosProprios.cobertura
                  ? "deste insumo"
                  : "padrão"
              }
            />
          </dl>

          {podeEditarParametros && <Parametros linha={linha} />}
        </div>

        <div className="flex w-full min-w-0 flex-none flex-col gap-2 sm:w-56">
          <label
            htmlFor={`${id}-quantidade`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Comprar
          </label>
          <div className="relative">
            <input
              id={`${id}-quantidade`}
              value={valor}
              onChange={(e) => aoMudar(e.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="—"
              aria-invalid={erro ? true : undefined}
              aria-describedby={`${id}-apoio`}
              className={`${CAMPO} pr-14 text-right ${erro ? "border-bad" : ""}`}
            />
            <span className="text-ink-2 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm font-semibold">
              {un}
            </span>
          </div>
          <span
            id={`${id}-apoio`}
            className={`text-xs leading-[18px] ${erro ? "text-bad" : "text-ink-3"}`}
          >
            {erro ?? apoio}
          </span>
          <label className="has-[:focus-visible]:outline-accent flex min-h-11 cursor-pointer items-center gap-2 rounded-md text-sm leading-5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3">
            <input
              type="checkbox"
              checked={incluido}
              onChange={aoAlternar}
              className="accent-accent size-5"
            />
            <span className="text-ink font-semibold">
              {incluido ? "Na lista" : "Pôr na lista"}
            </span>
          </label>
        </div>
      </div>
    </li>
  );
}

function Medida({
  rotulo,
  valor,
  apoio,
}: {
  rotulo: string;
  valor: string;
  apoio?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-ink-3 text-xs leading-[18px]">{rotulo}</dt>
      <dd className="text-ink text-sm leading-5 font-semibold tabular-nums">
        {valor}
      </dd>
      {apoio && <dd className="text-ink-3 text-xs leading-[18px]">{apoio}</dd>}
    </div>
  );
}

/** Prazo de entrega e cobertura deste insumo, recolhidos até alguém pedir. */
function Parametros({ linha }: { linha: LinhaDaSugestao }) {
  const router = useRouter();
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [prazo, setPrazo] = useState(
    linha.parametrosProprios.prazo ? String(linha.prazoEntregaDias) : "",
  );
  const [cobertura, setCobertura] = useState(
    linha.parametrosProprios.cobertura ? String(linha.coberturaDias) : "",
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="text-accent focus-visible:outline-accent mt-1 inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
      >
        Mudar prazo e cobertura deste insumo
      </button>
    );
  }

  const ler = (texto: string) => {
    const limpo = texto.trim();
    if (limpo === "") return null;
    return /^\d{1,3}$/.test(limpo) ? Number(limpo) : Number.NaN;
  };

  async function salvar() {
    const prazoEntregaDias = ler(prazo);
    const coberturaDias = ler(cobertura);
    if (Number.isNaN(prazoEntregaDias) || Number.isNaN(coberturaDias)) {
      setErro(
        "Use números inteiros de dias, ou deixe em branco para o padrão.",
      );
      return;
    }
    setSalvando(true);
    setErro(null);
    const resposta = await salvarParametrosDeCompraAcao(linha.insumoId, {
      prazoEntregaDias,
      coberturaDias,
    });
    setSalvando(false);
    if (!resposta.ok) {
      setErro(resposta.erro);
      return;
    }
    setAberto(false);
    router.refresh();
  }

  return (
    <div className="border-line mt-3 rounded-lg border p-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${id}-prazo`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Entrega (dias)
          </label>
          <input
            id={`${id}-prazo`}
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
            inputMode="numeric"
            placeholder={String(PADROES_DE_COMPRA.prazoEntregaDias)}
            className={CAMPO}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${id}-cobertura`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Cobertura (dias)
          </label>
          <input
            id={`${id}-cobertura`}
            value={cobertura}
            onChange={(e) => setCobertura(e.target.value)}
            inputMode="numeric"
            placeholder={String(PADROES_DE_COMPRA.coberturaDias)}
            className={CAMPO}
          />
        </div>
      </div>
      <p className="text-ink-3 mt-2 text-xs leading-[18px]">
        Em branco vale o padrão ({PADROES_DE_COMPRA.prazoEntregaDias} dias de
        entrega, {PADROES_DE_COMPRA.coberturaDias} de cobertura). Vale para este
        insumo nesta loja.
      </p>
      {erro && (
        <p role="alert" className="text-bad mt-2 text-sm leading-5">
          {erro}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Botao
          type="button"
          onClick={salvar}
          carregando={salvando}
          className="h-11"
        >
          Salvar
        </Botao>
        <button
          type="button"
          onClick={() => setAberto(false)}
          className={`${estiloDeBotao("fantasma", "medio")} h-11`}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
