import { Fragment } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import {
  Area,
  Caixa,
  Linha,
  Secao,
  Selecao,
  Texto,
} from "@/modules/links/components/painel/campos";
import { CampoDeFoto } from "@/modules/links/components/painel/campo-de-foto";
import { Formulario } from "@/modules/links/components/painel/formulario";
import { AbrirPelaAncora } from "@/modules/links/components/painel/abrir-pela-ancora";
import { AcaoRapida } from "@/modules/links/components/painel/acao-rapida";
import { Imagens } from "@/modules/links/components/painel/imagens";
import {
  HORA_PADRAO_DO_LEMBRETE,
  MODELOS_PADRAO,
  ROTULO_AVISO,
  TIPOS_DE_AVISO,
} from "@/modules/links/pagina/avisos";
import { quando } from "@/modules/links/components/painel/quando";
import { Situacao } from "@/modules/links/components/painel/situacao";
import {
  consultarConteudo,
  listarImagens,
  listarVersoes,
} from "@/modules/links/services/conteudo";
import { DIAS_DA_SEMANA } from "@/modules/links/pagina/conteudo";
import type { BotaoLivre, Destaque } from "@/modules/links/pagina/types";
import { escreverOpcoes, escreverPreco } from "@/modules/links/pagina/vitrine";
import { listarNumeros } from "@/modules/links/services/avisos";
import { medirTempos } from "@/modules/links/services/publico";
import { resumoDeVisitas } from "@/modules/links/services/sugestoes";
import { escolherNumeroAcao } from "./acoes";

const NOVAS = 2; // linhas em branco no fim de cada lista, para acrescentar

export default async function PaginaDeLinksNoTetteo() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.ver")) notFound();
  if (!ctx.unidadeAtiva)
    return (
      <p className="text-ink-3 text-sm">
        Escolha uma unidade no alto da tela para editar a página de links dela.
      </p>
    );
  const podeEditar = pode(ctx, "links.editar");
  const estado = await consultarConteudo(ctx);
  const { cfg, ficha } = estado;
  const [versoes, imagens, visitas, numeros, medida] = await Promise.all([
    listarVersoes(ctx),
    listarImagens(ctx),
    resumoDeVisitas(ctx),
    podeEditar ? listarNumeros(ctx) : null,
    medirTempos(
      { organizacaoId: ctx.organizacao.id, unidadeId: ctx.unidadeAtiva.id },
      cfg,
      undefined,
      true,
    ),
  ]);
  const lojas: [string, string][] = [
    ["", "Nenhuma"],
    ...cfg.lojas.map((l): [string, string] => [l.id, l.nome]),
  ];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <AbrirPelaAncora />
      <CabecalhoDePagina
        titulo="Página de links"
        contexto={`O link da bio do Instagram · ${ctx.unidadeAtiva.nome}`}
      />
      <Situacao
        estado={estado}
        endereco={process.env.APP_LINKS_URL?.trim() || null}
        podeEditar={podeEditar}
      />
      <Cartao como="section" className="p-4">
        <h2 className="text-[15px] font-semibold">Últimos 7 dias</h2>
        <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {(
            [
              ["Visitas", visitas.visitas],
              ["Toques em pedir", visitas.pedidos],
              ["Toques no WhatsApp", visitas.whatsapp],
              ["Toques no mapa", visitas.mapa],
              ["Toques na vitrine", visitas.vitrine],
              ["Toques nos botões", visitas.botoes],
            ] as const
          ).map(([rotulo, total]) => (
            <div key={rotulo} className="flex flex-col-reverse">
              <dt className="text-ink-3 text-sm">{rotulo}</dt>
              <dd className="text-2xl font-semibold tabular-nums">
                {total.toLocaleString("pt-BR")}
              </dd>
            </div>
          ))}
        </dl>
      </Cartao>

      <fieldset disabled={!podeEditar} className="contents">
        <Secao titulo="Marca e cores" id="marca">
          <Formulario secao="marca" ficha={ficha}>
            <Texto nome="nome" rotulo="Nome" valor={cfg.marca.nome} max={60} />
            <Texto
              nome="slogan"
              rotulo="Slogan"
              valor={cfg.marca.slogan}
              max={80}
            />
            <Texto
              nome="logo"
              rotulo="Logo"
              valor={cfg.marca.logo}
              dica="Endereço de uma imagem enviada (parte Imagens) ou https://."
            />
            <div className="grid gap-4 sm:grid-cols-3">
              <Texto
                nome="fundo"
                rotulo="Cor dos cartões"
                valor={cfg.tema.fundo}
                tipo="color"
              />
              <Texto
                nome="fundoEscuro"
                rotulo="Cor de fundo"
                valor={cfg.tema.fundoEscuro}
                tipo="color"
              />
              <Texto
                nome="destaque"
                rotulo="Cor de destaque"
                valor={cfg.tema.destaque}
                tipo="color"
              />
            </div>
            <Texto
              nome="instagram"
              rotulo="Perfil do Instagram"
              valor={cfg.redes.instagram}
              exemplo="https://instagram.com/..."
            />
            <Caixa
              nome="barraFixa"
              rotulo="Mostrar a barra fixa de pedido no fim da tela"
              marcada={cfg.barraFixa}
            />
            <Caixa
              nome="demonstracao"
              rotulo="Mostrar o aviso de conteúdo de demonstração (e esconder o site dos buscadores)"
              marcada={cfg.demonstracao}
            />
          </Formulario>
        </Secao>

        <Secao titulo="Banner e títulos" id="heroi">
          <Formulario secao="heroi" ficha={ficha}>
            <Texto
              nome="foto"
              rotulo="Foto do banner"
              valor={cfg.heroi?.foto}
            />
            <Texto
              nome="titulo"
              rotulo="Título do banner"
              valor={cfg.heroi?.titulo}
              max={60}
            />
            <Texto
              nome="destaque"
              rotulo="Parte do título em destaque"
              valor={cfg.heroi?.destaque}
              max={60}
            />
            <Texto
              nome="frase"
              rotulo="Frase do banner"
              valor={cfg.heroi?.frase}
              max={120}
            />
            <Texto
              nome="chamada"
              rotulo="Texto do botão de pedido"
              valor={cfg.textos.chamada}
              max={60}
            />
            <Texto
              nome="tituloLojas"
              rotulo="Título das lojas"
              valor={cfg.textos.tituloLojas}
              max={60}
            />
            <Texto
              nome="tituloAvaliacoes"
              rotulo="Título das avaliações"
              valor={cfg.textos.tituloAvaliacoes}
              max={60}
            />
            <Texto
              nome="subAvaliacoes"
              rotulo="Subtítulo das avaliações"
              valor={cfg.textos.subAvaliacoes}
              max={100}
            />
            <Texto
              nome="tituloInstagram"
              rotulo="Título do Instagram"
              valor={cfg.textos.tituloInstagram}
              max={60}
            />
          </Formulario>
        </Secao>

        <Secao
          titulo={`Vitrine de destaques (${cfg.vitrine?.itens.length ?? 0})`}
          id="vitrine"
        >
          <p className="text-ink-3 text-sm">
            Pratos, combos e promoções com foto. Sem link próprio, o toque leva
            ao cardápio.
          </p>
          <Formulario secao="vitrine" ficha={ficha}>
            <Fragment key={ficha}>
              <Texto
                nome="titulo"
                rotulo="Título da vitrine"
                valor={cfg.vitrine?.titulo ?? "Destaques de hoje"}
                max={60}
              />
              {[...(cfg.vitrine?.itens ?? []), ...Array(NOVAS).fill(null)].map(
                (d: Destaque | null, i) => (
                  <Linha key={i} prefixo="itens" i={i} nova={!d}>
                    <input
                      type="hidden"
                      name={`itens.${i}.id`}
                      value={d?.id ?? ""}
                    />
                    <CampoDeFoto
                      nome={`itens.${i}.foto`}
                      rotulo="Foto"
                      valor={d?.foto}
                    />
                    <Texto
                      nome={`itens.${i}.titulo`}
                      rotulo="Nome"
                      valor={d?.titulo}
                      max={60}
                    />
                    <Texto
                      nome={`itens.${i}.descricao`}
                      rotulo="Descrição"
                      valor={d?.descricao}
                      max={120}
                    />
                    <Texto
                      nome={`itens.${i}.preco`}
                      rotulo="Preço"
                      valor={d?.preco ? escreverPreco(d.preco) : ""}
                      exemplo="39,90"
                    />
                    <Texto
                      nome={`itens.${i}.precoAntes`}
                      rotulo="Preço cheio, riscado"
                      valor={d?.precoAntes ? escreverPreco(d.precoAntes) : ""}
                      dica="Só em promoção. Precisa ser o preço que você cobrava de verdade."
                    />
                    <Texto
                      nome={`itens.${i}.link`}
                      rotulo="Link do item"
                      valor={d?.link}
                      exemplo="https://"
                    />
                    <Texto
                      nome={`itens.${i}.ate`}
                      rotulo="Mostrar até"
                      valor={d?.ate}
                      tipo="date"
                    />
                    <fieldset className="sm:col-span-2">
                      <legend className="text-ink-2 text-sm font-semibold">
                        Dias em que aparece
                      </legend>
                      <div className="flex flex-wrap gap-x-4">
                        {DIAS_DA_SEMANA.map((dia, n) => (
                          <Caixa
                            key={dia}
                            nome={`itens.${i}.dia${n}`}
                            rotulo={dia}
                            marcada={d?.dias.includes(n)}
                          />
                        ))}
                      </div>
                      <span className="text-ink-3 text-sm">
                        Nenhum marcado: aparece todos os dias.
                      </span>
                    </fieldset>
                    {d && (
                      <Caixa
                        nome={`itens.${i}.oculto`}
                        rotulo="Esconder por enquanto"
                        marcada={d.oculto}
                      />
                    )}
                  </Linha>
                ),
              )}
            </Fragment>
          </Formulario>
        </Secao>

        <Secao titulo={`Botões (${cfg.botoes?.length ?? 0})`} id="botoes">
          <p className="text-ink-3 text-sm">
            Quantos quiser: cardápio, iFood, WhatsApp de cada unidade, mapa. Com
            mais de uma opção, o toque mostra a lista.
          </p>
          <Formulario secao="botoes" ficha={ficha}>
            <Fragment key={ficha}>
              {[...(cfg.botoes ?? []), ...Array(NOVAS).fill(null)].map(
                (b: BotaoLivre | null, i) => (
                  <Linha key={i} prefixo="botoes" i={i} nova={!b}>
                    <input
                      type="hidden"
                      name={`botoes.${i}.id`}
                      value={b?.id ?? ""}
                    />
                    <Texto
                      nome={`botoes.${i}.titulo`}
                      rotulo="Texto do botão"
                      valor={b?.titulo}
                      max={60}
                    />
                    <Texto
                      nome={`botoes.${i}.sub`}
                      rotulo="Subtítulo"
                      valor={b?.sub}
                      max={80}
                    />
                    <Selecao
                      nome={`botoes.${i}.icone`}
                      rotulo="Desenho"
                      valor={b?.icone ?? "link"}
                      opcoes={[
                        ["link", "Link"],
                        ["cardapio", "Cardápio"],
                        ["whatsapp", "WhatsApp"],
                        ["mapa", "Mapa"],
                        ["telefone", "Telefone"],
                        ["instagram", "Instagram"],
                      ]}
                    />
                    <Area
                      nome={`botoes.${i}.opcoes`}
                      rotulo="Para onde vai"
                      valor={escreverOpcoes(b?.opcoes)}
                      dica="Uma opção por linha: Nome | https://... Um telefone com DDD vira WhatsApp."
                    />
                  </Linha>
                ),
              )}
            </Fragment>
          </Formulario>
        </Secao>

        <Secao titulo={`Lojas (${cfg.lojas.length})`} id="lojas">
          <ul className="divide-line divide-y">
            {cfg.lojas.map((l, i) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <b className="block text-sm font-semibold">{l.nome}</b>
                  <small className="text-ink-3 text-xs">
                    {l.regiao ?? "sem região"}
                    {l.pausa?.ativa ? " · em pausa" : ""}
                  </small>
                </div>
                <Link
                  className={estiloDeBotao("secundario", "pequeno")}
                  href={`/pagina-de-links/loja/${l.id}`}
                >
                  Editar
                </Link>
                {i > 0 && (
                  <Formulario
                    secao="lojaOrdem"
                    ficha={ficha}
                    rotulo="↑"
                    peso="fantasma"
                    emLinha
                  >
                    <input type="hidden" name="id" value={l.id} />
                    <input type="hidden" name="sentido" value="subir" />
                    <span className="sr-only">Subir {l.nome}</span>
                  </Formulario>
                )}
                {i < cfg.lojas.length - 1 && (
                  <Formulario
                    secao="lojaOrdem"
                    ficha={ficha}
                    rotulo="↓"
                    peso="fantasma"
                    emLinha
                  >
                    <input type="hidden" name="id" value={l.id} />
                    <input type="hidden" name="sentido" value="descer" />
                    <span className="sr-only">Descer {l.nome}</span>
                  </Formulario>
                )}
              </li>
            ))}
          </ul>
          <Formulario secao="lojaNova" ficha={ficha} rotulo="Criar loja">
            <Texto nome="nome" rotulo="Nome da nova loja" max={40} />
          </Formulario>
        </Secao>

        <Secao titulo="Links de apoio e dias fechados" id="apoio">
          <Formulario secao="apoio" ficha={ficha}>
            <Texto
              nome="trabalhe.titulo"
              rotulo="Trabalhe com a gente: título"
              valor={cfg.apoio.trabalhe?.titulo}
              max={60}
              dica="Deixe o título ou o link vazio para esconder."
            />
            <Texto
              nome="trabalhe.sub"
              rotulo="Trabalhe com a gente: subtítulo"
              valor={cfg.apoio.trabalhe?.sub}
              max={80}
            />
            <Texto
              nome="trabalhe.link"
              rotulo="Trabalhe com a gente: link"
              valor={cfg.apoio.trabalhe?.link}
              exemplo="/trabalhe"
            />
            <Texto
              nome="reserva.titulo"
              rotulo="Reserva: título"
              valor={cfg.apoio.reserva?.titulo}
              max={60}
            />
            <Texto
              nome="reserva.sub"
              rotulo="Reserva: subtítulo"
              valor={cfg.apoio.reserva?.sub}
              max={80}
            />
            <Texto
              nome="reserva.link"
              rotulo="Reserva: link"
              valor={cfg.apoio.reserva?.link}
              exemplo="/reservas"
              dica="Sem link, aparece como Em breve."
            />
            <Texto
              nome="sac.titulo"
              rotulo="SAC: título"
              valor={cfg.apoio.sac?.titulo}
              max={60}
            />
            <Texto
              nome="sac.sub"
              rotulo="SAC: subtítulo"
              valor={cfg.apoio.sac?.sub}
              max={80}
            />
            <Texto
              nome="sac.link"
              rotulo="SAC: link"
              valor={cfg.apoio.sac?.link}
              exemplo="https://wa.me/55..."
            />
            <Texto
              nome="sugestoes.titulo"
              rotulo="Sugestões: título"
              valor={cfg.apoio.sugestoes?.titulo}
              max={60}
            />
            <Texto
              nome="sugestoes.sub"
              rotulo="Sugestões: subtítulo"
              valor={cfg.apoio.sugestoes?.sub}
              max={80}
            />
            <Caixa
              nome="sugestoes.mostrar"
              rotulo="Receber sugestões pelo site"
              marcada={cfg.apoio.sugestoes?.mostrar}
            />
            <Area
              nome="diasFechados"
              rotulo="Dias em que todas as lojas fecham"
              valor={cfg.diasFechados.join("\n")}
              dica="Uma data por linha, no formato AAAA-MM-DD. Exemplo: 2026-12-25"
            />
          </Formulario>
        </Secao>

        <Secao titulo={`Avaliações (${cfg.avaliacoes.length})`} id="avaliacoes">
          <p className="text-ink-3 text-sm">
            Só aparecem no site as de 4 ou 5 estrelas. Publique apenas
            avaliações reais da sua empresa.
          </p>
          <Formulario secao="avaliacoes" ficha={ficha}>
            {[...cfg.avaliacoes, ...Array(NOVAS).fill(null)].map((a, i) => (
              <Linha key={i} prefixo="avaliacoes" i={i} nova={!a}>
                <input
                  type="hidden"
                  name={`avaliacoes.${i}.id`}
                  value={a?.id ?? ""}
                />
                <Texto
                  nome={`avaliacoes.${i}.autor`}
                  rotulo="Nome"
                  valor={a?.autor}
                  max={60}
                />
                <Selecao
                  nome={`avaliacoes.${i}.lojaId`}
                  rotulo="Loja"
                  valor={a?.lojaId}
                  opcoes={lojas}
                />
                <Selecao
                  nome={`avaliacoes.${i}.nota`}
                  rotulo="Estrelas"
                  valor={a?.nota ?? ""}
                  opcoes={[
                    ["", "Sem nota"],
                    ["5", "5"],
                    ["4", "4"],
                    ["3", "3"],
                    ["2", "2"],
                    ["1", "1"],
                  ]}
                />
                <Texto
                  nome={`avaliacoes.${i}.data`}
                  rotulo="Data"
                  valor={a?.data?.slice(0, 10)}
                  tipo="date"
                />
                <Area
                  nome={`avaliacoes.${i}.texto`}
                  rotulo="Texto"
                  valor={a?.texto}
                  max={1200}
                />
              </Linha>
            ))}
          </Formulario>
        </Secao>

        <Secao titulo={`Instagram (${cfg.instagram.length})`} id="instagram">
          <p className="text-ink-3 text-sm">
            O site mostra os 5 primeiros, com o primeiro em destaque.
          </p>
          <Formulario secao="instagram" ficha={ficha}>
            {[...cfg.instagram, ...Array(NOVAS).fill(null)].map((x, i) => (
              <Linha key={i} prefixo="instagram" i={i} nova={!x}>
                <Texto
                  nome={`instagram.${i}.imagem`}
                  rotulo="Imagem"
                  valor={x?.imagem}
                  dica="Endereço de uma imagem enviada ou https://."
                />
                <Texto
                  nome={`instagram.${i}.link`}
                  rotulo="Link do post"
                  valor={x?.link}
                  exemplo="https://www.instagram.com/p/..."
                />
                <Texto
                  nome={`instagram.${i}.legenda`}
                  rotulo="Legenda (para quem usa leitor de tela)"
                  valor={x?.legenda}
                  max={300}
                />
              </Linha>
            ))}
          </Formulario>
        </Secao>

        <Secao
          titulo={`Mascote (${cfg.mascote.mensagens.length})`}
          id="mascote"
        >
          <p className="text-ink-3 text-sm">
            Marcadores que o mascote troca sozinho:{" "}
            {
              "{marca}, {qtd_lojas}, {primeira_loja}, {primeiro_ano}, {nota}, {total_mil}"
            }
            ; nas falas de loja aberta:{" "}
            {"{loja}, {ano}, {regiao}, {selo}, {exclusivos}"}. Fala com marcador
            sem valor não é dita.
          </p>
          <Formulario secao="mascote" ficha={ficha}>
            <Texto
              nome="nome"
              rotulo="Nome do mascote"
              valor={cfg.mascote.nome}
              max={30}
            />
            {[...cfg.mascote.mensagens, ...Array(NOVAS).fill(null)].map(
              (m, i) => (
                <Linha key={i} prefixo="mensagens" i={i} nova={!m}>
                  <input
                    type="hidden"
                    name={`mensagens.${i}.id`}
                    value={m?.id ?? ""}
                  />
                  <Texto
                    nome={`mensagens.${i}.texto`}
                    rotulo="Fala"
                    valor={m?.texto}
                    max={160}
                  />
                  <Selecao
                    nome={`mensagens.${i}.gatilho`}
                    rotulo="Quando"
                    valor={m?.gatilho ?? "inicio"}
                    opcoes={[
                      ["inicio", "Ao abrir a página"],
                      ["secao", "Quando uma parte aparece"],
                      ["loja_aberta", "Quando abrem uma loja"],
                    ]}
                  />
                  <Selecao
                    nome={`mensagens.${i}.secao`}
                    rotulo="Parte da página"
                    valor={m?.secao ?? ""}
                    opcoes={[
                      ["", "—"],
                      ["lojas", "Lojas"],
                      ["avaliacoes", "Avaliações"],
                      ["instagram", "Instagram"],
                    ]}
                  />
                  <Texto
                    nome={`mensagens.${i}.prioridade`}
                    rotulo="Prioridade (0 a 99)"
                    valor={m?.prioridade}
                    tipo="number"
                  />
                </Linha>
              ),
            )}
          </Formulario>
        </Secao>

        <Secao titulo="Vagas e textos das reservas" id="vagas">
          <Formulario secao="vagas" ficha={ficha}>
            <Caixa
              nome="ativa"
              rotulo="Receber candidaturas pelo site"
              marcada={cfg.vagas?.ativa}
            />
            <Texto
              nome="titulo"
              rotulo="Vagas: título"
              valor={cfg.vagas?.titulo ?? "Trabalhe com a gente"}
              max={60}
            />
            <Area
              nome="texto"
              rotulo="Vagas: texto de abertura"
              valor={cfg.vagas?.texto}
              max={300}
            />
            <Area
              nome="cargos"
              rotulo="Cargos"
              valor={cfg.vagas?.cargos.join("\n")}
              dica="Um por linha."
            />
            <Area
              nome="turnos"
              rotulo="Turnos"
              valor={cfg.vagas?.turnos.join("\n")}
              dica="Um por linha."
            />
            <Area
              nome="consentimento"
              rotulo="Texto de autorização do uso dos dados"
              valor={cfg.vagas?.consentimento}
              max={400}
            />
            <Texto
              nome="reservas.titulo"
              rotulo="Reservas: título"
              valor={cfg.reservas?.titulo ?? "Reserve sua mesa"}
              max={60}
            />
            <Texto
              nome="reservas.sub"
              rotulo="Reservas: subtítulo"
              valor={cfg.reservas?.sub}
              max={80}
            />
            <Area
              nome="reservas.motivos"
              rotulo="Reservas: ocasiões"
              valor={cfg.reservas?.motivos.join("\n")}
              dica="Uma por linha."
            />
            <Area
              nome="reservas.combinados"
              rotulo="Reservas: combinados"
              valor={cfg.reservas?.combinados.join("\n")}
              dica="Um por linha. A tolerância de atraso e o tempo de mesa já aparecem sozinhos."
            />
          </Formulario>
        </Secao>

        <Secao titulo="Avisos por WhatsApp" id="avisos">
          <p className="text-ink-3 text-sm">
            Mensagens enviadas sozinhas sobre as reservas, pelo número escolhido
            abaixo. Marcadores:{" "}
            {
              "{nome}, {nomeCompleto}, {marca}, {loja}, {data}, {hora}, {pessoas}, {ambiente}, {codigo}, {tolerancia}"
            }
            .
          </p>
          {numeros && (
            <AcaoRapida
              acao={escolherNumeroAcao}
              rotulo="Usar este número"
              tamanho="medio"
              className="flex flex-col items-start gap-3"
            >
              <Selecao
                nome="canal"
                rotulo="Número que envia"
                valor={numeros.escolhido ?? ""}
                opcoes={[
                  ["", "Nenhum: avisos desligados"],
                  ...numeros.numeros.map((n): [string, string] => [
                    n.id,
                    n.name,
                  ]),
                ]}
              />
              {numeros.numeros.length === 0 && (
                <p className="text-ink-3 text-sm">
                  Nenhum número de atendimento por QR Code nesta unidade.
                  Conecte um em CRM, Conectar WhatsApp. Número particular não
                  aparece aqui.
                </p>
              )}
            </AcaoRapida>
          )}
          <Formulario secao="avisos" ficha={ficha}>
            <Texto
              nome="horaDoLembrete"
              rotulo="Hora do lembrete na véspera"
              valor={cfg.avisos?.horaDoLembrete ?? HORA_PADRAO_DO_LEMBRETE}
              dica="Entre 08:00 e 20:00, no horário da loja. O lembrete vai para as reservas confirmadas do dia seguinte."
            />
            {TIPOS_DE_AVISO.map((tipo) => (
              <fieldset
                key={tipo}
                className="border-line grid gap-3 border-t pt-3"
              >
                <legend className="pr-2 text-sm font-semibold">
                  {ROTULO_AVISO[tipo]}
                </legend>
                <Caixa
                  nome={`ativos.${tipo}`}
                  rotulo="Enviar este aviso"
                  marcada={cfg.avisos?.ativos?.[tipo] !== false}
                />
                <Area
                  nome={`modelos.${tipo}`}
                  rotulo="Texto"
                  valor={cfg.avisos?.modelos?.[tipo] ?? MODELOS_PADRAO[tipo]}
                  max={500}
                />
              </fieldset>
            ))}
          </Formulario>
        </Secao>

        <Secao titulo="Rastreamento" id="rastreamento">
          <p className="text-ink-3 text-sm">
            Para medir anúncios e visitas nas suas contas. O cliente é
            perguntado antes, e nada carrega sem o sim. Reservas e vagas não são
            medidas, para os dados das pessoas não saírem daqui.
          </p>
          <Formulario secao="rastreamento" ficha={ficha}>
            <Texto
              nome="pixel"
              rotulo="Pixel do Facebook e Instagram"
              valor={cfg.rastreamento?.pixel}
              exemplo="123456789012345"
              dica="Só o número. Fica no Gerenciador de Eventos da Meta."
            />
            <Texto
              nome="ga4"
              rotulo="Google Analytics"
              valor={cfg.rastreamento?.ga4}
              exemplo="G-ABC123DEF4"
              dica="Em Administrador, Fluxos de dados, ID da métrica."
            />
            <Texto
              nome="gtm"
              rotulo="Google Tag Manager"
              valor={cfg.rastreamento?.gtm}
              exemplo="GTM-ABC1234"
              dica="Se o Pixel ou o Analytics já estiverem dentro dele, deixe os campos acima vazios, para não contar em dobro."
            />
          </Formulario>
        </Secao>

        <Secao titulo="Tempos ao vivo" id="indicadores">
          <p className="text-ink-3 text-sm">
            Tempo médio de cozinha, de entrega e até a casa do cliente, medidos
            nos pedidos de entrega que passam pelo Tetteo. Aparecem só com a
            loja aberta e com pelo menos 3 pedidos.
          </p>
          <p className="text-sm font-semibold">
            {medida.mostrar
              ? `Medido agora (${medida.janela === "dia" ? "média de hoje" : "última hora"}): ${[
                  ["cozinha", medida.cozinhaMin],
                  ["entrega", medida.entregaMin],
                  ["na casa do cliente", medida.casaMin],
                ]
                  .filter(([, v]) => v)
                  .map(([r, v]) => `${r} ${v} min`)
                  .join(", ")}.`
              : "Ainda sem pedidos suficientes nas últimas horas."}
          </p>
          <Formulario secao="indicadores" ficha={ficha}>
            <Caixa
              nome="medir"
              rotulo="Mostrar os tempos medidos na página"
              marcada={cfg.metricas.fonte === "pedidos"}
            />
            <Caixa
              nome="baixaNaEntrega"
              rotulo="A baixa do pedido é dada quando ele chega ao cliente (libera os tempos de entrega e na sua casa)"
              marcada={cfg.metricas.baixaNaEntrega === true}
            />
          </Formulario>
        </Secao>

        <Secao
          titulo={`Imagens (${imagens.length})`}
          id="imagens"
          apoio="Envie aqui, copie o endereço e cole no campo de logo, foto ou post."
        >
          <Imagens imagens={imagens} podeEditar={podeEditar} />
        </Secao>

        <Secao
          titulo={`Versões publicadas (${versoes.length})`}
          id="versoes"
          apoio="Ficam guardadas as últimas 20. Carregar põe aquela versão no rascunho, para você conferir na prévia e publicar."
        >
          <ul className="divide-line divide-y">
            {versoes.map((v) => (
              <li
                key={v.revisao}
                className="flex flex-wrap items-center gap-3 py-2"
              >
                <div className="min-w-0 flex-1 text-sm">
                  <b className="font-semibold">Revisão {v.revisao}</b>
                  <span className="text-ink-3 block text-xs">
                    {v.mudancas} · {v.por}, {quando(v.criadoEm)}
                  </span>
                </div>
                <Formulario
                  secao="restaurar"
                  ficha={ficha}
                  rotulo="Carregar no rascunho"
                  emLinha
                >
                  <input type="hidden" name="alvo" value={v.revisao} />
                </Formulario>
              </li>
            ))}
          </ul>
        </Secao>
      </fieldset>
    </div>
  );
}
