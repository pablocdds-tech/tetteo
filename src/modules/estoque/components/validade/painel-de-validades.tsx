"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";
import { emReais } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

import { baixarLoteAcao, registrarLoteAcao } from "../../acoes-da-validade";
import { lerQuantidade } from "../../schemas/conversao";
import {
  classificarValidade,
  DIAS_DE_ALERTA,
  diaPorExtenso,
  lerDia,
} from "../../schemas/validade";
import type { LoteNaTela, ValidadesDaLoja } from "../../services/validades";
import { BuscaDeInsumo, type InsumoDaBusca } from "../busca-de-insumo";

/**
 * AS VALIDADES — o que venceu, o que vence esta semana, o que vence depois.
 *
 * A tela abre pelo que pede ação: vencidos no alto, depois os que vencem em
 * até sete dias. Cada estado vem ESCRITO ("Vencido", "vence em 3 dias") além
 * da cor.
 *
 * ---------------------------------------------------------------------------
 * DAR BAIXA NÃO BAIXA O ESTOQUE.
 *
 * O lote é um aviso. Dar baixa só diz "isto foi resolvido" e tira o lote da
 * lista. Se a mercadoria foi para o lixo, a perda se registra na tela de
 * perdas — e por isso a baixa por descarte leva direto para lá, com o
 * produto, a quantidade e o lugar já preenchidos. Quem registra é a pessoa.
 * ---------------------------------------------------------------------------
 */

const CAMPO =
  "border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-11 w-full rounded-md border px-3 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

const qtd = (milesimos: number, unidade: string) =>
  `${formatarQuantidade(milesimos / 1000)} ${unidade}`;

export function PainelDeValidades({
  validades,
  insumos,
  locais,
  podeRegistrar,
  podeRegistrarPerda,
}: {
  validades: ValidadesDaLoja;
  insumos: InsumoDaBusca[];
  locais: { id: string; nome: string }[];
  /** Anotar lote e dar baixa. */
  podeRegistrar: boolean;
  /** Registrar a perda do que foi descartado (`estoque.contar`). */
  podeRegistrarPerda: boolean;
}) {
  const [anotando, setAnotando] = useState(false);
  const { vencidos, vencendo, depois } = validades;
  const nenhum = vencidos.length + vencendo.length + depois.length === 0;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* ---------------- O resumo ---------------- */}
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
        <Numero
          rotulo="Vencidos"
          valor={vencidos.length}
          apoio={
            validades.valorVencido !== null && vencidos.length > 0
              ? `${formatarMoeda(emReais(validades.valorVencido))} pelo custo médio`
              : vencidos.length === 0
                ? "nenhum lote passou da data"
                : "a data já passou"
          }
          tom={vencidos.length > 0 ? "ruim" : "neutro"}
        />
        <Numero
          rotulo={`Vencem em até ${DIAS_DE_ALERTA} dias`}
          valor={vencendo.length}
          apoio={
            validades.valorVencendo !== null && vencendo.length > 0
              ? `${formatarMoeda(emReais(validades.valorVencendo))} pelo custo médio`
              : vencendo.length === 0
                ? "nada para esta semana"
                : "use primeiro"
          }
          tom={vencendo.length > 0 ? "aviso" : "neutro"}
        />
        <Numero
          rotulo="Vencem depois"
          valor={depois.length}
          apoio="lotes com data mais distante"
          tom="neutro"
        />
      </div>

      {podeRegistrar &&
        (anotando ? (
          <FormularioDeLote
            insumos={insumos}
            locais={locais}
            hoje={validades.hoje}
            aoFechar={() => setAnotando(false)}
          />
        ) : (
          <Botao
            type="button"
            onClick={() => setAnotando(true)}
            className="h-11 self-start"
          >
            Anotar validade
          </Botao>
        ))}

      {nenhum ? (
        <p className="border-line bg-surface text-ink-2 rounded-xl border px-4 py-6 text-sm leading-5">
          Nenhum lote com validade anotado. A data se informa ao lançar o item
          de uma nota de entrada (campo “Validade”, opcional) ou aqui, em
          “Anotar validade”. O Tetteo só avisa do que foi anotado.
        </p>
      ) : (
        <>
          <Grupo
            titulo="Vencidos"
            vazio="Nenhum lote vencido."
            lotes={vencidos}
            podeRegistrar={podeRegistrar}
            podeRegistrarPerda={podeRegistrarPerda}
          />
          <Grupo
            titulo={`Vencem em até ${DIAS_DE_ALERTA} dias`}
            vazio={`Nenhum lote vence nos próximos ${DIAS_DE_ALERTA} dias.`}
            lotes={vencendo}
            podeRegistrar={podeRegistrar}
            podeRegistrarPerda={podeRegistrarPerda}
          />
          <Grupo
            titulo="Vencem depois"
            vazio="Nenhum lote com data mais distante."
            lotes={depois}
            podeRegistrar={podeRegistrar}
            podeRegistrarPerda={podeRegistrarPerda}
          />
        </>
      )}

      <p className="text-ink-3 text-xs leading-[18px]">
        O lote é um aviso, não um saldo: o Tetteo não sabe se ele já foi usado.
        Dê baixa quando o lote acabar. Dar baixa não mexe no estoque — o que foi
        descartado se registra como perda.
      </p>
    </div>
  );
}

function Numero({
  rotulo,
  valor,
  apoio,
  tom,
}: {
  rotulo: string;
  valor: number;
  apoio: string;
  tom: "neutro" | "aviso" | "ruim";
}) {
  return (
    <div className="border-line bg-surface min-w-0 rounded-xl border px-4 py-3">
      <p className="text-ink-2 text-sm leading-5 font-semibold">{rotulo}</p>
      <p
        className={`mt-1 text-[24px] leading-[30px] font-semibold tracking-tight tabular-nums ${
          tom === "ruim"
            ? "text-bad"
            : tom === "aviso"
              ? "text-warn"
              : "text-ink"
        }`}
      >
        {valor} {valor === 1 ? "lote" : "lotes"}
      </p>
      <p className="text-ink-3 mt-0.5 text-xs leading-[18px]">{apoio}</p>
    </div>
  );
}

function Grupo({
  titulo,
  vazio,
  lotes,
  podeRegistrar,
  podeRegistrarPerda,
}: {
  titulo: string;
  vazio: string;
  lotes: LoteNaTela[];
  podeRegistrar: boolean;
  podeRegistrarPerda: boolean;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h2 id={id} className="text-ink text-base leading-6 font-semibold">
        {titulo}
        <span className="text-ink-3 ml-2 text-sm font-normal tabular-nums">
          {lotes.length}
        </span>
      </h2>
      {lotes.length === 0 ? (
        <p className="text-ink-2 mt-1 text-sm leading-5">{vazio}</p>
      ) : (
        <ul className="border-line bg-surface divide-line mt-2 divide-y rounded-xl border">
          {lotes.map((lote) => (
            <Lote
              key={lote.id}
              lote={lote}
              podeRegistrar={podeRegistrar}
              podeRegistrarPerda={podeRegistrarPerda}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

const TOM = { VENCIDO: "ruim", VENCENDO: "aviso", DEPOIS: "neutro" } as const;

function Lote({
  lote,
  podeRegistrar,
  podeRegistrarPerda,
}: {
  lote: LoteNaTela;
  podeRegistrar: boolean;
  podeRegistrarPerda: boolean;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // O atalho da perda: o que o lote já sabe vai preenchido no endereço.
  const perda = new URLSearchParams({
    insumo: lote.insumoId,
    quantidade: String(lote.milesimos / 1000).replace(".", ","),
    motivo: "Validade",
    observacao: `Lote com validade ${diaPorExtenso(lote.venceEm)}`,
    ...(lote.localId ? { local: lote.localId } : {}),
  });

  async function baixar(motivo: "USADO" | "DESCARTADO" | "ERRO") {
    setErro(null);
    setOcupado(motivo);
    const resposta = await baixarLoteAcao(lote.id, motivo);
    if (!resposta.ok) {
      setOcupado(null);
      setErro(resposta.erro);
      return;
    }
    if (motivo === "DESCARTADO" && podeRegistrarPerda) {
      router.push(`/estoque/perdas/nova?${perda.toString()}`);
      return;
    }
    setOcupado(null);
    setAberto(false);
    router.refresh();
  }

  return (
    <li className="min-w-0 px-4 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-52">
          <p className="text-ink text-sm leading-5 font-semibold break-words">
            {lote.insumo}{" "}
            <span className="text-ink-2 font-normal tabular-nums">
              · {qtd(lote.milesimos, lote.unidade)}
            </span>
          </p>
          <p className="text-ink-2 text-sm leading-5 tabular-nums">
            {lote.validade.texto} ({diaPorExtenso(lote.venceEm)})
            {lote.local ? ` · ${lote.local}` : ""}
            {lote.valorCentavos !== null
              ? ` · ${formatarMoeda(emReais(lote.valorCentavos))}`
              : ""}
          </p>
          {(lote.nota || lote.observacao) && (
            <p className="text-ink-3 text-xs leading-[18px] break-words">
              {lote.nota && (
                <>
                  da nota
                  {lote.nota.numero ? ` ${lote.nota.numero}` : ""} de{" "}
                  <Link
                    href={`/estoque/entradas/${lote.nota.id}`}
                    className="text-accent underline underline-offset-2"
                  >
                    {lote.nota.fornecedor}
                  </Link>
                </>
              )}
              {lote.nota && lote.observacao ? " · " : ""}
              {lote.observacao}
            </p>
          )}
        </div>
        <Etiqueta tom={TOM[lote.validade.situacao]}>
          {lote.validade.situacao === "VENCIDO"
            ? "Vencido"
            : lote.validade.situacao === "VENCENDO"
              ? "Vencendo"
              : "No prazo"}
        </Etiqueta>
        {podeRegistrar && !aberto && (
          <button
            type="button"
            onClick={() => setAberto(true)}
            aria-label={`Dar baixa no lote de ${lote.insumo}`}
            className={`${estiloDeBotao("secundario", "medio")} h-11`}
          >
            Dar baixa
          </button>
        )}
      </div>

      {aberto && (
        <div className="border-line bg-surface-2 mt-3 rounded-lg border p-3">
          <p className="text-ink text-sm leading-5 font-semibold">
            O que aconteceu com este lote?
          </p>
          <p className="text-ink-2 mt-0.5 text-sm leading-5">
            A baixa só tira o lote desta lista. O estoque não muda.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Botao
              type="button"
              peso="secundario"
              carregando={ocupado === "USADO"}
              disabled={ocupado !== null}
              onClick={() => baixar("USADO")}
              className="h-11"
            >
              Foi usado ou vendido
            </Botao>
            <Botao
              type="button"
              carregando={ocupado === "DESCARTADO"}
              disabled={ocupado !== null}
              onClick={() => baixar("DESCARTADO")}
              className="h-11"
            >
              {podeRegistrarPerda
                ? "Foi descartado — registrar a perda"
                : "Foi descartado"}
            </Botao>
            <Botao
              type="button"
              peso="fantasma"
              carregando={ocupado === "ERRO"}
              disabled={ocupado !== null}
              onClick={() => baixar("ERRO")}
              className="h-11"
            >
              Foi anotado por engano
            </Botao>
            <button
              type="button"
              onClick={() => setAberto(false)}
              disabled={ocupado !== null}
              className={`${estiloDeBotao("fantasma", "medio")} h-11`}
            >
              Cancelar
            </button>
          </div>
          {podeRegistrarPerda ? (
            <p className="text-ink-3 mt-2 text-xs leading-[18px]">
              “Foi descartado” dá baixa no lote e abre a tela de perda com{" "}
              {qtd(lote.milesimos, lote.unidade)} de {lote.insumo} já
              preenchidos — você confere e registra.
            </p>
          ) : (
            <p className="text-ink-3 mt-2 text-xs leading-[18px]">
              Se foi descartado, peça a quem registra perdas para lançar a
              perda: a baixa do lote não tira do estoque.
            </p>
          )}
          {erro && (
            <p role="alert" className="text-bad mt-2 text-sm leading-5">
              {erro}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function FormularioDeLote({
  insumos,
  locais,
  hoje,
  aoFechar,
}: {
  insumos: InsumoDaBusca[];
  locais: { id: string; nome: string }[];
  hoje: string;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [insumoId, setInsumoId] = useState<string | null>(null);
  const [quantidade, setQuantidade] = useState("");
  const [venceEm, setVenceEm] = useState("");
  const [localId, setLocalId] = useState("");
  const [observacao, setObservacao] = useState("");
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feitos, setFeitos] = useState(0);

  const insumo = insumos.find((i) => i.id === insumoId) ?? null;
  const lida = lerQuantidade(quantidade);
  const milesimos = lida.ok ? lida.milesimos : null;
  const dia = lerDia(venceEm);
  const situacao = dia ? classificarValidade(dia, hoje) : null;

  async function salvar() {
    setTentou(true);
    setErro(null);
    if (!insumo || !milesimos || !dia) {
      setErro(
        !insumo
          ? "Escolha o produto."
          : !milesimos
            ? "Informe a quantidade do lote."
            : "Informe a data de vencimento.",
      );
      return;
    }
    setSalvando(true);
    const resposta = await registrarLoteAcao({
      insumoId: insumo.id,
      localId: localId || null,
      milesimos,
      venceEm: dia,
      observacao: observacao.trim() || null,
    });
    setSalvando(false);
    if (!resposta.ok) {
      setErro(resposta.erro);
      return;
    }
    // Fica aberto para o próximo: quem olha a prateleira anota vários.
    setFeitos((n) => n + 1);
    setInsumoId(null);
    setQuantidade("");
    setObservacao("");
    setTentou(false);
    router.refresh();
  }

  return (
    <form
      noValidate
      onSubmit={(evento) => {
        evento.preventDefault();
        void salvar();
      }}
      className="border-line bg-surface flex min-w-0 flex-col gap-4 rounded-xl border p-4"
    >
      <h2 className="text-ink text-base leading-6 font-semibold">
        Anotar validade
      </h2>

      <BuscaDeInsumo
        rotulo="Produto"
        insumos={insumos}
        valor={insumoId}
        aoEscolher={setInsumoId}
        placeholder="Digite o nome do produto"
        erro={tentou && !insumo ? "Escolha o produto." : undefined}
      />

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor={`${id}-quantidade`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Quantidade do lote
          </label>
          <div className="relative">
            <input
              id={`${id}-quantidade`}
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              className={`${CAMPO} pr-14 text-right tabular-nums`}
            />
            <span className="text-ink-2 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm font-semibold">
              {insumo ? sigla(insumo.rotulo) : ""}
            </span>
          </div>
          {!lida.ok && (
            <span className="text-bad text-sm leading-5">{lida.erro}</span>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor={`${id}-vence`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Vence em
          </label>
          <input
            id={`${id}-vence`}
            type="date"
            value={venceEm}
            onChange={(e) => setVenceEm(e.target.value)}
            className={CAMPO}
          />
          <span className="text-ink-3 text-xs leading-[18px]">
            {situacao
              ? `Este lote ${situacao.texto}.`
              : "A data impressa na embalagem."}
          </span>
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {locais.length > 0 && (
          <div className="flex min-w-0 flex-col gap-1.5">
            <label
              htmlFor={`${id}-local`}
              className="text-ink-2 text-sm leading-5 font-semibold"
            >
              Onde está (opcional)
            </label>
            <select
              id={`${id}-local`}
              value={localId}
              onChange={(e) => setLocalId(e.target.value)}
              className={CAMPO}
            >
              <option value="">Não informar</option>
              {locais.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor={`${id}-observacao`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Observação (opcional)
          </label>
          <input
            id={`${id}-observacao`}
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            maxLength={160}
            placeholder="Ex.: prateleira de cima"
            className={CAMPO}
          />
        </div>
      </div>

      {erro && (
        <p role="alert" className="text-bad text-sm leading-5">
          {erro}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Botao type="submit" carregando={salvando} className="h-11">
          Anotar
        </Botao>
        <button
          type="button"
          onClick={aoFechar}
          className={`${estiloDeBotao("fantasma", "medio")} h-11`}
        >
          Fechar
        </button>
        <span role="status" className="text-sm leading-5">
          {feitos > 0 && (
            <span className="text-ok inline-flex items-center gap-1.5 font-semibold">
              <Icone nome="check" tamanho={16} />
              {feitos === 1 ? "1 lote anotado" : `${feitos} lotes anotados`}
            </span>
          )}
        </span>
      </div>
    </form>
  );
}
