import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  enderecosDaConexaoOd,
  origemPublicaOd,
} from "@/app/api/opendelivery/_costura/origem";
import { faltasDaUnidade } from "@/app/api/opendelivery/_costura/merchant";
import { cnpjOd } from "@/connectors/opendelivery/loja";
import { lerLojaOd, listarConexoesOd } from "@/connectors/opendelivery/servico";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { ConexaoOd } from "./conexao";
import { ValorParaCopiar } from "./copiar";
import { FormularioConexaoOd } from "./formulario-conexao";
import { FormularioLojaOd } from "./formulario-loja";

export const dynamic = "force-dynamic";
export const metadata = { title: "Open Delivery | Vitaliano" };

const cnpjNaTela = (cnpj: string) =>
  cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

export default async function OpenDelivery() {
  const sessao = await obterContexto();
  if (!sessao) redirect("/login");
  if (!pode(sessao, "configuracoes.opendelivery")) notFound();
  const unidade = sessao.unidadeAtiva;
  const autorizada =
    !!unidade && sessao.unidadesVisiveis.some((u) => u.id === unidade.id);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <header>
        <Link href="/configuracoes" className="text-accent text-sm">
          Configurações
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Open Delivery
        </h1>
        <p className="text-ink-2 mt-2 max-w-[70ch] text-sm">
          Receba aqui os pedidos de aplicativos de entrega que usam o padrão
          Open Delivery, da Abrasel. O pedido entra direto na cozinha e vira
          venda no PDV{unidade ? ` da ${unidade.nome}` : ""}. Cada aplicativo
          entrega as próprias chaves: você liga um de cada vez.
        </p>
      </header>
      {unidade && autorizada ? (
        <Painel
          sessao={sessao}
          escopo={{
            organizacaoId: sessao.organizacao.id,
            unidadeId: unidade.id,
          }}
        />
      ) : (
        <Cartao className="p-5">
          <p>Selecione uma unidade no topo para configurar os aplicativos.</p>
        </Cartao>
      )}
    </div>
  );
}

async function Painel({
  sessao,
  escopo,
}: {
  sessao: NonNullable<Awaited<ReturnType<typeof obterContexto>>>;
  escopo: { organizacaoId: string; unidadeId: string };
}) {
  const [loja, conexoes, faltas, cabecalhos] = await Promise.all([
    lerLojaOd(sessao),
    listarConexoesOd(sessao),
    faltasDaUnidade(escopo),
    headers(),
  ]);
  const origem = origemPublicaOd({ headers: cabecalhos });
  const cnpj = cnpjOd(loja.documento);
  return (
    <>
      {process.env.OPENDELIVERY_WORKER_ENABLED === "false" && (
        <p
          role="status"
          className="bg-warn-sub text-warn rounded-lg p-4 text-sm"
        >
          O recebimento automático está desligado no servidor. Os avisos dos
          aplicativos ficam guardados, mas nenhum pedido entra na cozinha até
          ele ser ligado de novo.
        </p>
      )}

      <Cartao como="section">
        <TituloDeSecao apoio="O que os aplicativos mostram sobre a sua loja.">
          Dados da loja para os aplicativos
        </TituloDeSecao>
        <div className="space-y-5 p-5">
          <div className="text-sm">
            <p className="text-ink-3">CNPJ da unidade</p>
            {cnpj ? (
              <p className="font-mono">{cnpjNaTela(cnpj)}</p>
            ) : (
              <p className="bg-warn-sub text-warn mt-1 rounded-md p-3">
                Esta unidade está sem CNPJ, ou ele não tem 14 números. Preencha
                em{" "}
                <Link
                  href={`/configuracoes/unidades/${escopo.unidadeId}`}
                  className="font-semibold underline"
                >
                  Configurações › Unidades
                </Link>{" "}
                antes de salvar os dados abaixo.
              </p>
            )}
          </div>
          <FormularioLojaOd dados={loja.dados} />
          {loja.merchantId && (
            <ValorParaCopiar
              rotulo="Identificação da loja no padrão"
              valor={loja.merchantId}
              ajuda="É como os aplicativos reconhecem a sua loja. Nunca muda."
            />
          )}
        </div>
      </Cartao>

      <Cartao como="section">
        <TituloDeSecao apoio="Enquanto faltar algum item, os aplicativos não conseguem ler o cardápio.">
          O que falta para publicar o cardápio
        </TituloDeSecao>
        <div className="p-5 text-sm">
          {faltas.length ? (
            <ul className="list-disc space-y-1.5 pl-5">
              {faltas.map((falta) => (
                <li key={falta}>{falta}</li>
              ))}
            </ul>
          ) : (
            <p className="text-ok font-semibold">
              O cardápio está pronto para os aplicativos.
            </p>
          )}
          <p className="text-ink-3 mt-3">
            Os produtos, as fotos, os horários e a pausa são os mesmos do
            cardápio online do PDV.
            {pode(sessao, "pdv.configurar") && (
              <>
                {" "}
                <Link href="/pdv/cardapio-online" className="text-accent">
                  Abrir o cardápio online
                </Link>
              </>
            )}
          </p>
        </div>
      </Cartao>

      <Cartao como="section">
        <TituloDeSecao apoio="Um aplicativo por vez. Pausar não apaga nada.">
          Aplicativos ligados
        </TituloDeSecao>
        {conexoes.length ? (
          <div className="divide-line divide-y">
            {conexoes.map((conexao) => (
              <ConexaoOd
                key={conexao.id}
                conexao={conexao}
                enderecos={
                  origem ? enderecosDaConexaoOd(origem, conexao.id) : null
                }
                merchantId={loja.merchantId}
              />
            ))}
          </div>
        ) : (
          <p className="text-ink-3 p-5 text-sm">
            Nenhum aplicativo ligado ainda. Use o formulário abaixo quando um
            aplicativo entregar as chaves dele.
          </p>
        )}
      </Cartao>

      <Cartao como="section">
        <TituloDeSecao apoio="Preencha com o que o aplicativo entregou para a sua loja.">
          Ligar um aplicativo
        </TituloDeSecao>
        <div className="p-5">
          <FormularioConexaoOd />
        </div>
      </Cartao>
    </>
  );
}
