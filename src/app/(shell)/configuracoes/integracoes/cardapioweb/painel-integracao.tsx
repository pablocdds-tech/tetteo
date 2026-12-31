import Link from "next/link";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { TIPOS_DIVERGENCIA_CW } from "@/connectors/cardapioweb/divergencias";
import {
  CAPACIDADES_CW,
  DEFINICOES_CW,
  MODOS_CW,
  NOMES_MODO_CW,
  modoPermiteCw,
} from "@/connectors/cardapioweb/modos";
import {
  candidatosDeEnvioCw,
  painelIntegracaoCw,
} from "@/connectors/cardapioweb/painel";
import type { EscopoCw } from "@/connectors/cardapioweb/seguranca";
import { acaoCardapioWeb } from "./acoes";
import { BotaoAcaoCw } from "./botao-acao";

const ABAS = [
  ["visao", "Visão geral"],
  ["configuracoes", "Configurações"],
  ["mapeamentos", "Mapeamentos"],
  ["historico", "Histórico"],
  ["monitoramento", "Monitoramento"],
] as const;
export type AbaCw = (typeof ABAS)[number][0];
export const abaCw = (valor: string | undefined): AbaCw =>
  ABAS.some(([chave]) => chave === valor) ? (valor as AbaCw) : "visao";

const base = "/configuracoes/integracoes/cardapioweb";
const quando = (d: Date | null | undefined) =>
  d
    ? new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Sao_Paulo",
      }).format(d)
    : "—";
const SAUDE = {
  SAUDAVEL: ["Funcionando", "text-accent"],
  ATENCAO: ["Precisa de atenção", "text-warn"],
  PARADA: ["Parada", "text-warn"],
} as const;
const ESTADOS: Record<string, string> = {
  PENDENTE: "Na fila",
  ENVIANDO: "Enviando",
  INCERTA: "Sem confirmação, conferindo",
  REVISAO: "Aguardando revisão",
  FALHOU: "Recusado",
  CONCLUIDA: "Concluído",
  CRIADO: "Criado na Cardápio Web",
  PROCESSADO: "Processado",
  EXECUTANDO: "Em andamento",
  PAUSADA: "Pausada",
  CANCELADA: "Cancelada",
};
const FORMAS: Record<string, string> = {
  DINHEIRO: "Dinheiro",
  PIX: "Pix",
  CREDITO: "Crédito",
  DEBITO: "Débito",
};
const campo =
  "border-line bg-surface mt-1 block rounded-md border px-3 py-2 text-sm";

function Acao({
  acao,
  aba,
  campos = {},
  children,
  secundario = true,
}: {
  acao: string;
  aba: AbaCw;
  campos?: Record<string, string>;
  children: React.ReactNode;
  secundario?: boolean;
}) {
  return (
    <form action={acaoCardapioWeb} className="inline">
      <input type="hidden" name="acao" value={acao} />
      <input type="hidden" name="voltar" value={`?aba=${aba}`} />
      {Object.entries(campos).map(([nome, valor]) => (
        <input key={nome} type="hidden" name={nome} value={valor} />
      ))}
      <BotaoAcaoCw secundario={secundario}>{children}</BotaoAcaoCw>
    </form>
  );
}

function Dado({
  rotulo,
  children,
}: {
  rotulo: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-ink-3">{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export async function PainelIntegracaoCw({
  scope,
  aba,
  administrador,
  podeOperar,
  previa,
}: {
  scope: EscopoCw;
  aba: AbaCw;
  administrador: boolean;
  podeOperar: boolean;
  previa: {
    de?: string;
    ate?: string;
    total?: string;
    amostra?: string;
    ja?: string;
  };
}) {
  const painel = await painelIntegracaoCw(scope);
  if (!painel) return null;
  const { recebimento: r, configuracao: cfg, contagens } = painel;
  const [saude, corSaude] = SAUDE[painel.saude];
  const candidatos =
    aba === "monitoramento" && cfg.efetivas.enviarPedidos && podeOperar
      ? await candidatosDeEnvioCw(scope, r.id)
      : [];
  const semVinculo = painel.vinculos.filter((v) => !v.orderId);
  return (
    <Cartao como="section">
      <TituloDeSecao
        apoio={`${r.merchantNome} · loja ${r.merchantId} · ${r.ambiente === "producao" ? "produção" : "testes"} · ${r.autenticacao === "OAUTH" ? "OAuth" : "token da loja"}`}
      >
        Operação da integração
      </TituloDeSecao>
      <nav
        className="border-line flex flex-wrap gap-1 border-b px-5"
        aria-label="Seções da integração"
      >
        {ABAS.map(([chave, nome]) => (
          <Link
            key={chave}
            href={`${base}?aba=${chave}`}
            aria-current={aba === chave ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${aba === chave ? "border-accent text-ink font-medium" : "text-ink-3 border-transparent"}`}
          >
            {nome}
          </Link>
        ))}
      </nav>
      <div className="space-y-6 p-5">
        {aba === "visao" && (
          <>
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <Dado rotulo="Situação">
                <span className={`font-medium ${corSaude}`}>{saude}</span>
              </Dado>
              <Dado rotulo="Modo de operação">
                {NOMES_MODO_CW[cfg.modo].nome}
              </Dado>
              <Dado rotulo="Pedidos sincronizados">{contagens.pedidos}</Dado>
              <Dado rotulo="Último webhook">{quando(r.ultimoEventoEm)}</Dado>
              <Dado rotulo="Última consulta de recuperação">
                {quando(r.ultimaReconciliacaoEm)}
              </Dado>
              <Dado rotulo="Pedidos aguardando processamento">
                {contagens.pendentes}
              </Dado>
              <Dado rotulo="Eventos com falha">{contagens.falhos}</Dado>
              <Dado rotulo="Envios aguardando revisão">
                {contagens.revisao}
              </Dado>
              <Dado rotulo="Divergências abertas">
                {painel.divergencias.length}
              </Dado>
            </dl>
            <p className="text-ink-2 text-sm">
              {NOMES_MODO_CW[cfg.modo].resumo}
            </p>
            {r.ultimoErro && (
              <p role="status" className="text-warn text-sm">
                A última passagem terminou com erro ({r.ultimoErro}
                {r.falhasSeguidas > 1 ? `, ${r.falhasSeguidas} seguidas` : ""}).
                O Tetteo guarda o que recebeu e tenta de novo sozinho.
              </p>
            )}
          </>
        )}

        {aba === "configuracoes" && (
          <form action={acaoCardapioWeb} className="space-y-5">
            <input type="hidden" name="acao" value="salvar-configuracao" />
            <input type="hidden" name="voltar" value="?aba=configuracoes" />
            <input type="hidden" name="ambiente" value={r.ambiente} />
            <input type="hidden" name="versao" value={cfg.versao} />
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Modo de operação</legend>
              {MODOS_CW.map((modo) => (
                <label key={modo} className="flex items-start gap-3 text-sm">
                  <input
                    type="radio"
                    name="modo"
                    value={modo}
                    defaultChecked={cfg.modo === modo}
                    disabled={!administrador}
                    className="mt-1"
                  />
                  <span>
                    <span className="font-medium">
                      {NOMES_MODO_CW[modo].nome}
                    </span>
                    <span className="text-ink-3 block">
                      {NOMES_MODO_CW[modo].resumo}
                    </span>
                  </span>
                </label>
              ))}
              {!administrador && (
                <>
                  <input type="hidden" name="modo" value={cfg.modo} />
                  <p className="text-ink-3 text-xs">
                    Só um administrador muda o modo ou liga o envio à Cardápio
                    Web.
                  </p>
                </>
              )}
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">
                O que a integração faz
              </legend>
              {CAPACIDADES_CW.map((c) => {
                const def = DEFINICOES_CW[c];
                const permitida = modoPermiteCw(cfg.modo, c);
                return (
                  <label key={c} className="flex items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      name={`cap_${c}`}
                      defaultChecked={cfg.gravadas[c] && def.disponivel}
                      disabled={!def.disponivel}
                      className="mt-1"
                    />
                    <span>
                      <span className="font-medium">{def.nome}</span>
                      {def.escreveNoFornecedor && (
                        <span className="text-warn">
                          {" "}
                          · altera a Cardápio Web
                        </span>
                      )}
                      <span className="text-ink-3 block">
                        {def.descricao}
                        {!def.disponivel
                          ? " Ainda não disponível."
                          : !permitida
                            ? ` Vale a partir do modo ${NOMES_MODO_CW[def.apartirDe].nome}.`
                            : cfg.gravadas[c] && !cfg.efetivas[c]
                              ? " Ligada, mas sem efeito agora."
                              : ""}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <p className="text-ink-3 text-xs">
              Antes de ligar o envio ou o aceite automático, confira se a Saipos
              também recebe esses pedidos: impressão e produção em dois sistemas
              ao mesmo tempo duplicam o trabalho da cozinha.
            </p>
            <BotaoAcaoCw>Salvar configurações</BotaoAcaoCw>
          </form>
        )}

        {aba === "mapeamentos" && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-ink-2 text-sm">
                Última leitura da Cardápio Web: {quando(r.cadastrosEm)}
              </p>
              <Acao
                acao="atualizar-cadastros"
                aba="mapeamentos"
                campos={{ id: r.id }}
              >
                Ler formas de pagamento e entregadores
              </Acao>
            </div>
            <section className="space-y-2">
              <h3 className="text-sm font-medium">Formas de pagamento</h3>
              {painel.mapeamentos.externos.pagamentos.length === 0 ? (
                <p className="text-ink-3 text-sm">
                  Leia os cadastros da Cardápio Web para vincular.
                </p>
              ) : (
                painel.mapeamentos.formas.map((f) => (
                  <form
                    key={f.forma}
                    action={acaoCardapioWeb}
                    className="flex flex-wrap items-end gap-3"
                  >
                    <input
                      type="hidden"
                      name="acao"
                      value="salvar-mapeamento"
                    />
                    <input
                      type="hidden"
                      name="voltar"
                      value="?aba=mapeamentos"
                    />
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="tipo" value="PAGAMENTO" />
                    <input type="hidden" name="chave" value={f.forma} />
                    <label className="text-sm">
                      {FORMAS[f.forma]} no Tetteo
                      <select
                        name="externo"
                        defaultValue={f.idExterno ?? ""}
                        className={campo}
                      >
                        <option value="">Sem vínculo</option>
                        {painel.mapeamentos.externos.pagamentos.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome}
                            {f.idExterno == null && f.sugestao === p.id
                              ? " (sugestão)"
                              : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <BotaoAcaoCw secundario>Salvar</BotaoAcaoCw>
                  </form>
                ))
              )}
              <p className="text-ink-3 text-xs">
                A sugestão é só uma indicação pelo tipo. Nada é vinculado sem
                você salvar.
              </p>
            </section>
            <section className="space-y-2">
              <h3 className="text-sm font-medium">Entregadores</h3>
              {painel.mapeamentos.externos.entregadores.length === 0 ? (
                <p className="text-ink-3 text-sm">
                  A lista de entregadores só é lida com a conexão OAuth e a
                  permissão de entregadores.
                </p>
              ) : (
                painel.mapeamentos.entregadores.map((e) => (
                  <form
                    key={e.id}
                    action={acaoCardapioWeb}
                    className="flex flex-wrap items-end gap-3"
                  >
                    <input
                      type="hidden"
                      name="acao"
                      value="salvar-mapeamento"
                    />
                    <input
                      type="hidden"
                      name="voltar"
                      value="?aba=mapeamentos"
                    />
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="tipo" value="ENTREGADOR" />
                    <input type="hidden" name="chave" value={e.id} />
                    <label className="text-sm">
                      {e.nome}
                      <select
                        name="externo"
                        defaultValue={e.idExterno ?? ""}
                        className={campo}
                      >
                        <option value="">Sem vínculo</option>
                        {painel.mapeamentos.externos.entregadores.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.nome}
                            {x.ativo ? "" : " (inativo)"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <BotaoAcaoCw secundario>Salvar</BotaoAcaoCw>
                  </form>
                ))
              )}
            </section>
            <section className="space-y-1">
              <h3 className="text-sm font-medium">Produtos e complementos</h3>
              <p className="text-ink-2 text-sm">
                {painel.mapeamentos.produtos.vinculados} de{" "}
                {painel.mapeamentos.produtos.total} produtos do PDV estão
                ligados a um item da Cardápio Web pelo código de origem.
              </p>
              <Link
                href="/pdv/catalogo/importar"
                className="text-accent text-sm"
              >
                Conferir e importar o cardápio no PDV
              </Link>
            </section>
          </>
        )}

        {aba === "historico" && (
          <>
            <p className="text-ink-2 text-sm">
              Traz pedidos concluídos e cancelados de um período de até 6 meses.
              O histórico não vira cartão no PDV, não imprime, não aciona
              cozinha ou entregador e não gera estoque nem financeiro.
            </p>
            {cfg.efetivas.importarHistorico ? (
              <form
                action={acaoCardapioWeb}
                className="flex flex-wrap items-end gap-3"
              >
                <input type="hidden" name="voltar" value="?aba=historico" />
                <input type="hidden" name="id" value={r.id} />
                <label className="text-sm">
                  De
                  <input
                    type="date"
                    name="de"
                    required
                    defaultValue={previa.de}
                    className={campo}
                  />
                </label>
                <label className="text-sm">
                  Até
                  <input
                    type="date"
                    name="ate"
                    required
                    defaultValue={previa.ate}
                    className={campo}
                  />
                </label>
                <button
                  type="submit"
                  name="acao"
                  value="previa-historico"
                  className="text-accent px-2 py-2 text-sm"
                >
                  Ver prévia
                </button>
                {previa.total && (
                  <button
                    type="submit"
                    name="acao"
                    value="iniciar-historico"
                    className="border-line rounded-md border px-3 py-2 text-sm font-medium"
                  >
                    Iniciar importação
                  </button>
                )}
              </form>
            ) : (
              <p className="text-warn text-sm">
                A importação de histórico está desligada em Configurações.
              </p>
            )}
            {previa.total && (
              <p role="status" className="bg-surface-2 rounded-md p-3 text-sm">
                Prévia: {previa.total} pedidos no período. Dos primeiros{" "}
                {previa.amostra}, {previa.ja} já estão no Tetteo e não serão
                duplicados.
              </p>
            )}
            {painel.importacoes.map((i) => (
              <div
                key={i.id}
                className="border-line space-y-2 border-t pt-4 text-sm"
              >
                <p className="font-medium">
                  {quando(i.inicio)} a {quando(i.fim)} ·{" "}
                  {ESTADOS[i.estado] ?? i.estado}
                </p>
                <p className="text-ink-2">
                  {i.lidos} de {i.totalPedidos ?? "?"} lidos · {i.novos} novos ·{" "}
                  {i.existentes} já existentes
                  {i.ultimoErro ? ` · último erro: ${i.ultimoErro}` : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  {i.estado === "EXECUTANDO" && (
                    <Acao
                      acao="historico"
                      aba="historico"
                      campos={{ id: i.id, op: "pausar" }}
                    >
                      Pausar
                    </Acao>
                  )}
                  {["PAUSADA", "FALHOU"].includes(i.estado) && (
                    <Acao
                      acao="historico"
                      aba="historico"
                      campos={{ id: i.id, op: "retomar" }}
                    >
                      Retomar
                    </Acao>
                  )}
                  {["EXECUTANDO", "PAUSADA", "FALHOU"].includes(i.estado) && (
                    <Acao
                      acao="historico"
                      aba="historico"
                      campos={{ id: i.id, op: "cancelar" }}
                    >
                      Cancelar
                    </Acao>
                  )}
                  {["CONCLUIDA", "CANCELADA", "FALHOU"].includes(i.estado) && (
                    <Acao
                      acao="historico"
                      aba="historico"
                      campos={{ id: i.id, op: "repetir" }}
                    >
                      Repetir período
                    </Acao>
                  )}
                </div>
              </div>
            ))}
          </>
        )}

        {aba === "monitoramento" && (
          <>
            <section className="space-y-3">
              <h3 className="text-sm font-medium">Divergências para revisão</h3>
              {painel.divergencias.length === 0 && (
                <p className="text-ink-3 text-sm">
                  Nenhuma divergência aberta.
                </p>
              )}
              {painel.divergencias.map((d) => (
                <div
                  key={d.id}
                  className="border-line space-y-2 border-t pt-3 text-sm"
                >
                  <p className="font-medium">
                    {TIPOS_DIVERGENCIA_CW[
                      d.tipo as keyof typeof TIPOS_DIVERGENCIA_CW
                    ] ?? d.tipo}
                  </p>
                  <p className="text-ink-3">
                    {quando(d.criadoEm)}
                    {d.orderId ? ` · pedido ${d.orderId} na Cardápio Web` : ""}
                    {" · "}
                    {Object.entries(
                      (d.detalhe ?? {}) as Record<string, unknown>,
                    )
                      .map(
                        ([k, v]) =>
                          `${k}: ${Array.isArray(v) ? v.join("; ") : String(v)}`,
                      )
                      .join(" · ")
                      .slice(0, 400)}
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    {d.tipo === "ECO_SEM_VINCULO" && (
                      <>
                        {semVinculo.length > 0 && (
                          <form
                            action={acaoCardapioWeb}
                            className="flex items-end gap-2"
                          >
                            <input
                              type="hidden"
                              name="acao"
                              value="resolver-divergencia"
                            />
                            <input
                              type="hidden"
                              name="voltar"
                              value="?aba=monitoramento"
                            />
                            <input type="hidden" name="id" value={d.id} />
                            <input
                              type="hidden"
                              name="resolucao"
                              value="VINCULAR"
                            />
                            <label className="text-sm">
                              É o pedido do Tetteo
                              <select name="vinculoId" className={campo}>
                                {semVinculo.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    nº {v.numero}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <BotaoAcaoCw secundario>Vincular</BotaoAcaoCw>
                          </form>
                        )}
                        <Acao
                          acao="resolver-divergencia"
                          aba="monitoramento"
                          campos={{ id: d.id, resolucao: "PEDIDO_DISTINTO" }}
                        >
                          É outro pedido
                        </Acao>
                      </>
                    )}
                    <Acao
                      acao="resolver-divergencia"
                      aba="monitoramento"
                      campos={{
                        id: d.id,
                        resolucao:
                          d.tipo === "ECO_SEM_VINCULO"
                            ? "IGNORAR"
                            : "RESOLVIDA",
                      }}
                    >
                      {d.tipo === "ECO_SEM_VINCULO"
                        ? "Ignorar"
                        : "Marcar como resolvida"}
                    </Acao>
                  </div>
                </div>
              ))}
            </section>

            {cfg.efetivas.enviarPedidos && (
              <section className="space-y-2">
                <h3 className="text-sm font-medium">Enviar pedido do Tetteo</h3>
                {candidatos.length === 0 ? (
                  <p className="text-ink-3 text-sm">
                    Nenhum pedido das últimas 24 horas aguardando envio.
                  </p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {candidatos.map((p) => (
                      <li
                        key={p.id}
                        className="flex flex-wrap items-center gap-3"
                      >
                        <span>
                          nº {p.numero} · {quando(p.criadoEm)}
                        </span>
                        <Acao
                          acao="enviar-pedido"
                          aba="monitoramento"
                          campos={{ id: p.id }}
                        >
                          Enviar à Cardápio Web
                        </Acao>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-sm font-medium">Pedidos enviados</h3>
              {painel.vinculos.length === 0 ? (
                <p className="text-ink-3 text-sm">Nenhum pedido enviado.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {painel.vinculos.map((v) => (
                    <li key={v.id}>
                      nº {v.numero} · {ESTADOS[v.estado] ?? v.estado}
                      {v.orderId ? ` · pedido ${v.orderId}` : ""}
                      {v.statusRemoto ? ` · ${v.statusRemoto}` : ""} ·{" "}
                      {quando(v.criadoEm)}
                    </li>
                  ))}
                </ul>
              )}
              {painel.saidas.map((s) => (
                <div key={s.id} className="text-sm">
                  <span className="text-warn">
                    nº {s.vinculo.numero}: {ESTADOS[s.estado] ?? s.estado}
                    {s.ultimoErro ? ` (${s.ultimoErro})` : ""} · tentativa{" "}
                    {s.tentativas}
                  </span>
                  {Array.isArray(s.detalheErro) && (
                    <span className="text-ink-3">
                      {" "}
                      · {s.detalheErro.map(String).join("; ").slice(0, 300)}
                    </span>
                  )}{" "}
                  {s.estado === "REVISAO" && (
                    <Acao
                      acao="reprocessar"
                      aba="monitoramento"
                      campos={{ alvo: "saida", id: s.id }}
                    >
                      Conferir e tentar de novo
                    </Acao>
                  )}
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-sm font-medium">Últimos eventos</h3>
                {contagens.falhos > 0 && (
                  <Acao
                    acao="reprocessar"
                    aba="monitoramento"
                    campos={{ alvo: "eventos" }}
                  >
                    Reprocessar os {contagens.falhos} com falha
                  </Acao>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-ink-3">
                    <tr>
                      <th className="py-1 pr-3 font-normal">Recebido</th>
                      <th className="py-1 pr-3 font-normal">Origem</th>
                      <th className="py-1 pr-3 font-normal">Pedido</th>
                      <th className="py-1 pr-3 font-normal">
                        Status informado
                      </th>
                      <th className="py-1 pr-3 font-normal">Situação</th>
                      <th className="py-1 font-normal" />
                    </tr>
                  </thead>
                  <tbody>
                    {painel.eventos.map((e) => (
                      <tr key={e.id} className="border-line border-t">
                        <td className="py-1 pr-3">{quando(e.recebidoEm)}</td>
                        <td className="py-1 pr-3">{e.origem}</td>
                        <td className="py-1 pr-3">{e.orderId}</td>
                        <td className="py-1 pr-3">{e.statusInformado}</td>
                        <td className="py-1 pr-3">
                          {ESTADOS[e.estado] ?? e.estado}
                          {e.ultimoErro
                            ? ` · ${e.ultimoErro} (${e.tentativas})`
                            : ""}
                        </td>
                        <td className="py-1">
                          {e.estado === "FALHOU" && (
                            <Acao
                              acao="reprocessar"
                              aba="monitoramento"
                              campos={{ alvo: "evento", id: e.id }}
                            >
                              Reprocessar
                            </Acao>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-1">
              <h3 className="text-sm font-medium">Consultas de recuperação</h3>
              <ul className="text-ink-2 text-sm">
                {painel.execucoes.map((x, i) => (
                  <li key={i}>
                    {quando(x.iniciadaEm)} · {x.lidos} lidos · {x.novos} novos
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </Cartao>
  );
}
