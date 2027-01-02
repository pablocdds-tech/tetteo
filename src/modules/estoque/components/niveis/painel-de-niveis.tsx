"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { BarraDeFiltros } from "@/design-system/barra-de-filtros";
import { Botao } from "@/design-system/botao";
import { Cartao } from "@/design-system/cartao";
import { Tabela, type Coluna } from "@/design-system/tabela";
import { Vazio } from "@/design-system/vazio";
import { emQuantidade, emReais } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade } from "@/lib/numero";

import type { Nivel } from "../../schemas/niveis";
import type { LinhaDeNivel, NiveisDaLoja } from "../../services/niveis";

import { EtiquetaDeNivel } from "./etiqueta-de-nivel";

/**
 * O QUE ACABA E O QUE SOBRA.
 *
 * Abre em "Repor" (crítico e baixo juntos, crítico primeiro), que é a pergunta
 * de quem entra aqui. Os filtros só escondem o que já veio, então moram na
 * memória do navegador.
 */

type Filtro = "repor" | "excesso" | "sem-regra" | "todos";

const NO_FILTRO: Record<Filtro, (nivel: Nivel) => boolean> = {
  repor: (n) => n === "CRITICO" || n === "BAIXO",
  excesso: (n) => n === "EXCESSO",
  "sem-regra": (n) => n === "SEM_REGRA" || n === "SEM_SALDO",
  todos: () => true,
};

const VAZIO: Record<Filtro, string> = {
  repor: "Nada abaixo do mínimo",
  excesso: "Nada acima do máximo",
  "sem-regra": "Todo insumo tem mínimo e contagem",
  todos: "Nenhum insumo cadastrado",
};

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

export function PainelDeNiveis({
  niveis,
  filtroInicial,
}: {
  niveis: NiveisDaLoja;
  filtroInicial: Filtro;
}) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  const { linhas, resumo, saldoVisivel, dinheiro } = niveis;

  const filtradas = useMemo(() => {
    const termo = normalizar(busca);
    return linhas.filter(
      (l) =>
        NO_FILTRO[filtro](l.nivel) &&
        (!termo ||
          normalizar(`${l.nome} ${l.categoria ?? ""}`).includes(termo)),
    );
  }, [linhas, busca, filtro]);

  const medida = (milesimos: number | null, unidade: string) =>
    milesimos === null ? (
      <span className="text-ink-3">—</span>
    ) : (
      <>
        {formatarQuantidade(emQuantidade(milesimos))}{" "}
        <span className="text-ink-3">{unidade}</span>
      </>
    );

  const colunas: Coluna<LinhaDeNivel>[] = [
    {
      chave: "insumo",
      titulo: "Insumo",
      principal: true,
      larguraMin: "12rem",
      celula: (l) => (
        <Link
          href={`/estoque/insumos/${l.insumoId}`}
          className="hover:text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-0"
        >
          {l.nome}
        </Link>
      ),
    },
    {
      chave: "nivel",
      titulo: "Nível",
      celula: (l) => <EtiquetaDeNivel nivel={l.nivel} />,
    },
    ...(saldoVisivel
      ? ([
          {
            chave: "saldo",
            titulo: "Disponível",
            numerica: true,
            celula: (l) => medida(l.saldoMilesimos, l.unidade),
          },
        ] satisfies Coluna<LinhaDeNivel>[])
      : []),
    {
      chave: "minimo",
      titulo: "Mínimo",
      numerica: true,
      celula: (l) => medida(l.minimoMilesimos, l.unidade),
    },
    {
      chave: "maximo",
      titulo: "Máximo",
      numerica: true,
      celula: (l) => medida(l.maximoMilesimos, l.unidade),
    },
    ...(saldoVisivel
      ? ([
          {
            chave: "diferenca",
            titulo: "Falta ou sobra",
            numerica: true,
            celula: (l) =>
              l.faltaMilesimos !== null ? (
                <span className="text-ink font-semibold">
                  faltam {formatarQuantidade(emQuantidade(l.faltaMilesimos))}{" "}
                  {l.unidade}
                </span>
              ) : l.sobraMilesimos !== null ? (
                <>
                  sobram {formatarQuantidade(emQuantidade(l.sobraMilesimos))}{" "}
                  {l.unidade}
                </>
              ) : (
                <span className="text-ink-3">—</span>
              ),
          },
        ] satisfies Coluna<LinhaDeNivel>[])
      : []),
    ...(dinheiro
      ? ([
          {
            chave: "valor",
            titulo: "Valor",
            numerica: true,
            celula: (l) =>
              l.valorCentavos !== null ? (
                formatarMoeda(emReais(l.valorCentavos))
              ) : l.faltaMilesimos !== null || l.sobraMilesimos !== null ? (
                <span className="text-ink-3">sem custo</span>
              ) : (
                <span className="text-ink-3">—</span>
              ),
          },
        ] satisfies Coluna<LinhaDeNivel>[])
      : []),
  ];

  return (
    <Cartao como="section" className="min-w-0 overflow-hidden">
      <BarraDeFiltros
        busca={busca}
        aoBuscar={setBusca}
        rotuloBusca="Buscar por insumo ou categoria"
        nomeDoGrupo="Nível do estoque"
        opcoes={[
          {
            valor: "repor",
            rotulo: "Repor",
            contagem: resumo.CRITICO + resumo.BAIXO,
          },
          {
            valor: "excesso",
            rotulo: "Em excesso",
            contagem: resumo.EXCESSO,
          },
          {
            valor: "sem-regra",
            rotulo: "Sem mínimo ou contagem",
            contagem: resumo.SEM_REGRA + resumo.SEM_SALDO,
          },
          { valor: "todos", rotulo: "Todos", contagem: linhas.length },
        ]}
        selecionado={filtro}
        aoSelecionar={(v) => setFiltro(v as Filtro)}
        aoLimpar={busca.trim() ? () => setBusca("") : undefined}
        resumo={`${filtradas.length} de ${linhas.length} ${linhas.length === 1 ? "insumo" : "insumos"}`}
      />
      <Tabela
        legenda="Insumos da loja com o nível, o mínimo e o máximo de cada um"
        colunas={colunas}
        linhas={filtradas}
        chaveDaLinha={(l) => l.insumoId}
        vazio={
          busca.trim() ? (
            <Vazio
              icone="lupa"
              titulo="Nenhum insumo com esses filtros"
              explicacao={`Nada encontrado para “${busca.trim()}”.`}
              acao={
                <Botao
                  peso="secundario"
                  tamanho="pequeno"
                  onClick={() => setBusca("")}
                >
                  Limpar busca
                </Botao>
              }
            />
          ) : (
            <Vazio
              tom={filtro === "todos" ? "neutro" : "bom"}
              titulo={VAZIO[filtro]}
              explicacao={
                filtro === "excesso"
                  ? "O máximo se define na ficha de cada insumo."
                  : null
              }
            />
          )
        }
      />
    </Cartao>
  );
}
