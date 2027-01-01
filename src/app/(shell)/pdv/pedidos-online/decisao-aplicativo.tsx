"use client";

import { useState } from "react";
import type { CodigoDeCancelamentoOd } from "@/connectors/opendelivery/andamento";
import { Botao } from "@/design-system/botao";
import styles from "@/modules/pdv/components/cardapio-online-admin.module.css";
import { DestinoEstoqueCancelamento } from "@/modules/pdv/components/destino-estoque-cancelamento";
import { ModalPdv } from "@/modules/pdv/components/modal-pdv";
import {
  MOTIVOS_DE_NEGATIVA,
  MOTIVOS_DE_RECUSA,
  type CartaoDeAplicativo,
} from "./cartoes-aplicativos";
import proprio from "./painel-aplicativos.module.css";

export type Decisao = {
  tipo: "recusar" | "negar" | "aceitar" | "cancelar";
  cartao: CartaoDeAplicativo;
};
export type Escolha = {
  motivo: string;
  codigo: CodigoDeCancelamentoOd;
  destino: "PERDA" | "DEVOLVER";
};

const TEXTOS: Record<
  Decisao["tipo"],
  { titulo: string; confirmar: string; explicacao: string }
> = {
  recusar: {
    titulo: "Recusar o pedido",
    confirmar: "Recusar pedido",
    explicacao:
      "O pedido não entra na cozinha e o aplicativo avisa o cliente do motivo.",
  },
  negar: {
    titulo: "Negar o cancelamento",
    confirmar: "Negar cancelamento",
    explicacao:
      "O pedido continua valendo. O aplicativo recebe o motivo da negativa.",
  },
  aceitar: {
    titulo: "Aceitar o cancelamento",
    confirmar: "Cancelar pedido e venda",
    explicacao:
      "A venda é cancelada no PDV e o aplicativo é avisado. Se o cliente já pagou, a devolução é feita pelo aplicativo.",
  },
  cancelar: {
    titulo: "Cancelar a venda",
    confirmar: "Cancelar a venda",
    explicacao:
      "O aplicativo já cancelou este pedido. Aqui você cancela a venda que ficou aberta no PDV.",
  },
};

/** A janela de confirmação das decisões que não se desfazem com um clique. */
export function DecisaoDeAplicativo({
  decisao,
  erro,
  ocupado,
  aoFechar,
  aoConfirmar,
}: {
  decisao: Decisao;
  erro: string;
  ocupado: boolean;
  aoFechar: () => void;
  aoConfirmar: (escolha: Escolha) => void;
}) {
  const { tipo, cartao } = decisao;
  const textos = TEXTOS[tipo];
  const opcoes: readonly string[] =
    tipo === "recusar"
      ? MOTIVOS_DE_RECUSA.map((m) => m.texto)
      : tipo === "negar"
        ? MOTIVOS_DE_NEGATIVA
        : [];
  const [motivo, setMotivo] = useState("");
  const [destino, setDestino] = useState<"PERDA" | "DEVOLVER">("PERDA");
  const cancelaVenda =
    (tipo === "aceitar" || tipo === "cancelar") && cartao.vendaAberta;
  return (
    <ModalPdv
      aberto
      titulo={`${textos.titulo} ${cartao.displayId} do ${cartao.aplicativo}`}
      aoFechar={aoFechar}
      ocupado={ocupado}
      rodape={
        <>
          <Botao peso="secundario" disabled={ocupado} onClick={aoFechar}>
            Voltar
          </Botao>
          <Botao
            peso="destrutivo"
            type="submit"
            form="decisao-de-aplicativo"
            carregando={ocupado}
          >
            {textos.confirmar}
          </Botao>
        </>
      }
    >
      <form
        id="decisao-de-aplicativo"
        className={styles.recusa}
        onSubmit={(e) => {
          e.preventDefault();
          aoConfirmar({
            motivo,
            codigo:
              MOTIVOS_DE_RECUSA.find((m) => m.texto === motivo)?.codigo ??
              "INTERNAL_DIFFICULTIES_OF_THE_RESTAURANT",
            destino: cartao.podeDevolver ? destino : "PERDA",
          });
        }}
      >
        <p>{textos.explicacao}</p>
        {opcoes.length > 0 && (
          <fieldset className={proprio.escolhas}>
            <legend>Motivo</legend>
            {opcoes.map((opcao) => (
              <label key={opcao}>
                <input
                  type="radio"
                  name="motivo"
                  value={opcao}
                  checked={motivo === opcao}
                  onChange={() => setMotivo(opcao)}
                  required
                />
                <span>{opcao}</span>
              </label>
            ))}
          </fieldset>
        )}
        {cancelaVenda && (
          <DestinoEstoqueCancelamento
            valor={cartao.podeDevolver ? destino : "PERDA"}
            mudar={setDestino}
            disabled={ocupado}
            podeDevolver={cartao.podeDevolver}
          />
        )}
        {erro && (
          <p role="alert" className={styles.erro}>
            {erro}
          </p>
        )}
      </form>
    </ModalPdv>
  );
}
