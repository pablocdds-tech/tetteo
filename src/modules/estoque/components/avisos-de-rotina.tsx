import Link from "next/link";

import { estiloDeBotao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";

import { executarRotinaAcao } from "../acoes";
import type { LembreteDeRotina } from "../schemas/lembretes";

/**
 * OS LEMBRETES DE ROTINA, NA TELA.
 *
 * Aparecem no alto da visão geral e das contagens, só para quem tem a ver
 * com a rotina: quem conta (perto do limite e atrasada) e quem confere
 * (atrasada). Cada aviso é uma linha — o nome da rotina e o prazo, "Contagem
 * da praça · o limite era 10:00 de hoje" — com o estado escrito numa etiqueta
 * além da cor, e o botão que resolve.
 *
 * É um aviso DENTRO do sistema: ninguém recebe mensagem fora dele.
 */
/**
 * O prazo, tirado da frase que vem pronta ("<nome> está atrasada: <prazo>.
 * Quem conta: …"): só o trecho entre os dois-pontos e o primeiro ponto.
 */
function prazoDoLembrete(l: LembreteDeRotina): string {
  const resto = l.texto.startsWith(l.nome)
    ? l.texto.slice(l.nome.length)
    : l.texto;
  const inicio = resto.indexOf(": ");
  return (inicio === -1 ? resto : resto.slice(inicio + 2))
    .split(". ")[0]
    .replace(/\.$/, "");
}

export function AvisosDeRotina({
  lembretes,
  podeContar,
}: {
  lembretes: LembreteDeRotina[];
  podeContar: boolean;
}) {
  if (lembretes.length === 0) return null;

  const atrasadas = lembretes.filter((l) => l.situacao === "ATRASADA").length;

  return (
    <section
      aria-labelledby="lembretes-de-rotina"
      className={`min-w-0 rounded-xl border ${
        atrasadas > 0
          ? "border-bad/40 bg-bad-sub"
          : "border-warn/40 bg-warn-sub"
      }`}
    >
      <h2
        id="lembretes-de-rotina"
        className="text-ink flex items-center gap-2 px-4 pt-3 text-sm leading-5 font-semibold"
      >
        <Icone nome="alerta" tamanho={16} />
        {lembretes.length === 1
          ? "Lembrete de rotina"
          : `${lembretes.length} lembretes de rotina`}
      </h2>
      <ul className="divide-line/60 divide-y">
        {lembretes.map((l) => (
          <li
            key={l.rotinaId}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3"
          >
            <p className="text-ink min-w-0 flex-1 basis-56 text-sm leading-5">
              <span className="font-semibold">{l.nome}</span>
              {prazoDoLembrete(l) && ` · ${prazoDoLembrete(l)}`}
            </p>
            <Etiqueta tom={l.situacao === "ATRASADA" ? "ruim" : "aviso"}>
              {l.situacao === "ATRASADA" ? "Atrasada" : "Perto do limite"}
            </Etiqueta>
            {l.contagemEmAndamentoId ? (
              <Link
                href={`/estoque/contagens/${l.contagemEmAndamentoId}`}
                className={`${estiloDeBotao(l.papel === "RESPONSAVEL" ? "primario" : "secundario", "medio")} h-11`}
              >
                {l.papel === "RESPONSAVEL" && podeContar ? "Continuar" : "Ver"}
              </Link>
            ) : (
              podeContar &&
              l.papel === "RESPONSAVEL" && (
                <form action={executarRotinaAcao}>
                  <input type="hidden" name="rotinaId" value={l.rotinaId} />
                  <button
                    type="submit"
                    className={`${estiloDeBotao("primario", "medio")} h-11`}
                  >
                    Contar agora
                  </button>
                </form>
              )
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
