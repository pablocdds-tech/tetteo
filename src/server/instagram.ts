import { z } from "zod";

/**
 * O INSTAGRAM DA CASA, pela API oficial com login do Instagram.
 *
 * Conferido em 01/01/2027 em developers.facebook.com/documentation/instagram-platform
 * (get-started, refresh_access_token e instagram-media). O código de acesso da
 * própria conta é gerado no painel da Meta, vale 60 dias e pode ser renovado
 * depois de 24 horas. O endereço das fotos vence, por isso elas são copiadas.
 */
const BASE = "https://graph.instagram.com/v27.0";
export class ErroInstagram extends Error {
  constructor(readonly recusado: boolean) {
    super(recusado ? "código recusado" : "sem resposta");
    this.name = "ErroInstagram";
  }
}
type Busca = typeof fetch;

async function pedir(
  url: string,
  campos: Record<string, string>,
  buscar: Busca,
): Promise<unknown> {
  let r: Response;
  try {
    r = await buscar(`${url}?${new URLSearchParams(campos)}`, {
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new ErroInstagram(false);
  }
  // O corpo do erro pode repetir o código de acesso: não sai daqui.
  if (!r.ok) throw new ErroInstagram([400, 401, 403].includes(r.status));
  return r.json().catch(() => {
    throw new ErroInstagram(false);
  });
}

const esquemaPerfil = z.object({
  user_id: z.coerce.string().regex(/^\d{5,30}$/),
  username: z.string().regex(/^[\w.]{1,40}$/),
  followers_count: z.number().int().min(0).default(0),
  media_count: z.number().int().min(0).default(0),
});
export async function perfilDoInstagram(codigo: string, buscar: Busca = fetch) {
  const bruto = (await pedir(
    `${BASE}/me`,
    {
      fields: "user_id,username,followers_count,media_count",
      access_token: codigo,
    },
    buscar,
  )) as { data?: unknown[] };
  // A documentação mostra a resposta dentro de `data`; aceita as duas formas.
  const lido = esquemaPerfil.safeParse(
    Array.isArray(bruto?.data) ? bruto.data[0] : bruto,
  );
  if (!lido.success) throw new ErroInstagram(false);
  return {
    contaId: lido.data.user_id,
    usuario: lido.data.username,
    seguidores: lido.data.followers_count,
    publicacoes: lido.data.media_count,
  };
}

const esquemaPost = z.object({
  id: z.coerce.string().max(60),
  caption: z.string().optional(),
  media_type: z.string().optional(),
  media_url: z.string().optional(),
  thumbnail_url: z.string().optional(),
  permalink: z.string().regex(/^https:\/\/(www\.)?instagram\.com\//),
  timestamp: z.string().optional(),
  like_count: z.number().int().optional(),
  comments_count: z.number().int().optional(),
});
export async function postsDoInstagram(
  codigo: string,
  contaId: string,
  buscar: Busca = fetch,
) {
  const bruto = (await pedir(
    `${BASE}/${contaId}/media`,
    {
      fields:
        "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
      limit: "12",
      access_token: codigo,
    },
    buscar,
  )) as { data?: unknown[] };
  if (!Array.isArray(bruto?.data)) throw new ErroInstagram(false);
  return bruto.data.flatMap((p) => {
    const l = esquemaPost.safeParse(p);
    if (!l.success) return [];
    const { data: d } = l;
    return [
      {
        id: d.id,
        link: d.permalink,
        legenda: d.caption?.slice(0, 300),
        em: d.timestamp,
        curtidas: d.like_count ?? null,
        comentarios: d.comments_count ?? null,
        foto: d.media_type === "VIDEO" ? d.thumbnail_url : d.media_url,
      },
    ];
  });
}

export async function renovarInstagram(codigo: string, buscar: Busca = fetch) {
  const lido = z
    .object({
      access_token: z.string().min(20),
      expires_in: z.number().positive(),
    })
    .safeParse(
      await pedir(
        "https://graph.instagram.com/refresh_access_token",
        { grant_type: "ig_refresh_token", access_token: codigo },
        buscar,
      ),
    );
  if (!lido.success) throw new ErroInstagram(false);
  return {
    codigo: lido.data.access_token,
    segundos: lido.data.expires_in,
  };
}

const LIMITE = 12 * 1024 * 1024;
/** Só baixa dos servidores de imagem da Meta, e para no limite de tamanho. */
export async function baixarFotoDoInstagram(
  endereco: string | undefined,
  buscar: Busca = fetch,
): Promise<Uint8Array | null> {
  try {
    const u = new URL(endereco ?? "");
    if (
      u.protocol !== "https:" ||
      u.port ||
      !/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(u.hostname)
    )
      return null;
    const r = await buscar(u, {
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
      cache: "no-store",
    });
    if (!r.ok || !r.body) return null;
    const partes: Uint8Array[] = [];
    let total = 0;
    for await (const parte of r.body as unknown as AsyncIterable<Uint8Array>) {
      total += parte.length;
      if (total > LIMITE) return null;
      partes.push(parte);
    }
    return new Uint8Array(Buffer.concat(partes));
  } catch {
    return null;
  }
}
