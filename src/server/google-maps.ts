import { z } from "zod";

/**
 * O LUGAR NO GOOGLE MAPS, pela Places API (New).
 *
 * Regras conferidas em 01/01/2027 em developers.google.com/maps/documentation/places:
 * nota e avaliações NÃO podem ser guardadas nem pré-carregadas; só o identificador
 * do lugar pode. Por isso `lerLugar` só é chamada quando o cliente pede, e quem
 * chama não grava a resposta.
 */
const BASE = "https://places.googleapis.com/v1";
export class ErroGoogle extends Error {
  constructor(readonly recusado: boolean) {
    super(recusado ? "chave recusada" : "sem resposta");
    this.name = "ErroGoogle";
  }
}
const ID = /^[A-Za-z0-9_-]{10,300}$/;

async function pedir(
  caminho: string,
  chave: string,
  campos: string,
  corpo: object | undefined,
  buscar: typeof fetch,
): Promise<unknown> {
  let r: Response;
  try {
    r = await buscar(`${BASE}${caminho}`, {
      method: corpo ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": chave,
        "X-Goog-FieldMask": campos,
      },
      body: corpo && JSON.stringify(corpo),
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new ErroGoogle(false);
  }
  if (!r.ok) throw new ErroGoogle([400, 401, 403].includes(r.status));
  return r.json().catch(() => {
    throw new ErroGoogle(false);
  });
}
const nome = z.object({ text: z.string() });

export async function procurarLugar(
  chave: string,
  texto: string,
  buscar: typeof fetch = fetch,
) {
  const lido = z
    .object({
      places: z
        .array(
          z.object({
            id: z.string().regex(ID),
            displayName: nome,
            formattedAddress: z.string().default(""),
          }),
        )
        .default([]),
    })
    .safeParse(
      await pedir(
        "/places:searchText",
        chave,
        "places.id,places.displayName,places.formattedAddress",
        {
          textQuery: texto,
          languageCode: "pt-BR",
          regionCode: "BR",
          pageSize: 5,
        },
        buscar,
      ),
    );
  if (!lido.success) throw new ErroGoogle(false);
  return lido.data.places.slice(0, 5).map((p) => ({
    id: p.id,
    nome: p.displayName.text,
    endereco: p.formattedAddress,
  }));
}

const https = z.string().regex(/^https:\/\//);
const esquemaLugar = z.object({
  rating: z.number().min(0).max(5).optional(),
  userRatingCount: z.number().int().min(0).default(0),
  googleMapsUri: https.optional(),
  reviews: z
    .array(
      z.object({
        rating: z.number().min(1).max(5),
        text: nome.optional(),
        relativePublishTimeDescription: z.string().default(""),
        authorAttribution: z.object({
          displayName: z.string(),
          uri: https.optional(),
          photoUri: https.optional(),
        }),
      }),
    )
    .default([]),
});
export type LugarNoGoogle = {
  nota: number | null;
  total: number;
  link: string | null;
  avaliacoes: {
    nota: number;
    texto: string;
    quando: string;
    autor: string;
    perfil: string | null;
    foto: string | null;
  }[];
};
export async function lerLugar(
  chave: string,
  id: string,
  buscar: typeof fetch = fetch,
): Promise<LugarNoGoogle> {
  if (!ID.test(id)) throw new ErroGoogle(false);
  const lido = esquemaLugar.safeParse(
    await pedir(
      `/places/${id}?languageCode=pt-BR`,
      chave,
      "rating,userRatingCount,googleMapsUri,reviews",
      undefined,
      buscar,
    ),
  );
  if (!lido.success) throw new ErroGoogle(false);
  const { data: d } = lido;
  return {
    nota: d.rating ?? null,
    total: d.userRatingCount,
    link: d.googleMapsUri ?? null,
    // Todas as que vierem, na ordem do Google: escolher só as boas enganaria o cliente.
    avaliacoes: d.reviews.map((r) => ({
      nota: r.rating,
      texto: r.text?.text ?? "",
      quando: r.relativePublishTimeDescription,
      autor: r.authorAttribution.displayName,
      perfil: r.authorAttribution.uri ?? null,
      foto: r.authorAttribution.photoUri ?? null,
    })),
  };
}
