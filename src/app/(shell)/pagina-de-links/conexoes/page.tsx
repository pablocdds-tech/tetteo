import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Campo } from "@/design-system/campo";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import {
  conectarInstagramAcao,
  desconectarAcao,
  mostrarInstagramAcao,
} from "@/modules/links/acoes";
import { AcaoRapida } from "@/modules/links/components/painel/acao-rapida";
import { BuscaNoGoogle } from "@/modules/links/components/painel/busca-no-google";
import { quando } from "@/modules/links/components/painel/quando";
import {
  crescimento,
  LIMITE_GOOGLE_POR_DIA,
} from "@/modules/links/pagina/conexoes";
import { consultarConexoes } from "@/modules/links/services/conexoes";

const n = (v: number) => v.toLocaleString("pt-BR");

const Erro = ({ children }: { children: string }) => (
  <p className="bg-warn-sub text-warn rounded-md px-3 py-2 text-sm">
    {children}
  </p>
);

export default async function Conexoes() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.ver")) notFound();
  if (!ctx.unidadeAtiva)
    return (
      <p className="text-ink-3 text-sm">
        Escolha uma unidade no alto da tela para ligar as contas dela.
      </p>
    );
  const podeEditar = pode(ctx, "links.editar");
  const { instagram, google } = await consultarConexoes(ctx);
  const ig = instagram?.dados;
  const mudou = ig && crescimento(ig.historico);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <CabecalhoDePagina
        titulo="Google e Instagram"
        contexto="Ligue as contas da casa para a página se atualizar sozinha."
      />

      <Cartao como="section">
        <TituloDeSecao
          apoio={
            ig
              ? `Conta @${ig.usuario}`
              : "Os posts novos entram na página sozinhos."
          }
        >
          Instagram
        </TituloDeSecao>
        <div className="flex flex-col gap-4 p-4">
          {instagram?.erro && <Erro>{instagram.erro}</Erro>}
          {ig && (
            <>
              <dl className="grid grid-cols-2 gap-4">
                <div className="flex flex-col">
                  <dt className="text-ink-3 text-sm">Seguidores</dt>
                  <dd className="flex flex-col">
                    <span className="text-2xl font-semibold tabular-nums">
                      {n(ig.seguidores)}
                    </span>
                    <span className="text-ink-3 text-sm">
                      {mudou
                        ? `${mudou.diferenca > 0 ? "+" : ""}${n(mudou.diferenca)} desde ${mudou.desde.split("-").reverse().join("/")}`
                        : "A comparação começa amanhã"}
                    </span>
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-ink-3 text-sm">Posts</dt>
                  <dd className="text-2xl font-semibold tabular-nums">
                    {n(ig.publicacoes)}
                  </dd>
                </div>
              </dl>
              {ig.posts.length > 0 && (
                <ul className="divide-line divide-y" aria-label="Últimos posts">
                  {ig.posts.slice(0, 5).map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-2">
                      {p.arquivoId && (
                        // eslint-disable-next-line @next/next/no-img-element -- arquivo privado, servido com a sessão da pessoa
                        <img
                          src={`/api/arquivos/${p.arquivoId}`}
                          alt=""
                          className="size-14 flex-none rounded-md object-cover"
                        />
                      )}
                      <a
                        href={p.link}
                        target="_blank"
                        rel="noopener"
                        className="text-ink hover:text-accent line-clamp-2 min-w-0 flex-1 text-sm"
                      >
                        {p.legenda || "Post sem legenda"}
                      </a>
                      <span className="text-ink-3 flex-none text-right text-sm tabular-nums">
                        {p.curtidas !== null && (
                          <span className="block">
                            {n(p.curtidas)} curtidas
                          </span>
                        )}
                        {p.comentarios !== null && (
                          <span className="block">
                            {n(p.comentarios)} comentários
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-ink-3 text-sm">
                {instagram.lidaEm
                  ? `Atualizado em ${quando(instagram.lidaEm)}. `
                  : ""}
                O acesso é renovado sozinho, antes de vencer.
              </p>
              {podeEditar && (
                <div className="flex flex-wrap gap-2">
                  <AcaoRapida
                    acao={mostrarInstagramAcao}
                    campos={{ mostrar: ig.mostrar ? "nao" : "sim" }}
                    rotulo={
                      ig.mostrar
                        ? "Usar os posts colocados à mão"
                        : "Mostrar os posts da conta na página"
                    }
                  />
                  <AcaoRapida
                    acao={desconectarAcao}
                    campos={{ tipo: "INSTAGRAM" }}
                    rotulo="Desconectar"
                    peso="fantasma"
                  />
                </div>
              )}
            </>
          )}
          {podeEditar && (!ig || instagram?.erro) && (
            <>
              <ol className="text-ink-2 list-decimal space-y-1 pl-5 text-sm">
                <li>
                  A conta do Instagram precisa ser profissional (empresa ou
                  criador).
                </li>
                <li>
                  Em developers.facebook.com/apps, crie um aplicativo do tipo
                  Empresa e adicione o Instagram.
                </li>
                <li>
                  Abra Instagram, API setup with Instagram business login, e
                  toque em Generate token ao lado da sua conta.
                </li>
                <li>Copie o código e cole aqui.</li>
              </ol>
              <AcaoRapida
                acao={conectarInstagramAcao}
                rotulo="Conectar o Instagram"
                tamanho="medio"
                className="flex flex-col items-start gap-3"
              >
                <Campo
                  name="codigo"
                  rotulo="Código de acesso"
                  type="password"
                  autoComplete="off"
                  ajuda="Fica cifrado e não aparece de novo. Não mande por mensagem."
                />
              </AcaoRapida>
            </>
          )}
        </div>
      </Cartao>

      <Cartao como="section">
        <TituloDeSecao
          apoio={
            google?.dados.rotulo ||
            "A nota e as avaliações reais, buscadas quando o cliente toca."
          }
        >
          Google Maps
        </TituloDeSecao>
        <div className="flex flex-col gap-4 p-4">
          {google?.erro && <Erro>{google.erro}</Erro>}
          {google?.dados.lugarId && (
            <p className="text-ink-2 text-sm">
              Hoje foram {n(google.usoHoje)} de {LIMITE_GOOGLE_POR_DIA}{" "}
              consultas. Depois disso, o botão leva direto ao Google até o dia
              seguinte. O limite existe para caber nas consultas grátis do mês.
            </p>
          )}
          <p className="text-ink-3 text-sm">
            O Google não permite guardar nem escolher as avaliações: aparecem
            até 5, na ordem dele, mesmo as ruins.
          </p>
          {podeEditar && <BuscaNoGoogle temChave={!!google} />}
          {podeEditar && google && (
            <AcaoRapida
              acao={desconectarAcao}
              campos={{ tipo: "GOOGLE" }}
              rotulo="Desconectar"
              peso="fantasma"
            />
          )}
        </div>
      </Cartao>
    </div>
  );
}
