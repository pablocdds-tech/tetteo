import type { PostInstagram } from "./types";

export type PostGuardado = {
  id: string;
  link: string;
  legenda?: string;
  em?: string;
  curtidas: number | null;
  comentarios: number | null;
  /** O arquivo com a cópia da foto. */
  arquivoId: string | null;
};
export type DadosDoInstagram = {
  contaId: string;
  usuario: string;
  seguidores: number;
  publicacoes: number;
  /** Mostrar os posts da conta no lugar dos colocados à mão. */
  mostrar: boolean;
  /** Um ponto por dia, para ver o crescimento. */
  historico: { dia: string; seguidores: number }[];
  posts: PostGuardado[];
};
/** Do Google só o identificador pode ser guardado; nome e endereço são o que a pessoa confirmou. */
export type DadosDoGoogle = { lugarId: string | null; rotulo: string };

/** 30 por dia cabem nas 1.000 consultas grátis por mês que o Google dá hoje. */
export const LIMITE_GOOGLE_POR_DIA = 30;

export const anotarSeguidores = (
  historico: DadosDoInstagram["historico"],
  dia: string,
  seguidores: number,
) =>
  [...historico.filter((h) => h.dia !== dia), { dia, seguidores }]
    .sort((a, b) => a.dia.localeCompare(b.dia))
    .slice(-90);

/** Quanto mudou desde o ponto mais antigo dos últimos 30 dias. Nulo sem dois pontos. */
export function crescimento(historico: DadosDoInstagram["historico"]) {
  const ultimo = historico.at(-1);
  if (!ultimo) return null;
  const limite = new Date(Date.parse(ultimo.dia) - 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const primeiro = historico.find((h) => h.dia >= limite)!;
  return primeiro.dia === ultimo.dia
    ? null
    : {
        desde: primeiro.dia,
        diferenca: ultimo.seguidores - primeiro.seguidores,
      };
}

export const postsParaPagina = (d: DadosDoInstagram): PostInstagram[] =>
  d.posts.flatMap((p) =>
    p.arquivoId
      ? [{ imagem: `/foto/${p.arquivoId}`, link: p.link, legenda: p.legenda }]
      : [],
  );

export const linksDoGoogle = (lugarId: string) => ({
  avaliar: `https://search.google.com/local/writereview?placeid=${encodeURIComponent(lugarId)}`,
  ver: `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(lugarId)}`,
});
