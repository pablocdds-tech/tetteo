import { Esqueleto } from "@/design-system/esqueleto";

/** O esqueleto da visão geral, do tamanho do que vai chegar. */
export default function CarregandoFinanceiro() {
  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <span className="sr-only" role="status">
        Carregando o financeiro.
      </span>
      <Esqueleto className="h-9 w-56" arredondado="md" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Esqueleto key={i} className="h-[98px]" arredondado="lg" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Esqueleto className="h-80" arredondado="lg" />
        <Esqueleto className="h-64" arredondado="lg" />
      </div>
    </div>
  );
}
