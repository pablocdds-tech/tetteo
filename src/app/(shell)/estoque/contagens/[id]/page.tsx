import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { PainelDeConferencia } from "@/modules/estoque/components/conferencia/painel-de-conferencia";
import { CancelarContagem } from "@/modules/estoque/components/contar/cancelar-contagem";
import { ContagemEnviada } from "@/modules/estoque/components/contar/contagem-enviada";
import { Contador } from "@/modules/estoque/components/contar/contador";
import { obterConferencia } from "@/modules/estoque/services/conferencia";
import { obterFolha } from "@/modules/estoque/services/folha";
import { fusoDaUnidade } from "@/modules/estoque/services/fuso";

/**
 * UMA CONTAGEM — e a tela muda conforme de quem ela está nas mãos.
 *
 *   em andamento, ou em recontagem   → a tela de CONTAR, para quem conta
 *   enviada, para quem confere       → a CONFERÊNCIA
 *   enviada, para quem só conta      → o que ele enviou, sem o esperado
 *   aprovada                         → a CONFERÊNCIA, para todos
 *
 * Quem confere e também conta (o gerente sozinho no turno) chega na
 * conferência de uma recontagem e tem um atalho para contar ele mesmo.
 */
export default async function PaginaContagem({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ contar?: string }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <CabecalhoDePagina titulo="Contagem" />
        <AvisoUnidade acao="Contar estoque" />
      </div>
    );
  }
  if (!pode(contexto, "estoque.ver")) notFound();

  const { id } = await params;
  const { contar } = await searchParams;

  const folha = await obterFolha(contexto, id);
  if (!folha || folha.status === "CANCELADA") notFound();

  const fuso = await fusoDaUnidade(contexto.unidadeAtiva.id);
  const dataHora = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: fuso,
  });

  const podeContar = pode(contexto, "estoque.contar");
  const podeConferir = pode(contexto, "estoque.conferir");

  const emRecontagem = folha.status === "RECONTAGEM";
  const contando =
    podeContar &&
    (folha.status === "ABERTA" ||
      (emRecontagem && (!podeConferir || contar === "1")));

  const ESTADO: Record<typeof folha.status, string> = {
    ABERTA: "em andamento",
    ENVIADA: "enviada para conferência",
    RECONTAGEM: "em recontagem",
    FECHADA: "aprovada",
  };

  const contextoDaTela = [
    contexto.unidadeAtiva.nome,
    folha.local ?? "loja inteira",
    dataHora.format(new Date(folha.referencia)),
    ESTADO[folha.status],
  ].join(" · ");

  const podeCancelar =
    (folha.status === "ABERTA" && podeContar) || podeConferir;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <CabecalhoDePagina
        titulo={folha.titulo}
        contexto={contextoDaTela}
        controles={
          <>
            {emRecontagem && podeConferir && podeContar && (
              <Link
                href={
                  contar === "1"
                    ? `/estoque/contagens/${folha.id}`
                    : `/estoque/contagens/${folha.id}?contar=1`
                }
                className={`${estiloDeBotao("secundario", "medio")} h-11`}
              >
                {contar === "1" ? "Ver a conferência" : "Recontar eu mesmo"}
              </Link>
            )}
            {podeCancelar && (
              <CancelarContagem
                contagemId={folha.id}
                aprovada={folha.status === "FECHADA"}
              />
            )}
          </>
        }
      />

      {contando ? (
        <Contador
          // O status na chave: quando a contagem muda de mãos, a tela nasce de
          // novo com o que o servidor tem, em vez de reaproveitar o rascunho.
          key={`${folha.id}:${folha.status}`}
          folha={folha}
          fuso={fuso}
          usuarioNome={contexto.usuario.nome}
        />
      ) : podeConferir || folha.status === "FECHADA" ? (
        <Conferencia id={folha.id} fuso={fuso} />
      ) : (
        <ContagemEnviada folha={folha} />
      )}
    </div>
  );
}

async function Conferencia({ id, fuso }: { id: string; fuso: string }) {
  const contexto = await obterContexto();
  if (!contexto) return null;
  const conferencia = await obterConferencia(contexto, id);
  if (!conferencia) notFound();
  return (
    <PainelDeConferencia
      key={`${conferencia.id}:${conferencia.status}`}
      conferencia={conferencia}
      fuso={fuso}
    />
  );
}
