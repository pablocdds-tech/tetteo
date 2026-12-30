import { z } from "zod";
import { normalizarTelefone } from "@/lib/telefone";
import { FORMAS_ONLINE } from "./formas";

/** O que a pessoa responsável escolhe em PDV › Cardápio online. */
const texto = (min: number, max: number) => z.string().trim().min(min).max(max);
const hora = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Informe um horário válido.");
export const esquemaConfigLoja = z
  .object({
    nome: texto(2, 80),
    whatsapp: texto(0, 25)
      .transform((v) => (v ? (normalizarTelefone(v) ?? "erro") : ""))
      .refine((v) => v !== "erro", "Confira o WhatsApp da loja, com DDD."),
    endereco: texto(0, 200),
    horarios: z
      .array(
        z
          .object({ aberto: z.boolean(), abre: hora, fecha: hora })
          .refine((d) => !d.aberto || d.abre !== d.fecha, {
            message: "A abertura e o fechamento não podem ser iguais.",
          }),
      )
      .length(7),
    fechamentos: z.array(z.iso.date()).max(60),
    aceitaEntrega: z.boolean(),
    aceitaRetirada: z.boolean(),
    formas: z.array(z.enum(FORMAS_ONLINE)).max(4),
    minimoCentavos: z.number().int().min(0).max(1_000_000),
    retiradaMinutos: z.number().int().min(5).max(240),
    destaques: z
      .array(
        z.object({
          produtoId: texto(1, 100),
          opcaoId: texto(1, 100).nullable(),
        }),
      )
      .max(12),
    categorias: z
      .array(z.object({ nome: texto(1, 60), visivel: z.boolean() }))
      .max(60),
  })
  .strict();
export type ConfigLoja = z.infer<typeof esquemaConfigLoja>;

/** Ponto de partida de uma unidade que ainda não configurou nada. */
export const configInicial = (nome: string): ConfigLoja => ({
  nome,
  whatsapp: "",
  endereco: "",
  horarios: Array.from({ length: 7 }, () => ({
    aberto: true,
    abre: "18:00",
    fecha: "23:00",
  })),
  fechamentos: [],
  aceitaEntrega: true,
  aceitaRetirada: true,
  formas: [...FORMAS_ONLINE],
  minimoCentavos: 0,
  retiradaMinutos: 40,
  destaques: [],
  categorias: [],
});
