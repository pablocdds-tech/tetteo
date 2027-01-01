"use client";

import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { Icone } from "@/design-system/icones";
import { emReais, percentualDe } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade, lerNumeroBr } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

import { registrarProducaoAcao } from "../../acoes-da-producao";
import { lerQuantidade } from "../../schemas/conversao";
import {
  aceitaPorQuantidade,
  calcularProducao,
  type CriterioDeCusto,
  type UnidadeDeMedida,
} from "../../schemas/producao";
import { BuscaDeInsumo } from "../busca-de-insumo";

/**
 * REGISTRAR UMA PRODUÇÃO.
 *
 * A tela faz três perguntas, na ordem em que a cozinha pensa: o que entrou na
 * panela, o que saiu dela, e (se alguém sabe) quanto devia ter rendido. A
 * resposta aparece AO VIVO embaixo: rendimento, custo total e custo por quilo
 * de cada saída — calculados pela mesma função que o servidor usa para
 * gravar (`schemas/producao.ts`). O número que a pessoa vê antes de tocar em
 * "Registrar" é o que vai para o estoque.
 *
 * O que é raro fica recolhido: "perdido fora do normal" só aparece em quem
 * toca nele, e a divisão do custo por percentual só quando há mais de uma
 * saída. A maioria das produções é uma linha de cada lado.
 *
 * DUPLO TOQUE: a chave do lote nasce no aparelho, uma por formulário, e vai
 * junto em toda tentativa. Um `ref` segura o segundo toque; se a rede cair e
 * a pessoa tentar de novo, o servidor reconhece a chave e não baixa em dobro.
 */

export type InsumoDaProducao = {
  id: string;
  nome: string;
  categoria: string | null;
  unidade: UnidadeDeMedida;
  rotulo: string;
  /** `null` para quem não pode ver custos. */
  custoExato: number | null;
  saldos: Record<string, number>;
};

type LinhaDeEntrada = {
  chave: number;
  insumoId: string | null;
  quantidade: string;
  perda: string;
  comPerda: boolean;
};

type LinhaDeSaida = {
  chave: number;
  insumoId: string | null;
  quantidade: string;
  /** Percentual do custo, quando a divisão é por peso informado. */
  peso: string;
};

const CAMPO =
  "bg-surface text-ink placeholder:text-ink-3 h-12 w-full rounded-md border px-3 text-right text-base tabular-nums transition-[border-color,box-shadow] duration-150 focus:outline-none";
const CAMPO_OK =
  "border-line-2 focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-sub)]";
const CAMPO_RUIM = "border-bad focus:shadow-[0_0_0_3px_var(--bad-sub)]";

const qtd = (milesimos: number, rotulo: string) =>
  `${formatarQuantidade(milesimos / 1000)} ${sigla(rotulo)}`;

/** Uma chave que o servidor aceita (`CHAVE_DE_LOTE`): letras, números e hífen. */
const novaChave = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export function FormularioDeProducao({
  insumos,
  locais,
  verCustos,
}: {
  insumos: InsumoDaProducao[];
  locais: { id: string; nome: string }[];
  verCustos: boolean;
}) {
  const idBase = useId();
  const sequencia = useRef(2);
  const chaveDoLote = useRef<string | null>(null);
  const enviando = useRef(false);

  const [localId, setLocalId] = useState(locais[0]?.id ?? "");
  const [descricao, setDescricao] = useState("");
  const [entradas, setEntradas] = useState<LinhaDeEntrada[]>([
    { chave: 0, insumoId: null, quantidade: "", perda: "", comPerda: false },
  ]);
  const [saidas, setSaidas] = useState<LinhaDeSaida[]>([
    { chave: 1, insumoId: null, quantidade: "", peso: "" },
  ]);
  const [esperado, setEsperado] = useState("");
  const [porPeso, setPorPeso] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feita, setFeita] = useState<{
    resumo: string;
    alemDoSaldo: string[];
  } | null>(null);

  const porId = useMemo(
    () => new Map(insumos.map((i) => [i.id, i])),
    [insumos],
  );

  // Um insumo só pode aparecer uma vez na produção inteira: nem duas linhas
  // do mesmo cru, nem o mesmo insumo entrando e saindo.
  const usados = useMemo(
    () =>
      new Set(
        [...entradas, ...saidas]
          .map((l) => l.insumoId)
          .filter((v): v is string => v !== null),
      ),
    [entradas, saidas],
  );

  // --- a leitura do que foi digitado ---------------------------------------
  const leitura = useMemo(() => {
    const errosDeEntrada = new Map<number, string>();
    const errosDeSaida = new Map<number, string>();

    const lidasDeEntrada = entradas.map((linha) => {
      const insumo = linha.insumoId ? porId.get(linha.insumoId) : undefined;
      const quantidade = lerQuantidade(linha.quantidade);
      const perda = linha.comPerda
        ? lerQuantidade(linha.perda)
        : ({ ok: true, milesimos: 0 } as const);

      if (!quantidade.ok) errosDeEntrada.set(linha.chave, quantidade.erro);
      else if (!perda.ok) errosDeEntrada.set(linha.chave, perda.erro);
      else if ((perda.milesimos ?? 0) > (quantidade.milesimos ?? 0)) {
        errosDeEntrada.set(
          linha.chave,
          "O perdido não pode ser maior do que o que entrou.",
        );
      }

      return {
        linha,
        insumo,
        milesimos: quantidade.ok ? quantidade.milesimos : null,
        perdaMilesimos: perda.ok ? (perda.milesimos ?? 0) : 0,
      };
    });

    const lidasDeSaida = saidas.map((linha) => {
      const insumo = linha.insumoId ? porId.get(linha.insumoId) : undefined;
      const quantidade = lerQuantidade(linha.quantidade);
      if (!quantidade.ok) errosDeSaida.set(linha.chave, quantidade.erro);

      const peso = linha.peso.trim() === "" ? null : lerNumeroBr(linha.peso);
      if (peso === undefined || (peso !== null && peso < 0)) {
        errosDeSaida.set(linha.chave, "Informe o percentual como número.");
      }
      return {
        linha,
        insumo,
        milesimos: quantidade.ok ? quantidade.milesimos : null,
        // Centésimos de ponto percentual: só a proporção importa.
        peso: typeof peso === "number" ? Math.round(peso * 100) : null,
      };
    });

    return { lidasDeEntrada, lidasDeSaida, errosDeEntrada, errosDeSaida };
  }, [entradas, saidas, porId]);

  const entradasProntas = leitura.lidasDeEntrada.filter(
    (e) => e.insumo && e.milesimos !== null && e.milesimos > 0,
  );
  const saidasProntas = leitura.lidasDeSaida.filter(
    (s) => s.insumo && s.milesimos !== null && s.milesimos > 0,
  );

  // Saídas em unidades diferentes (quilo e unidade) não se somam: ali a
  // divisão do custo SÓ pode ser pelo percentual informado.
  const exigePeso =
    saidasProntas.length > 1 &&
    !aceitaPorQuantidade(
      saidasProntas.map((s) => ({ unidade: s.insumo!.unidade })),
    );
  const criterio: CriterioDeCusto =
    saidasProntas.length > 1 && (porPeso || exigePeso)
      ? "POR_PESO"
      : "POR_QUANTIDADE";

  const esperadoLido = esperado.trim() === "" ? null : lerNumeroBr(esperado);
  const esperadoInvalido =
    esperadoLido === undefined ||
    (typeof esperadoLido === "number" &&
      (esperadoLido <= 0 || esperadoLido > 1000));
  const rendimentoEsperadoBps =
    typeof esperadoLido === "number" && !esperadoInvalido
      ? Math.round(esperadoLido * 100)
      : null;

  // --- a conta, ao vivo ----------------------------------------------------
  const conta = useMemo(() => {
    if (entradasProntas.length === 0 || saidasProntas.length === 0) return null;
    return calcularProducao({
      entradas: entradasProntas.map((e) => ({
        insumoId: e.insumo!.id,
        unidade: e.insumo!.unidade,
        milesimos: e.milesimos!,
        custoExato: e.insumo!.custoExato ?? 0,
        perdaMilesimos: Math.min(e.perdaMilesimos, e.milesimos!),
      })),
      saidas: saidasProntas.map((s) => ({
        insumoId: s.insumo!.id,
        unidade: s.insumo!.unidade,
        milesimos: s.milesimos!,
        peso: s.peso,
      })),
      criterio,
      rendimentoEsperadoBps,
    });
    // As listas "prontas" são derivadas de `leitura`; é ela que muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leitura, criterio, rendimentoEsperadoBps]);

  const incompletas =
    leitura.lidasDeEntrada.some(
      (e) => !e.insumo || e.milesimos === null || e.milesimos === 0,
    ) ||
    leitura.lidasDeSaida.some(
      (s) => !s.insumo || s.milesimos === null || s.milesimos === 0,
    );
  const temErroDeCampo =
    leitura.errosDeEntrada.size > 0 ||
    leitura.errosDeSaida.size > 0 ||
    esperadoInvalido;

  // O que o sistema acha que há no lugar, para avisar antes de gravar.
  const alemDoSaldo = entradasProntas.filter(
    (e) => (e.insumo!.saldos[localId] ?? 0) < e.milesimos!,
  );

  async function registrar() {
    setTentou(true);
    setErro(null);
    if (enviando.current) return;
    if (!localId) {
      setErro("Escolha onde a produção foi feita.");
      return;
    }
    if (incompletas || temErroDeCampo) {
      setErro(
        "Preencha o produto e a quantidade de cada linha, ou remova a linha que sobrou.",
      );
      return;
    }
    if (!conta || !conta.ok) {
      setErro(conta?.erro ?? "Informe o que entrou e o que saiu.");
      return;
    }

    enviando.current = true;
    setSalvando(true);
    chaveDoLote.current ??= novaChave();

    try {
      const resposta = await registrarProducaoAcao({
        chave: chaveDoLote.current,
        localId,
        descricao: descricao.trim() || null,
        observacao: null,
        rendimentoEsperadoBps,
        criterio,
        entradas: entradasProntas.map((e) => ({
          insumoId: e.insumo!.id,
          milesimos: e.milesimos!,
          perdaMilesimos: e.perdaMilesimos,
        })),
        saidas: saidasProntas.map((s) => ({
          insumoId: s.insumo!.id,
          milesimos: s.milesimos!,
          peso: criterio === "POR_PESO" ? (s.peso ?? 0) : null,
        })),
      });

      if (!resposta.ok) {
        setErro(resposta.erro);
        return;
      }

      setFeita({
        resumo: saidasProntas
          .map(
            (s) =>
              `${qtd(s.milesimos!, s.insumo!.rotulo)} de ${s.insumo!.nome}`,
          )
          .join(", "),
        alemDoSaldo: resposta.dados.alemDoSaldo,
      });
      // A próxima produção é outro lote.
      chaveDoLote.current = null;
    } catch {
      // A rede caiu no meio. A chave fica: tentar de novo não baixa em dobro.
      setErro(
        "Sem resposta do servidor. Toque em Registrar de novo — a produção não será lançada duas vezes.",
      );
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  function recomecar() {
    setDescricao("");
    setEntradas([
      {
        chave: sequencia.current++,
        insumoId: null,
        quantidade: "",
        perda: "",
        comPerda: false,
      },
    ]);
    setSaidas([
      { chave: sequencia.current++, insumoId: null, quantidade: "", peso: "" },
    ]);
    setEsperado("");
    setPorPeso(false);
    setTentou(false);
    setErro(null);
    setFeita(null);
  }

  if (locais.length === 0) {
    return (
      <p className="border-line bg-surface text-ink-2 rounded-xl border px-4 py-6 text-sm leading-5">
        Esta unidade ainda não tem lugares de estoque cadastrados. Cadastre ao
        menos um (por exemplo, Cozinha) antes de registrar produções.
      </p>
    );
  }

  if (feita) {
    return (
      <div
        role="status"
        className="border-line bg-surface rounded-xl border p-5"
      >
        <p className="text-ok flex items-center gap-2 text-sm leading-5 font-semibold">
          <Icone nome="check" tamanho={18} />
          Produção registrada
        </p>
        <p className="text-ink mt-2 text-[18px] leading-6 font-semibold">
          {feita.resumo}
        </p>
        <p className="text-ink-2 mt-1 text-sm leading-5">
          O estoque do que entrou já baixou e o do que saiu já subiu, com o
          custo transferido.
        </p>
        {feita.alemDoSaldo.length > 0 && (
          <p className="bg-warn-sub text-warn mt-3 rounded-md px-3 py-2 text-sm leading-5">
            Atenção: o sistema tinha menos do que foi usado de{" "}
            {feita.alemDoSaldo.join(", ")}. O saldo ficou negativo — vale
            conferir na próxima contagem.
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <Botao tamanho="grande" onClick={recomecar} autoFocus>
            Registrar outra
          </Botao>
          <Link
            href="/estoque/producao"
            className={estiloDeBotao("secundario", "grande")}
          >
            Ver produções
          </Link>
        </div>
      </div>
    );
  }

  const producao = conta?.ok ? conta.producao : null;
  const custoDaSaida = (insumoId: string) =>
    producao?.saidas.find((s) => s.insumoId === insumoId) ?? null;

  return (
    <form
      noValidate
      onSubmit={(evento) => {
        evento.preventDefault();
        void registrar();
      }}
      className="flex flex-col gap-8"
    >
      {/* ---- onde e o quê ------------------------------------------------ */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${idBase}-local`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Onde foi feita
          </label>
          <select
            id={`${idBase}-local`}
            value={localId}
            onChange={(e) => setLocalId(e.target.value)}
            className={`bg-surface text-ink h-12 w-full rounded-md border px-3 text-base focus:outline-none ${CAMPO_OK}`}
          >
            {locais.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nome}
              </option>
            ))}
          </select>
          <span className="text-ink-3 text-xs leading-[18px]">
            O que entrou sai deste lugar, e o que saiu fica nele.
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${idBase}-descricao`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Nome da produção{" "}
            <span className="text-ink-3 font-normal">(opcional)</span>
          </label>
          <input
            id={`${idBase}-descricao`}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            maxLength={120}
            placeholder="Ex.: Carne de sol da semana"
            className={`bg-surface text-ink placeholder:text-ink-3 h-12 w-full rounded-md border px-3 text-base focus:outline-none ${CAMPO_OK}`}
          />
        </div>
      </div>

      {/* ---- o que entrou ------------------------------------------------ */}
      <section aria-labelledby={`${idBase}-entrou`}>
        <h2
          id={`${idBase}-entrou`}
          className="text-ink text-[18px] leading-6 font-semibold"
        >
          O que entrou
        </h2>
        <p className="text-ink-3 mt-1 text-sm leading-5">
          O insumo cru e quanto dele foi usado.
        </p>

        <ul className="mt-3 flex flex-col gap-3">
          {entradas.map((linha, indice) => {
            const lida = leitura.lidasDeEntrada[indice];
            const insumo = lida.insumo;
            const erroDaLinha =
              leitura.errosDeEntrada.get(linha.chave) ??
              (tentou && !insumo
                ? "Escolha o produto."
                : tentou && !lida.milesimos
                  ? "Informe a quantidade."
                  : undefined);
            const trocar = (parte: Partial<LinhaDeEntrada>) =>
              setEntradas((atual) =>
                atual.map((l) =>
                  l.chave === linha.chave ? { ...l, ...parte } : l,
                ),
              );
            const saldo = insumo ? insumo.saldos[localId] : undefined;

            return (
              <li
                key={linha.chave}
                className="border-line bg-surface rounded-xl border p-3 md:p-4"
              >
                <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_11rem_3rem] md:items-end">
                  <BuscaDeInsumo
                    rotulo={`Produto que entrou${entradas.length > 1 ? ` (${indice + 1})` : ""}`}
                    insumos={insumos}
                    valor={linha.insumoId}
                    aoEscolher={(id) => trocar({ insumoId: id })}
                    ocultar={usados}
                    localId={localId}
                    placeholder="Ex.: carne de sol crua"
                  />
                  <CampoDeQuantidade
                    id={`${idBase}-e-${linha.chave}`}
                    rotulo="Quantidade"
                    valor={linha.quantidade}
                    aoMudar={(v) => trocar({ quantidade: v })}
                    sufixo={insumo ? sigla(insumo.rotulo) : ""}
                    invalido={!!erroDaLinha}
                  />
                  {entradas.length > 1 && (
                    <BotaoRemover
                      rotulo={`Remover ${insumo?.nome ?? "esta linha"}`}
                      aoClicar={() =>
                        setEntradas((atual) =>
                          atual.filter((l) => l.chave !== linha.chave),
                        )
                      }
                    />
                  )}
                </div>

                {insumo && (
                  <p className="text-ink-3 mt-2 text-xs leading-[18px]">
                    {saldo === undefined
                      ? "Sem saldo registrado neste lugar."
                      : `No sistema, neste lugar: ${qtd(saldo, insumo.rotulo)}.`}
                    {verCustos && insumo.custoExato !== null && (
                      <>
                        {" "}
                        {insumo.custoExato > 0
                          ? `Custo médio: ${formatarMoeda(insumo.custoExato / 10_000)} por ${sigla(insumo.rotulo)}.`
                          : "Sem custo cadastrado."}
                      </>
                    )}
                  </p>
                )}

                {linha.comPerda ? (
                  <div className="border-line mt-3 grid gap-3 border-t pt-3 md:grid-cols-[minmax(0,1fr)_11rem_3rem] md:items-end">
                    <p className="text-ink-2 text-sm leading-5">
                      <span className="text-ink font-semibold">
                        Perdido fora do normal
                      </span>
                      <br />
                      Queimou, caiu, estragou. Sai do custo do produto e vira
                      perda. O que encolhe ao cozinhar não entra aqui.
                    </p>
                    <CampoDeQuantidade
                      id={`${idBase}-p-${linha.chave}`}
                      rotulo="Quanto se perdeu"
                      valor={linha.perda}
                      aoMudar={(v) => trocar({ perda: v })}
                      sufixo={insumo ? sigla(insumo.rotulo) : ""}
                      invalido={leitura.errosDeEntrada.has(linha.chave)}
                    />
                    <BotaoRemover
                      rotulo="Tirar a perda"
                      aoClicar={() => trocar({ comPerda: false, perda: "" })}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => trocar({ comPerda: true })}
                    className="text-accent focus-visible:outline-accent mt-1 min-h-11 rounded-sm text-left text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
                  >
                    Perdeu algo fora do normal?
                  </button>
                )}

                {erroDaLinha && (
                  <p role="alert" className="text-bad mt-2 text-sm leading-5">
                    {erroDaLinha}
                  </p>
                )}
              </li>
            );
          })}
        </ul>

        <BotaoAdicionar
          aoClicar={() =>
            setEntradas((atual) => [
              ...atual,
              {
                chave: sequencia.current++,
                insumoId: null,
                quantidade: "",
                perda: "",
                comPerda: false,
              },
            ])
          }
        >
          Outro insumo que entrou
        </BotaoAdicionar>
      </section>

      {/* ---- o que saiu -------------------------------------------------- */}
      <section aria-labelledby={`${idBase}-saiu`}>
        <h2
          id={`${idBase}-saiu`}
          className="text-ink text-[18px] leading-6 font-semibold"
        >
          O que saiu
        </h2>
        <p className="text-ink-3 mt-1 text-sm leading-5">
          O que ficou pronto, pesado ou contado depois do preparo.
        </p>

        <ul className="mt-3 flex flex-col gap-3">
          {saidas.map((linha, indice) => {
            const lida = leitura.lidasDeSaida[indice];
            const insumo = lida.insumo;
            const erroDaLinha =
              leitura.errosDeSaida.get(linha.chave) ??
              (tentou && !insumo
                ? "Escolha o produto."
                : tentou && !lida.milesimos
                  ? "Informe a quantidade."
                  : undefined);
            const trocar = (parte: Partial<LinhaDeSaida>) =>
              setSaidas((atual) =>
                atual.map((l) =>
                  l.chave === linha.chave ? { ...l, ...parte } : l,
                ),
              );
            const calculada = insumo ? custoDaSaida(insumo.id) : null;

            return (
              <li
                key={linha.chave}
                className="border-line bg-surface rounded-xl border p-3 md:p-4"
              >
                <div
                  className={`grid gap-3 md:items-end ${
                    criterio === "POR_PESO"
                      ? "md:grid-cols-[minmax(0,1fr)_11rem_9rem_3rem]"
                      : "md:grid-cols-[minmax(0,1fr)_11rem_3rem]"
                  }`}
                >
                  <BuscaDeInsumo
                    rotulo={`Produto que saiu${saidas.length > 1 ? ` (${indice + 1})` : ""}`}
                    insumos={insumos}
                    valor={linha.insumoId}
                    aoEscolher={(id) => trocar({ insumoId: id })}
                    ocultar={usados}
                    placeholder="Ex.: carne de sol preparada"
                  />
                  <CampoDeQuantidade
                    id={`${idBase}-s-${linha.chave}`}
                    rotulo="Quantidade"
                    valor={linha.quantidade}
                    aoMudar={(v) => trocar({ quantidade: v })}
                    sufixo={insumo ? sigla(insumo.rotulo) : ""}
                    invalido={!!erroDaLinha}
                  />
                  {criterio === "POR_PESO" && (
                    <CampoDeQuantidade
                      id={`${idBase}-w-${linha.chave}`}
                      rotulo="Parte do custo"
                      valor={linha.peso}
                      aoMudar={(v) => trocar({ peso: v })}
                      sufixo="%"
                      invalido={false}
                    />
                  )}
                  {saidas.length > 1 && (
                    <BotaoRemover
                      rotulo={`Remover ${insumo?.nome ?? "esta linha"}`}
                      aoClicar={() =>
                        setSaidas((atual) =>
                          atual.filter((l) => l.chave !== linha.chave),
                        )
                      }
                    />
                  )}
                </div>

                {verCustos && calculada && insumo && (
                  <p className="text-ink mt-2 text-sm leading-5">
                    <strong className="font-semibold tabular-nums">
                      {formatarMoeda(calculada.custoUnitarioExato / 10_000)} por{" "}
                      {sigla(insumo.rotulo)}
                    </strong>
                    <span className="text-ink-3">
                      {" "}
                      · {formatarMoeda(emReais(calculada.custoCentavos))} no
                      total
                    </span>
                  </p>
                )}

                {erroDaLinha && (
                  <p role="alert" className="text-bad mt-2 text-sm leading-5">
                    {erroDaLinha}
                  </p>
                )}
              </li>
            );
          })}
        </ul>

        <BotaoAdicionar
          aoClicar={() =>
            setSaidas((atual) => [
              ...atual,
              {
                chave: sequencia.current++,
                insumoId: null,
                quantidade: "",
                peso: "",
              },
            ])
          }
        >
          Outra saída (bife, isca, apara…)
        </BotaoAdicionar>

        {saidas.length > 1 && (
          <div className="mt-2">
            {exigePeso ? (
              <p className="text-ink-2 text-sm leading-5">
                As saídas se medem em unidades diferentes, então diga que parte
                do custo vai para cada uma.
              </p>
            ) : (
              <label className="text-ink flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5">
                <input
                  type="checkbox"
                  checked={porPeso}
                  onChange={(e) => setPorPeso(e.target.checked)}
                  className="accent-accent size-5 flex-none"
                />
                <span>
                  Dividir o custo por percentual
                  <span className="text-ink-3 block text-xs leading-[18px]">
                    Sem marcar, o custo é dividido pela quantidade de cada
                    saída.
                  </span>
                </span>
              </label>
            )}
          </div>
        )}
      </section>

      {/* ---- o rendimento esperado --------------------------------------- */}
      <div className="max-w-xs">
        <CampoDeQuantidade
          id={`${idBase}-esperado`}
          rotulo="Rendimento esperado (opcional)"
          valor={esperado}
          aoMudar={setEsperado}
          sufixo="%"
          invalido={esperadoInvalido}
          ajuda="Se a ficha diz que 10 kg viram 6 kg, é 60."
        />
      </div>

      {/* ---- o resultado, ao vivo ---------------------------------------- */}
      <section
        aria-labelledby={`${idBase}-resultado`}
        aria-live="polite"
        className="border-line bg-surface rounded-xl border"
      >
        <h2
          id={`${idBase}-resultado`}
          className="border-line text-ink border-b px-4 py-3 text-[16px] leading-6 font-semibold"
        >
          Resultado
        </h2>

        {!producao ? (
          <p className="text-ink-3 px-4 py-5 text-sm leading-5">
            {conta && !conta.ok
              ? conta.erro
              : "Preencha o que entrou e o que saiu para ver o rendimento e o custo."}
          </p>
        ) : (
          <dl className="divide-line divide-y">
            <LinhaDoResultado
              termo="Rendimento"
              valor={
                producao.rendimentoBps === null
                  ? "—"
                  : `${percentualDe(producao.rendimentoBps)}%`
              }
              apoio={
                producao.rendimentoBps === null
                  ? "O que entrou e o que saiu não se medem igual (peso e unidade), então não há percentual."
                  : producao.desvioBps === null
                    ? "Do que foi para o produto, quanto virou saída."
                    : `Esperado ${percentualDe(rendimentoEsperadoBps!)}% · ${
                        producao.desvioBps === 0
                          ? "exatamente o esperado"
                          : `${percentualDe(Math.abs(producao.desvioBps))} p.p. ${
                              producao.desvioBps > 0 ? "acima" : "abaixo"
                            } do esperado`
                      }`
              }
              tom={
                producao.desvioBps !== null && producao.desvioBps < 0
                  ? "aviso"
                  : "normal"
              }
            />
            {verCustos && (
              <>
                <LinhaDoResultado
                  termo="Custo dos insumos"
                  valor={formatarMoeda(
                    emReais(producao.custoDosInsumosCentavos),
                  )}
                />
                {producao.custoDaPerdaCentavos > 0 && (
                  <LinhaDoResultado
                    termo="Perda fora do normal"
                    valor={`− ${formatarMoeda(emReais(producao.custoDaPerdaCentavos))}`}
                    apoio="Sai do custo do produto e aparece em Perdas."
                    tom="aviso"
                  />
                )}
                <LinhaDoResultado
                  termo="Custo do que saiu"
                  valor={formatarMoeda(emReais(producao.custoTotalCentavos))}
                  destaque
                />
                {saidasProntas.map((s) => {
                  const calculada = custoDaSaida(s.insumo!.id);
                  if (!calculada) return null;
                  return (
                    <LinhaDoResultado
                      key={s.insumo!.id}
                      termo={s.insumo!.nome}
                      valor={`${formatarMoeda(calculada.custoUnitarioExato / 10_000)} por ${sigla(s.insumo!.rotulo)}`}
                      apoio={`${qtd(s.milesimos!, s.insumo!.rotulo)} · ${formatarMoeda(emReais(calculada.custoCentavos))}`}
                    />
                  );
                })}
              </>
            )}
          </dl>
        )}

        {producao && verCustos && producao.insumosSemCusto.length > 0 && (
          <p className="bg-warn-sub text-warn border-line border-t px-4 py-3 text-sm leading-5">
            Sem custo cadastrado:{" "}
            {producao.insumosSemCusto
              .map((id) => porId.get(id)?.nome ?? "insumo")
              .join(", ")}
            . O custo do que saiu está menor do que o real.
          </p>
        )}
        {alemDoSaldo.length > 0 && (
          <p className="bg-warn-sub text-warn border-line border-t px-4 py-3 text-sm leading-5">
            O sistema tem menos do que isso neste lugar:{" "}
            {alemDoSaldo
              .map(
                (e) =>
                  `${e.insumo!.nome} (${qtd(e.insumo!.saldos[localId] ?? 0, e.insumo!.rotulo)})`,
              )
              .join(", ")}
            . Dá para registrar assim mesmo; o saldo fica negativo até a próxima
            contagem.
          </p>
        )}
      </section>

      {erro && (
        <p
          role="alert"
          className="bg-bad-sub text-bad rounded-md px-3 py-2 text-sm leading-5"
        >
          {erro}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Botao
          type="submit"
          tamanho="grande"
          carregando={salvando}
          className="min-w-0 flex-1 md:flex-none"
        >
          Registrar produção
        </Botao>
        <Link
          href="/estoque/producao"
          className={estiloDeBotao("secundario", "grande")}
        >
          Cancelar
        </Link>
      </div>
    </form>
  );
}

function CampoDeQuantidade({
  id,
  rotulo,
  valor,
  aoMudar,
  sufixo,
  invalido,
  ajuda,
}: {
  id: string;
  rotulo: string;
  valor: string;
  aoMudar: (valor: string) => void;
  sufixo: string;
  invalido: boolean;
  ajuda?: string;
}) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-ink-2 text-sm leading-5 font-semibold"
      >
        {rotulo}
      </label>
      <div className="relative">
        <input
          id={id}
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
          onFocus={(e) => e.target.select()}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-invalid={invalido ? true : undefined}
          aria-describedby={ajuda ? `${id}-ajuda` : undefined}
          className={`${CAMPO} ${sufixo ? "pr-12" : ""} ${invalido ? CAMPO_RUIM : CAMPO_OK}`}
        />
        {sufixo && (
          <span className="text-ink-2 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm font-semibold">
            {sufixo}
          </span>
        )}
      </div>
      {ajuda && (
        <span id={`${id}-ajuda`} className="text-ink-3 text-xs leading-[18px]">
          {ajuda}
        </span>
      )}
    </div>
  );
}

function BotaoRemover({
  rotulo,
  aoClicar,
}: {
  rotulo: string;
  aoClicar: () => void;
}) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      className="text-ink-2 hover:bg-surface-2 hover:text-ink focus-visible:outline-accent inline-flex h-12 items-center justify-center rounded-md px-3 text-sm leading-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 md:h-12"
    >
      <span className="md:sr-only">{rotulo}</span>
      <span aria-hidden className="hidden text-[20px] leading-none md:inline">
        ×
      </span>
    </button>
  );
}

function BotaoAdicionar({
  aoClicar,
  children,
}: {
  aoClicar: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      className="border-line-2 text-ink hover:bg-surface-2 focus-visible:outline-accent mt-3 inline-flex min-h-11 items-center gap-2 rounded-md border border-dashed px-4 text-sm leading-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-3"
    >
      <span aria-hidden className="text-[18px] leading-none">
        +
      </span>
      {children}
    </button>
  );
}

function LinhaDoResultado({
  termo,
  valor,
  apoio,
  destaque = false,
  tom = "normal",
}: {
  termo: string;
  valor: string;
  apoio?: string;
  destaque?: boolean;
  tom?: "normal" | "aviso";
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3">
      <dt className="text-ink-2 min-w-0 text-sm leading-5">{termo}</dt>
      <dd
        className={`text-right tabular-nums ${
          destaque
            ? "text-ink text-[20px] leading-7 font-semibold"
            : `text-base leading-6 font-semibold ${tom === "aviso" ? "text-warn" : "text-ink"}`
        }`}
      >
        {valor}
      </dd>
      {apoio && (
        <dd className="text-ink-3 w-full text-xs leading-[18px]">{apoio}</dd>
      )}
    </div>
  );
}
