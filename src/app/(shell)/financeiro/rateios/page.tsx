import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { AvisoUnidade } from "@/modules/financeiro/components/aviso-unidade";
import { RegrasDeRateio } from "@/modules/financeiro/components/regras-de-rateio";
import {
  listarCentrosAtivosParaRateio,
  listarRegrasDeRateio,
} from "@/modules/financeiro/services/rateio";

export default async function Pagina() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "financeiro.ver")) notFound();
  if (!ctx.unidadeAtiva) return <AvisoUnidade acao="Abrir o financeiro" />;

  const [regrasCruas, centros] = await Promise.all([
    listarRegrasDeRateio(ctx),
    listarCentrosAtivosParaRateio(ctx),
  ]);

  // Serializa para passar ao client (sem Date/bigint no fio).
  const regras = JSON.parse(JSON.stringify(regrasCruas));

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <Link
        href="/financeiro/cadastros"
        className="text-accent focus-visible:outline-accent mb-2 inline-flex min-h-11 items-center text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 md:min-h-8"
      >
        ← Cadastros
      </Link>
      <RegrasDeRateio regras={regras} centros={centros} />
    </div>
  );
}
