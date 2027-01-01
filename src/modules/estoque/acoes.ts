"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { obterContexto } from "@/core/sessao/contexto";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";

import {
  esquemaNovaContagem,
  esquemaQuantidade,
  esquemaRotina,
} from "./schemas/contagem";
import type {
  ConflitoNaFolha,
  EdicaoRecebida,
} from "./schemas/edicao-de-contagem";
import { analisarPlanilha, type PlanoDeImportacao } from "./schemas/importacao";
import { esquemaSaida, esquemaTransferencia } from "./schemas/movimento";
import { esquemaItem, esquemaNota } from "./schemas/nota";
import {
  cancelarContagem,
  criarContagem,
  fecharContagem,
  salvarQuantidades,
} from "./services/contagens";
import { importarPlanilha } from "./services/importacao";
import { registrarSaida, transferir } from "./services/movimentos";
import {
  adicionarItem,
  cancelarNota,
  criarNota,
  lancarNota,
  removerItem,
} from "./services/notas";
import {
  criarRotina,
  desativarRotina,
  executarRotina,
} from "./services/rotinas";

export type EstadoFormulario = {
  erro?: string;
  erros?: Record<string, string>;
  salvos?: number;
  /** Linhas que outra pessoa mudou enquanto esta folha estava aberta. */
  conflitos?: ConflitoNaFolha[];
};

/** Prefixo dos campos de quantidade na folha: `qtd:<id do insumo>`. */
const PREFIXO = "qtd:";

/**
 * Prefixo da BASE de cada campo: `base:<id do insumo>`, o número que o campo
 * mostrava quando a folha foi desenhada. É o que permite saber se a pessoa
 * mexeu no campo — e se alguém mexeu no banco enquanto isso.
 */
const PREFIXO_BASE = "base:";

export async function abrirContagem(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const analise = esquemaNovaContagem.safeParse({
    referencia: dados.get("referencia") ?? "",
    descricao: dados.get("descricao") ?? "",
    categorias: dados.getAll("categorias").map(String),
    localId: dados.get("localId") ?? "",
  });

  if (!analise.success) {
    const erros: Record<string, string> = {};
    for (const problema of analise.error.issues) {
      const campo = String(problema.path[0] ?? "");
      if (campo && !erros[campo]) erros[campo] = problema.message;
    }
    return { erros };
  }

  let id: string;
  try {
    const contagem = await criarContagem(contexto, analise.data);
    id = contagem.id;
  } catch (erro) {
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message };
    }
    if (erro instanceof Error) return { erro: erro.message };
    throw erro;
  }

  revalidatePath("/estoque/contagens");
  // Vai direto para a folha: quem abriu a contagem abriu para contar agora.
  redirect(`/estoque/contagens/${id}`);
}

/**
 * Lê a folha inteira do formulário.
 *
 * Devolve cada campo com a sua base. Quem decide o que de fato vira escrita é
 * `salvarQuantidades`: campo que ninguém mexeu não é gravado, e campo que
 * outra pessoa mudou enquanto esta folha estava aberta vira conflito em vez
 * de ser sobrescrito.
 */
function lerFolha(dados: FormData) {
  const edicoes: EdicaoRecebida[] = [];
  const erros: Record<string, string> = {};

  for (const [chave, bruto] of dados.entries()) {
    if (!chave.startsWith(PREFIXO)) continue;
    const insumoId = chave.slice(PREFIXO.length);

    const analise = esquemaQuantidade.safeParse(String(bruto));
    if (!analise.success) {
      erros[insumoId] = analise.error.issues[0]?.message ?? "Número inválido.";
      continue;
    }

    // A base foi escrita pelo próprio sistema (`paraCampo`), então sempre é
    // legível. Se não for, o formulário foi mexido por fora — e o campo é
    // tratado como intocado, que é o lado seguro.
    const base = esquemaQuantidade.safeParse(
      String(dados.get(`${PREFIXO_BASE}${insumoId}`) ?? ""),
    );
    if (!base.success) continue;

    edicoes.push({ insumoId, valor: analise.data, base: base.data });
  }

  return { edicoes, erros };
}

export async function salvarFolha(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const id = String(dados.get("contagemId") ?? "");
  if (!id) return { erro: "Contagem não informada." };

  const { edicoes, erros } = lerFolha(dados);
  if (Object.keys(erros).length > 0) {
    return {
      erro: `${Object.keys(erros).length} ${Object.keys(erros).length === 1 ? "quantidade não foi entendida" : "quantidades não foram entendidas"}. Use apenas números, com vírgula para os decimais.`,
      erros,
    };
  }

  let resultado: Awaited<ReturnType<typeof salvarQuantidades>>;
  try {
    resultado = await salvarQuantidades(contexto, id, edicoes);
  } catch (erro) {
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message };
    }
    if (erro instanceof Error) return { erro: erro.message };
    throw erro;
  }

  revalidatePath(`/estoque/contagens/${id}`);

  if (resultado.conflitos.length > 0) {
    return {
      salvos: resultado.salvos,
      conflitos: resultado.conflitos,
      erro: avisoDeConflito(resultado.conflitos.length, "salvar"),
    };
  }
  return { salvos: resultado.salvos };
}

/**
 * Fecha a contagem — mas grava o que está na tela ANTES.
 *
 * Sem isso, quem digitasse as últimas quantidades e fosse direto em "Fechar"
 * perderia justamente elas, e a contagem fecharia errada sem avisar.
 *
 * E se, ao gravar, aparecer uma linha que outra pessoa mudou nesse meio tempo,
 * a contagem NÃO fecha. Fechar corrige o saldo e congela o custo — fazer isso
 * em cima de um número que ninguém conferiu transformaria um desencontro de
 * cinco minutos num CMV errado para sempre.
 */
export async function fecharFolha(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const id = String(dados.get("contagemId") ?? "");
  if (!id) return { erro: "Contagem não informada." };

  const { edicoes, erros } = lerFolha(dados);
  if (Object.keys(erros).length > 0) {
    return {
      erro: "Há quantidades que o sistema não entendeu. Corrija antes de fechar.",
      erros,
    };
  }

  try {
    const resultado = await salvarQuantidades(contexto, id, edicoes);

    if (resultado.conflitos.length > 0) {
      revalidatePath(`/estoque/contagens/${id}`);
      return {
        salvos: resultado.salvos,
        conflitos: resultado.conflitos,
        erro: avisoDeConflito(resultado.conflitos.length, "fechar"),
      };
    }

    await fecharContagem(contexto, id);
  } catch (erro) {
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message };
    }
    if (erro instanceof Error) return { erro: erro.message };
    throw erro;
  }

  revalidatePath("/estoque/contagens");
  redirect(`/estoque/contagens/${id}`);
}

function avisoDeConflito(quantos: number, ao: "salvar" | "fechar") {
  const inicio =
    quantos === 1
      ? "Uma quantidade foi mudada por outra pessoa enquanto você contava, e não foi sobrescrita."
      : `${quantos} quantidades foram mudadas por outra pessoa enquanto você contava, e não foram sobrescritas.`;

  return ao === "fechar"
    ? `${inicio} A contagem NÃO foi fechada — confira abaixo e feche de novo.`
    : `${inicio} O resto foi salvo. Confira abaixo.`;
}

export type EstadoImportacao = {
  erro?: string;
  plano?: PlanoDeImportacao;
  texto?: string;
  resumo?: {
    insumosCriados: number;
    insumosAtualizados: number;
    locais: number;
    posicoes: number;
    linhas: number;
  };
};

/**
 * Analisa a planilha colada e devolve o PLANO — sem gravar nada.
 *
 * O passo separado existe porque importar duzentos e sessenta produtos é
 * irreversível na prática: ninguém desfaz isso item a item. Ver antes o que
 * vai virar o quê é o que torna a operação segura.
 */
export async function analisarImportacao(
  _anterior: EstadoImportacao,
  dados: FormData,
): Promise<EstadoImportacao> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const texto = String(dados.get("planilha") ?? "");
  if (!texto.trim()) return { erro: "Cole a planilha antes de continuar." };

  const plano = analisarPlanilha(texto);
  if (plano.erroGeral) return { erro: plano.erroGeral, texto };

  return { plano, texto };
}

export async function confirmarImportacao(
  _anterior: EstadoImportacao,
  dados: FormData,
): Promise<EstadoImportacao> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const texto = String(dados.get("planilha") ?? "");
  const plano = analisarPlanilha(texto);

  try {
    const resumo = await importarPlanilha(contexto, plano);
    revalidatePath("/cardapio");
    revalidatePath("/estoque");
    return { resumo };
  } catch (erro) {
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message, plano, texto };
    }
    if (erro instanceof Error) return { erro: erro.message, plano, texto };
    throw erro;
  }
}

export async function criarRotinaAcao(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const analise = esquemaRotina.safeParse({
    nome: dados.get("nome") ?? "",
    recorrencia: dados.get("recorrencia") ?? "",
    diaDaSemana: dados.get("diaDaSemana") || null,
    diaDoMes: dados.get("diaDoMes") || null,
    horario: dados.get("horario") ?? "",
    localId: dados.get("localId") ?? "",
    categorias: dados.getAll("categorias").map(String),
    responsavelId: String(dados.get("responsavelId") ?? ""),
    conferenteId: String(dados.get("conferenteId") ?? ""),
    horarioLimite: String(dados.get("horarioLimite") ?? ""),
    // Caixas de marcar só chegam quando marcadas; o campo oculto ao lado de
    // cada uma diz que o formulário as tinha — sem ele, "desmarcada" e
    // "formulário antigo, sem a caixa" seriam a mesma coisa.
    obrigatoria: dados.has("temRegras")
      ? dados.get("obrigatoria") === "on"
      : true,
    cega: dados.has("temRegras") ? dados.get("cega") === "on" : true,
    toleranciaPercentual: String(dados.get("toleranciaPercentual") ?? ""),
    toleranciaValor: String(dados.get("toleranciaValor") ?? ""),
    insumoIds: dados.getAll("insumoIds").map(String),
  });

  if (!analise.success) {
    const erros: Record<string, string> = {};
    for (const problema of analise.error.issues) {
      const campo = String(problema.path[0] ?? "");
      if (campo && !erros[campo]) erros[campo] = problema.message;
    }
    return { erros };
  }

  try {
    await criarRotina(contexto, {
      nome: analise.data.nome,
      recorrencia: analise.data.recorrencia,
      diaDaSemana: analise.data.diaDaSemana ?? null,
      diaDoMes: analise.data.diaDoMes ?? null,
      horario: analise.data.horario ?? null,
      localId: analise.data.localId,
      categorias: analise.data.categorias,
      responsavelId: analise.data.responsavelId,
      conferenteId: analise.data.conferenteId,
      horarioLimite: analise.data.horarioLimite ?? null,
      obrigatoria: analise.data.obrigatoria,
      cega: analise.data.cega,
      toleranciaPercentual: analise.data.toleranciaPercentual,
      toleranciaValor: analise.data.toleranciaValor,
      insumoIds: analise.data.insumoIds,
    });
  } catch (erro) {
    if (erro instanceof Error && erro.message.includes("Unique constraint")) {
      return { erros: { nome: "Já existe uma rotina com esse nome." } };
    }
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message };
    }
    if (erro instanceof Error) return { erro: erro.message };
    throw erro;
  }

  revalidatePath("/estoque/contagens");
  redirect("/estoque/contagens");
}

/** "Contar agora": abre (ou retoma) a contagem da rotina e leva à folha. */
export async function executarRotinaAcao(dados: FormData) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const id = String(dados.get("rotinaId") ?? "");
  if (!id) return;

  const contagem = await executarRotina(contexto, id);
  revalidatePath("/estoque/contagens");
  redirect(`/estoque/contagens/${contagem.id}`);
}

export async function desativarRotinaAcao(dados: FormData) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const id = String(dados.get("rotinaId") ?? "");
  if (!id) return;

  await desativarRotina(contexto, id);
  revalidatePath("/estoque/contagens");
}

// ---------------------------------------------------------------------------
// NOTAS DE ENTRADA
// ---------------------------------------------------------------------------

function coletarErros(issues: { path: PropertyKey[]; message: string }[]) {
  const erros: Record<string, string> = {};
  for (const problema of issues) {
    const campo = String(problema.path[0] ?? "");
    if (campo && !erros[campo]) erros[campo] = problema.message;
  }
  return erros;
}

export async function criarNotaAcao(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const analise = esquemaNota.safeParse({
    fornecedor: dados.get("fornecedor") ?? "",
    numero: dados.get("numero") ?? "",
    serie: dados.get("serie") ?? "",
    recebidaEm: dados.get("recebidaEm") ?? "",
    localDestinoId: dados.get("localDestinoId") ?? "",
    observacao: dados.get("observacao") ?? "",
  });

  if (!analise.success) return { erros: coletarErros(analise.error.issues) };

  let id: string;
  try {
    const nota = await criarNota(contexto, analise.data);
    id = nota.id;
  } catch (erro) {
    if (erro instanceof Error && erro.message.includes("Unique constraint")) {
      return {
        erros: {
          numero:
            "Esta nota já foi lançada — mesmo fornecedor, número e série. Procure na lista antes de digitar de novo.",
        },
      };
    }
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message };
    }
    if (erro instanceof Error) return { erro: erro.message };
    throw erro;
  }

  revalidatePath("/estoque/entradas");
  redirect(`/estoque/entradas/${id}`);
}

export async function adicionarItemAcao(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const notaId = String(dados.get("notaId") ?? "");
  if (!notaId) return { erro: "Nota não informada." };

  const analise = esquemaItem.safeParse({
    insumoId: dados.get("insumoId") ?? "",
    quantidadeNota: dados.get("quantidadeNota") ?? "",
    embalagemNome: dados.get("embalagemNome") ?? "",
    fatorConversao: dados.get("fatorConversao") || "1",
    valorTotal: dados.get("valorTotal") ?? "",
    salvarEmbalagem: dados.get("salvarEmbalagem") === "on",
    venceEm: String(dados.get("venceEm") ?? ""),
  });

  if (!analise.success) return { erros: coletarErros(analise.error.issues) };

  try {
    await adicionarItem(contexto, notaId, analise.data);
  } catch (erro) {
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message };
    }
    if (erro instanceof Error) return { erro: erro.message };
    throw erro;
  }

  revalidatePath(`/estoque/entradas/${notaId}`);
  return {};
}

export async function removerItemAcao(dados: FormData) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const notaId = String(dados.get("notaId") ?? "");
  const itemId = String(dados.get("itemId") ?? "");
  if (!notaId || !itemId) return;

  await removerItem(contexto, notaId, itemId);
  revalidatePath(`/estoque/entradas/${notaId}`);
}

export async function lancarNotaAcao(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const id = String(dados.get("notaId") ?? "");
  if (!id) return { erro: "Nota não informada." };

  try {
    await lancarNota(contexto, id);
  } catch (erro) {
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message };
    }
    if (erro instanceof Error) return { erro: erro.message };
    throw erro;
  }

  revalidatePath("/estoque/entradas");
  revalidatePath(`/estoque/entradas/${id}`);
  return {};
}

export async function cancelarNotaAcao(dados: FormData) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const id = String(dados.get("notaId") ?? "");
  if (!id) return;

  await cancelarNota(contexto, id);
  revalidatePath("/estoque/entradas");
  redirect("/estoque/entradas");
}

export async function cancelarContagemAcao(dados: FormData) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const id = String(dados.get("contagemId") ?? "");
  if (!id) return;

  await cancelarContagem(contexto, id);
  revalidatePath("/estoque/contagens");
  redirect("/estoque/contagens");
}

// ---------------------------------------------------------------------------
// MOVIMENTOS: saídas e transferências
// ---------------------------------------------------------------------------

export async function registrarSaidaAcao(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const analise = esquemaSaida.safeParse({
    insumoId: dados.get("insumoId") ?? "",
    localId: dados.get("localId") ?? "",
    tipo: dados.get("tipo") ?? "",
    quantidade: dados.get("quantidade") ?? "",
    motivo: dados.get("motivo") ?? "",
    ocorridoEm: dados.get("ocorridoEm") ?? "",
  });
  if (!analise.success) return { erros: coletarErros(analise.error.issues) };

  try {
    await registrarSaida(contexto, {
      insumoId: analise.data.insumoId,
      localId: analise.data.localId,
      tipo: analise.data.tipo,
      quantidade: analise.data.quantidade,
      motivo: analise.data.motivo,
      ocorridoEm: analise.data.ocorridoEm ?? new Date(),
    });
  } catch (erro) {
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message };
    }
    if (erro instanceof Error) return { erro: erro.message };
    throw erro;
  }

  revalidatePath("/estoque");
  revalidatePath("/estoque/movimentos");
  return { salvos: 1 };
}

export async function transferirAcao(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const analise = esquemaTransferencia.safeParse({
    insumoId: dados.get("insumoId") ?? "",
    localId: dados.get("localId") ?? "",
    localDestinoId: dados.get("localDestinoId") ?? "",
    quantidade: dados.get("quantidade") ?? "",
    motivo: dados.get("motivo") ?? "",
  });
  if (!analise.success) return { erros: coletarErros(analise.error.issues) };

  try {
    await transferir(contexto, analise.data);
  } catch (erro) {
    if (erro instanceof SemPermissao || erro instanceof ExigeUnidade) {
      return { erro: erro.message };
    }
    if (erro instanceof Error) return { erro: erro.message };
    throw erro;
  }

  revalidatePath("/estoque");
  revalidatePath("/estoque/movimentos");
  return { salvos: 1 };
}
