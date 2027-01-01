import { formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

import {
  converterParcelas,
  lerQuantidade,
  memoriaDaConversao,
  type Parcela,
} from "../../schemas/conversao";
import type { ItemDaFolha } from "../../services/folha";

/**
 * O RASCUNHO DE UM ITEM — o que está digitado e ainda não virou contagem.
 *
 * O item guarda o que o servidor sabe. O rascunho guarda o que a pessoa está
 * vendo nos campos: texto, do jeito que ela digitou, com vírgula e tudo.
 * Manter os dois separados é o que permite dizer "não salvo" sem mentir, e
 * devolver o campo ao que está gravado quando a escrita é recusada.
 *
 * Funções puras: a tela guarda o estado, aqui só se converte.
 */

/** Um campo de quantidade na tela. */
export type LinhaDoRascunho = {
  /** Identidade estável do campo, para o React e para o foco. */
  chave: string;
  /** `null` é a unidade base, solta. */
  apresentacaoId: string | null;
  texto: string;
};

export type Rascunho = {
  linhas: LinhaDoRascunho[];
  aConfirmar: boolean;
  avariado: string;
  observacao: string;
};

const qtd = (milesimos: number) => formatarQuantidade(milesimos / 1000);

/** O número como ele entra num campo: sem separador de milhar. */
function paraCampo(milesimos: number) {
  return (milesimos / 1000).toLocaleString("pt-BR", {
    useGrouping: false,
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}

/**
 * Monta os campos de um item a partir do que está gravado.
 *
 * Primeiro as embalagens fechadas, na ordem do cadastro; por último, o solto.
 * Peças de peso variável gravadas antes voltam cada uma no seu campo.
 */
export function rascunhoDoItem(item: ItemDaFolha): Rascunho {
  const linhas: LinhaDoRascunho[] = [];

  for (const a of item.apresentacoes) {
    if (a.id === null) continue;
    const gravada = item.parcelas.find((p) => p.apresentacaoId === a.id);
    linhas.push({
      chave: `emb:${a.id}`,
      apresentacaoId: a.id,
      texto: gravada ? paraCampo(gravada.milesimos) : "",
    });
  }

  const soltas = item.parcelas.filter((p) => p.apresentacaoId === null);
  if (soltas.length > 0) {
    soltas.forEach((p, i) =>
      linhas.push({
        chave: `solto:${i}`,
        apresentacaoId: null,
        texto: paraCampo(p.milesimos),
      }),
    );
  } else {
    // Contado sem parcelas: ou é zero ("não tem"), ou veio da folha antiga,
    // que gravava só o total.
    const semMemoria = item.milesimos !== null && item.parcelas.length === 0;
    linhas.push({
      chave: "solto:0",
      apresentacaoId: null,
      texto: semMemoria ? paraCampo(item.milesimos!) : "",
    });
  }

  return {
    linhas,
    aConfirmar: item.marcacao === "A_CONFIRMAR",
    avariado:
      item.avariadoMilesimos && item.avariadoMilesimos > 0
        ? paraCampo(item.avariadoMilesimos)
        : "",
    observacao: item.observacao ?? "",
  };
}

/** Mais um campo de peso solto — a segunda peça de mussarela. */
export function acrescentarPesagem(rascunho: Rascunho): Rascunho {
  const soltas = rascunho.linhas.filter((l) => l.apresentacaoId === null);
  return {
    ...rascunho,
    linhas: [
      ...rascunho.linhas,
      { chave: `solto:${soltas.length}`, apresentacaoId: null, texto: "" },
    ],
  };
}

export type LeituraDoRascunho =
  | {
      ok: true;
      /** Nenhum campo de quantidade preenchido. */
      vazio: boolean;
      parcelas: Parcela[];
      totalMilesimos: number;
      avariadoMilesimos: number | null;
      /** "2 × Fardo c/ 12 + 5 un = 29 un". */
      memoria: string;
    }
  | { ok: false; erro: string; chaveDoCampo: string | null };

/**
 * Lê os campos. É a mesma conversão que o servidor refaz ao gravar — aqui ela
 * serve para mostrar o total enquanto a pessoa digita.
 */
export function lerRascunho(
  rascunho: Rascunho,
  item: ItemDaFolha,
): LeituraDoRascunho {
  const parcelas: Parcela[] = [];
  let preenchidos = 0;

  for (const linha of rascunho.linhas) {
    const leitura = lerQuantidade(linha.texto);
    if (!leitura.ok) {
      return { ok: false, erro: leitura.erro, chaveDoCampo: linha.chave };
    }
    if (leitura.milesimos === null) continue;
    preenchidos += 1;
    parcelas.push({
      apresentacaoId: linha.apresentacaoId,
      milesimos: leitura.milesimos,
    });
  }

  const avariado = lerQuantidade(rascunho.avariado);
  if (!avariado.ok) {
    return { ok: false, erro: avariado.erro, chaveDoCampo: "avariado" };
  }

  const conversao = converterParcelas(parcelas, item.apresentacoes);
  if (!conversao.ok) {
    return { ok: false, erro: conversao.erro, chaveDoCampo: null };
  }

  return {
    ok: true,
    vazio: preenchidos === 0,
    parcelas,
    totalMilesimos: conversao.totalMilesimos,
    avariadoMilesimos: avariado.milesimos,
    memoria: memoriaDaConversao(
      conversao.parcelas,
      conversao.totalMilesimos,
      item.unidade,
    ),
  };
}

/** As parcelas numa forma comparável, sem depender da ordem dos campos. */
function assinatura(
  parcelas: { apresentacaoId: string | null; milesimos: number }[],
) {
  return parcelas
    .filter((p) => p.milesimos !== 0)
    .map((p) => `${p.apresentacaoId ?? ""}=${p.milesimos}`)
    .sort()
    .join("|");
}

/**
 * O que está nos campos é diferente do que está gravado?
 *
 * É o que decide se "Próximo" grava ou só anda. Passar por um item já contado
 * sem mexer em nada não pode gerar uma escrita — trocaria o nome de quem
 * contou por quem só olhou.
 */
export function mudou(
  leitura: Extract<LeituraDoRascunho, { ok: true }>,
  rascunho: Rascunho,
  item: ItemDaFolha,
) {
  if (leitura.vazio) return false;

  const marcacaoNova = rascunho.aConfirmar ? "A_CONFIRMAR" : null;
  if (item.milesimos !== leitura.totalMilesimos) return true;
  if (item.marcacao !== marcacaoNova) return true;
  if ((item.avariadoMilesimos ?? 0) !== (leitura.avariadoMilesimos ?? 0)) {
    return true;
  }
  if ((item.observacao ?? "") !== rascunho.observacao.trim()) return true;

  // Mesmo total por outro caminho (2 fardos + 5 soltas virou 29 soltas):
  // a memória mudou, e ela faz parte da contagem.
  const gravadas =
    item.parcelas.length > 0
      ? item.parcelas
      : item.milesimos
        ? [{ apresentacaoId: null, milesimos: item.milesimos }]
        : [];
  return assinatura(gravadas) !== assinatura(leitura.parcelas);
}

/** Como um item se apresenta na lista — em palavras, não só em cor. */
export function situacaoDoItem(item: ItemDaFolha): {
  tipo: "PENDENTE" | "CONTADO" | "ZERO" | "NAO_LOCALIZADO" | "A_CONFIRMAR";
  texto: string;
} {
  const un = sigla(item.unidade);
  if (item.marcacao === "NAO_LOCALIZADO") {
    return { tipo: "NAO_LOCALIZADO", texto: "Não localizado" };
  }
  if (item.milesimos === null)
    return { tipo: "PENDENTE", texto: "Não contado" };
  if (item.marcacao === "A_CONFIRMAR") {
    return {
      tipo: "A_CONFIRMAR",
      texto: `${qtd(item.milesimos)} ${un} · a confirmar`,
    };
  }
  if (item.milesimos === 0) return { tipo: "ZERO", texto: "Zero — acabou" };
  return { tipo: "CONTADO", texto: `${qtd(item.milesimos)} ${un}` };
}

/** De quanto em quanto os botões + e − andam. */
export function passoDe(apresentacaoId: string | null, unidade: string) {
  if (apresentacaoId !== null) return 1000;
  if (unidade === "KG" || unidade === "L") return 100;
  if (unidade === "G" || unidade === "ML") return 10_000;
  return 1000;
}

/** Soma (ou tira) um passo do que está no campo. Vazio conta como zero. */
export function andar(texto: string, passoMilesimos: number) {
  const leitura = lerQuantidade(texto);
  const atual = leitura.ok ? (leitura.milesimos ?? 0) : 0;
  return paraCampo(Math.max(0, atual + passoMilesimos));
}
