import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Esqueleto, LinhasCarregando } from "@/design-system/esqueleto";
import { Indicador, IndicadorCarregando } from "@/design-system/indicador";
import { Vazio } from "@/design-system/vazio";
import { formatarMoeda } from "@/lib/numero";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { Despensa } from "@/modules/estoque/components/despensa";
import { listarDespensa } from "@/modules/estoque/services/despensa";
import { podeVerPrecos } from "@/modules/estoque/services/precos";

import { criarCotacaoDaDespensa } from "../acoes-da-despensa";

/**
 * A DESPENSA.
 *
 * A primeira tela do Estoque. Responde, sem abrir mais nada: o que está
 * faltando, o que nunca foi contado, e o que vai no pedido desta semana.
 *
 * ---------------------------------------------------------------------------
 * O QUE ESTA TELA ERA.
 *
 * Era "Posição": uma linha por PRATELEIRA, com botões de lugar em cima. Ela
 * respondia "quanto tem na câmara fria" — pergunta de quem conta. Quem COMPRA
 * faz outra: "quanto tem na loja?". Com uma linha por prateleira, o mesmo
 * insumo aparecia três vezes e ninguém somava de cabeça na hora de decidir.
 *
 * Agora é uma linha por INSUMO, com o total da loja, e a divisão por
 * prateleira vive no painel de detalhe — onde ela é resposta, e não ruído.
 * ---------------------------------------------------------------------------
 *
 * O link antigo `?faltando=1` continua funcionando: ele abre a tela já
 * filtrada em "Repor". Endereço que alguém colou no WhatsApp é contrato.
 *
 * Desde janeiro de 2027 ela mora em `/estoque/insumos`. A entrada do Estoque
 * (`/estoque`) virou a Visão geral — que responde "o que preciso fazer
 * agora?" — e manda para cá quem chega com o endereço antigo de reposição.
 */

export default async function PaginaDaDespensa({
  searchParams,
}: {
  searchParams: Promise<{ faltando?: string }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const { faltando } = await searchParams;
  const situacaoInicial = faltando === "1" ? "repor" : "todas";

  return (
    <div className="mx-auto flex w-full max-w-[var(--width-data)] flex-col gap-4">
      <CabecalhoDePagina
        titulo="Insumos"
        contexto={contexto.unidadeAtiva?.nome}
        acao={
          pode(contexto, "estoque.contar") ? (
            <Link
              href="/estoque/contagens/nova"
              className={estiloDeBotao("primario", "medio")}
            >
              Nova contagem
            </Link>
          ) : undefined
        }
        controles={
          pode(contexto, "estoque.lancar") ? (
            <Link
              href="/estoque/importar"
              className={estiloDeBotao("fantasma", "medio")}
            >
              Importar cadastro
            </Link>
          ) : undefined
        }
      />

      <Suspense fallback={<EsqueletoDaDespensa />}>
        <CorpoDaDespensa situacaoInicial={situacaoInicial} />
      </Suspense>
    </div>
  );
}

async function CorpoDaDespensa({
  situacaoInicial,
}: {
  situacaoInicial: "todas" | "repor";
}) {
  const contexto = await obterContexto();
  if (!contexto) return null;

  // Sem permissão, a tela diz isso — e não mostra nada do que existe do outro
  // lado. Sem esta checagem, o serviço recusaria com uma exceção e a pessoa
  // veria "a tela não conseguiu carregar", que é mentira: carregou, e ela só
  // não pode ver.
  if (!pode(contexto, "estoque.ver")) {
    return (
      <Cartao>
        <Vazio
          icone="cadeado"
          titulo="Sem acesso a esta informação"
          explicacao="Seu perfil não inclui ver o estoque."
        />
      </Cartao>
    );
  }

  // Estoque é físico. Somar a rede aqui produziria um número que não
  // corresponde a nenhuma loja — e alguém compraria em cima dele.
  if (!contexto.unidadeAtiva) return <AvisoUnidade acao="Ver a despensa" />;

  const podeVerCustos = pode(contexto, "estoque.custos");
  const despensa = await listarDespensa(contexto);

  if (despensa.itens.length === 0) {
    return (
      <Cartao>
        <Vazio
          icone="caixa"
          titulo="Nenhum insumo cadastrado ainda"
          explicacao="Cadastre os insumos ou importe a sua planilha."
          acao={
            pode(contexto, "estoque.lancar") ? (
              <Link
                href="/estoque/importar"
                className={estiloDeBotao("secundario", "pequeno")}
              >
                Importar cadastro
              </Link>
            ) : undefined
          }
        />
      </Cartao>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div
        className={`grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 ${
          podeVerCustos ? "desk:grid-cols-4" : "desk:grid-cols-3"
        }`}
      >
        <Indicador
          rotulo="Para repor"
          valor={String(despensa.aRepor)}
          tom={despensa.aRepor > 0 ? "atencao" : "positivo"}
          apoio="abaixo do mínimo"
          comparacao=""
        />

        <Indicador
          rotulo="Nunca contados"
          valor={String(despensa.semSaldo)}
          tom={despensa.semSaldo > 0 ? "atencao" : "normal"}
          apoio="fora do valor em estoque"
          comparacao=""
        />

        <Indicador
          rotulo="Sem mínimo"
          valor={String(despensa.semMinimo)}
          apoio="fora do “Para repor”"
          comparacao=""
        />

        {despensa.valorTotal !== null && (
          <Indicador
            rotulo="Valor em estoque"
            valor={formatarMoeda(despensa.valorTotal)}
            apoio={
              despensa.semSaldo > 0
                ? `${despensa.semSaldo} sem saldo de fora`
                : ""
            }
            comparacao=""
          />
        )}
      </div>

      {/* O que se consulta a partir daqui e não tem lugar no menu. */}
      <nav
        aria-label="Mais sobre os insumos"
        className="-my-2 flex flex-wrap gap-x-5"
      >
        {[
          { rota: "/estoque/insumos/reposicao", nome: "Reposição" },
          { rota: "/estoque/compras", nome: "Sugestão de compra" },
          ...(podeVerPrecos(contexto)
            ? [{ rota: "/estoque/insumos/precos", nome: "Preços" }]
            : []),
          { rota: "/estoque/validades", nome: "Validades" },
          { rota: "/estoque/insumos/lugares", nome: "Lugares" },
        ].map(({ rota, nome }) => (
          <Link
            key={rota}
            href={rota}
            className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
          >
            {nome}
          </Link>
        ))}
      </nav>

      <Despensa
        itens={despensa.itens}
        categorias={despensa.categorias}
        unidadeId={contexto.unidadeAtiva.id}
        podeVerCustos={podeVerCustos}
        saldoVisivel={despensa.saldoVisivel}
        podeCotar={pode(contexto, "compras.requisitar")}
        situacaoInicial={situacaoInicial}
        acaoDeCotar={criarCotacaoDaDespensa}
      />
    </div>
  );
}

/** Do tamanho aproximado do que vem — a tela não pula quando o dado chega. */
function EsqueletoDaDespensa() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <span className="sr-only" role="status">
        Carregando a despensa.
      </span>

      <div className="desk:grid-cols-4 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <IndicadorCarregando key={i} />
        ))}
      </div>

      <Esqueleto className="h-[54px] w-full" arredondado="lg" />

      <div className="desk:grid-cols-[7fr_3fr] grid min-w-0 grid-cols-1 items-start gap-4">
        <Cartao className="min-w-0 overflow-hidden">
          <div className="border-line border-b px-4 py-3">
            <Esqueleto className="h-5 w-36" />
          </div>
          <div className="border-line border-b px-4 py-3">
            <Esqueleto className="h-11 w-full" arredondado="md" />
          </div>
          <LinhasCarregando linhas={8} />
        </Cartao>

        <Cartao className="min-w-0 overflow-hidden">
          <div className="border-line border-b px-4 py-3">
            <Esqueleto className="h-5 w-32" />
          </div>
          <div className="flex flex-col gap-3 p-4">
            {[0, 1, 2].map((i) => (
              <Esqueleto key={i} className="h-16 w-full" arredondado="md" />
            ))}
          </div>
        </Cartao>
      </div>
    </div>
  );
}
