import { z } from "zod";
import type { AparenciaExterna } from "@/lib/catalogo-externo";

/**
 * TEXTOS E FOTOS DO CARDÁPIO WEB, lidos do mesmo arquivo do catálogo.
 *
 * O endereço da foto vem de um arquivo que alguém escolheu no computador: só o
 * depósito público do Cardápio Web é aceito, sem seguir desvio. Sem isso, o
 * servidor buscaria qualquer endereço que o arquivo mandasse.
 */
const DEPOSITO = "https://storage.googleapis.com";
const PASTA = "/prod-cardapio-web/uploads/";
const SEM_FOTO = "item_no_image";
const LIMITE = 12 * 1024 * 1024;

const aparencia = {
  name: z.string(),
  description: z.string().nullish(),
  image: z.object({ image_url: z.string().nullish() }).nullish(),
};
const esquema = z.object({
  categories: z.array(
    z.object({
      items: z.array(
        z.object({
          id: z.number().int().positive(),
          ...aparencia,
          option_groups: z
            .array(z.object({ options: z.array(z.object(aparencia)) }))
            .default([]),
        }),
      ),
    }),
  ),
});
type Aparencia = z.infer<z.ZodObject<typeof aparencia>>;

function enderecoPermitido(valor: string) {
  if (!URL.canParse(valor)) return null;
  const url = new URL(valor);
  return url.origin === DEPOSITO &&
    url.pathname.startsWith(PASTA) &&
    !url.pathname.includes(SEM_FOTO)
    ? url.href
    : null;
}
const ler = (a: Aparencia) => ({
  descricao: (a.description ?? "").replace(/\s+/g, " ").trim(),
  foto: enderecoPermitido(a.image?.image_url ?? ""),
});

/** Nulo quando o conteúdo não é um cardápio. */
export function traduzirVitrineCw(
  conteudo: unknown,
): AparenciaExterna[] | null {
  const lido = esquema.safeParse(conteudo);
  if (!lido.success) return null;
  const vistos = new Map<string, AparenciaExterna>();
  const juntar = (
    chave: string,
    de: AparenciaExterna["de"],
    aparencia: Aparencia,
  ) => {
    const { descricao, foto } = ler(aparencia);
    if (!descricao && !foto) return;
    const antes = vistos.get(chave);
    vistos.set(chave, {
      de: antes?.de ?? de,
      descricao: antes?.descricao || descricao,
      foto: antes?.foto ?? foto,
    });
  };
  for (const item of lido.data.categories.flatMap((c) => c.items)) {
    const origem = `cardapioweb:${item.id}`;
    juntar(origem, { origem }, item);
    for (const opcao of item.option_groups.flatMap((g) => g.options)) {
      const nome = opcao.name.replace(/\s+/g, " ").trim();
      juntar(`opcao:${nome.toLowerCase()}`, { opcao: nome }, opcao);
    }
  }
  return [...vistos.values()];
}

/** Nulo quando a foto não veio: uma foto a menos não derruba as outras. */
export async function baixarFotoCw(
  endereco: string,
  transporte: typeof fetch = fetch,
  limite = LIMITE,
): Promise<Uint8Array | null> {
  const url = enderecoPermitido(endereco);
  if (!url) return null;
  try {
    const resposta = await transporte(url, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!resposta.ok || !resposta.body) {
      await resposta.body?.cancel();
      return null;
    }
    const leitor = resposta.body.getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.length;
      if (total > limite) {
        await leitor.cancel();
        return null;
      }
      partes.push(value);
    }
    return new Uint8Array(Buffer.concat(partes));
  } catch {
    return null;
  }
}
