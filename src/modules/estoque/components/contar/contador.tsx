"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Botao } from "@/design-system/botao";
import { Icone } from "@/design-system/icones";
import { formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

import { enviarContagemAcao, registrarItemAcao } from "../../acoes-da-contagem";
import { converterParcelas } from "../../schemas/conversao";
import type {
  EscritaDoItem,
  Folha,
  ItemDaFolha,
  ResultadoDaEscrita,
} from "../../services/folha";

import {
  enfileirar,
  esperaDaTentativa,
  gravarFila,
  itensPendentes,
  lerFila,
  novaChave,
  retirar,
  type EscritaPendente,
} from "./fila";
import { prepararUsoSemRede } from "./sem-rede";
import {
  acrescentarPesagem,
  andar,
  lerRascunho,
  mudou,
  passoDe,
  rascunhoDoItem,
  situacaoDoItem,
  type Rascunho,
} from "./rascunho";

/**
 * CONTAR — a tela de quem está na prateleira.
 *
 * Feita para uma pessoa em pé dentro de uma câmara fria, com uma mão ocupada
 * e o sinal indo e voltando. Cada decisão de desenho sai daí:
 *
 *   UM ITEM POR VEZ. A tela mostra um produto e pergunta quanto tem. Número,
 *   Enter, próximo produto. Uma lista de oitenta campos exige rolar, achar a
 *   linha e acertar um alvo pequeno com o dedo gelado.
 *
 *   O QUE A PESSOA VÊ, NÃO O QUE O SISTEMA GUARDA. Fardo fechado, bisnaga,
 *   saco de porções: cada embalagem tem o seu campo, e a conta é da tela.
 *   Ninguém faz 2 × 12 + 5 de cabeça.
 *
 *   SALVA SOZINHO, UM ITEM DE CADA VEZ. Não existe "salvar a folha". Andou
 *   para o próximo, o anterior está gravado — ou na fila, esperando o sinal,
 *   e a tela diz qual dos dois sem enfeitar.
 *
 *   EM BRANCO NÃO É ZERO. "Não contei", "acabou" e "não achei" são três
 *   coisas, com três botões. Nenhum campo nasce com zero.
 *
 *   SEM DINHEIRO NA TELA. Quem conta não recebe custo nem divergência; numa
 *   contagem cega, nem o saldo do sistema. Não é a tela que esconde — o
 *   servidor não manda.
 */

const qtd = (milesimos: number) => formatarQuantidade(milesimos / 1000);

type Filtro = "todos" | "pendentes" | "contados" | "atencao";

/** O que acontece com a escrita de um item enquanto ela não está gravada. */
type Andamento =
  | { tipo: "SALVANDO" }
  | { tipo: "NA_FILA" }
  | { tipo: "ERRO"; motivo: string }
  | { tipo: "CONFLITO"; noServidor: ItemDaFolha };

// ---------------------------------------------------------------------------
// A preferência de avançar sozinho — guardada no aparelho, não na conta
// ---------------------------------------------------------------------------

const CHAVE_AVANCO = "tetteo:contagem:avancar";
const ouvintes = new Set<() => void>();

function assinarAvanco(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  window.addEventListener("storage", ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
    window.removeEventListener("storage", ouvinte);
  };
}
function lerAvanco() {
  try {
    return window.localStorage.getItem(CHAVE_AVANCO) !== "nao";
  } catch {
    return true;
  }
}
function gravarAvanco(ligado: boolean) {
  try {
    window.localStorage.setItem(CHAVE_AVANCO, ligado ? "sim" : "nao");
  } catch {
    // Sem armazenamento, a preferência vale só enquanto a tela está aberta.
  }
  ouvintes.forEach((o) => o());
}

// ---------------------------------------------------------------------------

export function Contador({
  folha,
  fuso,
  usuarioNome,
}: {
  folha: Folha;
  /** O fuso da loja, para a hora de "salvo às 10:05". */
  fuso: string;
  usuarioNome: string;
}) {
  const router = useRouter();
  const contagemId = folha.id;
  const emRecontagem = folha.status === "RECONTAGEM";

  const hora = useMemo(
    () =>
      new Intl.DateTimeFormat("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: fuso,
      }),
    [fuso],
  );

  const [itens, setItens] = useState<ItemDaFolha[]>(folha.itens);
  // O que o SERVIDOR confirmou de cada item. A tela mostra na hora o que a
  // pessoa contou; se a escrita for recusada, é para cá que o item volta —
  // senão a lista afirmaria um número que nunca foi gravado.
  const confirmados = useRef(new Map(folha.itens.map((i) => [i.insumoId, i])));
  // Itens da recontagem que já foram confirmados nesta sessão.
  const reconfirmados = useRef(new Set<string>());
  const [rascunhos, setRascunhos] = useState<Record<string, Rascunho>>(() =>
    Object.fromEntries(folha.itens.map((i) => [i.insumoId, rascunhoDoItem(i)])),
  );
  const [andamentos, setAndamentos] = useState<Record<string, Andamento>>({});
  const [erros, setErros] = useState<
    Record<string, { texto: string; chaveDoCampo: string | null }>
  >({});

  // Quais itens a pessoa pode contar agora. Na recontagem, só os pedidos.
  const contaveis = useMemo(() => itens.filter((i) => !i.travado), [itens]);

  const primeiroPendente = () => {
    const alvo =
      contaveis.find((i) =>
        emRecontagem ? i.recontar : i.milesimos === null && i.marcacao === null,
      ) ?? contaveis[0];
    return alvo?.insumoId ?? null;
  };
  const [atualId, setAtualId] = useState<string | null>(primeiroPendente);
  const [tela, setTela] = useState<"contar" | "lista" | "revisar">("contar");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busca, setBusca] = useState("");
  const [maisAberto, setMaisAberto] = useState(false);

  const avancar = useSyncExternalStore(assinarAvanco, lerAvanco, () => true);

  // ---- A fila e a conexão ----
  const filaRef = useRef<EscritaPendente[]>([]);
  const emVoo = useRef<string | null>(null);
  const processando = useRef(false);
  const tentativas = useRef(0);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pendentesNaFila, setPendentesNaFila] = useState(0);
  const [semSinal, setSemSinal] = useState(false);
  const [filaSoNaTela, setFilaSoNaTela] = useState(false);

  const trocarFila = useCallback(
    (nova: EscritaPendente[]) => {
      filaRef.current = nova;
      setPendentesNaFila(itensPendentes(nova));
      // O aparelho recusou guardar (modo privado, disco cheio): o que não
      // subiu só existe enquanto esta página estiver aberta, e a tela avisa.
      setFilaSoNaTela(!gravarFila(contagemId, nova) && nova.length > 0);
    },
    [contagemId],
  );

  const aplicarResposta = useCallback(
    (insumoId: string, resposta: ResultadoDaEscrita) => {
      if (resposta.situacao === "RECUSADO") {
        // Não gravou: o item volta ao que o servidor tem. O que a pessoa
        // digitou continua nos campos, para ela tentar de novo.
        const anterior = confirmados.current.get(insumoId);
        if (anterior) {
          setItens((lista) =>
            lista.map((i) => (i.insumoId === insumoId ? anterior : i)),
          );
        }
        setAndamentos((a) => ({
          ...a,
          [insumoId]: { tipo: "ERRO", motivo: resposta.motivo },
        }));
        return;
      }
      if (resposta.situacao === "CONFLITO") {
        // Outra pessoa gravou antes: o que vale, por enquanto, é o dela.
        confirmados.current.set(insumoId, resposta.item);
        setItens((lista) =>
          lista.map((i) => (i.insumoId === insumoId ? resposta.item : i)),
        );
        setAndamentos((a) => ({
          ...a,
          [insumoId]: { tipo: "CONFLITO", noServidor: resposta.item },
        }));
        return;
      }
      // Gravado (ou repetido): o item passa a ser o que o servidor devolveu.
      confirmados.current.set(insumoId, resposta.item);
      setItens((lista) =>
        lista.map((i) => (i.insumoId === insumoId ? resposta.item : i)),
      );
      setAndamentos((a) => {
        const { [insumoId]: _feito, ...resto } = a;
        void _feito;
        return resto;
      });
    },
    [],
  );

  const processar = useCallback(async () => {
    if (processando.current) return;
    processando.current = true;
    try {
      while (filaRef.current.length > 0) {
        const proxima = filaRef.current[0];
        const insumoId = proxima.escrita.insumoId;
        emVoo.current = proxima.escrita.chave;
        setAndamentos((a) => ({ ...a, [insumoId]: { tipo: "SALVANDO" } }));

        let resposta: ResultadoDaEscrita;
        try {
          resposta = await registrarItemAcao(contagemId, proxima.escrita);
        } catch {
          // A escrita não chegou (ou a resposta não voltou). Fica na fila com
          // a MESMA chave: se o servidor gravou, ele reconhece a repetida.
          emVoo.current = null;
          tentativas.current += 1;
          setSemSinal(true);
          setAndamentos((a) => {
            const marcados = { ...a };
            for (const p of filaRef.current) {
              marcados[p.escrita.insumoId] = { tipo: "NA_FILA" };
            }
            return marcados;
          });
          if (relogio.current) clearTimeout(relogio.current);
          relogio.current = setTimeout(
            () => void processar(),
            esperaDaTentativa(tentativas.current),
          );
          return;
        }

        emVoo.current = null;
        tentativas.current = 0;
        setSemSinal(false);
        trocarFila(retirar(filaRef.current, proxima.escrita.chave));
        aplicarResposta(insumoId, resposta);
      }
    } finally {
      processando.current = false;
    }
  }, [aplicarResposta, contagemId, trocarFila]);

  // Ao abrir: retoma o que ficou no aparelho de uma sessão anterior. É leitura
  // de algo de fora do React (o armazenamento do aparelho), e é para isso que
  // um efeito existe.
  useEffect(() => {
    const guardada = lerFila(contagemId);
    if (guardada.length > 0) {
      filaRef.current = guardada;
      setPendentesNaFila(itensPendentes(guardada));
      setAndamentos((a) => {
        const marcados = { ...a };
        for (const p of guardada)
          marcados[p.escrita.insumoId] = { tipo: "NA_FILA" };
        return marcados;
      });
      void processar();
    }

    // Deixa a folha pronta para reabrir sem rede (câmara fria, depósito).
    void prepararUsoSemRede();

    const aoVoltar = () => void processar();
    const aoCair = () => setSemSinal(true);
    window.addEventListener("online", aoVoltar);
    window.addEventListener("offline", aoCair);
    return () => {
      window.removeEventListener("online", aoVoltar);
      window.removeEventListener("offline", aoCair);
      if (relogio.current) clearTimeout(relogio.current);
    };
  }, [contagemId, processar]);

  // Fechar a aba com escrita na fila pergunta antes — mesmo guardada no
  // aparelho, ela só sobe quando esta página voltar a abrir.
  useEffect(() => {
    if (pendentesNaFila === 0) return;
    const aoSair = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = "";
    };
    window.addEventListener("beforeunload", aoSair);
    return () => window.removeEventListener("beforeunload", aoSair);
  }, [pendentesNaFila]);

  // ---- O item em foco ----
  const indiceAtual = contaveis.findIndex((i) => i.insumoId === atualId);
  const atual = indiceAtual >= 0 ? contaveis[indiceAtual] : null;
  const rascunhoAtual = atual ? rascunhos[atual.insumoId] : null;

  const primeiroCampo = useRef<HTMLInputElement>(null);
  // O foco vai para o campo assim que o item troca — no mesmo gesto do toque
  // em "Próximo", que é o que faz o teclado do celular continuar aberto.
  useLayoutEffect(() => {
    if (tela !== "contar") return;
    primeiroCampo.current?.focus({ preventScroll: true });
  }, [atualId, tela]);

  const mudarRascunho = (insumoId: string, novo: Rascunho) => {
    setRascunhos((r) => ({ ...r, [insumoId]: novo }));
    setErros((e) => {
      if (!e[insumoId]) return e;
      const { [insumoId]: _limpo, ...resto } = e;
      void _limpo;
      return resto;
    });
  };

  /** Monta a escrita, aplica na tela na hora e põe na fila. */
  const escrever = (
    item: ItemDaFolha,
    dados: Pick<
      EscritaDoItem,
      "acao" | "parcelas" | "aConfirmar" | "avariadoMilesimos" | "observacao"
    >,
    opcoes: { forcar?: boolean; base?: EscritaDoItem["base"] } = {},
  ) => {
    const escrita: EscritaDoItem = {
      insumoId: item.insumoId,
      chave: novaChave(),
      base: opcoes.base ?? {
        milesimos: item.milesimos,
        marcacao: item.marcacao,
      },
      forcar: opcoes.forcar ?? false,
      ...dados,
    };

    // A tela já mostra o que a pessoa contou — com a marca de "salvando", não
    // de "salvo". O total é o mesmo cálculo que o servidor vai refazer.
    const conversao =
      dados.acao === "CONTAR"
        ? converterParcelas(dados.parcelas, item.apresentacoes)
        : null;
    const otimista: ItemDaFolha = {
      ...item,
      milesimos:
        dados.acao === "CONTAR" && conversao?.ok
          ? conversao.totalMilesimos
          : null,
      marcacao:
        dados.acao === "NAO_LOCALIZADO"
          ? "NAO_LOCALIZADO"
          : dados.acao === "CONTAR" && dados.aConfirmar
            ? "A_CONFIRMAR"
            : null,
      parcelas: conversao?.ok
        ? conversao.parcelas.map((p) => ({
            apresentacaoId: p.apresentacaoId,
            rotulo: p.rotulo,
            milesimos: p.milesimos,
          }))
        : [],
      avariadoMilesimos:
        dados.acao === "LIMPAR" ? null : dados.avariadoMilesimos,
      observacao: dados.acao === "LIMPAR" ? null : dados.observacao,
      contadoPor: dados.acao === "LIMPAR" ? null : usuarioNome,
      contadoEm: dados.acao === "LIMPAR" ? null : new Date().toISOString(),
    };
    setItens((lista) =>
      lista.map((i) => (i.insumoId === item.insumoId ? otimista : i)),
    );
    setRascunhos((r) => ({ ...r, [item.insumoId]: rascunhoDoItem(otimista) }));
    setAndamentos((a) => ({ ...a, [item.insumoId]: { tipo: "SALVANDO" } }));

    trocarFila(
      enfileirar(
        filaRef.current,
        { contagemId, escrita, criadaEm: Date.now() },
        emVoo.current,
      ),
    );
    void processar();
  };

  /**
   * Grava o item em foco, se houver o que gravar.
   * @returns `false` quando um campo não pôde ser lido — e aí não se avança.
   */
  const salvarAtual = () => {
    if (!atual || !rascunhoAtual) return true;
    const leitura = lerRascunho(rascunhoAtual, atual);
    if (!leitura.ok) {
      setErros((e) => ({
        ...e,
        [atual.insumoId]: {
          texto: leitura.erro,
          chaveDoCampo: leitura.chaveDoCampo,
        },
      }));
      return false;
    }
    // NA RECONTAGEM, CONFIRMAR O MESMO NÚMERO TAMBÉM É RECONTAR. Quem recontou
    // e achou os mesmos 42 kg precisa que isso fique gravado — senão o envio
    // recusa com "falta recontar" um item que foi recontado.
    const confirmaRecontagem =
      emRecontagem &&
      atual.recontar &&
      !leitura.vazio &&
      !reconfirmados.current.has(atual.insumoId);
    if (confirmaRecontagem) reconfirmados.current.add(atual.insumoId);

    if (!mudou(leitura, rascunhoAtual, atual) && !confirmaRecontagem) {
      // Campos apagados num item já contado não "descontam" a contagem:
      // voltam a mostrar o que está gravado.
      if (leitura.vazio) mudarRascunho(atual.insumoId, rascunhoDoItem(atual));
      return true;
    }
    escrever(atual, {
      acao: "CONTAR",
      parcelas: leitura.parcelas,
      aConfirmar: rascunhoAtual.aConfirmar,
      avariadoMilesimos: leitura.avariadoMilesimos,
      observacao: rascunhoAtual.observacao.trim() || null,
    });
    return true;
  };

  const irPara = (insumoId: string | null) => {
    setAtualId(insumoId);
    setMaisAberto(false);
    setTela("contar");
  };

  /** O próximo item: na ordem da folha, pulando os já contados se pedido. */
  const proximoDe = (indice: number, soPendentes: boolean) => {
    for (let passo = 1; passo <= contaveis.length; passo++) {
      const candidato = contaveis[indice + passo];
      if (!candidato) break;
      const pendente = emRecontagem
        ? !candidato.contadoEm
        : candidato.milesimos === null && candidato.marcacao === null;
      if (!soPendentes || pendente) return candidato.insumoId;
    }
    return null;
  };

  const seguir = () => {
    if (!salvarAtual()) return;
    const proximo = proximoDe(indiceAtual, false);
    if (proximo) irPara(proximo);
    else setTela("revisar");
  };

  const voltar = () => {
    if (!salvarAtual()) return;
    const anterior = contaveis[indiceAtual - 1];
    if (anterior) irPara(anterior.insumoId);
  };

  const marcarZero = () => {
    if (!atual) return;
    escrever(atual, {
      acao: "CONTAR",
      parcelas: [],
      aConfirmar: false,
      avariadoMilesimos: null,
      observacao: rascunhoAtual?.observacao.trim() || null,
    });
    if (avancar) {
      const proximo = proximoDe(indiceAtual, false);
      if (proximo) irPara(proximo);
      else setTela("revisar");
    }
  };

  const marcarNaoLocalizado = () => {
    if (!atual) return;
    escrever(atual, {
      acao: "NAO_LOCALIZADO",
      parcelas: [],
      aConfirmar: false,
      avariadoMilesimos: null,
      observacao: rascunhoAtual?.observacao.trim() || null,
    });
    if (avancar) {
      const proximo = proximoDe(indiceAtual, false);
      if (proximo) irPara(proximo);
      else setTela("revisar");
    }
  };

  const limparAtual = () => {
    if (!atual) return;
    escrever(atual, {
      acao: "LIMPAR",
      parcelas: [],
      aConfirmar: false,
      avariadoMilesimos: null,
      observacao: null,
    });
    setMaisAberto(false);
  };

  // ---- Conflito: outra pessoa gravou este item enquanto eu contava ----
  const ficarComODoServidor = (insumoId: string, noServidor: ItemDaFolha) => {
    setItens((lista) =>
      lista.map((i) => (i.insumoId === insumoId ? noServidor : i)),
    );
    setRascunhos((r) => ({ ...r, [insumoId]: rascunhoDoItem(noServidor) }));
    setAndamentos((a) => {
      const { [insumoId]: _resolvido, ...resto } = a;
      void _resolvido;
      return resto;
    });
  };

  const usarOMeu = (item: ItemDaFolha, noServidor: ItemDaFolha) => {
    const rascunho = rascunhos[item.insumoId];
    const leitura = lerRascunho(rascunho, item);
    if (!leitura.ok) return;
    escrever(
      item,
      leitura.vazio
        ? {
            acao: "NAO_LOCALIZADO",
            parcelas: [],
            aConfirmar: false,
            avariadoMilesimos: null,
            observacao: rascunho.observacao.trim() || null,
          }
        : {
            acao: "CONTAR",
            parcelas: leitura.parcelas,
            aConfirmar: rascunho.aConfirmar,
            avariadoMilesimos: leitura.avariadoMilesimos,
            observacao: rascunho.observacao.trim() || null,
          },
      {
        forcar: true,
        base: {
          milesimos: noServidor.milesimos,
          marcacao: noServidor.marcacao,
        },
      },
    );
  };

  // ---- Os números do progresso ----
  const resumo = useMemo(() => {
    const contados = itens.filter((i) => i.milesimos !== null).length;
    const naoLocalizados = itens.filter(
      (i) => i.marcacao === "NAO_LOCALIZADO",
    ).length;
    return {
      total: itens.length,
      contados,
      zerados: itens.filter((i) => i.milesimos === 0).length,
      naoLocalizados,
      aConfirmar: itens.filter((i) => i.marcacao === "A_CONFIRMAR").length,
      pendentes: itens.length - contados - naoLocalizados,
      resolvidos: contados + naoLocalizados,
      aRecontar: itens.filter((i) => i.recontar).length,
    };
  }, [itens]);

  const percentual =
    resumo.total === 0
      ? 0
      : Math.round((resumo.resolvidos / resumo.total) * 100);

  // ---- A lista filtrada ----
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const visiveis = itens.filter((i) => {
    if (termo && !i.nome.toLocaleLowerCase("pt-BR").includes(termo))
      return false;
    if (filtro === "pendentes")
      return i.milesimos === null && i.marcacao === null;
    if (filtro === "contados") return i.milesimos !== null;
    if (filtro === "atencao") return i.marcacao !== null || i.recontar;
    return true;
  });

  // Escritas que o servidor recusou, ou que bateram com a de outra pessoa.
  const naoResolvidos = itens.filter((i) => {
    const a = andamentos[i.insumoId];
    return a?.tipo === "ERRO" || a?.tipo === "CONFLITO";
  });
  const semResolver = naoResolvidos.length;

  // ---- Enviar ----
  const enviando = useRef(false);
  const [envio, setEnvio] = useState<"PARADO" | "ENVIANDO">("PARADO");
  const [erroDoEnvio, setErroDoEnvio] = useState<string | null>(null);
  const [cienteDosPendentes, setCienteDosPendentes] = useState(false);

  const enviar = async () => {
    // A trava é um `ref`: vale já no segundo toque de um toque duplo, antes
    // de o React redesenhar o botão como desabilitado.
    if (enviando.current) return;
    if (filaRef.current.length > 0) return;
    // Conflito ou recusa sem resolver: o que a tela mostra não é o que o
    // servidor tem, e enviar assim mandaria para a conferência outro número.
    if (semResolver > 0) return;
    enviando.current = true;
    setEnvio("ENVIANDO");
    setErroDoEnvio(null);
    try {
      const resposta = await enviarContagemAcao(contagemId);
      if (!resposta.ok) {
        setErroDoEnvio(resposta.erro);
        return;
      }
      router.refresh();
    } catch {
      setErroDoEnvio(
        "Sem conexão agora. Nada foi perdido: tente enviar de novo quando o sinal voltar.",
      );
    } finally {
      enviando.current = false;
      setEnvio("PARADO");
    }
  };

  const idBusca = useId();

  if (itens.length === 0) {
    return (
      <p className="border-line bg-surface text-ink-2 rounded-xl border px-4 py-6 text-center">
        Esta contagem não tem itens.
      </p>
    );
  }

  const estadoDaConexao = semSinal
    ? pendentesNaFila > 0
      ? `Sem sinal · ${pendentesNaFila} ${pendentesNaFila === 1 ? "item aguardando" : "itens aguardando"}`
      : "Sem sinal"
    : pendentesNaFila > 0
      ? "Salvando…"
      : "Tudo salvo";

  return (
    <div className="desk:grid desk:grid-cols-[minmax(300px,2fr)_3fr] desk:items-start desk:gap-6 pb-28">
      {/* ---------------- Progresso e conexão ---------------- */}
      <div className="bg-paper desk:col-span-2 sticky top-[var(--shell-header)] z-30 -mx-4 px-4 pt-1 pb-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-ink min-w-0 text-sm leading-5">
            <span className="font-semibold tabular-nums">
              {resumo.resolvidos} de {resumo.total}
            </span>{" "}
            <span className="text-ink-2">
              {emRecontagem ? "· recontagem" : "itens"}
            </span>
          </p>
          <p
            role="status"
            className={`inline-flex flex-none items-center gap-1.5 text-xs leading-[18px] font-semibold ${
              semSinal
                ? "text-warn"
                : pendentesNaFila > 0
                  ? "text-ink-2"
                  : "text-ok"
            }`}
          >
            <Icone
              nome={
                semSinal
                  ? "sem-sinal"
                  : pendentesNaFila > 0
                    ? "atualizar"
                    : "check"
              }
              tamanho={14}
            />
            {estadoDaConexao}
          </p>
        </div>
        <div
          className="bg-surface-3 mt-2 h-2 overflow-hidden rounded-full"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={resumo.total}
          aria-valuenow={resumo.resolvidos}
          aria-label="Itens contados"
        >
          <div
            className="bg-accent h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none"
            style={{ width: `${percentual}%` }}
          />
        </div>
        {filaSoNaTela && (
          <p className="text-warn mt-2 text-xs leading-[18px]">
            Este aparelho não deixou guardar a contagem que está sem sinal. Não
            feche esta página até aparecer “Tudo salvo”.
          </p>
        )}

        {/* No celular, a troca entre contar e ver a lista. */}
        <div className="desk:hidden mt-3 grid grid-cols-2 gap-2" role="tablist">
          {(
            [
              ["contar", "Contar"],
              ["lista", `Lista (${resumo.total})`],
            ] as const
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              role="tab"
              aria-selected={
                tela === valor || (valor === "contar" && tela === "revisar")
              }
              onClick={() => {
                if (valor === "lista" && !salvarAtual()) return;
                setTela(valor);
              }}
              className={`h-11 rounded-md text-sm font-semibold transition-colors duration-150 ${
                tela === valor || (valor === "contar" && tela === "revisar")
                  ? "bg-accent-sub text-accent"
                  : "bg-surface text-ink-2 border-line-2 border"
              }`}
            >
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {/* ---------------- A lista ---------------- */}
      <section
        aria-label="Itens da contagem"
        className={`${tela === "lista" ? "" : "desk:block hidden"} desk:sticky desk:top-[calc(var(--shell-header)+5.5rem)] desk:max-h-[calc(100vh-var(--shell-header)-12rem)] desk:overflow-y-auto min-w-0`}
      >
        <label htmlFor={idBusca} className="sr-only">
          Buscar item
        </label>
        <div className="relative">
          <Icone
            nome="lupa"
            className="text-ink-3 pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          />
          <input
            id={idBusca}
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar item"
            autoComplete="off"
            className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-11 w-full rounded-md border pr-3 pl-10 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
          />
        </div>

        <div
          className="mt-2 flex flex-wrap gap-2"
          role="group"
          aria-label="Filtrar itens"
        >
          {(
            [
              ["todos", "Todos", resumo.total],
              ["pendentes", "Pendentes", resumo.pendentes],
              ["contados", "Contados", resumo.contados],
              [
                "atencao",
                "Com marcação",
                resumo.naoLocalizados + resumo.aConfirmar + resumo.aRecontar,
              ],
            ] as const
          ).map(([valor, rotulo, quantos]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={filtro === valor}
              onClick={() => setFiltro(valor)}
              className={`h-11 rounded-full border px-3 text-sm font-semibold tabular-nums transition-colors duration-150 ${
                filtro === valor
                  ? "border-accent bg-accent-sub text-accent"
                  : "border-line-2 bg-surface text-ink-2"
              }`}
            >
              {rotulo} {quantos}
            </button>
          ))}
        </div>

        {visiveis.length === 0 ? (
          <p className="text-ink-2 mt-4 text-sm leading-5">
            {termo
              ? `Nenhum item com “${busca.trim()}”.`
              : filtro === "pendentes"
                ? "Nenhum item pendente. Tudo foi contado ou marcado."
                : "Nenhum item neste filtro."}
          </p>
        ) : (
          <ul className="border-line bg-surface divide-line mt-3 divide-y rounded-xl border">
            {visiveis.map((item) => {
              const situacao = situacaoDoItem(item);
              const andamento = andamentos[item.insumoId];
              const emFoco = item.insumoId === atualId && tela !== "lista";
              return (
                <li key={item.insumoId}>
                  <button
                    type="button"
                    disabled={item.travado}
                    onClick={() => {
                      if (!salvarAtual()) return;
                      irPara(item.insumoId);
                    }}
                    aria-current={emFoco ? "true" : undefined}
                    className={`flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors duration-150 disabled:cursor-default ${
                      emFoco ? "bg-accent-sub" : "hover:bg-surface-2"
                    }`}
                  >
                    <MarcaDaSituacao tipo={situacao.tipo} />
                    <span className="min-w-0 flex-1">
                      <span className="text-ink block truncate text-sm leading-5 font-medium">
                        {item.nome}
                      </span>
                      <span
                        className={`block truncate text-xs leading-[18px] ${
                          situacao.tipo === "PENDENTE"
                            ? "text-ink-3"
                            : "text-ink-2"
                        }`}
                      >
                        {item.recontar ? "Recontar · " : ""}
                        {situacao.texto}
                        {andamento?.tipo === "NA_FILA" && " · aguardando sinal"}
                        {andamento?.tipo === "SALVANDO" && " · salvando"}
                        {andamento?.tipo === "ERRO" && " · não salvou"}
                        {andamento?.tipo === "CONFLITO" && " · conferir"}
                      </span>
                    </span>
                    {!item.travado && (
                      <Icone
                        nome="seta-direita"
                        className="text-ink-3"
                        tamanho={16}
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---------------- O item em foco ---------------- */}
      <section
        aria-label="Contar item"
        className={`${tela === "contar" ? "" : "hidden"} ${tela === "revisar" ? "desk:hidden" : "desk:block"} min-w-0`}
      >
        {atual && rascunhoAtual ? (
          <ItemEmFoco
            key={atual.insumoId}
            item={atual}
            rascunho={rascunhoAtual}
            posicao={indiceAtual + 1}
            total={contaveis.length}
            andamento={andamentos[atual.insumoId]}
            erro={erros[atual.insumoId]}
            cega={folha.cega}
            hora={hora}
            primeiroCampo={primeiroCampo}
            maisAberto={maisAberto}
            aoAbrirMais={setMaisAberto}
            aoMudar={(novo) => mudarRascunho(atual.insumoId, novo)}
            aoConfirmar={seguir}
            aoLimpar={limparAtual}
            aoFicarComODoServidor={ficarComODoServidor}
            aoUsarOMeu={usarOMeu}
          />
        ) : (
          <p className="text-ink-2 text-sm leading-5">
            Não há itens para contar aqui.
          </p>
        )}

        <label className="text-ink-2 mt-5 flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5">
          <input
            type="checkbox"
            checked={avancar}
            onChange={(e) => gravarAvanco(e.target.checked)}
            className="accent-accent size-5 flex-none"
          />
          Pular para o próximo depois de “Não tem” e “Não achei”
        </label>
      </section>

      {/* ---------------- Revisar e enviar ---------------- */}
      {tela === "revisar" && (
        <section
          aria-label="Revisar antes de enviar"
          className="desk:col-start-2 min-w-0"
        >
          <h2 className="text-ink text-[20px] leading-7 font-semibold tracking-tight">
            {emRecontagem ? "Revisar a recontagem" : "Revisar antes de enviar"}
          </h2>
          <p className="text-ink-2 mt-1 text-sm leading-5">
            Enviar não muda o estoque. A contagem vai para conferência, e só
            depois de aprovada o saldo é corrigido.
          </p>

          <dl className="border-line bg-surface divide-line mt-4 divide-y rounded-xl border">
            <LinhaDoResumo rotulo="Contados" valor={resumo.contados} />
            {resumo.zerados > 0 && (
              <LinhaDoResumo
                rotulo="Zerados — acabou"
                valor={resumo.zerados}
                recuado
              />
            )}
            {resumo.aConfirmar > 0 && (
              <LinhaDoResumo
                rotulo="Contados com dúvida"
                valor={resumo.aConfirmar}
                recuado
              />
            )}
            <LinhaDoResumo
              rotulo="Não localizados"
              valor={resumo.naoLocalizados}
            />
            <LinhaDoResumo
              rotulo="Não contados"
              valor={resumo.pendentes}
              destaque={resumo.pendentes > 0}
            />
          </dl>

          {resumo.pendentes > 0 && (
            <div className="border-warn/30 bg-warn-sub mt-4 rounded-xl border p-4">
              <p className="text-warn text-sm leading-5 font-semibold">
                {resumo.pendentes === 1
                  ? "1 item ainda não foi contado"
                  : `${resumo.pendentes} itens ainda não foram contados`}
              </p>
              <p className="text-ink-2 mt-1 text-sm leading-5">
                Eles <strong className="text-ink">não viram zero</strong>: ficam
                em branco, fora desta contagem, e aparecem para quem confere.
              </p>
              <ul className="mt-3 flex flex-col gap-1">
                {itens
                  .filter((i) => i.milesimos === null && i.marcacao === null)
                  .slice(0, 8)
                  .map((i) => (
                    <li key={i.insumoId}>
                      <button
                        type="button"
                        onClick={() => irPara(i.insumoId)}
                        className="text-accent min-h-11 text-left text-sm leading-5 font-semibold underline underline-offset-2"
                      >
                        Contar {i.nome}
                      </button>
                    </li>
                  ))}
              </ul>
              {resumo.pendentes > 8 && (
                <button
                  type="button"
                  onClick={() => {
                    setFiltro("pendentes");
                    setTela("lista");
                  }}
                  className="text-accent min-h-11 text-sm leading-5 font-semibold underline underline-offset-2"
                >
                  Ver os {resumo.pendentes} pendentes
                </button>
              )}
              <label className="text-ink mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5">
                <input
                  type="checkbox"
                  checked={cienteDosPendentes}
                  onChange={(e) => setCienteDosPendentes(e.target.checked)}
                  className="accent-accent size-5 flex-none"
                />
                Enviar assim mesmo, com itens sem contar
              </label>
            </div>
          )}

          {pendentesNaFila > 0 && (
            <p role="status" className="text-warn mt-4 text-sm leading-5">
              {pendentesNaFila === 1
                ? "1 item ainda não subiu para o sistema."
                : `${pendentesNaFila} itens ainda não subiram para o sistema.`}{" "}
              O envio libera quando aparecer “Tudo salvo”.
            </p>
          )}
          {semResolver > 0 && (
            <div
              role="alert"
              className="border-bad/30 bg-bad-sub mt-4 rounded-xl border p-4"
            >
              <p className="text-bad text-sm leading-5 font-semibold">
                {semResolver === 1
                  ? "1 item não foi gravado"
                  : `${semResolver} itens não foram gravados`}
              </p>
              <p className="text-ink-2 mt-1 text-sm leading-5">
                O sistema recusou a contagem, ou outra pessoa contou o mesmo
                item. Abra cada um e resolva antes de enviar.
              </p>
              <ul className="mt-2 flex flex-col">
                {naoResolvidos.map((i) => (
                  <li key={i.insumoId}>
                    <button
                      type="button"
                      onClick={() => irPara(i.insumoId)}
                      className="text-accent min-h-11 text-left text-sm leading-5 font-semibold underline underline-offset-2"
                    >
                      Resolver {i.nome}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {erroDoEnvio && (
            <p
              role="alert"
              className="bg-bad-sub text-bad mt-4 rounded-md px-3 py-2 text-sm leading-5"
            >
              {erroDoEnvio}
            </p>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <Botao
              type="button"
              tamanho="grande"
              className="min-w-0 flex-1"
              carregando={envio === "ENVIANDO"}
              disabled={
                pendentesNaFila > 0 ||
                semResolver > 0 ||
                resumo.resolvidos === 0 ||
                (resumo.pendentes > 0 && !cienteDosPendentes)
              }
              onClick={() => void enviar()}
            >
              Enviar para conferência
            </Botao>
            <Botao
              type="button"
              peso="secundario"
              tamanho="grande"
              onClick={() => irPara(atualId ?? contaveis[0]?.insumoId ?? null)}
            >
              Voltar a contar
            </Botao>
          </div>
        </section>
      )}

      {/* ---------------- A barra do polegar ----------------
          Fica onde o dedo alcança com o celular numa mão só. Começa depois da
          barra lateral só onde ela é fixa (1180px), pela medida que a própria
          barra usa. */}
      {tela === "contar" && atual && (
        <div className="border-line bg-surface desk:left-[var(--shell-sidebar)] fixed right-0 bottom-0 left-0 z-40 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-5xl items-stretch gap-2">
            <button
              type="button"
              onClick={voltar}
              disabled={indiceAtual <= 0}
              aria-label="Item anterior"
              className="border-line-2 bg-surface text-ink hover:bg-surface-2 inline-flex h-14 w-14 flex-none items-center justify-center rounded-lg border disabled:opacity-40"
            >
              <Icone nome="seta-esquerda" tamanho={20} />
            </button>
            <button
              type="button"
              onClick={marcarZero}
              className="border-line-2 bg-surface text-ink hover:bg-surface-2 h-14 min-w-0 flex-1 rounded-lg border px-2 text-sm leading-5 font-semibold"
            >
              Não tem
              <span className="text-ink-3 block text-xs leading-[18px] font-normal">
                zero
              </span>
            </button>
            <button
              type="button"
              onClick={marcarNaoLocalizado}
              className="border-line-2 bg-surface text-ink hover:bg-surface-2 h-14 min-w-0 flex-1 rounded-lg border px-2 text-sm leading-5 font-semibold"
            >
              Não achei
              <span className="text-ink-3 block text-xs leading-[18px] font-normal">
                sem contar
              </span>
            </button>
            <button
              type="button"
              onClick={seguir}
              className="bg-accent text-accent-ink inline-flex h-14 min-w-0 flex-[1.4] items-center justify-center gap-2 rounded-lg px-3 text-base font-semibold hover:brightness-110 active:brightness-90"
            >
              {indiceAtual === contaveis.length - 1 ? "Revisar" : "Próximo"}
              <Icone nome="seta-direita" tamanho={20} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function MarcaDaSituacao({
  tipo,
}: {
  tipo: ReturnType<typeof situacaoDoItem>["tipo"];
}) {
  // O desenho muda junto com a cor: um círculo vazio, um visto, um alerta.
  // Quem não distingue verde de âmbar ainda lê a lista.
  if (tipo === "PENDENTE") {
    return <Icone nome="circulo" className="text-ink-3" tamanho={20} />;
  }
  if (tipo === "NAO_LOCALIZADO" || tipo === "A_CONFIRMAR") {
    return <Icone nome="alerta" className="text-warn" tamanho={20} />;
  }
  return <Icone nome="check" className="text-ok" tamanho={20} />;
}

function LinhaDoResumo({
  rotulo,
  valor,
  recuado = false,
  destaque = false,
}: {
  rotulo: string;
  valor: number;
  recuado?: boolean;
  destaque?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <dt
        className={`text-sm leading-5 ${recuado ? "text-ink-2 pl-4" : "text-ink"}`}
      >
        {rotulo}
      </dt>
      <dd
        className={`text-base font-semibold tabular-nums ${destaque ? "text-warn" : "text-ink"}`}
      >
        {valor}
      </dd>
    </div>
  );
}

const IconeMenos = () => (
  <svg
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 24 24"
    width={22}
    height={22}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    className="flex-none"
  >
    <path d="M5 12h14" />
  </svg>
);

function ItemEmFoco({
  item,
  rascunho,
  posicao,
  total,
  andamento,
  erro,
  cega,
  hora,
  primeiroCampo,
  maisAberto,
  aoAbrirMais,
  aoMudar,
  aoConfirmar,
  aoLimpar,
  aoFicarComODoServidor,
  aoUsarOMeu,
}: {
  item: ItemDaFolha;
  rascunho: Rascunho;
  posicao: number;
  total: number;
  andamento: Andamento | undefined;
  erro: { texto: string; chaveDoCampo: string | null } | undefined;
  cega: boolean;
  hora: Intl.DateTimeFormat;
  primeiroCampo: React.RefObject<HTMLInputElement | null>;
  maisAberto: boolean;
  aoAbrirMais: (aberto: boolean) => void;
  aoMudar: (novo: Rascunho) => void;
  aoConfirmar: () => void;
  aoLimpar: () => void;
  aoFicarComODoServidor: (insumoId: string, noServidor: ItemDaFolha) => void;
  aoUsarOMeu: (item: ItemDaFolha, noServidor: ItemDaFolha) => void;
}) {
  const un = sigla(item.unidade);
  const idBase = useId();
  const leitura = lerRascunho(rascunho, item);
  const situacao = situacaoDoItem(item);
  const temEmbalagem = item.apresentacoes.some((a) => a.id !== null);
  const pesavel = item.unidade !== "UN";

  const trocarLinha = (chave: string, texto: string) =>
    aoMudar({
      ...rascunho,
      linhas: rascunho.linhas.map((l) =>
        l.chave === chave ? { ...l, texto } : l,
      ),
    });

  const camposDeQuantidade = rascunho.linhas.length;
  const temExtra =
    rascunho.aConfirmar ||
    rascunho.avariado.trim() !== "" ||
    rascunho.observacao.trim() !== "";

  return (
    <div>
      <p className="text-ink-3 text-xs leading-[18px] font-semibold tracking-wide uppercase">
        {item.categoria ?? "Sem categoria"} · {posicao} de {total}
      </p>
      <h2 className="text-ink mt-1 text-[24px] leading-[30px] font-semibold tracking-tight">
        {item.nome}
      </h2>

      {/* O estado gravado — em palavras. */}
      <p className="text-ink-2 mt-1 flex flex-wrap items-center gap-x-2 text-sm leading-5">
        <span className="inline-flex items-center gap-1.5">
          <MarcaDaSituacao tipo={situacao.tipo} />
          {situacao.texto}
        </span>
        {item.contadoPor && item.contadoEm && situacao.tipo !== "PENDENTE" && (
          <span className="text-ink-3">
            · {item.contadoPor}, {hora.format(new Date(item.contadoEm))}
          </span>
        )}
        {andamento?.tipo === "SALVANDO" && (
          <span className="text-ink-3">· salvando…</span>
        )}
        {andamento?.tipo === "NA_FILA" && (
          <span className="text-warn font-semibold">· aguardando sinal</span>
        )}
      </p>

      {!cega && item.saldoDoSistemaMilesimos !== null && (
        <p className="text-ink-3 mt-1 text-sm leading-5">
          O sistema tem {qtd(item.saldoDoSistemaMilesimos)} {un}.
        </p>
      )}

      {item.recontar && (
        <div className="border-warn/30 bg-warn-sub mt-3 rounded-lg border px-3 py-2">
          <p className="text-warn text-sm leading-5 font-semibold">
            O gerente pediu para contar de novo
          </p>
          {item.motivoRecontagem && (
            <p className="text-ink-2 text-sm leading-5">
              {item.motivoRecontagem}
            </p>
          )}
        </div>
      )}

      {andamento?.tipo === "CONFLITO" && (
        <div
          role="alert"
          className="border-warn/30 bg-warn-sub mt-3 rounded-lg border p-3"
        >
          <p className="text-warn text-sm leading-5 font-semibold">
            Outra pessoa contou este item enquanto você contava
          </p>
          <p className="text-ink-2 mt-1 text-sm leading-5">
            {andamento.noServidor.contadoPor ?? "Alguém"} gravou{" "}
            <strong className="text-ink">
              {situacaoDoItem(andamento.noServidor).texto}
            </strong>
            {andamento.noServidor.contadoEm
              ? ` às ${hora.format(new Date(andamento.noServidor.contadoEm))}`
              : ""}
            . Nada foi apagado. Qual número vale?
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Botao
              type="button"
              peso="secundario"
              className="h-11"
              onClick={() =>
                aoFicarComODoServidor(item.insumoId, andamento.noServidor)
              }
            >
              Ficar com o gravado
            </Botao>
            <Botao
              type="button"
              className="h-11"
              onClick={() => aoUsarOMeu(item, andamento.noServidor)}
            >
              Usar o meu
            </Botao>
          </div>
        </div>
      )}

      {andamento?.tipo === "ERRO" && (
        <p
          role="alert"
          className="bg-bad-sub text-bad mt-3 rounded-md px-3 py-2 text-sm leading-5"
        >
          Não salvou: {andamento.motivo}
        </p>
      )}

      {/* ---- Os campos ---- */}
      <form
        className="mt-4 flex flex-col gap-3"
        onSubmit={(evento) => {
          evento.preventDefault();
          aoConfirmar();
        }}
      >
        {temEmbalagem && (
          <p className="text-ink-2 text-sm leading-5 font-semibold">
            Como você encontrou?
          </p>
        )}

        {rascunho.linhas.map((linha, indice) => {
          const apresentacao = item.apresentacoes.find(
            (a) => a.id === linha.apresentacaoId,
          );
          const solto = linha.apresentacaoId === null;
          const pesagens = rascunho.linhas.filter(
            (l) => l.apresentacaoId === null,
          ).length;
          const rotulo = solto
            ? temEmbalagem
              ? pesavel
                ? pesagens > 1
                  ? `Peso solto ${linha.chave.split(":")[1] === "0" ? "" : `(${Number(linha.chave.split(":")[1]) + 1})`}`.trim()
                  : "Solto, fora da embalagem"
                : "Soltos, fora da embalagem"
              : pesagens > 1
                ? `Pesagem ${Number(linha.chave.split(":")[1]) + 1}`
                : "Quantidade"
            : (apresentacao?.rotulo ?? "Embalagem");
          const sufixo = solto ? un : "×";
          const idCampo = `${idBase}-${linha.chave}`;
          const comErro = erro?.chaveDoCampo === linha.chave;
          const passo = passoDe(linha.apresentacaoId, item.unidade);

          return (
            <div key={linha.chave}>
              <label
                htmlFor={idCampo}
                className="text-ink text-sm leading-5 font-medium"
              >
                {rotulo}
              </label>
              <div className="mt-1 flex items-stretch gap-2">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`Diminuir ${rotulo}`}
                  onClick={() =>
                    trocarLinha(linha.chave, andar(linha.texto, -passo))
                  }
                  className="border-line-2 bg-surface text-ink hover:bg-surface-2 active:bg-surface-3 inline-flex h-16 w-14 flex-none items-center justify-center rounded-lg border"
                >
                  <IconeMenos />
                </button>
                <div className="relative min-w-0 flex-1">
                  <input
                    id={idCampo}
                    ref={indice === 0 ? primeiroCampo : undefined}
                    value={linha.texto}
                    onChange={(e) => trocarLinha(linha.chave, e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputMode="decimal"
                    enterKeyHint={
                      indice === camposDeQuantidade - 1 ? "done" : "next"
                    }
                    autoComplete="off"
                    placeholder="—"
                    aria-invalid={comErro ? true : undefined}
                    aria-describedby={comErro ? `${idBase}-erro` : undefined}
                    onKeyDown={(evento) => {
                      // Enter num campo do meio vai para o campo seguinte; no
                      // último, grava e avança (o envio do formulário).
                      if (
                        evento.key !== "Enter" ||
                        indice === camposDeQuantidade - 1
                      )
                        return;
                      evento.preventDefault();
                      const campos =
                        evento.currentTarget.form?.querySelectorAll<HTMLInputElement>(
                          "input[data-quantidade]",
                        );
                      campos?.[indice + 1]?.focus();
                    }}
                    data-quantidade
                    className={`bg-surface text-ink placeholder:text-ink-3 h-16 w-full rounded-lg border pr-14 pl-3 text-right text-[28px] leading-[34px] font-semibold tabular-nums transition-[border-color,box-shadow] duration-150 focus:outline-none ${
                      comErro
                        ? "border-bad focus:shadow-[0_0_0_3px_var(--bad-sub)]"
                        : "border-line-2 focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-sub)]"
                    }`}
                  />
                  <span className="text-ink-2 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-base font-semibold">
                    {sufixo}
                  </span>
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`Aumentar ${rotulo}`}
                  onClick={() =>
                    trocarLinha(linha.chave, andar(linha.texto, passo))
                  }
                  className="border-line-2 bg-surface text-ink hover:bg-surface-2 active:bg-surface-3 inline-flex h-16 w-14 flex-none items-center justify-center rounded-lg border"
                >
                  <Icone nome="mais" tamanho={22} />
                </button>
              </div>
            </div>
          );
        })}

        {pesavel && (
          <button
            type="button"
            onClick={() => aoMudar(acrescentarPesagem(rascunho))}
            className="text-accent inline-flex min-h-11 items-center gap-2 self-start text-sm leading-5 font-semibold"
          >
            <Icone nome="mais" tamanho={16} />
            Somar outra pesagem
          </button>
        )}

        {erro && (
          <p
            id={`${idBase}-erro`}
            role="alert"
            className="text-bad text-sm leading-5"
          >
            {erro.texto}
          </p>
        )}

        {/* ---- O total, com a conta à vista ---- */}
        <div
          aria-live="polite"
          className="border-line bg-surface-2 rounded-lg border px-4 py-3"
        >
          {!leitura.ok ? (
            <p className="text-ink-3 text-sm leading-5">
              Confira o número digitado.
            </p>
          ) : leitura.vazio ? (
            <p className="text-ink-3 text-sm leading-5">
              Digite o que você encontrou. Em branco não vira zero.
            </p>
          ) : (
            <>
              <p className="text-ink text-[20px] leading-7 font-semibold tabular-nums">
                = {qtd(leitura.totalMilesimos)} {un}
              </p>
              {leitura.memoria !== `${qtd(leitura.totalMilesimos)} ${un}` && (
                <p className="text-ink-2 text-sm leading-5 tabular-nums">
                  {leitura.memoria}
                </p>
              )}
            </>
          )}
        </div>

        {/* O envio do formulário é o Enter do teclado: grava e avança. */}
        <button type="submit" className="sr-only" tabIndex={-1}>
          Gravar e ir para o próximo
        </button>
      </form>

      {/* ---- O que quase nunca é preciso ---- */}
      <details
        className="border-line mt-4 rounded-lg border"
        open={maisAberto}
        onToggle={(e) => aoAbrirMais(e.currentTarget.open)}
      >
        <summary className="text-ink flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm leading-5 font-semibold">
          Observação, avariado ou dúvida
          {temExtra && (
            <span className="bg-accent-sub text-accent rounded-sm px-1.5 text-xs leading-[18px]">
              preenchido
            </span>
          )}
        </summary>
        <div className="border-line flex flex-col gap-4 border-t p-3">
          <label className="text-ink flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5">
            <input
              type="checkbox"
              checked={rascunho.aConfirmar}
              onChange={(e) =>
                aoMudar({ ...rascunho, aConfirmar: e.target.checked })
              }
              className="accent-accent size-5 flex-none"
            />
            Contei, mas não tenho certeza — pedir para conferirem
          </label>

          <div>
            <label
              htmlFor={`${idBase}-avariado`}
              className="text-ink text-sm leading-5 font-medium"
            >
              Encontrei avariado ({un})
            </label>
            <p className="text-ink-3 text-xs leading-[18px]">
              Estourado, vencido, amassado. Não entra na quantidade boa.
            </p>
            <input
              id={`${idBase}-avariado`}
              value={rascunho.avariado}
              onChange={(e) =>
                aoMudar({ ...rascunho, avariado: e.target.value })
              }
              inputMode="decimal"
              autoComplete="off"
              placeholder="—"
              aria-invalid={
                erro?.chaveDoCampo === "avariado" ? true : undefined
              }
              className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent mt-1 h-12 w-full rounded-md border px-3 text-right text-base tabular-nums focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={`${idBase}-obs`}
              className="text-ink text-sm leading-5 font-medium"
            >
              Observação
            </label>
            <textarea
              id={`${idBase}-obs`}
              value={rascunho.observacao}
              onChange={(e) =>
                aoMudar({ ...rascunho, observacao: e.target.value })
              }
              maxLength={280}
              rows={2}
              placeholder="Ex.: caixa sem etiqueta, embalagem aberta"
              className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent mt-1 w-full rounded-md border px-3 py-2 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
            />
          </div>

          {(item.milesimos !== null || item.marcacao !== null) && (
            <button
              type="button"
              onClick={aoLimpar}
              className="text-ink-2 hover:text-ink min-h-11 self-start text-sm leading-5 font-semibold underline underline-offset-2"
            >
              Desfazer — voltar a “não contado”
            </button>
          )}
        </div>
      </details>
    </div>
  );
}
