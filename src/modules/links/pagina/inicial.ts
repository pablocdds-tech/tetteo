import type { ConfiguracaoDoSite } from "./types";

/**
 * O ponto de partida de uma unidade que ainda não escreveu nada. Só o que o
 * Tetteo já sabe (o nome) e textos neutros: endereço, horário e contato ficam
 * vazios até alguém informar, e o aviso de demonstração começa ligado.
 */
export function conteudoInicial(
  marca: string,
  unidade: string,
): ConfiguracaoDoSite {
  return {
    demonstracao: true,
    marca: { nome: marca.slice(0, 60) },
    tema: {
      fundo: "#8c2f1b",
      fundoEscuro: "#2b1410",
      destaque: "#f2b233",
      destaqueEscuro: "#c98a12",
    },
    textos: {
      chamada: "Pedir agora",
      tituloLojas: "Peça na nossa loja",
      tituloAvaliacoes: "O que estão falando da gente",
      subAvaliacoes: "Avaliações de clientes.",
      tituloInstagram: "Direto do nosso Instagram",
    },
    redes: {},
    apoio: {
      sugestoes: {
        mostrar: true,
        titulo: "Mande sua sugestão",
        sub: "Conte o que você gostaria de ver por aqui",
      },
    },
    barraFixa: true,
    diasFechados: [],
    lojas: [
      {
        id: "loja",
        nome: unidade.slice(0, 40),
        servicos: [],
        fusoHorario: "America/Fortaleza",
        horarios: [],
        canais: {},
      },
    ],
    avaliacoes: [],
    instagram: [],
    mascote: {
      nome: "Mascote",
      mensagens: [
        {
          id: "inicio",
          gatilho: "inicio",
          texto: "Oi! Precisa de ajuda? Toque em mim que eu chamo a loja.",
        },
      ],
    },
    metricas: { fonte: "nenhuma", intervaloMs: 20_000 },
  };
}
