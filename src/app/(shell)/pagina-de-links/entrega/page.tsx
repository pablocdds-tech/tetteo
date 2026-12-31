import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { configurarEntregaAcao } from "@/modules/links/acoes";
import { CaminhoDaEntrega } from "@/modules/links/components/pagina/caminho-da-entrega";
import { Moldura } from "@/modules/links/components/pagina/moldura";
import { AcaoRapida } from "@/modules/links/components/painel/acao-rapida";
import { Caixa, Texto } from "@/modules/links/components/painel/campos";
import { EscolhaDaEntrega } from "@/modules/links/components/painel/escolha-da-entrega";
import { quando } from "@/modules/links/components/painel/quando";
import {
  entregaPublica,
  escolhaDeHoje,
  ROTULO_NIVEL,
  type Nivel,
} from "@/modules/links/pagina/entrega";
import { consultarConteudo } from "@/modules/links/services/conteudo";
import { consultarEntrega } from "@/modules/links/services/entrega";
import { medirTempos } from "@/modules/links/services/publico";

const FAIXAS: Nivel[] = ["rapida", "normal", "demorada"];

export default async function TempoDeEntrega() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.ver") || !pode(ctx, "links.entrega")) notFound();
  if (!ctx.unidadeAtiva)
    return (
      <p className="text-ink-3 text-sm">
        Escolha uma unidade no alto da tela para mudar o tempo de entrega dela.
      </p>
    );
  const [{ cfg, publicada }, entrega] = await Promise.all([
    consultarConteudo(ctx),
    consultarEntrega(ctx),
  ]);
  const agora = new Date();
  const fuso = cfg.lojas[0]?.fusoHorario ?? "America/Fortaleza";
  const escolha = escolhaDeHoje(entrega, fuso, agora);
  const medida = await medirTempos(
    { organizacaoId: ctx.organizacao.id, unidadeId: ctx.unidadeAtiva.id },
    cfg,
    agora,
    true,
  );
  const visao = entregaPublica({ ...entrega, mostrar: true }, fuso, agora)!;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <CabecalhoDePagina
        titulo="Tempo de entrega"
        contexto="Toque em como a entrega está agora. O cliente vê em até 20 segundos."
      />
      {!publicada && (
        <p className="bg-warn-sub text-warn rounded-md px-3 py-2 text-sm">
          A página ainda não está publicada: o cliente só vê depois disso.
        </p>
      )}
      <EscolhaDaEntrega
        faixas={entrega.faixas}
        atual={escolha?.nivel ?? "normal"}
      />
      <p className="text-ink-3 text-sm">
        {escolha
          ? `${ROTULO_NIVEL[escolha.nivel]} desde ${quando(escolha.em)}, por ${escolha.por}. Amanhã volta ao normal sozinho.`
          : "Ninguém mudou hoje: vale o tempo normal."}
        {medida.casaMin &&
          ` Pelos pedidos ${medida.janela === "dia" ? "de hoje" : "da última hora"}, da compra até a baixa está levando uns ${medida.casaMin} minutos.`}
      </p>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Cartao como="section">
          <TituloDeSecao
            apoio={
              entrega.mostrar
                ? "Some sozinho com a loja fechada."
                : "Desligado: o cliente não vê até você ligar ou tocar em uma opção."
            }
          >
            Como o cliente vê
          </TituloDeSecao>
          <div className="overflow-hidden rounded-b-lg">
            <Moldura tema={cfg.tema} recorte>
              <CaminhoDaEntrega entrega={visao} />
            </Moldura>
          </div>
        </Cartao>
        <Cartao como="section">
          <TituloDeSecao apoio="Do pedido até a casa do cliente, em minutos.">
            Tempos de cada opção
          </TituloDeSecao>
          <AcaoRapida
            // O primeiro toque liga a exibição: a caixa precisa nascer de novo marcada.
            key={String(entrega.mostrar)}
            acao={configurarEntregaAcao}
            rotulo="Salvar tempos"
            tamanho="medio"
            className="flex flex-col items-start gap-4 p-4"
          >
            {FAIXAS.map((n) => (
              <fieldset key={n} className="grid w-full grid-cols-2 gap-3">
                <legend className="mb-1 text-sm font-semibold">
                  {ROTULO_NIVEL[n]}
                </legend>
                <Texto
                  nome={`${n}.de`}
                  rotulo="De"
                  tipo="number"
                  valor={entrega.faixas[n].de}
                />
                <Texto
                  nome={`${n}.ate`}
                  rotulo="Até"
                  tipo="number"
                  valor={entrega.faixas[n].ate}
                />
              </fieldset>
            ))}
            <Caixa
              nome="mostrar"
              rotulo="Mostrar o tempo de entrega na página"
              marcada={entrega.mostrar}
            />
          </AcaoRapida>
        </Cartao>
      </div>
    </div>
  );
}
