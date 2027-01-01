import Link from "next/link";

import { Botao } from "@/design-system/botao";

import { desativarRotinaAcao, executarRotinaAcao } from "../acoes";
import { formatadorDaLoja, FUSO_PADRAO } from "../schemas/datas";
import type { RotinaComStatus } from "../services/rotinas";

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function agendaEmTexto(r: RotinaComStatus) {
  const hora = r.horario ? ` ${r.horario}` : "";
  if (r.recorrencia === "DIARIA") return `Diária${hora}`;
  if (r.recorrencia === "SEMANAL")
    return `Semanal (${DIAS[r.diaDaSemana ?? 1]})${hora}`;
  return `Mensal (dia ${r.diaDoMes ?? 1})${hora}`;
}

function escopoEmTexto(r: RotinaComStatus) {
  // Com produtos escolhidos à mão, a folha é exatamente eles — o lugar e as
  // categorias deixam de valer, e dizer "Tudo" ali seria o contrário da verdade.
  if (r.produtosEscolhidos > 0) {
    return `${r.produtosEscolhidos} ${r.produtosEscolhidos === 1 ? "produto escolhido" : "produtos escolhidos"}`;
  }
  const partes = [];
  if (r.local) partes.push(r.local.nome);
  if (r.categorias.length > 0) partes.push(r.categorias.join(", "));
  return partes.length > 0 ? partes.join(" · ") : "Tudo";
}

/** Quem conta e até quando — o que a pessoa precisa saber antes de começar. */
function regrasEmTexto(r: RotinaComStatus) {
  const partes = [];
  if (r.responsavel) partes.push(`Conta: ${r.responsavel}`);
  if (r.conferente) partes.push(`Confere: ${r.conferente}`);
  if (r.horarioLimite) partes.push(`enviar até ${r.horarioLimite}`);
  if (!r.obrigatoria) partes.push("opcional");
  return partes.join(" · ");
}

function Selo({ status }: { status: RotinaComStatus["status"] }) {
  const texto = {
    feita: "Em dia",
    aguardando: "Aguardando",
    atrasada: "Atrasada",
  }[status];
  const estilo = {
    feita: "bg-ok-sub text-ok",
    aguardando: "bg-warn-sub text-warn",
    atrasada: "bg-bad-sub text-bad",
  }[status];

  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${estilo}`}
    >
      {texto}
    </span>
  );
}

/**
 * AS ROTINAS — a parte da tela que cobra.
 *
 * A ordem é por urgência, não alfabética: atrasada em cima, depois o que
 * vence hoje, depois o que está em dia. Quem abre a tela de manhã lê de cima
 * para baixo e sabe o que fazer.
 */
export function PainelDeRotinas({
  rotinas,
  podeContar,
  fuso = FUSO_PADRAO,
}: {
  rotinas: RotinaComStatus[];
  podeContar: boolean;
  /** O fuso da unidade: as datas saem no relógio da loja. */
  fuso?: string;
}) {
  const data = formatadorDaLoja(fuso);
  const peso = { atrasada: 0, aguardando: 1, feita: 2 };
  const ordenadas = [...rotinas].sort(
    (a, b) => peso[a.status] - peso[b.status],
  );

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Rotinas de contagem</h2>
        {podeContar && (
          <Link href="/estoque/contagens/rotinas/nova">
            <Botao peso="secundario" tamanho="pequeno" className="max-md:h-11">
              Nova rotina
            </Botao>
          </Link>
        )}
      </div>

      {ordenadas.length === 0 ? (
        <p className="text-ink-3 mt-2 text-sm">
          Nenhuma rotina ainda. Crie por exemplo &quot;Contagem da praça —
          diária às 7h&quot; ou &quot;Inventário completo — dia 1º&quot;: a tela
          passa a cobrar sozinha o que estiver atrasado.
        </p>
      ) : (
        <div className="border-line divide-line mt-3 divide-y rounded-xl border">
          {ordenadas.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
            >
              {/* No celular o nome ocupa a linha inteira: ao lado dos botões
                  ele era espremido até sobrar uma letra. */}
              <div className="min-w-0 flex-1 basis-full sm:basis-0">
                <span className="text-ink block truncate text-sm font-medium">
                  {r.nome}
                </span>
                <span className="text-ink-3 block truncate text-xs">
                  {escopoEmTexto(r)} · {agendaEmTexto(r)}
                </span>
                {regrasEmTexto(r) && (
                  <span className="text-ink-2 block text-xs leading-[18px]">
                    {regrasEmTexto(r)}
                  </span>
                )}
              </div>

              <div className="text-ink-3 hidden text-right text-xs tabular-nums sm:block">
                <span className="block">
                  última {r.ultimaFechadaEm ? data.dia(r.ultimaFechadaEm) : "—"}
                </span>
                <span className="block">próxima {data.dia(r.proxima)}</span>
              </div>

              <Selo status={r.status} />

              {podeContar && (
                <div className="flex items-center gap-1">
                  <form action={executarRotinaAcao}>
                    <input type="hidden" name="rotinaId" value={r.id} />
                    <Botao
                      tamanho="pequeno"
                      peso={r.status === "feita" ? "secundario" : "primario"}
                      type="submit"
                      className="max-md:h-11"
                    >
                      {r.contagemAbertaId ? "Continuar" : "Contar agora"}
                    </Botao>
                  </form>
                  <form action={desativarRotinaAcao}>
                    <input type="hidden" name="rotinaId" value={r.id} />
                    <Botao
                      peso="fantasma"
                      tamanho="pequeno"
                      type="submit"
                      className="max-md:h-11"
                    >
                      Remover
                    </Botao>
                  </form>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
