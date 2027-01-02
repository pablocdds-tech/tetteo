import { Etiqueta } from "@/design-system/etiqueta";
import { formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

import type { Folha } from "../../services/folha";

/**
 * O QUE EU ENVIEI — a contagem vista por quem só conta, até ser aprovada.
 *
 * Mostra o que foi contado e mais nada: nem o saldo do sistema, nem a
 * diferença, nem quais itens vão ser olhados. Se o gerente pedir recontagem,
 * ela precisa continuar cega — e quem já viu o esperado não reconta, confirma.
 *
 * É componente de servidor de propósito: só o que está desenhado aqui chega
 * ao aparelho.
 */
export function ContagemEnviada({ folha }: { folha: Folha }) {
  const contados = folha.itens.filter((i) => i.milesimos !== null).length;
  const semContar = folha.itens.length - contados;

  return (
    <div>
      <p className="border-line bg-surface text-ink rounded-xl border px-4 py-3 text-sm leading-5">
        <strong className="font-semibold">
          {folha.status === "RECONTAGEM"
            ? "Aguardando recontagem"
            : "Aguardando conferência"}
        </strong>
        <span className="text-ink-2 tabular-nums">
          {" · "}
          {contados} {contados === 1 ? "contado" : "contados"}
          {semContar > 0 && ` · ${semContar} sem contar`}
        </span>
      </p>

      <ul className="border-line bg-surface divide-line mt-3 divide-y rounded-xl border">
        {folha.itens.map((item) => {
          const un = sigla(item.unidade);
          return (
            <li
              key={item.insumoId}
              className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3"
            >
              <div className="min-w-0 flex-1 basis-40">
                <h3 className="text-ink text-base leading-6 font-semibold">
                  {item.nome}
                </h3>
                {item.observacao && (
                  <p className="text-ink-2 text-sm leading-5">
                    {item.observacao}
                  </p>
                )}
              </div>
              {item.recontar && <Etiqueta tom="aviso">Recontar</Etiqueta>}
              {item.marcacao === "A_CONFIRMAR" && (
                <Etiqueta tom="aviso">Contado com dúvida</Etiqueta>
              )}
              <p
                className={`text-right text-base leading-6 font-semibold tabular-nums ${
                  item.milesimos === null ? "text-ink-3" : "text-ink"
                }`}
              >
                {item.milesimos !== null
                  ? `${formatarQuantidade(item.milesimos / 1000)} ${un}`
                  : item.marcacao === "NAO_LOCALIZADO"
                    ? "Não achou"
                    : "Não contado"}
                {item.avariadoMilesimos ? (
                  <span className="text-ink-3 block text-xs leading-[18px] font-normal">
                    + {formatarQuantidade(item.avariadoMilesimos / 1000)} {un}{" "}
                    avariado
                  </span>
                ) : null}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
