"use client";

import { Botao } from "@/design-system/botao";
import { criarConexaoAcao } from "./acoes";
import { CamposDaConexao } from "./campos-conexao";
import { ChaveGerada } from "./copiar";
import { Mensagens, useEnvio } from "./envio";

/** Liga um aplicativo novo e mostra, uma única vez, a chave de leitura. */
export function FormularioConexaoOd() {
  const { estado, ocupado, enviar } = useEnvio({ limparAoConcluir: true });
  return (
    <form onSubmit={enviar(criarConexaoAcao)} className="space-y-5">
      <CamposDaConexao />
      <Mensagens estado={estado} />
      {estado.chave && (
        <>
          <ChaveGerada chave={estado.chave} />
          <p className="text-ink-2 text-sm">
            Os dois endereços e a identificação da loja que o aplicativo pede
            estão em “Aplicativos ligados”, logo acima.
          </p>
        </>
      )}
      <Botao type="submit" carregando={ocupado}>
        Ligar aplicativo
      </Botao>
    </form>
  );
}
