import { percentualDe } from "@/lib/exato";

/**
 * "+15,8%" ou "−3,2%". Compra mais cara é ruim, e a cor diz isso — mas o
 * sinal vem no texto, para quem não distingue as cores.
 */
export function VariacaoDePreco({ bps }: { bps: number }) {
  if (bps === 0) return <span className="text-ink-3">igual</span>;
  return (
    <span className={`font-semibold ${bps > 0 ? "text-bad" : "text-ok"}`}>
      {bps > 0 ? "+" : "−"}
      {percentualDe(Math.abs(bps))}%
    </span>
  );
}
