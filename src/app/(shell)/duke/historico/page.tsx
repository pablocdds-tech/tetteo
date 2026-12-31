import Link from "next/link";
import { notFound } from "next/navigation";

import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";
import {
  autorDaMensagem,
  conversaEmAndamento,
  resumoDaConversa,
  situacaoDaConversa,
  type MensagemDoHistorico,
} from "@/modules/duke/schemas/historico";
import { canalDaConexao } from "@/modules/duke/services/canal";
import { historicoDoCanal } from "@/modules/duke/services/historico";

import { duracao, hora, inteiro, plural, quando } from "../formato";
import { abrirDuke, DukeDeOutraPessoa } from "../porta";

/**
 * O HISTÓRICO DO DUKE — as conversas, do jeito que aconteceram.
 *
 * Só leitura, e só para o dono. Mostra o que ele escreveu (ou a transcrição
 * do áudio, ou a marca da foto), cada consulta que o Duke fez, a resposta, o
 * modelo e o consumo. O resultado bruto das consultas não vem para a tela.
 */

export const dynamic = "force-dynamic";

export default async function HistoricoDoDuke({
  searchParams,
}: {
  searchParams: Promise<{ antes?: string }>;
}) {
  const { acesso } = await abrirDuke();
  if (acesso.tipo === "sem-permissao") notFound();
  if (acesso.tipo === "de-outra-pessoa") return <DukeDeOutraPessoa />;

  const canal =
    acesso.tipo === "dono" ? await canalDaConexao(acesso.conexao) : null;
  const agora = new Date();
  const { antes } = await searchParams;
  // O endereço é digitável: só vale uma data de verdade, numa faixa que o
  // banco aceita.
  const corte = antes ? new Date(antes) : null;
  const ano = corte ? corte.getUTCFullYear() : Number.NaN;
  const antesDe = corte && ano >= 2020 && ano <= 2100 ? corte : null;
  const { conversas, haMais } = canal
    ? await historicoDoCanal(canal.id, { antesDe })
    : { conversas: [], haMais: false };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <CabecalhoDePagina
        titulo="Histórico do Duke"
        contexto="As conversas pelo WhatsApp, com as consultas, o modelo e o consumo. Só leitura."
      />

      {conversas.length === 0 ? (
        <Cartao>
          <Vazio
            icone="relogio"
            titulo={
              antesDe
                ? "Não há conversas mais antigas"
                : "Nenhuma conversa ainda"
            }
            explicacao={
              antesDe
                ? "Você chegou ao começo do histórico."
                : "As conversas aparecem aqui depois da primeira mensagem do aparelho pareado, pelo WhatsApp."
            }
            acao={
              antesDe ? (
                <Link
                  href="/duke/historico"
                  className={estiloDeBotao("secundario", "pequeno")}
                >
                  Voltar às mais recentes
                </Link>
              ) : undefined
            }
          />
        </Cartao>
      ) : (
        conversas.map((conversa) => {
          const resumo = resumoDaConversa(conversa.mensagens);
          return (
            <Cartao key={conversa.id} como="section">
              <TituloDeSecao
                apoio={[
                  plural(resumo.perguntas, "pergunta", "perguntas"),
                  resumo.consultas.length
                    ? `consultas: ${resumo.consultas.join(", ")}`
                    : "sem consultas",
                  resumo.modelos.join(", "),
                  resumo.tokensDeEntrada + resumo.tokensDeSaida > 0
                    ? `${inteiro(resumo.tokensDeEntrada)} tokens de entrada e ${inteiro(resumo.tokensDeSaida)} de saída`
                    : "",
                  conversa.enviosNaoConfirmados > 0
                    ? plural(
                        conversa.enviosNaoConfirmados,
                        "resposta sem entrega confirmada",
                        "respostas sem entrega confirmada",
                      )
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                acao={
                  conversaEmAndamento(conversa, agora) ? (
                    <Etiqueta tom="ok">Em andamento</Etiqueta>
                  ) : undefined
                }
              >
                {quando(conversa.iniciadaEm)}
                <span className="text-ink-3 font-normal">
                  {" · "}
                  {situacaoDaConversa(conversa, agora)}
                </span>
              </TituloDeSecao>
              <details>
                <summary className="text-accent cursor-pointer px-4 py-3 text-sm font-semibold">
                  Ver as {inteiro(conversa.mensagens.length)} linhas desta
                  conversa
                </summary>
                <ol className="divide-line border-line divide-y border-t">
                  {conversa.mensagens.map((mensagem) => (
                    <Linha key={mensagem.ordem} mensagem={mensagem} />
                  ))}
                </ol>
              </details>
            </Cartao>
          );
        })
      )}

      {haMais && conversas.length > 0 && (
        <div className="flex justify-center">
          <Link
            href={`/duke/historico?antes=${encodeURIComponent(
              conversas[conversas.length - 1].ultimaMensagemEm.toISOString(),
            )}`}
            className={estiloDeBotao("secundario", "medio")}
          >
            Conversas mais antigas
          </Link>
        </div>
      )}
    </div>
  );
}

function Linha({ mensagem }: { mensagem: MensagemDoHistorico }) {
  const consulta = mensagem.tipo === "FERRAMENTA";
  const detalhes = [
    hora(mensagem.criadoEm),
    mensagem.modelo,
    mensagem.tokensDeEntrada || mensagem.tokensDeSaida
      ? `${inteiro(mensagem.tokensDeEntrada ?? 0)} + ${inteiro(mensagem.tokensDeSaida ?? 0)} tokens`
      : null,
    duracao(mensagem.duracaoMs),
  ].filter(Boolean);

  return (
    <li className="px-4 py-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-[18px]">
        <span className="text-ink text-sm font-semibold">
          {autorDaMensagem(mensagem)}
        </span>
        <span className="text-ink-3">{detalhes.join(" · ")}</span>
        {consulta && mensagem.ok === false && (
          <Etiqueta tom="ruim">Falhou</Etiqueta>
        )}
      </p>
      {consulta ? (
        <p className="text-ink-2 mt-1 font-mono text-[13px] leading-5 break-words">
          {mensagem.ferramenta}
          {mensagem.entrada && mensagem.entrada !== "{}"
            ? ` ${mensagem.entrada}`
            : ""}
        </p>
      ) : (
        mensagem.texto && (
          <p className="mt-1 text-sm leading-5 break-words whitespace-pre-wrap">
            {mensagem.texto}
          </p>
        )
      )}
    </li>
  );
}
