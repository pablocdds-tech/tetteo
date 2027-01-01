"use client";

import { useState } from "react";
import type { ConexaoOdDaTela } from "@/connectors/opendelivery/servico";
import { Botao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import {
  alterarConexaoAcao,
  mudarSituacaoDaConexaoAcao,
  removerConexaoAcao,
  trocarChaveAcao,
} from "./acoes";
import { CamposDaConexao } from "./campos-conexao";
import { ChaveGerada, ValorParaCopiar } from "./copiar";
import { Mensagens, useEnvio } from "./envio";
import { erroDaConexaoNaTela } from "./textos";

const quando = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Sao_Paulo",
      }).format(new Date(iso))
    : "Nenhum ainda";

/** Um aplicativo ligado: o que entregar a ele, como está e o que dá para fazer. */
export function ConexaoOd({
  conexao,
  enderecos,
  merchantId,
}: {
  conexao: ConexaoOdDaTela;
  /** Nulo quando o endereço público do Tetteo não está configurado. */
  enderecos: { cardapio: string; avisos: string } | null;
  merchantId: string | null;
}) {
  const { estado, ocupado, executar } = useEnvio();
  const edicao = useEnvio();
  const [removendo, setRemovendo] = useState(false);
  const erro = conexao.ativa ? erroDaConexaoNaTela(conexao.ultimoErro) : null;
  const parados = conexao.eventosComFalha + conexao.acoesComFalha;
  return (
    <article
      className="space-y-5 p-5"
      aria-label={`Aplicativo ${conexao.nome}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-base font-semibold">{conexao.nome}</h3>
          <Etiqueta tom={conexao.ativa ? "ok" : "neutro"}>
            {conexao.ativa ? "Recebendo pedidos" : "Pausado"}
          </Etiqueta>
        </div>
        <Botao
          type="button"
          peso="secundario"
          tamanho="pequeno"
          disabled={ocupado}
          onClick={() =>
            executar(() =>
              mudarSituacaoDaConexaoAcao(conexao.id, !conexao.ativa),
            )
          }
        >
          {conexao.ativa ? "Pausar" : "Reativar"}
        </Botao>
      </div>

      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-ink-3">Último aviso recebido</dt>
          <dd>{quando(conexao.ultimoEventoEm)}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Avisos na fila</dt>
          <dd>{conexao.eventosPendentes}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Parados por erro</dt>
          <dd>{parados}</dd>
        </div>
      </dl>
      {erro && (
        <p
          role="status"
          className="bg-warn-sub text-warn rounded-md p-3 text-sm"
        >
          {erro}
        </p>
      )}
      {parados > 0 && (
        <p className="text-ink-2 text-sm">
          {conexao.acoesComFalha > 0
            ? "Há pedidos que o aplicativo não aceitou ouvir. Eles aparecem em PDV › Pedidos online, com o botão “Tentar de novo”."
            : "Há avisos do aplicativo que o Tetteo não conseguiu tratar. Peça ao aplicativo para reenviar o pedido."}
        </p>
      )}

      <div className="space-y-4">
        <p className="text-ink-2 text-sm">
          Entregue estes três valores ao aplicativo, mais a chave de leitura do
          cardápio:
        </p>
        {enderecos ? (
          <>
            <ValorParaCopiar
              rotulo="Endereço do cardápio"
              valor={enderecos.cardapio}
            />
            <ValorParaCopiar
              rotulo="Endereço de aviso de pedidos"
              valor={enderecos.avisos}
            />
          </>
        ) : (
          <p className="bg-warn-sub text-warn rounded-md p-3 text-sm">
            O endereço público do Tetteo não está configurado no servidor. Fale
            com quem cuida do sistema para ver os endereços.
          </p>
        )}
        {merchantId ? (
          <ValorParaCopiar rotulo="Identificação da loja" valor={merchantId} />
        ) : (
          <p className="text-ink-3 text-sm">
            A identificação da loja aparece depois que você salvar os dados da
            loja, na seção acima.
          </p>
        )}
      </div>

      <Mensagens estado={estado} />
      {estado.chave && <ChaveGerada chave={estado.chave} />}

      <div className="flex flex-wrap gap-3">
        <Botao
          type="button"
          peso="secundario"
          tamanho="pequeno"
          disabled={ocupado}
          onClick={() => executar(() => trocarChaveAcao(conexao.id))}
        >
          Gerar nova chave de leitura
        </Botao>
        {removendo ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            Remover {conexao.nome}? Os pedidos dele param de entrar.
            <Botao
              type="button"
              peso="destrutivo"
              tamanho="pequeno"
              carregando={ocupado}
              onClick={() =>
                executar(
                  () => removerConexaoAcao(conexao.id),
                  () => setRemovendo(false),
                )
              }
            >
              Sim, remover
            </Botao>
            <Botao
              type="button"
              peso="fantasma"
              tamanho="pequeno"
              disabled={ocupado}
              onClick={() => setRemovendo(false)}
            >
              Não
            </Botao>
          </span>
        ) : (
          <Botao
            type="button"
            peso="fantasma"
            tamanho="pequeno"
            disabled={ocupado}
            onClick={() => setRemovendo(true)}
          >
            Remover
          </Botao>
        )}
      </div>
      <p className="text-ink-3 text-xs">
        Gerar uma chave nova desliga a anterior na hora: o aplicativo só volta a
        ler o cardápio depois de receber a nova.
      </p>

      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          Alterar dados deste aplicativo
        </summary>
        <form
          onSubmit={edicao.enviar(alterarConexaoAcao)}
          className="mt-4 space-y-4"
        >
          <input type="hidden" name="id" value={conexao.id} />
          <CamposDaConexao atual={conexao} />
          <Mensagens estado={edicao.estado} />
          <Botao type="submit" peso="secundario" carregando={edicao.ocupado}>
            Salvar alterações
          </Botao>
        </form>
      </details>
    </article>
  );
}
