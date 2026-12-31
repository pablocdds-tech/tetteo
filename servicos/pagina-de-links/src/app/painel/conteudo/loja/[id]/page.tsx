import { notFound } from "next/navigation";
import { Area, Caixa, Linha, Selecao, Texto } from "@/components/painel/Campos";
import { BarraDoRascunho } from "@/components/painel/BarraDoRascunho";
import { FormularioDeConteudo } from "@/components/painel/FormularioDeConteudo";
import { DIAS_DA_SEMANA, escreverIntervalos } from "@/domain/conteudo";
import { estadoDeTrabalho } from "@/services/configuracao";
import { exigir } from "@/services/sessao";

const NOVAS = 3;

export default async function EditarLoja({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigir("conteudo");
  const { id } = await params;
  const { cfg, noAr, rascunho, ficha } = await estadoDeTrabalho();
  const revisao = ficha;
  const l = cfg.lojas.find((x) => x.id === id);
  if (!l) notFound();
  const salvoBruto = (await searchParams).salvo;
  const salvo = typeof salvoBruto === "string" ? salvoBruto : "";
  const r = l.reservas;
  const dia = (d: number) => l.horarios.find((h) => Number(h.dia) === d);
  // mostra a data da pausa no formato do campo (hora local de Fortaleza não é assumida: usa o texto gravado)
  const pausaAte = l.pausa?.ate ?? "";

  return (
    <>
      <p>
        <a href="/painel/conteudo#lojas">← Conteúdo</a>
      </p>
      <h1>{l.nome}</h1>
      <BarraDoRascunho
        ficha={ficha}
        noAr={noAr}
        rascunho={rascunho}
        salvo={salvo}
      />
      <FormularioDeConteudo secao="loja" revisao={revisao}>
        <input type="hidden" name="id" value={l.id} />

        <h2>Dados</h2>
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
          dica="Caminho de uma imagem enviada ou endereço https://."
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
        <Texto nome="fusoHorario" rotulo="Fuso horário" valor={l.fusoHorario} />

        <h2>Canais</h2>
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

        <h2>Horários</h2>
        <p className="apoio-texto">
          Escreva como 18:00-23:00. Dois turnos: 11:00-14:00, 18:00-23:00.
          Depois da meia-noite: 18:00-01:00. Vazio = não funciona.
        </p>
        <div className="painel-horarios">
          {DIAS_DA_SEMANA.map((nome, d) => (
            <fieldset key={d} className="painel-item">
              <legend>{nome}</legend>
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

        <h2>Pausa manual</h2>
        <p className="apoio-texto">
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

        <h2>Datas especiais</h2>
        <p className="apoio-texto">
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

        <h2>Reservas</h2>
        <Caixa
          nome="reservas.ativa"
          rotulo="Aceitar reservas pelo site nesta loja"
          marcada={r?.ativa}
        />
        <div className="painel-grade">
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
        <h2>Mesas ({r?.mesas.length ?? 0})</h2>
        <p className="apoio-texto">
          Em Junta com, escreva os nomes das mesas vizinhas que podem ser
          unidas, separados por vírgula.
        </p>
        <div className="painel-mesas">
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
      </FormularioDeConteudo>

      <details className="cartao painel-secao">
        <summary>Remover esta loja</summary>
        <FormularioDeConteudo
          secao="lojaRemover"
          revisao={revisao}
          rotulo="Remover loja"
          secundario
          depois="/painel/conteudo"
        >
          <input type="hidden" name="id" value={l.id} />
          <Caixa
            nome="confirmo"
            rotulo={`Tirar ${l.nome} do site. As reservas já feitas continuam guardadas.`}
          />
        </FormularioDeConteudo>
      </details>
    </>
  );
}
