import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { situacaoDoNumero } from "@/app/api/duke/_costura/numero";
import { provedorDoAmbiente } from "@/app/api/duke/_costura/provedor";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";
import { ENDERECO_DE_USO } from "@/modules/duke/avisos";
import {
  planoNoLimite,
  resumoDaConversa,
  situacaoDaConversa,
} from "@/modules/duke/schemas/historico";
import { canalDaConexao } from "@/modules/duke/services/canal";
import {
  enviosNaoConfirmadosDoCanal,
  historicoDoCanal,
  ultimaSaidaDoCanal,
} from "@/modules/duke/services/historico";
import { modeloDaConexao } from "@/modules/duke/services/modelo";
import { avisoDoPlanoVistoEm } from "@/server/ia/chatgpt-plano/conexao";

import {
  desconectarAcao,
  desparearAcao,
  entendiAcao,
  escolherModeloAcao,
  gerarCodigoAcao,
  ligarNumeroAcao,
  pausarAcao,
  unidadeAcao,
} from "./acoes";
import { AcaoDoDuke, GerarCodigo } from "./controles";
import { inteiro, plural, quando } from "./formato";
import { abrirDuke, ComoEntrar, DukeDeOutraPessoa } from "./porta";

/**
 * O PAINEL DO DUKE.
 *
 * Não há conversa aqui: ela acontece no WhatsApp. O painel mostra se o Duke
 * está de pé — a conexão com o ChatGPT, o número, o aparelho — e dá ao dono
 * os controles: pausar, parear, escolher o modelo e a unidade, desconectar.
 *
 * Só o dono vê. Nenhum token, segredo ou telefone inteiro chega ao navegador.
 */

export const dynamic = "force-dynamic";

const SETE_DIAS_MS = 7 * 24 * 60 * 60_000;

const CAMPO =
  "border-line-2 bg-surface text-ink h-10 max-w-full rounded-md border px-3 text-base";

export default async function PainelDoDuke({
  searchParams,
}: {
  searchParams: Promise<{ modelos?: string }>;
}) {
  const { sessao, acesso } = await abrirDuke();
  if (acesso.tipo === "sem-permissao") notFound();
  if (acesso.tipo === "de-outra-pessoa") return <DukeDeOutraPessoa />;

  if (acesso.tipo === "sem-duke") {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <CabecalhoDePagina
          titulo="Duke"
          contexto="Seu trainee no WhatsApp, movido pela sua assinatura do ChatGPT"
        />
        <Cartao como="section">
          <TituloDeSecao>Conexão com o ChatGPT</TituloDeSecao>
          <p className="text-ink-2 px-4 py-3 text-sm">
            O Duke ainda não foi conectado. Ele usa o plano do ChatGPT de quem
            entra: não existe chave de API nem cobrança por uso.
          </p>
          <ComoEntrar email={sessao.usuario.email} aberto />
        </Cartao>
      </div>
    );
  }

  const { conexao } = acesso;
  const { modelos } = await searchParams;
  const ativa = conexao.situacao === "ATIVA";
  const canal = await canalDaConexao(conexao);
  const agora = new Date();

  const [numero, avisoVistoEm, ultimaSaida, recentes, lista, envios] =
    await Promise.all([
      // O Evolution fora do ar não derruba o painel: o bloco avisa.
      situacaoDoNumero({
        conexao,
        canal,
        provedor: provedorDoAmbiente(),
        env: process.env,
      }).catch(() => null),
      avisoDoPlanoVistoEm(conexao.id),
      canal ? ultimaSaidaDoCanal(canal.id) : null,
      canal ? historicoDoCanal(canal.id, { limite: 5 }) : null,
      // A lista de modelos é pedida à OpenAI: só quando o dono quer trocar.
      modelos === "1" && ativa ? modeloDaConexao(conexao, undefined) : null,
      canal
        ? enviosNaoConfirmadosDoCanal(
            canal.id,
            new Date(agora.getTime() - SETE_DIAS_MS),
          )
        : null,
    ]);

  const noLimite = ativa && planoNoLimite(ultimaSaida);
  const conta = numero?.contasParticulares.find(
    (c) => c.instancia === canal?.instancia,
  );
  const contas = numero?.contasParticulares ?? [];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <CabecalhoDePagina
        titulo="Duke"
        contexto="Seu trainee no WhatsApp. Só você abre este painel."
        acao={
          // Um controle só, que fica no lugar: pausar e retomar não tiram o
          // foco de quem usa o teclado, e a frase da ação tem onde aparecer.
          canal ? (
            <AcaoDoDuke
              acao={pausarAcao}
              campos={{ pausar: canal.pausado ? "0" : "1" }}
              rotulo={canal.pausado ? "Retomar o Duke" : "Pausar o Duke"}
              peso={canal.pausado ? "primario" : "secundario"}
              tamanho="medio"
            />
          ) : undefined
        }
      />

      {canal?.pausado && (
        <Faixa tom="aviso" titulo="O Duke está pausado">
          Ele não lê nem responde no WhatsApp até você retomar.
        </Faixa>
      )}

      {noLimite && (
        <Faixa
          tom="aviso"
          titulo="Limite de uso atingido"
          acao={
            <a
              href={ENDERECO_DE_USO}
              target="_blank"
              rel="noopener noreferrer"
              className={estiloDeBotao("primario", "medio")}
            >
              Gerenciar uso
            </a>
          }
        >
          O plano do ChatGPT chegou ao limite e o Duke parou de responder. Ele
          volta sozinho quando o limite voltar; não usa outro caminho nem API
          paga.
        </Faixa>
      )}

      {conexao.situacao === "PRECISA_ENTRAR" && (
        <Faixa tom="ruim" titulo="A conexão com o ChatGPT caiu">
          O Duke parou de responder. É preciso entrar de novo, pelo passo a
          passo abaixo. Ele não usa outro caminho nem API paga.
        </Faixa>
      )}

      {/* ------------------------------------------------------------------ */}
      <Cartao como="section">
        <TituloDeSecao
          apoio={
            conexao.situacao === "DESCONECTADA"
              ? "Sem credencial guardada no Tetteo"
              : "Usando o plano do ChatGPT"
          }
          acao={
            <a
              href={ENDERECO_DE_USO}
              target="_blank"
              rel="noopener noreferrer"
              className={estiloDeBotao("secundario", "pequeno")}
            >
              Gerenciar uso
            </a>
          }
        >
          Conexão com o ChatGPT
        </TituloDeSecao>

        {ativa && !avisoVistoEm && (
          <div className="border-line bg-info-sub space-y-2 border-b px-4 py-3">
            <p className="text-sm font-semibold">
              Você está usando o seu plano do ChatGPT
            </p>
            <p className="text-ink-2 text-sm">
              Cada resposta do Duke gasta do limite da sua assinatura, o mesmo
              do ChatGPT. Não existe chave de API nem cobrança por uso: se o
              limite acabar, o Duke avisa e para.
            </p>
            <AcaoDoDuke acao={entendiAcao} rotulo="Entendi" />
          </div>
        )}

        {conexao.situacao === "DESCONECTADA" &&
          conexao.ultimoErro === "revogacao_nao_confirmada" && (
            <p className="border-line bg-warn-sub border-b px-4 py-3 text-sm">
              Os tokens foram apagados do Tetteo, mas a OpenAI não confirmou o
              encerramento da sessão. Para garantir, desconecte o aplicativo
              “Tetteo” nas configurações do ChatGPT.
            </p>
          )}

        <dl className="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
          <Dado rotulo="Situação">
            {ativa ? (
              <Etiqueta tom="ok">Conectada</Etiqueta>
            ) : conexao.situacao === "PRECISA_ENTRAR" ? (
              <Etiqueta tom="ruim">Precisa entrar de novo</Etiqueta>
            ) : (
              <Etiqueta>Desconectada</Etiqueta>
            )}
          </Dado>
          <Dado rotulo="Conta do ChatGPT">{conexao.email ?? "—"}</Dado>
          <Dado rotulo="Modelo">
            <span id="modelo" className="font-mono">
              {conexao.modelo ?? "nenhum escolhido"}
            </span>
            {ativa && modelos !== "1" && (
              <>
                {" · "}
                <Link
                  href="/duke?modelos=1#modelo"
                  className="text-accent underline"
                >
                  {conexao.modelo ? "Trocar" : "Escolher"}
                </Link>
              </>
            )}
          </Dado>
          {ativa && (
            <>
              <Dado rotulo="Acesso válido até">{quando(conexao.expiraEm)}</Dado>
              <Dado rotulo="Última renovação pelo servidor">
                {conexao.renovadoEm
                  ? quando(conexao.renovadoEm)
                  : "Ainda não renovou"}
              </Dado>
            </>
          )}
        </dl>

        {lista && (
          <div className="border-line border-t px-4 py-3">
            {lista.ok || lista.disponiveis?.length ? (
              <AcaoDoDuke
                acao={escolherModeloAcao}
                rotulo="Salvar modelo"
                emLinha
              >
                <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">
                  <span className="text-ink-2">Modelos da sua conta</span>
                  <select
                    name="modelo"
                    defaultValue={conexao.modelo ?? ""}
                    required
                    className={CAMPO}
                  >
                    {!conexao.modelo && <option value="">Escolha…</option>}
                    {(lista.disponiveis ?? []).map((m) => (
                      <option key={m.slug} value={m.slug}>
                        {m.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </AcaoDoDuke>
            ) : (
              <p role="status" className="text-bad text-sm">
                {lista.status === 409
                  ? "A conexão com o ChatGPT precisa de um novo login."
                  : "Não foi possível ler os modelos da sua conta agora. Tente de novo em instantes."}
              </p>
            )}
            <p className="text-ink-3 mt-2 text-xs leading-[18px]">
              A lista vem da sua conta, na hora. Nem todo modelo lê foto: depois
              de trocar, mande uma foto ao Duke para conferir.
            </p>
          </div>
        )}

        <ComoEntrar email={sessao.usuario.email} aberto={!ativa} />

        {conexao.situacao !== "DESCONECTADA" && (
          <div className="border-line flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
            <p className="text-ink-2 max-w-xl text-sm">
              Desconectar encerra a sessão na OpenAI e apaga os tokens do
              Tetteo. O Duke para de responder até você entrar de novo.
            </p>
            <AcaoDoDuke
              acao={desconectarAcao}
              rotulo="Desconectar"
              peso="destrutivo"
              confirmar="Desconectar o Duke do ChatGPT? Ele para de responder no WhatsApp. Para voltar, é preciso entrar de novo pelo computador."
            />
          </div>
        )}
      </Cartao>

      {/* ------------------------------------------------------------------ */}
      <Cartao como="section">
        <TituloDeSecao apoio="O WhatsApp por onde você fala com o Duke">
          Número do Duke
        </TituloDeSecao>

        {!numero ? (
          <p role="status" className="text-ink-2 px-4 py-4 text-sm">
            Não foi possível consultar o número agora. Atualize a página em
            instantes.
          </p>
        ) : !canal || !numero.canal ? (
          <Vazio
            icone="sem-sinal"
            titulo="Nenhum número ligado ao Duke"
            explicacao={
              contas.length
                ? "Escolha a conta particular de Atendimentos de onde o número vem. A IA e as respostas da equipe dessa conta precisam estar desligadas."
                : "Primeiro conecte o número em Severina › Conectar WhatsApp, numa conta só sua. Depois ele aparece aqui para ser ligado ao Duke."
            }
            acao={contas.length ? <LigarNumero contas={contas} /> : undefined}
          />
        ) : (
          <>
            <dl className="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
              <Dado rotulo="Conta de origem">
                {conta?.nome ?? numero.canal.instancia}
              </Dado>
              <Dado rotulo="WhatsApp do número">
                {numero.canal.numeroConectado === null ? (
                  <Etiqueta>Sem resposta do Evolution</Etiqueta>
                ) : numero.canal.numeroConectado ? (
                  <Etiqueta tom="ok">Conectado</Etiqueta>
                ) : (
                  <Etiqueta tom="ruim">Desconectado</Etiqueta>
                )}
              </Dado>
              <Dado rotulo="Mensagens chegando ao Duke">
                {numero.canal.webhookNoDuke === null ? (
                  <Etiqueta>Sem resposta do Evolution</Etiqueta>
                ) : numero.canal.webhookNoDuke ? (
                  <Etiqueta tom="ok">Sim</Etiqueta>
                ) : (
                  <Etiqueta tom="ruim">Não</Etiqueta>
                )}
              </Dado>
              <Dado rotulo="Aparelho pareado">
                {numero.aparelho ?? (
                  <Etiqueta tom="aviso">Nenhum aparelho</Etiqueta>
                )}
              </Dado>
              <Dado rotulo="Última mensagem recebida">
                {numero.canal.ultimaMensagemRecebidaEm
                  ? quando(numero.canal.ultimaMensagemRecebidaEm)
                  : "Nenhuma ainda"}
              </Dado>
            </dl>

            {(numero.canal.numeroConectado === false ||
              numero.canal.webhookNoDuke === false) && (
              <p className="border-line bg-warn-sub border-t px-4 py-3 text-sm">
                {numero.canal.numeroConectado === false
                  ? "O número caiu do WhatsApp: reconecte-o em Severina › Conectar WhatsApp. Enquanto isso, nada chega ao Duke."
                  : "As mensagens deste número estão indo para outro lugar. Ligue o número de novo, em “Trocar o número”, para elas voltarem ao Duke."}
              </p>
            )}

            {envios && envios.incertos + envios.falhos > 0 && (
              <p className="border-line bg-warn-sub border-t px-4 py-3 text-sm">
                Nos últimos 7 dias,{" "}
                {[
                  envios.incertos > 0 &&
                    plural(
                      envios.incertos,
                      "resposta saiu sem confirmação de entrega",
                      "respostas saíram sem confirmação de entrega",
                    ),
                  envios.falhos > 0 &&
                    plural(
                      envios.falhos,
                      "resposta não saiu",
                      "respostas não saíram",
                    ),
                ]
                  .filter(Boolean)
                  .join(" e ")}
                {envios.ultimoEm
                  ? ` (a última em ${quando(envios.ultimoEm)})`
                  : ""}
                . O Duke não repete um envio incerto, para você não receber em
                dobro: se faltou uma resposta, pergunte de novo.
              </p>
            )}

            <div className="border-line flex flex-wrap items-start gap-3 border-t px-4 py-3">
              <GerarCodigo
                acao={gerarCodigoAcao}
                temAparelho={!!numero.aparelho}
              />
              {numero.aparelho && (
                <AcaoDoDuke
                  acao={desparearAcao}
                  rotulo="Revogar o aparelho"
                  peso="destrutivo"
                  confirmar="Revogar o aparelho pareado? O Duke não lê nem responde até você parear de novo."
                />
              )}
            </div>

            {contas.length > 0 && (
              <details className="border-line border-t px-4 py-3">
                <summary className="cursor-pointer text-sm font-semibold">
                  Trocar o número
                </summary>
                <div className="mt-3">
                  <LigarNumero contas={contas} atual={canal.instancia} />
                </div>
              </details>
            )}
          </>
        )}
      </Cartao>

      {/* ------------------------------------------------------------------ */}
      {canal && (
        <Cartao como="section">
          <TituloDeSecao apoio="A loja de que o Duke fala quando você não diz qual">
            Preferências
          </TituloDeSecao>
          <div className="px-4 py-4">
            {sessao.unidadesVisiveis.length <= 1 ? (
              <p className="text-ink-2 text-sm">
                Você enxerga uma unidade só
                {sessao.unidadesVisiveis[0]
                  ? ` (${sessao.unidadesVisiveis[0].nome})`
                  : ""}
                : ela já é a padrão do Duke.
              </p>
            ) : (
              <AcaoDoDuke acao={unidadeAcao} rotulo="Salvar" emLinha>
                <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">
                  <span className="text-ink-2">Unidade padrão</span>
                  <select
                    name="unidade"
                    defaultValue={canal.unidadePadraoId ?? ""}
                    className={CAMPO}
                  >
                    <option value="">Nenhuma: o Duke pergunta</option>
                    {sessao.unidadesVisiveis.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </AcaoDoDuke>
            )}
          </div>
        </Cartao>
      )}

      {/* ------------------------------------------------------------------ */}
      <Cartao como="section">
        <TituloDeSecao
          apoio="Só leitura. As fotos e os áudios não são guardados"
          acao={
            recentes?.conversas.length ? (
              <Link
                href="/duke/historico"
                className={estiloDeBotao("secundario", "pequeno")}
              >
                Ver o histórico
              </Link>
            ) : undefined
          }
        >
          Últimas conversas
        </TituloDeSecao>
        {recentes?.conversas.length ? (
          <ul className="divide-line divide-y">
            {recentes.conversas.map((conversa) => {
              const resumo = resumoDaConversa(conversa.mensagens);
              return (
                <li key={conversa.id} className="px-4 py-3">
                  <p className="text-sm">
                    <span className="font-semibold">
                      {quando(conversa.ultimaMensagemEm)}
                    </span>
                    <span className="text-ink-3">
                      {" · "}
                      {situacaoDaConversa(conversa, agora)}
                    </span>
                  </p>
                  <p className="text-ink-2 mt-0.5 text-sm">
                    {plural(resumo.perguntas, "pergunta", "perguntas")}
                    {resumo.consultas.length > 0 &&
                      ` · consultas: ${resumo.consultas.join(", ")}`}
                    {resumo.modelos.length > 0 &&
                      ` · ${resumo.modelos.join(", ")}`}
                    {resumo.tokensDeEntrada + resumo.tokensDeSaida > 0 &&
                      ` · ${inteiro(resumo.tokensDeEntrada)} tokens de entrada e ${inteiro(resumo.tokensDeSaida)} de saída`}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <Vazio
            icone="relogio"
            titulo="Nenhuma conversa ainda"
            explicacao="As conversas aparecem aqui depois da primeira mensagem do aparelho pareado, pelo WhatsApp."
          />
        )}
      </Cartao>
    </div>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-ink-3 text-xs leading-[18px]">{rotulo}</dt>
      <dd className="text-sm leading-5 break-words">{children}</dd>
    </div>
  );
}

function Faixa({
  tom,
  titulo,
  acao,
  children,
}: {
  tom: "aviso" | "ruim";
  titulo: string;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${
        tom === "ruim"
          ? "border-bad/25 bg-bad-sub"
          : "border-warn/25 bg-warn-sub"
      }`}
    >
      <div className="max-w-2xl min-w-0">
        <p className="text-sm font-semibold">{titulo}</p>
        <p className="text-ink-2 mt-0.5 text-sm">{children}</p>
      </div>
      {acao}
    </div>
  );
}

/** De qual conta particular de Atendimentos o número do Duke vem. */
function LigarNumero({
  contas,
  atual,
}: {
  contas: { nome: string; instancia: string; atendendo: boolean }[];
  atual?: string;
}) {
  return (
    <AcaoDoDuke acao={ligarNumeroAcao} rotulo="Ligar ao Duke">
      <label className="flex min-w-0 flex-col gap-1.5 text-left text-sm font-semibold">
        <span className="text-ink-2">Conta de Atendimentos</span>
        <select
          name="instancia"
          defaultValue={atual ?? ""}
          required
          className={CAMPO}
        >
          <option value="">Escolha…</option>
          {contas.map((c) => (
            <option key={c.instancia} value={c.instancia}>
              {c.nome}
              {c.atendendo ? " (ainda atende clientes)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="text-ink-2 flex items-start gap-2 text-left text-sm">
        <input type="checkbox" name="substituir" className="mt-0.5 size-4" />
        <span>
          Trocar mesmo que este número já entregue as mensagens a outro sistema
        </span>
      </label>
    </AcaoDoDuke>
  );
}
