import { diaPorExtenso, hojeNaLoja } from "./validade";

/**
 * OS LEMBRETES DE ROTINA — o aviso dentro do sistema.
 *
 * A rotina já dizia "para hoje" e "atrasada". O que faltava era dizer isso A
 * QUEM interessa e NA HORA em que interessa: a contagem das 10h só vira
 * lembrete quando o relógio se aproxima das 10h, e aparece para quem tem que
 * contar — e, se atrasar, também para quem confere, que é quem pode cobrar.
 *
 * NÃO HÁ ENVIO. Nada de WhatsApp, e-mail, job ou cron: o lembrete é calculado
 * quando a pessoa abre o Estoque, a partir do relógio da loja. Quem não abre
 * o sistema não é lembrado — e a tela não finge o contrário.
 *
 * Função pura: recebe o instante e o fuso, não consulta relógio nem banco.
 */

/** Quantos minutos antes do horário limite o lembrete aparece. */
export const ANTECEDENCIA_EM_MINUTOS = 60;

export type RotinaParaLembrar = {
  id: string;
  nome: string;
  recorrencia: "DIARIA" | "SEMANAL" | "MENSAL";
  /** 0 = domingo. */
  diaDaSemana: number | null;
  diaDoMes: number | null;
  /** "10:00" — até quando a contagem do dia precisa ser ENVIADA. */
  horarioLimite: string | null;
  obrigatoria: boolean;
  responsavelId: string | null;
  responsavel: string | null;
  conferenteId: string | null;
  /**
   * O dia (da loja) da última contagem desta rotina que foi ENVIADA para
   * conferência ou aprovada. Enviar já cumpre a parte de quem conta.
   */
  ultimaEntregueNoDia: string | null;
  /** Uma contagem desta rotina que está aberta ou em recontagem. */
  contagemEmAndamentoId: string | null;
};

export type QuemOlha = {
  usuarioId: string;
  podeContar: boolean;
  podeConferir: boolean;
};

export type LembreteDeRotina = {
  rotinaId: string;
  nome: string;
  situacao: "PERTO_DO_LIMITE" | "ATRASADA";
  /** Por que esta pessoa está vendo: ela conta, ou ela confere. */
  papel: "RESPONSAVEL" | "CONFERENTE";
  /** A frase inteira, pronta para a tela. */
  texto: string;
  contagemEmAndamentoId: string | null;
};

const numeroDoDia = (dia: string) =>
  Math.round(Date.parse(`${dia}T00:00:00.000Z`) / 86_400_000);
const diaDoNumero = (numero: number) =>
  new Date(numero * 86_400_000).toISOString().slice(0, 10);

/**
 * O dia em que a rotina era devida no período atual: hoje (diária), o último
 * dia-da-semana marcado (semanal) ou o último dia-do-mês marcado (mensal,
 * limitado a 28 para existir em fevereiro — a mesma regra de `lib/agenda`).
 */
export function diaDevido(
  rotina: Pick<RotinaParaLembrar, "recorrencia" | "diaDaSemana" | "diaDoMes">,
  hoje: string,
): string {
  if (rotina.recorrencia === "DIARIA") return hoje;

  const numero = numeroDoDia(hoje);
  if (rotina.recorrencia === "SEMANAL") {
    const diaDaSemana = new Date(`${hoje}T00:00:00.000Z`).getUTCDay();
    const alvo = rotina.diaDaSemana ?? 1;
    return diaDoNumero(numero - ((diaDaSemana - alvo + 7) % 7));
  }

  const alvo = Math.min(rotina.diaDoMes ?? 1, 28);
  const [ano, mes, dia] = hoje.split("-").map(Number);
  const nesteMes = dia >= alvo;
  const data = new Date(Date.UTC(ano, nesteMes ? mes - 1 : mes - 2, alvo));
  return data.toISOString().slice(0, 10);
}

function minutosDoDia(agora: Date, fuso: string) {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: fuso,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(agora);
  const de = (tipo: string) =>
    Number(partes.find((p) => p.type === tipo)?.value ?? 0);
  return de("hour") * 60 + de("minute");
}

function minutosDoHorario(horario: string | null) {
  const partes = /^(\d{1,2}):(\d{2})$/.exec(horario ?? "");
  if (!partes) return null;
  return Number(partes[1]) * 60 + Number(partes[2]);
}

function emTempo(minutos: number) {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`;
}

/**
 * Os lembretes para quem está olhando, os atrasados primeiro.
 *
 * QUEM VÊ O QUÊ
 *   perto do limite  → só quem conta;
 *   atrasada         → quem conta E quem confere.
 * "Quem conta" é o responsável da rotina; se a rotina não tem responsável,
 * é qualquer pessoa que possa contar. O mesmo vale para o conferente.
 *
 * O QUE NÃO VIRA LEMBRETE
 *   · rotina opcional — o aviso dela continua sendo só o "para hoje";
 *   · rotina do dia sem horário limite, enquanto é o dia dela — não há hora
 *     de que se aproximar; passa a "atrasada" quando o dia vira;
 *   · contagem já enviada — quem conta fez a parte dele; a conferência
 *     pendente aparece em "Para fazer agora".
 */
export function lembretesDeRotina(
  rotinas: RotinaParaLembrar[],
  quem: QuemOlha,
  agora: Date,
  fuso: string,
): LembreteDeRotina[] {
  const hoje = hojeNaLoja(agora, fuso);
  const minutosAgora = minutosDoDia(agora, fuso);
  const lembretes: LembreteDeRotina[] = [];

  for (const rotina of rotinas) {
    if (!rotina.obrigatoria) continue;

    const devido = diaDevido(rotina, hoje);
    if (rotina.ultimaEntregueNoDia && rotina.ultimaEntregueNoDia >= devido) {
      continue;
    }

    const limite = minutosDoHorario(rotina.horarioLimite);
    let situacao: LembreteDeRotina["situacao"];
    let quando: string;

    if (devido < hoje) {
      situacao = "ATRASADA";
      quando = `era para ${diaPorExtenso(devido).slice(0, 5)}${rotina.horarioLimite ? `, até ${rotina.horarioLimite}` : ""}`;
    } else if (limite === null) {
      continue;
    } else if (minutosAgora > limite) {
      situacao = "ATRASADA";
      quando = `o limite era ${rotina.horarioLimite} de hoje (passou há ${emTempo(minutosAgora - limite)})`;
    } else if (limite - minutosAgora <= ANTECEDENCIA_EM_MINUTOS) {
      situacao = "PERTO_DO_LIMITE";
      quando =
        limite === minutosAgora
          ? `o limite é agora, ${rotina.horarioLimite}`
          : `faltam ${emTempo(limite - minutosAgora)} para o limite das ${rotina.horarioLimite}`;
    } else {
      continue;
    }

    const conta =
      rotina.responsavelId === quem.usuarioId ||
      (rotina.responsavelId === null && quem.podeContar);
    const confere =
      rotina.conferenteId === quem.usuarioId ||
      (rotina.conferenteId === null && quem.podeConferir);

    const papel = conta
      ? "RESPONSAVEL"
      : confere && situacao === "ATRASADA"
        ? "CONFERENTE"
        : null;
    if (!papel) continue;

    const andamento = rotina.contagemEmAndamentoId
      ? " A contagem foi começada e ainda não foi enviada."
      : "";
    const texto =
      papel === "RESPONSAVEL"
        ? situacao === "ATRASADA"
          ? `${rotina.nome} está atrasada: ${quando}.${andamento}`
          : `${rotina.nome}: ${quando}.${andamento}`
        : `${rotina.nome} está atrasada: ${quando}. Quem conta: ${rotina.responsavel ?? "ninguém definido"}. Você é quem confere.${andamento}`;

    lembretes.push({
      rotinaId: rotina.id,
      nome: rotina.nome,
      situacao,
      papel,
      texto,
      contagemEmAndamentoId: rotina.contagemEmAndamentoId,
    });
  }

  return lembretes.sort(
    (a, b) =>
      (a.situacao === "ATRASADA" ? 0 : 1) -
        (b.situacao === "ATRASADA" ? 0 : 1) ||
      a.nome.localeCompare(b.nome, "pt-BR"),
  );
}
