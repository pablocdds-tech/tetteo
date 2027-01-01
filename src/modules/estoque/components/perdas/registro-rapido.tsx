"use client";

import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { Icone } from "@/design-system/icones";
import { emReais, valorDaQuantidade } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

import { registrarPerdaAcao } from "../../acoes-das-perdas";
import { lerQuantidade } from "../../schemas/conversao";
import {
  TIPOS_DE_PERDA,
  type MotivoOferecido,
  type TipoDePerda,
} from "../../schemas/perdas";
import { BuscaDeInsumo } from "../busca-de-insumo";

/**
 * REGISTRAR UMA PERDA EM POUCOS TOQUES.
 *
 * Perda é o registro que ninguém quer fazer: acontece com a mão suja, no meio
 * do serviço, e o prêmio é ver quanto se jogou fora. Cada toque a mais é uma
 * perda a menos anotada — e perda não anotada some do relatório sem sumir do
 * bolso. Então a tela é uma coluna só, na ordem do gesto:
 *
 *   produto (digitando) → quanto → por quê (um botão) → Registrar
 *
 * O LUGAR e o TIPO já vêm escolhidos: o lugar é onde o sistema acha que o
 * produto está, o tipo é "Perda". Só quem precisa mudar toca neles. Depois de
 * salvar, "Registrar outra" guarda o lugar e o tipo — quem está limpando a
 * câmara fria registra cinco vencidos seguidos.
 *
 * O motivo é OBRIGATÓRIO e é um botão, não um texto: "R$ 800 de perda" só
 * irrita; "R$ 500 por validade" conserta alguma coisa.
 */

export type InsumoDaPerda = {
  id: string;
  nome: string;
  categoria: string | null;
  rotulo: string;
  /** `null` para quem não pode ver custos. */
  custoExato: number | null;
  saldos: Record<string, number>;
};

const novaChave = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * O que já vem preenchido quando a tela é aberta por um atalho — hoje, o
 * "registrar perda" de um lote vencido em Validades. Tudo continua editável:
 * o atalho poupa toques, não decide pela pessoa.
 */
export type PerdaInicial = {
  insumoId?: string;
  localId?: string;
  /** Como se digita: "2,5". */
  quantidade?: string;
  motivo?: string;
  observacao?: string;
};

export function RegistroRapidoDePerda({
  insumos,
  locais,
  motivos,
  inicial,
  podeCadastrarMotivos = false,
}: {
  insumos: InsumoDaPerda[];
  locais: { id: string; nome: string }[];
  /** Os motivos ativos da organização, na ordem do cadastro. */
  motivos: MotivoOferecido[];
  inicial?: PerdaInicial;
  podeCadastrarMotivos?: boolean;
}) {
  const idBase = useId();
  const chave = useRef<string | null>(null);
  const enviando = useRef(false);
  const campoDeQuantidade = useRef<HTMLInputElement>(null);

  // O que o atalho trouxe só vale se existir nesta loja e nesta lista.
  const [insumoId, setInsumoId] = useState<string | null>(
    inicial?.insumoId && insumos.some((i) => i.id === inicial.insumoId)
      ? inicial.insumoId
      : null,
  );
  const [quantidade, setQuantidade] = useState(inicial?.quantidade ?? "");
  const [localId, setLocalId] = useState(
    inicial?.localId && locais.some((l) => l.id === inicial.localId)
      ? inicial.localId
      : (locais[0]?.id ?? ""),
  );
  const [tipo, setTipo] = useState<TipoDePerda>("PERDA");
  const [motivo, setMotivo] = useState<string | null>(
    inicial?.motivo && motivos.some((m) => m.nome === inicial.motivo)
      ? inicial.motivo
      : null,
  );
  const [observacao, setObservacao] = useState(inicial?.observacao ?? "");
  const [comObservacao, setComObservacao] = useState(!!inicial?.observacao);
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feita, setFeita] = useState<string | null>(null);
  /** Quantas perdas já foram registradas sem sair da tela. */
  const [seguidas, setSeguidas] = useState(0);

  const insumo = useMemo(
    () => insumos.find((i) => i.id === insumoId) ?? null,
    [insumos, insumoId],
  );
  const lida = lerQuantidade(quantidade);
  const milesimos = lida.ok ? lida.milesimos : null;
  const pedeObservacao =
    motivos.find((m) => m.nome === motivo)?.exigeObservacao ?? false;

  const erroDaQuantidade = !lida.ok
    ? lida.erro
    : tentou && !milesimos
      ? "Informe quanto se perdeu."
      : undefined;

  const valorCentavos =
    insumo && insumo.custoExato !== null && milesimos
      ? valorDaQuantidade(milesimos, insumo.custoExato)
      : null;

  function escolherInsumo(id: string | null) {
    setInsumoId(id);
    if (!id) return;
    // O lugar provável é onde o sistema tem mais deste produto.
    const saldos = insumos.find((i) => i.id === id)?.saldos ?? {};
    const melhor = locais
      .filter((l) => (saldos[l.id] ?? 0) > 0)
      .sort((a, b) => (saldos[b.id] ?? 0) - (saldos[a.id] ?? 0))[0];
    if (melhor) setLocalId(melhor.id);
    // Escolheu o produto: o próximo gesto é digitar a quantidade.
    requestAnimationFrame(() => campoDeQuantidade.current?.focus());
  }

  async function registrar() {
    setTentou(true);
    setErro(null);
    if (enviando.current) return;
    if (!insumo || !milesimos || !localId || !motivo) {
      setErro(
        !insumo
          ? "Escolha o produto."
          : !milesimos
            ? "Informe quanto se perdeu."
            : !motivo
              ? "Toque no motivo."
              : "Escolha de onde saiu.",
      );
      return;
    }
    if (pedeObservacao && observacao.trim().length < 3) {
      setErro(`Em “${motivo}”, escreva o que aconteceu.`);
      return;
    }

    enviando.current = true;
    setSalvando(true);
    chave.current ??= novaChave();
    try {
      const resposta = await registrarPerdaAcao({
        chave: chave.current,
        insumoId: insumo.id,
        localId,
        tipo,
        milesimos,
        motivo,
        observacao: observacao.trim() || null,
      });
      if (!resposta.ok) {
        setErro(resposta.erro);
        return;
      }
      chave.current = null;
      setSeguidas((n) => n + 1);
      setFeita(
        `${formatarQuantidade(milesimos / 1000)} ${sigla(insumo.rotulo)} de ${insumo.nome} · ${motivo}` +
          (valorCentavos !== null
            ? ` · ${formatarMoeda(emReais(valorCentavos))}`
            : ""),
      );
    } catch {
      setErro(
        "Sem resposta do servidor. Toque em Registrar de novo — a perda não será lançada duas vezes.",
      );
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  function outra() {
    // Lugar e tipo ficam: a próxima perda costuma ser do mesmo canto.
    setInsumoId(null);
    setQuantidade("");
    setMotivo(null);
    setObservacao("");
    setComObservacao(false);
    setTentou(false);
    setErro(null);
    setFeita(null);
  }

  if (locais.length === 0) {
    return (
      <p className="border-line bg-surface text-ink-2 rounded-xl border px-4 py-6 text-sm leading-5">
        Esta unidade ainda não tem lugares de estoque cadastrados. Cadastre ao
        menos um antes de registrar perdas.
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
          Perda registrada
        </p>
        <p className="text-ink mt-2 text-[18px] leading-6 font-semibold">
          {feita}
        </p>
        <p className="text-ink-2 mt-1 text-sm leading-5">
          O estoque já foi baixado.
          {seguidas > 1 ? ` ${seguidas} perdas registradas nesta sessão.` : ""}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Botao
            tamanho="grande"
            onClick={outra}
            autoFocus
            className="min-w-0 flex-1 md:flex-none"
          >
            Registrar outra
          </Botao>
          <Link
            href="/estoque/perdas"
            className={estiloDeBotao("secundario", "grande")}
          >
            Ver perdas
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(evento) => {
        evento.preventDefault();
        void registrar();
      }}
      className="flex flex-col gap-6 pb-24 md:pb-0"
    >
      <BuscaDeInsumo
        rotulo="O que se perdeu"
        insumos={insumos}
        valor={insumoId}
        aoEscolher={escolherInsumo}
        localId={localId}
        placeholder="Digite o nome do produto"
        erro={tentou && !insumo ? "Escolha o produto." : undefined}
        // Com o produto já trazido pelo atalho, o foco no campo abriria a
        // busca e esconderia o nome escolhido.
        focarAoMontar={!inicial?.insumoId}
      />

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${idBase}-quantidade`}
          className="text-ink-2 text-sm leading-5 font-semibold"
        >
          Quanto
        </label>
        <div className="relative">
          <input
            id={`${idBase}-quantidade`}
            ref={campoDeQuantidade}
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            onFocus={(e) => e.target.select()}
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            placeholder="0"
            aria-invalid={erroDaQuantidade ? true : undefined}
            aria-describedby={`${idBase}-quantidade-apoio`}
            className={`bg-surface text-ink placeholder:text-ink-3 h-16 w-full rounded-lg border pr-16 pl-3 text-right text-[28px] leading-[34px] font-semibold tabular-nums transition-[border-color,box-shadow] duration-150 focus:outline-none ${
              erroDaQuantidade
                ? "border-bad focus:shadow-[0_0_0_3px_var(--bad-sub)]"
                : "border-line-2 focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-sub)]"
            }`}
          />
          <span className="text-ink-2 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-base font-semibold">
            {insumo ? sigla(insumo.rotulo) : ""}
          </span>
        </div>
        <span
          id={`${idBase}-quantidade-apoio`}
          className={`text-sm leading-5 ${erroDaQuantidade ? "text-bad" : "text-ink-3"}`}
        >
          {erroDaQuantidade ??
            (valorCentavos !== null
              ? `Vale ${formatarMoeda(emReais(valorCentavos))} pelo custo médio.`
              : insumo
                ? `Na unidade do estoque: ${sigla(insumo.rotulo)}.`
                : "Escolha o produto para ver a unidade.")}
        </span>
      </div>

      <GrupoDeBotoes
        legenda="Por quê"
        nome={`${idBase}-motivo`}
        opcoes={motivos.map((m) => ({ valor: m.nome, rotulo: m.nome }))}
        valor={motivo}
        aoEscolher={(m) => {
          setMotivo(m);
          if (motivos.find((o) => o.nome === m)?.exigeObservacao) {
            setComObservacao(true);
          }
        }}
        erro={tentou && !motivo ? "Toque no motivo." : undefined}
        colunas="grid-cols-2 sm:grid-cols-3"
      />
      {podeCadastrarMotivos && (
        <Link
          href="/estoque/perdas/motivos"
          className="text-accent focus-visible:outline-accent -mt-4 inline-flex min-h-11 items-center self-start rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          Mudar a lista de motivos
        </Link>
      )}

      {comObservacao || pedeObservacao ? (
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${idBase}-observacao`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            {pedeObservacao ? "O que aconteceu" : "Observação (opcional)"}
          </label>
          <input
            id={`${idBase}-observacao`}
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            maxLength={160}
            placeholder="Ex.: freezer desligou à noite"
            className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-12 w-full rounded-md border px-3 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setComObservacao(true)}
          className="text-accent focus-visible:outline-accent -my-2 min-h-11 self-start rounded-sm text-left text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          Adicionar observação
        </button>
      )}

      <GrupoDeBotoes
        legenda="O que foi"
        nome={`${idBase}-tipo`}
        opcoes={TIPOS_DE_PERDA.map((t) => ({
          valor: t.valor,
          rotulo: t.rotulo,
          dica: t.dica,
        }))}
        valor={tipo}
        aoEscolher={setTipo}
        colunas="grid-cols-2"
      />

      {locais.length > 1 && (
        <GrupoDeBotoes
          legenda="De onde saiu"
          nome={`${idBase}-local`}
          opcoes={locais.map((l) => ({
            valor: l.id,
            rotulo: l.nome,
            dica:
              insumo && insumo.saldos[l.id] !== undefined
                ? `${formatarQuantidade(insumo.saldos[l.id] / 1000)} ${sigla(insumo.rotulo)} no sistema`
                : undefined,
          }))}
          valor={localId}
          aoEscolher={setLocalId}
          colunas="grid-cols-2 sm:grid-cols-3"
        />
      )}

      {erro && (
        <p
          role="alert"
          className="bg-bad-sub text-bad rounded-md px-3 py-2 text-sm leading-5"
        >
          {erro}
        </p>
      )}

      {/* No celular o botão fica preso embaixo: a lista de motivos é mais alta
          que a tela, e procurar o "Registrar" rolando é um toque perdido. */}
      <div className="border-line bg-surface desk:left-[var(--shell-sidebar)] fixed right-0 bottom-0 left-0 z-20 flex gap-3 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:static md:border-0 md:bg-transparent md:p-0">
        <Botao
          type="submit"
          tamanho="grande"
          carregando={salvando}
          className="min-w-0 flex-1 md:flex-none"
        >
          Registrar perda
        </Botao>
        <Link
          href="/estoque/perdas"
          className={`${estiloDeBotao("secundario", "grande")} max-md:hidden`}
        >
          Cancelar
        </Link>
      </div>
    </form>
  );
}

/**
 * Um grupo de rádios que parece uma grade de botões.
 *
 * São rádios de verdade por baixo: o grupo tem nome, anda pelas setas e o
 * leitor de tela diz "3 de 9". O que está escolhido ganha borda, fundo E um
 * sinal de "certo" — a cor sozinha não conta a quem não a distingue.
 */
function GrupoDeBotoes<T extends string>({
  legenda,
  nome,
  opcoes,
  valor,
  aoEscolher,
  erro,
  colunas,
}: {
  legenda: string;
  nome: string;
  opcoes: { valor: T; rotulo: string; dica?: string }[];
  valor: T | null;
  aoEscolher: (valor: T) => void;
  erro?: string;
  colunas: string;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-ink-2 text-sm leading-5 font-semibold">
        {legenda}
      </legend>
      <div className={`mt-1.5 grid gap-2 ${colunas}`}>
        {opcoes.map((opcao) => {
          const marcado = opcao.valor === valor;
          return (
            <label
              key={opcao.valor}
              className={`has-[:focus-visible]:outline-accent flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm leading-5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3 ${
                marcado
                  ? "border-accent bg-accent-sub text-ink font-semibold"
                  : "border-line-2 bg-surface text-ink hover:bg-surface-2"
              }`}
            >
              <input
                type="radio"
                name={nome}
                value={opcao.valor}
                checked={marcado}
                onChange={() => aoEscolher(opcao.valor)}
                className="sr-only"
              />
              <span className="min-w-0 flex-1">
                <span className="block">{opcao.rotulo}</span>
                {opcao.dica && (
                  <span className="text-ink-3 block text-xs leading-[18px] font-normal">
                    {opcao.dica}
                  </span>
                )}
              </span>
              {marcado && (
                <Icone
                  nome="check"
                  tamanho={16}
                  className="text-accent flex-none"
                />
              )}
            </label>
          );
        })}
      </div>
      {erro && (
        <p role="alert" className="text-bad mt-1.5 text-sm leading-5">
          {erro}
        </p>
      )}
    </fieldset>
  );
}
