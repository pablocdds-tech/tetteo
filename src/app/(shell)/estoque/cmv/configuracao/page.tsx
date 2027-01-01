import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { FormularioDeConfiguracao } from "@/modules/estoque/components/cmv/formulario-de-configuracao";
import { categoriasDeInsumos } from "@/modules/estoque/services/contagens";
import { configuracaoDoCmv } from "@/server/cmv";

export default async function PaginaConfiguracaoDoCmv() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.custos")) notFound();
  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <CabecalhoDePagina titulo="Configuração do CMV" />
        <AvisoUnidade acao="Configurar o CMV" />
      </div>
    );
  }

  const [c, categorias] = await Promise.all([
    configuracaoDoCmv(contexto.unidadeAtiva.id),
    categoriasDeInsumos(contexto),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <CabecalhoDePagina
        titulo="Configuração do CMV"
        contexto={
          c.ehPadrao
            ? `${contexto.unidadeAtiva.nome} · valendo os padrões — nada foi gravado ainda`
            : contexto.unidadeAtiva.nome
        }
        controles={
          <Link
            href="/estoque/cmv"
            className={`${estiloDeBotao("secundario", "medio")} h-11`}
          >
            Voltar ao CMV
          </Link>
        }
      />
      <FormularioDeConfiguracao
        categorias={categorias}
        podeSalvar={pode(contexto, "estoque.conferir")}
        valores={{
          meta: (c.regras.metaBps / 100).toLocaleString("pt-BR", {
            maximumFractionDigits: 2,
          }),
          diaInicialDaSemana: c.calendario.diaInicialDaSemana,
          horaDeCorte: c.calendario.horaDeCorte,
          fuso: c.calendario.fuso,
          categoriasForaDoCmv: c.regras.categoriasForaDoCmv,
          categoriasDeEmbalagem: c.regras.categoriasDeEmbalagem,
          embalagensNoCmv: c.regras.embalagensNoCmv,
          consumoInternoNoCmv: c.regras.consumoInternoNoCmv,
          doacoesNoCmv: c.regras.doacoesNoCmv,
          baseDeReceita: c.baseDeReceita,
          origemDaReceita: c.origemDaReceita,
          janelaDoInventarioHoras: c.janelaDoInventarioHoras,
        }}
      />
    </div>
  );
}
