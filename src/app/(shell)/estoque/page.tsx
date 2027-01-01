import Link from "next/link";
import { redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";
import { Vazio } from "@/design-system/vazio";
import { formatarMoeda } from "@/lib/numero";
import { executarRotinaAcao } from "@/modules/estoque/acoes";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { AvisosDeRotina } from "@/modules/estoque/components/avisos-de-rotina";
import { CartaoDoCmv } from "@/modules/estoque/components/cmv/quadros";
import { fusoDaUnidade } from "@/modules/estoque/services/fuso";
import { visaoGeralDoEstoque } from "@/modules/estoque/services/visao-geral";

/**
 * A VISÃO GERAL DO ESTOQUE.
 *
 * A entrada do módulo deixou de ser a lista de insumos. Quem abre o Estoque
 * quase nunca veio ler um catálogo: veio contar, conferir, lançar o que
 * chegou, ou saber como está o custo. Então a tela começa pelo que há para
 * FAZER — na ordem de quem está olhando — e só depois mostra os números.
 *
 * O endereço antigo de reposição (`/estoque?faltando=1`) continua valendo:
 * leva para Insumos, já filtrado.
 */

const moeda = (centavos: number) => formatarMoeda(centavos / 100);

const ESTADO = {
  ABERTA: { texto: "Em andamento", tom: "info" },
  ENVIADA: { texto: "Aguardando conferência", tom: "aviso" },
  RECONTAGEM: { texto: "Recontagem pedida", tom: "aviso" },
} as const;

export default async function PaginaDoEstoque({
  searchParams,
}: {
  searchParams: Promise<{ faltando?: string }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");

  const { faltando } = await searchParams;
  if (faltando === "1") redirect("/estoque/insumos?faltando=1");

  if (!pode(contexto, "estoque.ver")) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <CabecalhoDePagina titulo="Estoque" />
        <Cartao>
          <Vazio
            icone="cadeado"
            titulo="Sem acesso a esta informação"
            explicacao="Seu perfil não inclui ver o estoque. Peça a quem administra o Tetteo para revisar o seu papel."
          />
        </Cartao>
      </div>
    );
  }
  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <CabecalhoDePagina titulo="Estoque" />
        <AvisoUnidade acao="Ver o estoque" />
      </div>
    );
  }

  const [v, fuso] = await Promise.all([
    visaoGeralDoEstoque(contexto),
    fusoDaUnidade(contexto.unidadeAtiva.id),
  ]);
  const dataHora = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: fuso,
  });

  const podeContar = pode(contexto, "estoque.contar");
  const podeConferir = pode(contexto, "estoque.conferir");
  const podeLancar = pode(contexto, "estoque.lancar");

  const paraContar = v.contagens.filter(
    (c) => c.status === "ABERTA" || c.status === "RECONTAGEM",
  );
  const paraConferir = v.contagens.filter((c) => c.status === "ENVIADA");
  const nadaAFazer =
    paraContar.length === 0 &&
    paraConferir.length === 0 &&
    v.rotinas.length === 0;

  return (
    <div className="mx-auto flex w-full max-w-[var(--width-data)] flex-col gap-4">
      <CabecalhoDePagina
        titulo="Estoque"
        contexto={`${contexto.unidadeAtiva.nome} · ${
          v.ultimaContagem
            ? `última contagem aprovada em ${dataHora.format(new Date(v.ultimaContagem.referencia))}${v.ultimaContagem.local ? `, ${v.ultimaContagem.local}` : ""}`
            : "nenhuma contagem aprovada ainda"
        }`}
        acao={
          podeContar ? (
            <Link
              href="/estoque/contagens/nova"
              className={`${estiloDeBotao("primario", "medio")} h-11`}
            >
              Nova contagem
            </Link>
          ) : undefined
        }
      />

      {/* Rotina perto do horário limite ou atrasada: aparece só para quem
          conta (e, atrasada, para quem confere). Aviso interno — nada é
          enviado para fora do sistema. */}
      <AvisosDeRotina lembretes={v.lembretes} podeContar={podeContar} />

      {/* ---------------- O que há para fazer ---------------- */}
      <section aria-labelledby="fazer" className="min-w-0">
        <h2 id="fazer" className="text-ink text-base leading-6 font-semibold">
          Para fazer agora
        </h2>

        {nadaAFazer ? (
          <p className="border-line bg-surface text-ink-2 mt-2 rounded-xl border px-4 py-4 text-sm leading-5">
            <span className="text-ok inline-flex items-center gap-1.5 font-semibold">
              <Icone nome="check" tamanho={16} /> Nada pendente.
            </span>{" "}
            Nenhuma contagem em andamento, nenhuma esperando conferência e
            nenhuma rotina para hoje.
          </p>
        ) : (
          <ul className="border-line bg-surface divide-line mt-2 divide-y rounded-xl border">
            {podeConferir &&
              paraConferir.map((c) => (
                <Linha
                  key={c.id}
                  href={`/estoque/contagens/${c.id}`}
                  titulo={c.titulo}
                  apoio={`${c.contados} de ${c.itens} itens contados · ${dataHora.format(new Date(c.referencia))}`}
                  estado={ESTADO.ENVIADA}
                  acao="Conferir"
                  destaque
                />
              ))}
            {paraContar.map((c) => (
              <Linha
                key={c.id}
                href={`/estoque/contagens/${c.id}`}
                titulo={c.titulo}
                apoio={`${c.contados} de ${c.itens} itens contados${c.minha ? " · com você" : ""}`}
                estado={ESTADO[c.status as "ABERTA" | "RECONTAGEM"]}
                acao={
                  podeContar
                    ? c.status === "RECONTAGEM"
                      ? "Recontar"
                      : "Continuar"
                    : "Ver"
                }
                destaque={podeContar}
              />
            ))}
            {!podeConferir &&
              paraConferir.map((c) => (
                <Linha
                  key={c.id}
                  href={`/estoque/contagens/${c.id}`}
                  titulo={c.titulo}
                  apoio={`${c.contados} de ${c.itens} itens contados · enviada`}
                  estado={ESTADO.ENVIADA}
                  acao="Ver"
                />
              ))}
            {v.rotinas.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-ink text-sm leading-5 font-semibold">
                    {r.nome}
                  </p>
                  <p className="text-ink-2 text-sm leading-5">
                    {r.local ?? "Loja inteira"}
                    {r.horario ? ` · ${r.horario}` : ""}
                  </p>
                </div>
                <Etiqueta tom={r.status === "atrasada" ? "ruim" : "info"}>
                  {r.status === "atrasada" ? "Atrasada" : "Para hoje"}
                </Etiqueta>
                {podeContar && (
                  <form action={executarRotinaAcao}>
                    <input type="hidden" name="rotinaId" value={r.id} />
                    <button
                      type="submit"
                      className={`${estiloDeBotao("primario", "medio")} h-11`}
                    >
                      Contar agora
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {podeLancar && (
            <Atalho href="/estoque/entradas/nova" icone="entrada">
              Registrar entrada
            </Atalho>
          )}
          {podeContar && (
            <>
              <Atalho href="/estoque/perdas/nova" icone="alerta">
                Registrar perda
              </Atalho>
              <Atalho href="/estoque/producao/nova" icone="atualizar">
                Registrar produção
              </Atalho>
            </>
          )}
          <Atalho href="/estoque/contagens" icone="lista-conferida">
            Contagens e rotinas
          </Atalho>
        </div>
      </section>

      {/* ---------------- O dinheiro — só para quem pode ver ---------------- */}
      {v.dinheiro && (
        <>
          <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
            <CartaoDoCmv
              titulo="CMV do mês"
              periodo={v.dinheiro.cmvDoMes}
              href="/estoque/cmv?ver=mes#conta"
            />
            <CartaoDoCmv
              titulo="CMV da semana anterior"
              periodo={v.dinheiro.cmvDaSemana}
              href="/estoque/cmv#conta"
            />
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-3">
            <Numero
              rotulo="Valor em estoque"
              valor={moeda(v.dinheiro.valorEmEstoque)}
              apoio={
                v.dinheiro.itensForaDoValor > 0
                  ? `custo médio × saldo · ${v.dinheiro.itensForaDoValor} ${v.dinheiro.itensForaDoValor === 1 ? "insumo nunca contado ficou" : "insumos nunca contados ficaram"} de fora`
                  : "custo médio × saldo conhecido"
              }
              href="/estoque/insumos"
            />
            <Numero
              rotulo="Perdas desta semana"
              valor={moeda(v.dinheiro.perdasDaSemana)}
              apoio={
                v.dinheiro.perdasRegistros === 0
                  ? "nenhuma perda registrada"
                  : `${v.dinheiro.perdasRegistros} ${v.dinheiro.perdasRegistros === 1 ? "registro" : "registros"} de perda e quebra`
              }
              tom={v.dinheiro.perdasDaSemana > 0 ? "aviso" : "neutro"}
              href="/estoque/perdas"
            />
            <Numero
              rotulo="Divergências desta semana"
              valor={
                v.dinheiro.divergenciasDaSemana.faltas === 0 &&
                v.dinheiro.divergenciasDaSemana.sobras === 0
                  ? "—"
                  : `−${moeda(v.dinheiro.divergenciasDaSemana.faltas)}`
              }
              apoio={
                v.dinheiro.divergenciasDaSemana.faltas === 0 &&
                v.dinheiro.divergenciasDaSemana.sobras === 0
                  ? "nenhuma contagem aprovada com diferença"
                  : `faltas achadas nas contagens · sobras de ${moeda(v.dinheiro.divergenciasDaSemana.sobras)}`
              }
              tom={
                v.dinheiro.divergenciasDaSemana.faltas > 0 ? "aviso" : "neutro"
              }
              href="/estoque/movimentos"
            />
          </div>
        </>
      )}

      {/* ---------------- O que está acabando ---------------- */}
      <section className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-ink text-base leading-6 font-semibold">
            Para repor
            <span className="text-ink-3 ml-2 text-sm font-normal tabular-nums">
              {v.aRepor.total} abaixo do mínimo
            </span>
          </h2>
          <div className="flex flex-wrap gap-x-5">
            <Link
              href="/estoque/compras"
              className="text-accent inline-flex min-h-11 items-center text-sm leading-5 font-semibold underline underline-offset-2"
            >
              Sugestão de compra
            </Link>
            <Link
              href="/estoque/insumos?faltando=1"
              className="text-accent inline-flex min-h-11 items-center text-sm leading-5 font-semibold underline underline-offset-2"
            >
              Ver todos abaixo do mínimo
            </Link>
          </div>
        </div>
        {v.aRepor.total === 0 ? (
          <p className="text-ink-2 mt-1 text-sm leading-5">
            Nenhum insumo abaixo do mínimo cadastrado.
            {v.nuncaContados > 0 &&
              ` ${v.nuncaContados} ${v.nuncaContados === 1 ? "insumo nunca foi contado" : "insumos nunca foram contados"} — sem saldo, não dá para dizer se falta.`}
          </p>
        ) : (
          <ul className="divide-line mt-2 divide-y">
            {v.aRepor.itens.map((i) => (
              <li
                key={i.nome}
                className="flex items-baseline justify-between gap-3 py-2"
              >
                <span className="text-ink min-w-0 truncate text-sm leading-5 font-medium">
                  {i.nome}
                </span>
                <span className="text-ink-2 flex-none text-sm leading-5 tabular-nums">
                  <strong className="text-warn font-semibold">
                    {i.disponivel}
                  </strong>{" "}
                  de {i.minimo}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---------------- O que está vencendo ---------------- */}
      <section className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-ink text-base leading-6 font-semibold">
            Vencendo
            <span className="text-ink-3 ml-2 text-sm font-normal tabular-nums">
              {v.validades.vencidos}{" "}
              {v.validades.vencidos === 1 ? "vencido" : "vencidos"} ·{" "}
              {v.validades.vencendo} em até 7 dias
            </span>
          </h2>
          <Link
            href="/estoque/validades"
            className="text-accent inline-flex min-h-11 items-center text-sm leading-5 font-semibold underline underline-offset-2"
          >
            Ver validades
          </Link>
        </div>
        {v.validades.itens.length === 0 ? (
          <p className="text-ink-2 mt-1 text-sm leading-5">
            {v.validades.depois > 0
              ? `Nada vencido nem vencendo nos próximos 7 dias. ${v.validades.depois} ${v.validades.depois === 1 ? "lote tem" : "lotes têm"} data mais distante.`
              : "Nenhum lote com validade anotado. A data se informa ao lançar o item de uma nota ou em Validades — o Tetteo só avisa do que foi anotado."}
          </p>
        ) : (
          <ul className="divide-line mt-2 divide-y">
            {v.validades.itens.map((i) => (
              <li
                key={i.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"
              >
                <span className="text-ink min-w-0 text-sm leading-5 font-medium break-words">
                  {i.insumo}{" "}
                  <span className="text-ink-2 font-normal tabular-nums">
                    ·{" "}
                    {(i.quantidade / 1000).toLocaleString("pt-BR", {
                      maximumFractionDigits: 3,
                    })}{" "}
                    {i.unidade}
                  </span>
                </span>
                <Etiqueta tom={i.vencido ? "ruim" : "aviso"}>
                  {i.vencido ? `Vencido — ${i.texto}` : i.texto}
                </Etiqueta>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Linha({
  href,
  titulo,
  apoio,
  estado,
  acao,
  destaque = false,
}: {
  href: string;
  titulo: string;
  apoio: string;
  estado: { texto: string; tom: "info" | "aviso" };
  acao: string;
  destaque?: boolean;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-ink text-sm leading-5 font-semibold">{titulo}</p>
        <p className="text-ink-2 text-sm leading-5 tabular-nums">{apoio}</p>
      </div>
      <Etiqueta tom={estado.tom}>{estado.texto}</Etiqueta>
      <Link
        href={href}
        className={`${estiloDeBotao(destaque ? "primario" : "secundario", "medio")} h-11`}
      >
        {acao}
      </Link>
    </li>
  );
}

function Atalho({
  href,
  icone,
  children,
}: {
  href: string;
  icone: "entrada" | "alerta" | "atualizar" | "lista-conferida";
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`${estiloDeBotao("secundario", "medio")} h-11 min-w-0 px-3 text-sm`}
    >
      <Icone nome={icone} tamanho={16} />
      {children}
    </Link>
  );
}

function Numero({
  rotulo,
  valor,
  apoio,
  href,
  tom = "neutro",
}: {
  rotulo: string;
  valor: string;
  apoio: string;
  href: string;
  tom?: "neutro" | "aviso";
}) {
  return (
    <Link
      href={href}
      className="border-line bg-surface hover:border-line-2 block min-w-0 rounded-xl border px-4 py-3 transition-colors duration-150"
    >
      <p className="text-ink-2 text-sm leading-5 font-semibold">{rotulo}</p>
      <p
        className={`mt-1 text-[24px] leading-[30px] font-semibold tracking-tight tabular-nums ${
          tom === "aviso" ? "text-warn" : "text-ink"
        }`}
      >
        {valor}
      </p>
      <p className="text-ink-3 mt-0.5 text-xs leading-[18px]">{apoio}</p>
    </Link>
  );
}
