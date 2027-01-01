import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import {
  proximaCobranca,
  statusDaRotina,
  type Agenda,
  type StatusRotina,
} from "@/lib/agenda";
import { SemPermissao } from "@/lib/erros";
import { emCentavos } from "@/lib/exato";
import { diaDeOperacao, inicioDoDia } from "@/server/cmv/periodo";
import { db } from "@/server/db";

import { criarContagem, exigirUnidade } from "./contagens";
import { fusoDaUnidade } from "./fuso";

/**
 * AS ROTINAS DE CONTAGEM.
 *
 * A rotina é o que transforma contagem em hábito: "a praça se conta todo dia
 * às 7h, o inventário completo é dia 1º". A tela mostra o que está atrasado
 * sem ninguém precisar lembrar — e é essa cobrança silenciosa que faz o CMV
 * sair toda semana em vez de "quando der".
 */

export type RotinaComStatus = {
  id: string;
  nome: string;
  recorrencia: "DIARIA" | "SEMANAL" | "MENSAL";
  diaDaSemana: number | null;
  diaDoMes: number | null;
  horario: string | null;
  local: { id: string; nome: string } | null;
  categorias: string[];
  ultimaFechadaEm: Date | null;
  proxima: Date;
  status: StatusRotina;
  contagemAbertaId: string | null;
  /** O nome de quem conta e de quem confere, quando a rotina diz. */
  responsavel: string | null;
  conferente: string | null;
  /** "10:00" — até quando a contagem do dia precisa ser enviada. */
  horarioLimite: string | null;
  obrigatoria: boolean;
  cega: boolean;
  /** Quantos produtos foram escolhidos à mão. Zero = o escopo é o lugar. */
  produtosEscolhidos: number;
};

/**
 * As pessoas que trabalham nesta unidade — para escolher quem conta e quem
 * confere.
 *
 * São os acessos ATIVOS à unidade, mais os que valem para a organização
 * inteira (acesso sem unidade: diretores e gestores de rede). O Estoque só lê
 * nome e id; quem cadastra gente é Configurações.
 */
export async function listarPessoasDaUnidade(contexto: ContextoSessao) {
  if (!pode(contexto, "estoque.contar")) {
    throw new SemPermissao("ver a equipe da unidade");
  }
  const unidade = exigirUnidade(contexto);

  const acessos = await db.acesso.findMany({
    where: {
      organizacaoId: contexto.organizacao.id,
      status: "ATIVO",
      excluidoEm: null,
      OR: [{ unidadeId: unidade.id }, { unidadeId: null }],
      usuario: { excluidoEm: null },
    },
    select: { usuario: { select: { id: true, nome: true } } },
  });

  const pessoas = new Map(acessos.map((a) => [a.usuario.id, a.usuario.nome]));
  return [...pessoas.entries()]
    .map(([id, nome]) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function listarRotinas(
  contexto: ContextoSessao,
): Promise<RotinaComStatus[]> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);

  const rotinas = await db.rotinaDeContagem.findMany({
    where: { unidadeId: unidade.id, ativo: true },
    include: {
      local: { select: { id: true, nome: true } },
      contagens: {
        // A última fechada dá o status; uma aberta vira o atalho "continuar".
        where: { canceladaEm: null },
        orderBy: { referencia: "desc" },
        take: 5,
        select: { id: true, status: true, referencia: true },
      },
    },
    orderBy: { nome: "asc" },
  });

  const hoje = new Date();

  const idsDePessoas = [
    ...new Set(
      rotinas
        .flatMap((r) => [r.responsavelId, r.conferenteId])
        .filter((v): v is string => !!v),
    ),
  ];
  const pessoas = new Map(
    idsDePessoas.length === 0
      ? []
      : (
          await db.usuario.findMany({
            where: { id: { in: idsDePessoas } },
            select: { id: true, nome: true },
          })
        ).map((u) => [u.id, u.nome]),
  );
  const nomeDe = (id: string | null) => (id ? (pessoas.get(id) ?? null) : null);

  return rotinas.map((r) => {
    const agenda: Agenda = {
      recorrencia: r.recorrencia,
      diaDaSemana: r.diaDaSemana,
      diaDoMes: r.diaDoMes,
    };

    const ultimaFechada =
      r.contagens.find((c) => c.status === "FECHADA")?.referencia ?? null;
    const aberta = r.contagens.find((c) => c.status === "ABERTA");

    return {
      id: r.id,
      nome: r.nome,
      recorrencia: r.recorrencia,
      diaDaSemana: r.diaDaSemana,
      diaDoMes: r.diaDoMes,
      horario: r.horario,
      local: r.local,
      categorias: r.categorias,
      ultimaFechadaEm: ultimaFechada,
      proxima: proximaCobranca(agenda, ultimaFechada, hoje),
      status: statusDaRotina(agenda, ultimaFechada, hoje),
      contagemAbertaId: aberta?.id ?? null,
      responsavel: nomeDe(r.responsavelId),
      conferente: nomeDe(r.conferenteId),
      horarioLimite: r.horarioLimite,
      obrigatoria: r.obrigatoria,
      cega: r.cega,
      produtosEscolhidos: r.insumoIds.length,
    };
  });
}

export async function criarRotina(
  contexto: ContextoSessao,
  dados: {
    nome: string;
    recorrencia: "DIARIA" | "SEMANAL" | "MENSAL";
    diaDaSemana: number | null;
    diaDoMes: number | null;
    horario: string | null;
    localId: string | null;
    categorias: string[];
    // As regras abaixo são opcionais: quem já chamava sem elas continua
    // criando a rotina de sempre (cega, obrigatória, sem tolerância).
    responsavelId?: string | null;
    conferenteId?: string | null;
    horarioLimite?: string | null;
    obrigatoria?: boolean;
    cega?: boolean;
    /** Em percentual: 5 = 5%. */
    toleranciaPercentual?: number | null;
    /** Em reais. */
    toleranciaValor?: number | null;
    insumoIds?: string[];
  },
) {
  if (!pode(contexto, "estoque.contar")) {
    throw new SemPermissao("criar rotinas de contagem");
  }
  const unidade = exigirUnidade(contexto);

  // Pessoa e produto chegam do navegador como texto solto: os dois são
  // conferidos contra a unidade e a organização antes de virar regra.
  const pessoasPedidas = [dados.responsavelId, dados.conferenteId].filter(
    (v): v is string => !!v,
  );
  if (pessoasPedidas.length > 0) {
    const daUnidade = new Set(
      (await listarPessoasDaUnidade(contexto)).map((p) => p.id),
    );
    if (pessoasPedidas.some((id) => !daUnidade.has(id))) {
      throw new Error("A pessoa escolhida não tem acesso a esta unidade.");
    }
  }
  if (
    dados.responsavelId &&
    dados.conferenteId &&
    dados.responsavelId === dados.conferenteId
  ) {
    throw new Error("Quem confere precisa ser outra pessoa.");
  }

  const insumoIds = [...new Set(dados.insumoIds ?? [])];
  if (insumoIds.length > 0) {
    const validos = await db.insumo.count({
      where: {
        id: { in: insumoIds },
        organizacaoId: contexto.organizacao.id,
        excluidoEm: null,
      },
    });
    if (validos !== insumoIds.length) {
      throw new Error("Um dos produtos escolhidos não existe mais.");
    }
  }

  return db.rotinaDeContagem.create({
    data: {
      unidadeId: unidade.id,
      nome: dados.nome,
      recorrencia: dados.recorrencia,
      diaDaSemana: dados.recorrencia === "SEMANAL" ? dados.diaDaSemana : null,
      diaDoMes: dados.recorrencia === "MENSAL" ? dados.diaDoMes : null,
      horario: dados.horario,
      localId: dados.localId,
      categorias: dados.categorias,
      responsavelId: dados.responsavelId ?? null,
      conferenteId: dados.conferenteId ?? null,
      horarioLimite: dados.horarioLimite ?? null,
      obrigatoria: dados.obrigatoria ?? true,
      cega: dados.cega ?? true,
      // 5% → 500 pontos-base; R$ 20 → 2000 centavos. Inteiros, como o resto.
      toleranciaBps:
        dados.toleranciaPercentual == null
          ? null
          : Math.round(dados.toleranciaPercentual * 100),
      toleranciaCentavos:
        dados.toleranciaValor == null
          ? null
          : emCentavos(dados.toleranciaValor),
      insumoIds,
    },
  });
}

/**
 * "Hoje, no horário limite", no relógio da LOJA.
 *
 * O servidor roda em UTC: "10:00" lido no fuso dele seria 7h da manhã em
 * Mossoró, e a contagem nasceria atrasada. O dia também é o da loja — às 22h
 * de lá já é amanhã no servidor.
 */
export function prazoDeHoje(
  horarioLimite: string | null,
  fuso: string,
  agora = new Date(),
) {
  if (!horarioLimite) return null;
  const relogio = { fuso, horaDeCorte: "00:00", diaInicialDaSemana: 1 };
  return inicioDoDia(diaDeOperacao(agora, relogio), {
    ...relogio,
    horaDeCorte: horarioLimite,
  });
}

/**
 * "Contar agora": abre a contagem desta rotina.
 *
 * Se já existe uma aberta, devolve ela — apertar o botão duas vezes não pode
 * criar duas folhas pela metade.
 */
export async function executarRotina(contexto: ContextoSessao, id: string) {
  if (!pode(contexto, "estoque.contar")) {
    throw new SemPermissao("abrir contagens");
  }
  const unidade = exigirUnidade(contexto);

  const rotina = await db.rotinaDeContagem.findFirst({
    where: { id, unidadeId: unidade.id, ativo: true },
    include: {
      contagens: {
        where: { status: "ABERTA", canceladaEm: null },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!rotina) throw new Error("Rotina não encontrada.");

  if (rotina.contagens[0]) return { id: rotina.contagens[0].id };

  return criarContagem(contexto, {
    referencia: new Date(),
    descricao: rotina.nome,
    categorias: rotina.categorias,
    localId: rotina.localId,
    rotinaId: rotina.id,
    // As regras são CONGELADAS na contagem: mudar a rotina amanhã não muda a
    // régua com que a contagem de hoje foi feita.
    insumoIds: rotina.insumoIds,
    regras: {
      cega: rotina.cega,
      responsavelId: rotina.responsavelId,
      conferenteId: rotina.conferenteId,
      prazoEm: prazoDeHoje(
        rotina.horarioLimite,
        await fusoDaUnidade(unidade.id),
      ),
      toleranciaBps: rotina.toleranciaBps,
      toleranciaCentavos: rotina.toleranciaCentavos,
    },
  });
}

export async function desativarRotina(contexto: ContextoSessao, id: string) {
  if (!pode(contexto, "estoque.contar")) {
    throw new SemPermissao("alterar rotinas de contagem");
  }
  const unidade = exigirUnidade(contexto);

  const rotina = await db.rotinaDeContagem.findFirst({
    where: { id, unidadeId: unidade.id },
    select: { id: true },
  });
  if (!rotina) throw new Error("Rotina não encontrada.");

  await db.rotinaDeContagem.update({
    where: { id },
    data: { ativo: false },
  });
}

/** Os lugares da unidade — para o formulário de rotina e de contagem. */
export async function listarLocais(contexto: ContextoSessao) {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);

  return db.localEstoque.findMany({
    where: { unidadeId: unidade.id, ativo: true },
    select: { id: true, nome: true },
    orderBy: { ordem: "asc" },
  });
}
