import {
  Area,
  Caixa,
  Linha,
  Secao,
  Selecao,
  Texto,
} from "@/components/painel/Campos";
import { BarraDoRascunho } from "@/components/painel/BarraDoRascunho";
import { FormularioDeConteudo } from "@/components/painel/FormularioDeConteudo";
import {
  HORA_PADRAO_DO_LEMBRETE,
  MODELOS_PADRAO,
  ROTULO_AVISO,
  TIPOS_DE_AVISO,
} from "@/domain/avisos";
import { listarMidia } from "@/services/armazenamento";
import { estadoDeTrabalho, listarVersoes } from "@/services/configuracao";
import { situacaoDaMedicao } from "@/services/pedidos";
import { exigir } from "@/services/sessao";

const NOVAS = 2; // linhas em branco no fim de cada lista, para acrescentar
const quando = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        timeZone: "America/Fortaleza",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "";
const ROTULO_SECAO: Record<string, string> = {
  marca: "Marca e cores",
  heroi: "Banner e títulos",
  apoio: "Links de apoio e dias fechados",
  avaliacoes: "Avaliações",
  instagram: "Instagram",
  mascote: "Mascote",
  vagas: "Vagas e reservas",
  indicadores: "Tempos ao vivo",
  avisos: "Avisos por WhatsApp",
  loja: "Loja",
  lojaNova: "Nova loja",
  lojaRemover: "Loja removida",
  lojaOrdem: "Ordem das lojas",
  imagem: "Imagens",
  restaurar: "Versão restaurada",
};

export default async function Conteudo({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigir("conteudo");
  const p = await searchParams;
  const { cfg, noAr, rascunho, ficha } = await estadoDeTrabalho();
  const [versoes, midia, medicao] = await Promise.all([
    listarVersoes(),
    listarMidia(),
    situacaoDaMedicao(cfg),
  ]);
  const salvo = typeof p.salvo === "string" ? p.salvo : "";
  const lojas: [string, string][] = [
    ["", "Nenhuma"],
    ...cfg.lojas.map((l): [string, string] => [l.id, l.nome]),
  ];
  const f = { revisao: ficha };

  return (
    <>
      <h1>Conteúdo</h1>
      <BarraDoRascunho
        ficha={ficha}
        noAr={noAr}
        rascunho={rascunho}
        salvo={salvo}
      />

      <Secao titulo="Marca e cores" id="marca" aberta={salvo === "marca"}>
        <FormularioDeConteudo secao="marca" {...f}>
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
            dica="Caminho de uma imagem enviada (seção Imagens) ou endereço https://."
          />
          <div className="painel-cores">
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
        </FormularioDeConteudo>
      </Secao>

      <Secao titulo="Banner e títulos" id="heroi" aberta={salvo === "heroi"}>
        <FormularioDeConteudo secao="heroi" {...f}>
          <Texto nome="foto" rotulo="Foto do banner" valor={cfg.heroi?.foto} />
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
        </FormularioDeConteudo>
      </Secao>

      <Secao
        titulo={`Lojas (${cfg.lojas.length})`}
        id="lojas"
        aberta={["lojaNova", "lojaRemover", "lojaOrdem", "loja"].includes(
          salvo,
        )}
      >
        <ul className="painel-lista">
          {cfg.lojas.map((l, i) => (
            <li key={l.id} className="painel-linha" data-loja={l.id}>
              <div>
                <b>{l.nome}</b>
                <small>
                  {l.regiao ?? "sem região"} ·{" "}
                  {l.reservas?.ativa
                    ? `${l.reservas.mesas.length} mesas para reserva`
                    : "sem reservas"}
                  {l.pausa?.ativa ? " · em pausa" : ""}
                </small>
              </div>
              <a
                className="botao secundario"
                href={`/painel/conteudo/loja/${l.id}`}
              >
                Editar
              </a>
              {i > 0 && (
                <FormularioDeConteudo
                  secao="lojaOrdem"
                  {...f}
                  rotulo="↑"
                  secundario
                  className="painel-em-linha"
                >
                  <input type="hidden" name="id" value={l.id} />
                  <input type="hidden" name="sentido" value="subir" />
                  <span className="so-leitor">Subir {l.nome}</span>
                </FormularioDeConteudo>
              )}
              {i < cfg.lojas.length - 1 && (
                <FormularioDeConteudo
                  secao="lojaOrdem"
                  {...f}
                  rotulo="↓"
                  secundario
                  className="painel-em-linha"
                >
                  <input type="hidden" name="id" value={l.id} />
                  <input type="hidden" name="sentido" value="descer" />
                  <span className="so-leitor">Descer {l.nome}</span>
                </FormularioDeConteudo>
              )}
            </li>
          ))}
        </ul>
        <FormularioDeConteudo
          secao="lojaNova"
          {...f}
          rotulo="Criar loja"
          secundario
        >
          <Texto nome="nome" rotulo="Nome da nova loja" max={40} />
        </FormularioDeConteudo>
      </Secao>

      <Secao
        titulo="Links de apoio e dias fechados"
        id="apoio"
        aberta={salvo === "apoio"}
      >
        <FormularioDeConteudo secao="apoio" {...f}>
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
        </FormularioDeConteudo>
      </Secao>

      <Secao
        titulo={`Avaliações (${cfg.avaliacoes.length})`}
        id="avaliacoes"
        aberta={salvo === "avaliacoes"}
      >
        <p className="apoio-texto">
          Só aparecem no site as de 4 ou 5 estrelas. Publique apenas avaliações
          reais da sua empresa.
        </p>
        <FormularioDeConteudo secao="avaliacoes" {...f}>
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
        </FormularioDeConteudo>
      </Secao>

      <Secao
        titulo={`Instagram (${cfg.instagram.length})`}
        id="instagram"
        aberta={salvo === "instagram"}
      >
        <p className="apoio-texto">
          O site mostra os 5 primeiros, com o primeiro em destaque.
        </p>
        <FormularioDeConteudo secao="instagram" {...f}>
          {[...cfg.instagram, ...Array(NOVAS).fill(null)].map((x, i) => (
            <Linha key={i} prefixo="instagram" i={i} nova={!x}>
              <Texto
                nome={`instagram.${i}.imagem`}
                rotulo="Imagem"
                valor={x?.imagem}
                dica="Caminho de uma imagem enviada ou endereço https://."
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
        </FormularioDeConteudo>
      </Secao>

      <Secao
        titulo={`Mascote (${cfg.mascote.mensagens.length} falas)`}
        id="mascote"
        aberta={salvo === "mascote"}
      >
        <p className="apoio-texto">
          Marcadores que o mascote troca sozinho:{" "}
          {
            "{marca}, {qtd_lojas}, {primeira_loja}, {primeiro_ano}, {nota}, {total_mil}"
          }
          ; nas falas de loja aberta:{" "}
          {"{loja}, {ano}, {regiao}, {selo}, {exclusivos}"}. Fala com marcador
          sem valor não é dita.
        </p>
        <FormularioDeConteudo secao="mascote" {...f}>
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
        </FormularioDeConteudo>
      </Secao>

      <Secao
        titulo="Vagas e textos das reservas"
        id="vagas"
        aberta={salvo === "vagas"}
      >
        <FormularioDeConteudo secao="vagas" {...f}>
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
        </FormularioDeConteudo>
      </Secao>

      <Secao
        titulo="Tempos ao vivo"
        id="indicadores"
        aberta={salvo === "indicadores"}
      >
        <p className="apoio-texto">
          Tempo médio de cozinha, de entrega e até a casa do cliente, medidos
          nos pedidos de delivery do Cardápio Web. Aparecem só com a loja aberta
          e com pelo menos 3 pedidos.
        </p>
        <p data-teste="medicao">
          {!medicao.ligado
            ? "Medição desligada: falta a chave do Cardápio Web no servidor."
            : medicao.erro
              ? `Medição com problema: ${medicao.erro}`
              : medicao.medida?.mostrar
                ? `Medido agora (${medicao.medida.janela === "dia" ? "média de hoje" : "última hora"}): ${[
                    ["cozinha", medicao.medida.cozinhaMin],
                    ["entrega", medicao.medida.entregaMin],
                    ["na casa do cliente", medicao.medida.casaMin],
                  ]
                    .filter(([, v]) => v)
                    .map(([r, v]) => `${r} ${v} min`)
                    .join(", ")}.`
                : "Medição ligada, ainda sem pedidos suficientes."}
        </p>
        <FormularioDeConteudo secao="indicadores" {...f}>
          <Caixa
            nome="medir"
            rotulo="Mostrar os tempos medidos na página"
            marcada={cfg.metricas.fonte === "cardapioweb"}
          />
          <Caixa
            nome="baixaNaEntrega"
            rotulo="A baixa do pedido é dada quando ele chega ao cliente (libera os tempos de entrega e na sua casa)"
            marcada={cfg.metricas.baixaNaEntrega === true}
          />
        </FormularioDeConteudo>
      </Secao>

      <Secao
        titulo="Avisos por WhatsApp"
        id="avisos"
        aberta={salvo === "avisos"}
      >
        <p className="apoio-texto">
          Mensagens enviadas sozinhas sobre as reservas. Só saem se o envio
          estiver configurado no servidor. Marcadores:{" "}
          {
            "{nome}, {nomeCompleto}, {marca}, {loja}, {data}, {hora}, {pessoas}, {ambiente}, {codigo}, {tolerancia}"
          }
          .
        </p>
        <FormularioDeConteudo secao="avisos" {...f}>
          <Texto
            nome="horaDoLembrete"
            rotulo="Hora do lembrete na véspera"
            valor={cfg.avisos?.horaDoLembrete ?? HORA_PADRAO_DO_LEMBRETE}
            dica="Entre 08:00 e 20:00, no horário da loja. O lembrete vai para as reservas confirmadas do dia seguinte."
          />
          {TIPOS_DE_AVISO.map((tipo) => (
            <fieldset key={tipo} className="painel-item" data-aviso={tipo}>
              <legend>{ROTULO_AVISO[tipo]}</legend>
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
        </FormularioDeConteudo>
      </Secao>

      <Secao
        titulo={`Imagens (${midia.length})`}
        id="imagens"
        aberta={salvo === "imagem"}
      >
        <p className="apoio-texto">
          JPG, PNG ou WebP, até 2 MB. Depois de enviar, copie o caminho e cole
          no campo de logo, foto ou post.
        </p>
        <FormularioDeConteudo
          secao="imagem"
          {...f}
          destino="/api/painel/midia"
          rotulo="Enviar imagem"
          secundario
        >
          <div className="campo">
            <label htmlFor="pn-imagem">Arquivo</label>
            <input
              id="pn-imagem"
              name="imagem"
              type="file"
              accept="image/jpeg,image/png,image/webp"
            />
          </div>
        </FormularioDeConteudo>
        <ul className="painel-midia">
          {midia.map((m) => (
            <li key={m.nome} data-midia={m.nome}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/midia/${m.nome}`} alt="" loading="lazy" />
              <code>/midia/{m.nome}</code>
              <small>{Math.ceil(m.bytes / 1024)} KB</small>
              <FormularioDeConteudo
                secao="imagem"
                {...f}
                destino="/api/painel/midia"
                rotulo="Apagar"
                secundario
                className="painel-em-linha"
              >
                <input type="hidden" name="remover" value={m.nome} />
              </FormularioDeConteudo>
            </li>
          ))}
        </ul>
      </Secao>

      <Secao
        titulo={`Versões anteriores (${versoes.length})`}
        id="versoes"
        aberta={salvo === "restaurar"}
      >
        <p className="apoio-texto">
          Ficam guardadas as últimas 20. Carregar põe aquela versão no rascunho,
          para você conferir na prévia e publicar.
        </p>
        {versoes.length === 0 && <p>Nenhuma ainda.</p>}
        <ul className="painel-lista">
          {versoes.map((v) => (
            <li
              key={v.revisao}
              className="painel-linha"
              data-versao={v.revisao}
            >
              <div>
                <b>
                  {v.revisao === 0
                    ? "Conteúdo de partida"
                    : `Revisão ${v.revisao}`}
                </b>
                <small>
                  {v.revisao === 0
                    ? "como veio do arquivo"
                    : `${ROTULO_SECAO[v.secao] ?? v.secao} · por ${v.por} em ${quando(v.em)}`}
                </small>
              </div>
              <FormularioDeConteudo
                secao="restaurar"
                {...f}
                rotulo="Carregar no rascunho"
                secundario
                className="painel-em-linha"
              >
                <input type="hidden" name="alvo" value={v.revisao} />
              </FormularioDeConteudo>
            </li>
          ))}
        </ul>
      </Secao>
    </>
  );
}
