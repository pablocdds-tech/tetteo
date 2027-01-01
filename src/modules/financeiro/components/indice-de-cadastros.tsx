import Link from "next/link";

import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Icone, type NomeDeIcone } from "@/design-system/icones";

/**
 * CADASTROS — o índice do que se configura uma vez e se consulta às vezes.
 *
 * Antes, estes oito destinos disputavam o menu lateral com o trabalho do dia
 * (lançar, conciliar) e ainda se repetiam em abas dentro de cada tela. Aqui
 * eles ficam num lugar só, cada um dizendo para que serve.
 *
 * As permissões são as mesmas de cada tela: o que a pessoa não pode abrir não
 * aparece.
 */
type Destino = {
  rota: string;
  nome: string;
  para: string;
  icone: NomeDeIcone;
  /**
   * "diretor": só o diretor; "resultado": quem vê o resultado; ausente: quem
   * vê o Financeiro.
   */
  exige?: "diretor" | "resultado";
};

const GRUPOS: { titulo: string; destinos: Destino[] }[] = [
  {
    titulo: "Quem e o quê",
    destinos: [
      {
        rota: "/financeiro/pessoas",
        nome: "Pessoas",
        para: "Fornecedores, clientes e funcionários, com plano e prazo padrão.",
        icone: "pessoas",
      },
      {
        rota: "/financeiro/planos",
        nome: "Plano de contas",
        para: "As categorias de receita e despesa e o que entra no resultado.",
        icone: "colunas",
      },
      {
        rota: "/financeiro/centros",
        nome: "Centros de custo",
        para: "Salão, delivery, produção: onde a despesa acontece.",
        icone: "grade",
      },
      {
        rota: "/financeiro/rateios",
        nome: "Regras de rateio",
        para: "Como uma despesa se divide entre os centros de custo.",
        icone: "filtro",
      },
    ],
  },
  {
    titulo: "Onde o dinheiro está",
    destinos: [
      {
        rota: "/financeiro/contas",
        nome: "Empresas e contas",
        para: "Os CNPJs, as contas bancárias e de pessoa física, e os saldos.",
        icone: "moeda",
      },
      {
        rota: "/financeiro/cartoes",
        nome: "Cartões de crédito",
        para: "Os cartões, as compras lançadas neles e a fatura de cada mês.",
        icone: "moeda",
      },
      {
        rota: "/financeiro/transferencias",
        nome: "Transferências",
        para: "Movimentações entre contas; não são receita nem despesa.",
        icone: "atualizar",
      },
    ],
  },
  {
    titulo: "Canais de venda",
    destinos: [
      {
        rota: "/financeiro/canais",
        nome: "Margem por canal",
        para: "Receita, taxa e margem de iFood, salão e demais canais; cadastro da taxa de cada um.",
        icone: "colunas",
        exige: "resultado",
      },
    ],
  },
  {
    titulo: "Integrações",
    destinos: [
      {
        rota: "/financeiro/recebimentos-pdv",
        nome: "Recebimentos do PDV",
        para: "Em que conta, com que taxa e prazo cai cada forma de pagamento.",
        icone: "monitor",
        exige: "diretor",
      },
      {
        rota: "/financeiro/integracoes",
        nome: "Integrações bancárias",
        para: "A ligação com o Banco Inter para consultar extrato e conciliar.",
        icone: "cadeado",
        exige: "diretor",
      },
    ],
  },
];

export function IndiceDeCadastros({
  unidade,
  diretor,
  resultado = false,
}: {
  unidade: string;
  diretor: boolean;
  /** Pode ver o resultado e a margem da casa. */
  resultado?: boolean;
}) {
  const grupos = GRUPOS.map((g) => ({
    ...g,
    destinos: g.destinos.filter(
      (d) =>
        (d.exige !== "diretor" || diretor) &&
        (d.exige !== "resultado" || resultado),
    ),
  })).filter((g) => g.destinos.length);
  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5">
      <CabecalhoDePagina
        titulo="Cadastros"
        contexto={`Financeiro · ${unidade}`}
      />
      {grupos.map((g) => (
        <section key={g.titulo} aria-labelledby={`cad-${g.titulo}`}>
          <h2
            id={`cad-${g.titulo}`}
            className="text-ink-2 mb-2 text-sm font-semibold"
          >
            {g.titulo}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {g.destinos.map((d) => (
              <li key={d.rota}>
                <Link
                  href={d.rota}
                  className="bg-surface border-line hover:bg-surface-2 focus-visible:outline-accent flex h-full min-h-[72px] items-start gap-3 rounded-lg border p-4 focus-visible:outline-2 focus-visible:outline-offset-3"
                >
                  <span className="bg-surface-2 text-ink-2 grid size-9 flex-none place-items-center rounded-md">
                    <Icone nome={d.icone} tamanho={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-base leading-6 font-semibold md:text-sm md:leading-5">
                      {d.nome}
                    </span>
                    <span className="text-ink-3 mt-0.5 block text-sm leading-5 md:text-[13px]">
                      {d.para}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
