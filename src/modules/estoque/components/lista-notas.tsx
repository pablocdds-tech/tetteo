import Link from "next/link";

import { Botao } from "@/design-system/botao";
import { formatarMoeda } from "@/lib/numero";

import { formatadorDaLoja, FUSO_PADRAO } from "../schemas/datas";

type Linha = {
  id: string;
  recebidaEm: Date;
  numero: string | null;
  serie: string | null;
  status: string;
  /** `null` para quem não vê valores: a coluna inteira some. */
  valorTotal: string | null;
  totalItens: number;
  fornecedor: { nome: string };
};

function Selo({ status }: { status: string }) {
  const estilo =
    status === "LANCADA" ? "bg-ok-sub text-ok" : "bg-warn-sub text-warn";
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${estilo}`}
    >
      {status === "LANCADA" ? "Lançada" : "Rascunho"}
    </span>
  );
}

export function ListaNotas({
  notas,
  podeLancar,
  fuso = FUSO_PADRAO,
}: {
  notas: Linha[];
  podeLancar: boolean;
  /** O fuso da unidade: as datas saem no relógio da loja. */
  fuso?: string;
}) {
  const datas = formatadorDaLoja(fuso);
  // O serviço devolve o valor de todas ou de nenhuma: depende de quem olha.
  const comValores = notas.some((n) => n.valorTotal !== null);
  if (notas.length === 0) {
    return (
      <div className="border-line-2 bg-surface-2 rounded-xl border border-dashed px-6 py-10 text-center">
        <p aria-hidden className="text-2xl opacity-50">
          🧾
        </p>
        <p className="mt-2 font-semibold">Nenhuma nota lançada ainda</p>
        <p className="text-ink-3 mx-auto mt-1 max-w-md text-sm">
          É a segunda metade do CMV. Com as contagens de um lado e as compras do
          período do outro, o sistema calcula quanto foi consumido de verdade —
          sem depender de ficha técnica nem do PDV.
        </p>
        {podeLancar && (
          <Link href="/estoque/entradas/nova" className="mt-4 inline-block">
            <Botao>Lançar a primeira nota</Botao>
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="border-line overflow-x-auto rounded-xl border">
      <table
        className={`w-full text-sm ${comValores ? "min-w-[620px]" : "min-w-[500px]"}`}
      >
        <thead>
          <tr className="bg-surface-2 border-line border-b">
            <th className="text-ink-3 px-4 py-2.5 text-left text-xs font-semibold tracking-wider uppercase">
              Chegou
            </th>
            <th className="text-ink-3 px-4 py-2.5 text-left text-xs font-semibold tracking-wider uppercase">
              Fornecedor
            </th>
            <th className="text-ink-3 px-4 py-2.5 text-right text-xs font-semibold tracking-wider uppercase">
              Itens
            </th>
            {comValores && (
              <th className="text-ink-3 px-4 py-2.5 text-right text-xs font-semibold tracking-wider uppercase">
                Valor
              </th>
            )}
            <th className="text-ink-3 px-4 py-2.5 text-left text-xs font-semibold tracking-wider uppercase">
              Situação
            </th>
            <th className="w-px px-4 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {notas.map((n) => (
            <tr
              key={n.id}
              className="border-line hover:bg-surface-2 border-b last:border-b-0"
            >
              <td className="text-ink px-4 py-2.5 font-medium tabular-nums">
                {datas.diaComAno(n.recebidaEm)}
              </td>
              <td className="px-4 py-2.5">
                <span className="text-ink block">{n.fornecedor.nome}</span>
                {n.numero && (
                  <span className="text-ink-3 block text-xs tabular-nums">
                    nº {n.numero}
                    {n.serie ? `/${n.serie}` : ""}
                  </span>
                )}
              </td>
              <td className="text-ink-2 px-4 py-2.5 text-right tabular-nums">
                {n.totalItens}
              </td>
              {comValores && (
                <td className="text-ink px-4 py-2.5 text-right font-medium tabular-nums">
                  {n.valorTotal === null ? "—" : formatarMoeda(n.valorTotal)}
                </td>
              )}
              <td className="px-4 py-2.5">
                <Selo status={n.status} />
              </td>
              <td className="px-4 py-2.5 text-right">
                <Link href={`/estoque/entradas/${n.id}`}>
                  <Botao
                    peso="secundario"
                    tamanho="pequeno"
                    className="max-md:h-11"
                  >
                    {n.status === "RASCUNHO" ? "Continuar" : "Ver"}
                  </Botao>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
