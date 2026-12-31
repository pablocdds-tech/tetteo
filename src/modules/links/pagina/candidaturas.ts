/**
 * Candidaturas do "Trabalhe conosco". Coleta o mínimo: não pede CPF nem endereço
 * nesta etapa (a referência pede; aqui ficam para a contratação).
 */
import { soDigitos } from "./reservas";

export type DadosDaCandidatura = {
  nome: string;
  telefone: string;
  email?: string;
  bairro?: string;
  cargos: string[];
  turnos: string[];
  lojaId?: string;
  fimDeSemana?: boolean;
  transporte?: boolean;
  experiencia?: string;
  motivo?: string;
  consentimento: boolean;
};

export const LIMITES_CANDIDATURA = {
  nome: 120,
  email: 160,
  bairro: 80,
  texto: 1000,
  arquivoBytes: 5 * 1024 * 1024,
};

export function validarCandidatura(
  d: DadosDaCandidatura,
  cargosValidos: string[],
  turnosValidos: string[],
): { campo: string; mensagem: string } | null {
  const e = (campo: string, mensagem: string) => ({ campo, mensagem });
  if (d.nome.trim().length < 3 || d.nome.length > LIMITES_CANDIDATURA.nome)
    return e("nome", "Escreva o seu nome completo.");
  const tel = soDigitos(d.telefone);
  if (tel.length < 10 || tel.length > 11)
    return e("telefone", "Confira o WhatsApp, com DDD.");
  if (
    d.email &&
    (d.email.length > LIMITES_CANDIDATURA.email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email))
  )
    return e("email", "Confira o e-mail.");
  if ((d.bairro ?? "").length > LIMITES_CANDIDATURA.bairro)
    return e("bairro", "O bairro ficou longo demais.");
  if (!d.cargos.length || d.cargos.some((c) => !cargosValidos.includes(c)))
    return e("cargos", "Escolha pelo menos um cargo.");
  if (d.turnos.some((t) => !turnosValidos.includes(t)))
    return e("turnos", "Confira os turnos.");
  if (turnosValidos.length && !d.turnos.length)
    return e("turnos", "Escolha pelo menos um turno.");
  if (
    (d.experiencia ?? "").length > LIMITES_CANDIDATURA.texto ||
    (d.motivo ?? "").length > LIMITES_CANDIDATURA.texto
  )
    return e("experiencia", "O texto ficou longo demais.");
  if (!d.consentimento)
    return e(
      "consentimento",
      "Para enviar, é preciso autorizar o uso dos seus dados na seleção.",
    );
  return null;
}

/** Confere o tipo do currículo pelos primeiros bytes, não pelo nome do arquivo. */
export function tipoDoCurriculo(
  bytes: Uint8Array,
): "pdf" | "docx" | "doc" | null {
  const ini = (...v: number[]) => v.every((b, i) => bytes[i] === b);
  if (ini(0x25, 0x50, 0x44, 0x46)) return "pdf"; // %PDF
  if (ini(0x50, 0x4b, 0x03, 0x04)) return "docx"; // zip
  if (ini(0xd0, 0xcf, 0x11, 0xe0)) return "doc"; // formato antigo do Word
  return null;
}

/** (84) 99999-0000 enquanto a pessoa digita. */
export function mascaraTelefone(v: string): string {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10)
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
