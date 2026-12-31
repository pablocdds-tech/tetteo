import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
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
import { Formulario } from "@/modules/links/components/painel/formulario";
import {
  DIAS_DA_SEMANA,
  escreverIntervalos,
} from "@/modules/links/pagina/conteudo";
import { consultarConteudo } from "@/modules/links/services/conteudo";

const NOVAS = 2;

export default async function EditarLoja({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.editar") || !ctx.unidadeAtiva) notFound();
  const { id } = await params;
  const { cfg, ficha } = await consultarConteudo(ctx);
  const l = cfg.lojas.find((x) => x.id === id);
  if (!l) notFound();
  const dia = (d: number) => l.horarios.find((h) => Number(h.dia) === d);
  const r = l.reservas;
  const pausaAte = l.pausa?.ate ?? "";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <Link
        href="/pagina-de-links"
        className="text-accent text-sm font-semibold"
      >
        Voltar para o conteúdo
      </Link>
      <CabecalhoDePagina
        titulo={l.nome}
        contexto="O que você salvar vai para o rascunho da página."
      />
      <Cartao className="p-4">
        <Formulario secao="loja" ficha={ficha}>
          <input type="hidden" name="id" value={l.id} />

          <h2 className="mt-2 text-[15px] font-semibold">Dados</h2>
          <Texto nome="nome" rotulo="Nome" valor={l.nome} max={40} />
          <Texto
            nome="regiao"
            rotulo="Região ou bairro"
            valor={l.regiao}
            max={40}
          />
          <Texto
            nome="foto"
            rotulo="Foto"
            valor={l.foto}
            dica="Endereço de uma imagem enviada ou https://."
          />
          <Texto
            nome="selo"
            rotulo="Selo de destaque"
            valor={l.selo}
            max={20}
            dica="Opcional. Exemplo: Flagship."
          />
          <Texto
            nome="inauguracao"
            rotulo="Ano de inauguração"
            valor={l.inauguracao}
            tipo="number"
          />
          <Area
            nome="servicos"
            rotulo="O que tem na loja"
            valor={l.servicos.join("\n")}
            dica="Um por linha. Exemplo: Pizza"
          />
          <Texto
            nome="nota"
            rotulo="Nota no Google"
            valor={l.nota != null ? String(l.nota).replace(".", ",") : ""}
            exemplo="4,9"
          />
          <Texto
            nome="avaliacoes"
            rotulo="Quantidade de avaliações no Google"
            valor={l.avaliacoes}
            tipo="number"
          />
          <Texto
            nome="fusoHorario"
            rotulo="Fuso horário"
            valor={l.fusoHorario}
          />

          <h2 className="mt-2 text-[15px] font-semibold">Canais</h2>
          <Texto
            nome="canais.pedido.url"
            rotulo="Link de pedido"
            valor={l.canais.pedido?.url}
            exemplo="https://..."
          />
          <Selecao
            nome="canais.pedido.tipo"
            rotulo="Onde o pedido é feito"
            valor={l.canais.pedido?.tipo ?? "outro"}
            opcoes={[
              ["cardapioweb", "Cardápio Web"],
              ["ifood", "iFood"],
              ["whatsapp", "WhatsApp"],
              ["outro", "Outro"],
            ]}
          />
          <Texto
            nome="canais.mapa"
            rotulo="Link do Google Maps"
            valor={l.canais.mapa}
            exemplo="https://maps.app.goo.gl/..."
          />
          <Texto
            nome="canais.whatsapp.numero"
            rotulo="WhatsApp da loja, com DDD"
            valor={l.canais.whatsapp?.numero}
            exemplo="(84) 99999-9999"
          />
          <Texto
            nome="canais.whatsapp.mensagem"
            rotulo="Mensagem inicial do WhatsApp"
            valor={l.canais.whatsapp?.mensagem}
            max={200}
          />

          <h2 className="mt-2 text-[15px] font-semibold">Horários</h2>
          <p className="text-ink-3 text-sm">
            Escreva como 18:00-23:00. Dois turnos: 11:00-14:00, 18:00-23:00.
            Depois da meia-noite: 18:00-01:00. Vazio = não funciona.
          </p>
          <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
            {DIAS_DA_SEMANA.map((nome, d) => (
              <fieldset
                key={d}
                className="border-line grid gap-3 border-t pt-3 sm:grid-cols-3"
              >
                <legend className="pr-2 text-sm font-semibold">{nome}</legend>
                <Texto
                  nome={`horarios.${d}.salao`}
                  rotulo="Salão"
                  valor={escreverIntervalos(dia(d)?.salao)}
                />
                <Texto
                  nome={`horarios.${d}.delivery`}
                  rotulo="Delivery"
                  valor={escreverIntervalos(dia(d)?.delivery)}
                />
                <Texto
                  nome={`horarios.${d}.retirada`}
                  rotulo="Retirada"
                  valor={escreverIntervalos(dia(d)?.retirada)}
                />
              </fieldset>
            ))}
          </div>

          <h2 className="mt-2 text-[15px] font-semibold">Pausa manual</h2>
          <p className="text-ink-3 text-sm">
            Fecha a loja no site na hora, acima de qualquer horário.
          </p>
          <Caixa
            nome="pausa.ativa"
            rotulo="Loja em pausa agora"
            marcada={l.pausa?.ativa}
          />
          <Texto
            nome="pausa.mensagem"
            rotulo="Mensagem para o cliente"
            valor={l.pausa?.mensagem}
            max={120}
            exemplo="Voltamos às 20h"
          />
          <Texto
            nome="pausa.ate"
            rotulo="A pausa termina sozinha em (opcional)"
            valor={pausaAte}
            exemplo="2026-12-31T20:00:00-03:00"
            dica="Data e hora com o fuso, como no exemplo. Vazio = até alguém desmarcar."
          />

          <h2 className="mt-2 text-[15px] font-semibold">Datas especiais</h2>
          <p className="text-ink-3 text-sm">
            Um dia em que esta loja fecha, ou funciona em horário diferente.
          </p>
          {[...(l.datasEspeciais ?? []), ...Array(NOVAS).fill(null)].map(
            (d, i) => (
              <Linha key={i} prefixo="datas" i={i} nova={!d}>
                <Texto
                  nome={`datas.${i}.data`}
                  rotulo="Data"
                  valor={d?.data}
                  tipo="date"
                />
                <Selecao
                  nome={`datas.${i}.tipo`}
                  rotulo="O que acontece"
                  valor={d?.tipo ?? "fechado"}
                  opcoes={[
                    ["fechado", "Fechada o dia todo"],
                    ["horario", "Horário diferente"],
                  ]}
                />
                <Texto
                  nome={`datas.${i}.salao`}
                  rotulo="Salão"
                  valor={escreverIntervalos(d?.salao)}
                />
                <Texto
                  nome={`datas.${i}.delivery`}
                  rotulo="Delivery"
                  valor={escreverIntervalos(d?.delivery)}
                />
                <Texto
                  nome={`datas.${i}.retirada`}
                  rotulo="Retirada"
                  valor={escreverIntervalos(d?.retirada)}
                />
                <Texto
                  nome={`datas.${i}.mensagem`}
                  rotulo="Mensagem"
                  valor={d?.mensagem}
                  max={120}
                />
              </Linha>
            ),
          )}
          <h2 className="mt-2 text-[15px] font-semibold">Reservas</h2>
          <Caixa
            nome="reservas.ativa"
            rotulo="Aceitar reservas pelo site nesta loja"
            marcada={r?.ativa}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Texto
              nome="reservas.duracaoMin"
              rotulo="Tempo de mesa (minutos)"
              valor={r?.duracaoMin ?? 90}
              tipo="number"
            />
            <Texto
              nome="reservas.intervaloMin"
              rotulo="Folga entre reservas (minutos)"
              valor={r?.intervaloMin ?? 15}
              tipo="number"
            />
            <Texto
              nome="reservas.passoMin"
              rotulo="Horários de quantos em quantos minutos"
              valor={r?.passoMin ?? 30}
              tipo="number"
            />
            <Texto
              nome="reservas.toleranciaMin"
              rotulo="Tolerância de atraso (minutos)"
              valor={r?.toleranciaMin ?? 15}
              tipo="number"
            />
            <Texto
              nome="reservas.antecedenciaMinMin"
              rotulo="Antecedência mínima (minutos)"
              valor={r?.antecedenciaMinMin ?? 60}
              tipo="number"
            />
            <Texto
              nome="reservas.antecedenciaMaxDias"
              rotulo="Até quantos dias à frente"
              valor={r?.antecedenciaMaxDias ?? 30}
              tipo="number"
            />
            <Texto
              nome="reservas.grupoMaximo"
              rotulo="Maior grupo aceito pelo site"
              valor={r?.grupoMaximo ?? 12}
              tipo="number"
            />
            <Texto
              nome="reservas.limiteSimultaneo"
              rotulo="Limite de pessoas ao mesmo tempo (opcional)"
              valor={r?.limiteSimultaneo}
              tipo="number"
            />
          </div>
          <h2 className="mt-2 text-[15px] font-semibold">
            Mesas ({r?.mesas.length ?? 0})
          </h2>
          <p className="text-ink-3 text-sm">
            Em Junta com, escreva os nomes das mesas vizinhas que podem ser
            unidas, separados por vírgula.
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            {[...(r?.mesas ?? []), ...Array(NOVAS).fill(null)].map((m, i) => (
              <Linha key={i} prefixo="mesas" i={i} nova={!m}>
                <Texto
                  nome={`mesas.${i}.id`}
                  rotulo="Nome"
                  valor={m?.id}
                  max={12}
                  exemplo="M01"
                />
                <Texto
                  nome={`mesas.${i}.lugares`}
                  rotulo="Lugares"
                  valor={m?.lugares}
                  tipo="number"
                />
                <Texto
                  nome={`mesas.${i}.ambiente`}
                  rotulo="Ambiente"
                  valor={m?.ambiente}
                  max={30}
                  exemplo="Salão"
                />
                <Texto
                  nome={`mesas.${i}.juntaCom`}
                  rotulo="Junta com"
                  valor={m?.juntaCom?.join(", ")}
                  exemplo="M02"
                />
              </Linha>
            ))}
          </div>
        </Formulario>
      </Cartao>

      <Secao titulo="Remover esta loja" id="remover">
        <Formulario
          secao="lojaRemover"
          ficha={ficha}
          rotulo="Remover loja"
          depois="/pagina-de-links"
          peso="destrutivo"
        >
          <input type="hidden" name="id" value={l.id} />
          <Caixa nome="confirmo" rotulo={`Tirar ${l.nome} do site.`} />
        </Formulario>
      </Secao>
    </div>
  );
}
