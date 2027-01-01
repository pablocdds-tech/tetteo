import { z } from "zod";
import type { CardapioParaAplicativos } from "@/lib/pedido-aplicativo";

/** `BasicInfo.merchantCategories` do contrato 1.7.1. */
export const CATEGORIAS_LOJA_OD = [
  "BURGERS",
  "PIZZA",
  "FAST_FOOD",
  "HOT_DOG",
  "JAPANESE",
  "DESSERTS",
  "AMERICAN",
  "ICE_CREAM",
  "BBQ",
  "SANDWICH",
  "MEXICAN",
  "BRAZILIAN",
  "PASTRY",
  "ARABIAN",
  "COMFORT_FOOD",
  "VEGETARIAN",
  "VEGAN",
  "BAKERY",
  "HEALTHY",
  "ITALIAN",
  "CHINESE",
  "JUICE_SMOOTHIES",
  "SEAFOOD",
  "CAFE",
  "SALADS",
  "COFFEE_TEA",
  "PASTA",
  "BREAKFAST_BRUNCH",
  "LATIN_AMERICAN",
  "CONVENIENCE",
  "PUB",
  "HAWAIIAN",
  "EUROPEAN",
  "FAMILY_MEALS",
  "FRENCH",
  "INDIAN",
  "PORTUGUESE",
  "SPANISH",
  "GOURMET",
  "KIDS_FRIENDLY",
  "SOUTH_AMERICAN",
  "SPECIALTY_FOODS",
  "ARGENTINIAN",
  "PREMIUM",
  "AFFORDABLE_MEALS",
] as const;

export const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

const texto = (max: number) => z.string().trim().min(1).max(max);

/** O que o padrão exige da loja e o Tetteo não guarda em outro lugar. */
export const esquemaDadosLojaOd = z.strictObject({
  razaoSocial: texto(500),
  descricao: texto(1000),
  emails: z.array(z.email().max(200)).min(1).max(5),
  telefoneComercial: z
    .string()
    .trim()
    .regex(/^\+?\d{10,14}$/, "Informe o telefone só com números, com DDD."),
  categorias: z
    .array(z.enum(CATEGORIAS_LOJA_OD))
    .min(1)
    .max(5)
    .refine((v) => new Set(v).size === v.length, "Categoria repetida."),
  tempoMedioPreparoMinutos: z.number().int().min(1).max(600),
  ticketMedioCentavos: z.number().int().min(0).max(100_000_000).optional(),
  endereco: z.strictObject({
    logradouro: texto(200),
    numero: texto(20),
    complemento: z.string().trim().max(100),
    bairro: texto(100),
    cidade: texto(100),
    uf: z.enum(UFS),
    cep: z.string().regex(/^\d{8}$/, "Informe o CEP com 8 números."),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
});
export type DadosLojaOd = z.infer<typeof esquemaDadosLojaOd>;

/** Só os números do CNPJ, ou nulo quando não são 14. */
export function cnpjOd(documento: string | null | undefined) {
  const numeros = (documento ?? "").replace(/\D/g, "");
  return numeros.length === 14 ? numeros : null;
}

/**
 * O que ainda falta para o cardápio poder ser publicado, em frases para a tela.
 * Lista vazia quer dizer que está pronto.
 */
export function faltasDaLoja(entrada: {
  documento: string | null | undefined;
  dados: unknown;
  cardapio: CardapioParaAplicativos;
}): string[] {
  const faltas: string[] = [];
  const { loja, categorias } = entrada.cardapio;
  if (!cnpjOd(entrada.documento))
    faltas.push("O CNPJ da unidade precisa ter 14 números.");
  if (entrada.dados == null)
    faltas.push(
      "Os dados da loja para os aplicativos ainda não foram preenchidos.",
    );
  else {
    const dados = esquemaDadosLojaOd.safeParse(entrada.dados);
    if (!dados.success) {
      const campos = [
        ...new Set(dados.error.issues.map((i) => String(i.path[0] ?? ""))),
      ]
        .map((campo) => NOMES_DOS_CAMPOS[campo] ?? campo)
        .filter(Boolean);
      faltas.push(
        `Revise os dados da loja para os aplicativos${campos.length ? `: ${campos.join(", ")}` : ""}.`,
      );
    }
  }
  if (!loja.nome.trim()) faltas.push("A loja online precisa de um nome.");
  if (!loja.logo) faltas.push("A loja online precisa de uma foto de logo.");
  if (!loja.aceitaEntrega && !loja.aceitaRetirada)
    faltas.push("A loja online não aceita entrega nem retirada.");
  if (loja.horarios.length !== 7 || !loja.horarios.some((dia) => dia.aberto))
    faltas.push("Nenhum dia da semana tem horário de atendimento.");
  else if (
    loja.horarios.some(
      (dia) => dia.aberto && (!HORA.test(dia.abre) || !HORA.test(dia.fecha)),
    )
  )
    faltas.push("Há um horário de atendimento inválido na loja online.");
  if (!fusoValido(loja.fusoHorario))
    faltas.push("O fuso horário da unidade é inválido.");
  if (!categorias.some((categoria) => categoria.produtos.length > 0))
    faltas.push("Nenhum produto está visível no cardápio online.");
  return faltas;
}

export const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const NOMES_DOS_CAMPOS: Record<string, string> = {
  razaoSocial: "razão social",
  descricao: "descrição",
  emails: "e-mails",
  telefoneComercial: "telefone comercial",
  categorias: "categorias",
  tempoMedioPreparoMinutos: "tempo médio de preparo",
  ticketMedioCentavos: "ticket médio",
  endereco: "endereço",
};
function fusoValido(fuso: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}
