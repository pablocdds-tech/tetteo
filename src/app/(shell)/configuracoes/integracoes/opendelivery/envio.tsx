"use client";

import { useState, useTransition, type FormEvent } from "react";
import { ERRO_GENERICO, type EstadoOd } from "./textos";

/**
 * Envia um formulário (ou um clique) para uma ação do servidor e guarda a
 * resposta só no estado do componente. O formulário não é limpo quando dá
 * erro: o que a pessoa digitou continua lá.
 */
export function useEnvio(opcoes: { limparAoConcluir?: boolean } = {}) {
  const [estado, setEstado] = useState<EstadoOd>({});
  const [ocupado, iniciar] = useTransition();
  function executar(acao: () => Promise<EstadoOd>, depois?: () => void) {
    if (ocupado) return;
    iniciar(async () => {
      try {
        const resposta = await acao();
        setEstado(resposta);
        if (!resposta.erro) depois?.();
      } catch {
        setEstado({ erro: ERRO_GENERICO });
      }
    });
  }
  function enviar(acao: (dados: FormData) => Promise<EstadoOd>) {
    return (evento: FormEvent<HTMLFormElement>) => {
      evento.preventDefault();
      const formulario = evento.currentTarget;
      executar(
        () => acao(new FormData(formulario)),
        opcoes.limparAoConcluir ? () => formulario.reset() : undefined,
      );
    };
  }
  return { estado, ocupado, executar, enviar, esquecer: () => setEstado({}) };
}

export function Mensagens({ estado }: { estado: EstadoOd }) {
  return (
    <div aria-live="polite">
      {estado.erro && (
        <p role="alert" className="bg-bad-sub text-bad rounded-md p-3 text-sm">
          {estado.erro}
        </p>
      )}
      {estado.ok && !estado.erro && (
        <p className="bg-ok-sub text-ok rounded-md p-3 text-sm">{estado.ok}</p>
      )}
    </div>
  );
}
