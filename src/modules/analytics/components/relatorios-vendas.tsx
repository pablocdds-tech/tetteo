import type { ReactNode } from "react";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Indicador } from "@/design-system/indicador";
import { Tabela, type Coluna } from "@/design-system/tabela";
import type {
  consultarLancamentos,
  consultarRelatorio,
} from "../services/relatorios";
import type { Apurado, Grupo, Secao } from "../schemas/relatorios";

type Dados = Awaited<ReturnType<typeof consultarRelatorio>>;
const moeda = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const numero = (v: number, casas = 0) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
const dia = (d: string) => d.split("-").reverse().join("/");
const apurado = (a: Apurado) => (a.informadas ? moeda(a.centavos) : null);

function Bloco({
  titulo,
  apoio,
  children,
}: {
  titulo: string;
  apoio?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Cartao como="section" className="min-w-0 overflow-hidden">
      <TituloDeSecao apoio={apoio}>{titulo}</TituloDeSecao>
      {children}
    </Cartao>
  );
}
const Nada = ({ children }: { children: ReactNode }) => (
  <p className="text-ink-3 px-4 py-6 text-sm">{children}</p>
);
function TabelaDeGrupos({
  legenda,
  coluna,
  extra,
  grupos,
  vazio,
}: {
  legenda: string;
  coluna: string;
  extra: string;
  grupos: Grupo[];
  vazio: string;
}) {
  const colunas: Coluna<Grupo>[] = [
    { chave: "nome", titulo: coluna, principal: true, celula: (g) => g.nome },
    {
      chave: "quantidade",
      titulo: "Vendas",
      numerica: true,
      celula: (g) => numero(g.quantidade),
    },
    {
      chave: "centavos",
      titulo: "Valor das vendas",
      numerica: true,
      celula: (g) => moeda(g.centavos),
    },
    {
      chave: "extra",
      titulo: extra,
      numerica: true,
      celula: (g) => apurado(g.extra) ?? "—",
    },
  ];
  return (
    <Tabela
      legenda={legenda}
      colunas={colunas}
      linhas={grupos}
      chaveDaLinha={(g) => g.id}
      vazio={<Nada>{vazio}</Nada>}
    />
  );
}

function Status({ dados }: { dados: Dados }) {
  const { status, motivos, comHistorico } = dados.historico;
  return (
    <>
      <Bloco
        titulo="Tempo em cada status"
        apoio={`Tempo medido pela Saipos em ${numero(comHistorico)} vendas com histórico.`}
      >
        <Tabela
          legenda="Tempo médio por status"
          linhas={status}
          chaveDaLinha={(s) => s.nome}
          colunas={[
            {
              chave: "nome",
              titulo: "Status",
              principal: true,
              celula: (s) => s.nome,
            },
            {
              chave: "passagens",
              titulo: "Passagens",
              numerica: true,
              celula: (s) => numero(s.passagens),
            },
            {
              chave: "media",
              titulo: "Tempo médio",
              numerica: true,
              celula: (s) =>
                s.mediaMinutos === null
                  ? "—"
                  : `${numero(s.mediaMinutos, 1)} min`,
            },
          ]}
          vazio={<Nada>Nenhum histórico de status neste período.</Nada>}
        />
      </Bloco>
      {motivos.length > 0 && (
        <Bloco titulo="Motivos de cancelamento">
          <Tabela
            legenda="Motivos de cancelamento informados"
            linhas={motivos}
            chaveDaLinha={(m) => m.nome}
            colunas={[
              {
                chave: "nome",
                titulo: "Motivo",
                principal: true,
                celula: (m) => m.nome,
              },
              {
                chave: "quantidade",
                titulo: "Registros",
                numerica: true,
                celula: (m) => numero(m.quantidade),
              },
            ]}
            vazio={null}
          />
        </Bloco>
      )}
    </>
  );
}

export function RelatorioVendas({
  dados,
  secao,
  apoio,
}: {
  dados: Dados;
  secao: Exclude<Secao, "lancamentos">;
  apoio: string;
}) {
  const falta = dados.quantidade - dados.comComplemento;
  const informadas = (a: Apurado, base: string) =>
    `Informado em ${numero(a.informadas)} ${base}`;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {(dados.incompleto ||
        (falta > 0 && secao !== "produtos") ||
        dados.blocosRecusados.length > 0) && (
        <div
          role="status"
          className="bg-warn-sub text-warn space-y-1 rounded-lg p-4 text-sm"
        >
          {dados.incompleto && (
            <p>
              A importação ainda não cobre todo este período. Os valores abaixo
              são parciais.
            </p>
          )}
          {falta > 0 && secao !== "produtos" && (
            <p>
              {numero(falta)} de {numero(dados.quantidade)} vendas ainda não têm
              taxas, entrega, mesa e pagamentos importados. Peça o histórico em
              Sincronização para completar.
            </p>
          )}
          {dados.blocosRecusados.length > 0 && (
            <p>
              A Saipos enviou partes em formato não reconhecido:{" "}
              {dados.blocosRecusados.join(", ")}. O total das vendas não é
              afetado.
            </p>
          )}
        </div>
      )}
      {secao === "valores" && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Indicador
              rotulo="Valor das vendas"
              valor={moeda(dados.centavos)}
              apoio={`${numero(dados.quantidade)} vendas não canceladas · ${apoio}`}
              comparacao="Já inclui taxas e desconta descontos"
            />
            <Indicador
              rotulo="Descontos"
              valor={apurado(dados.descontos)}
              apoio={informadas(dados.descontos, "vendas")}
              comparacao="Já descontados do valor das vendas"
            />
            <Indicador
              rotulo="Acréscimos"
              valor={apurado(dados.acrescimos)}
              apoio={informadas(dados.acrescimos, "vendas")}
              comparacao="Já somados no valor das vendas"
            />
            <Indicador
              rotulo="Taxa de entrega"
              valor={apurado(dados.taxaEntrega)}
              apoio={informadas(dados.taxaEntrega, "entregas")}
              comparacao="Parte do valor das vendas"
            />
            <Indicador
              rotulo="Taxa de serviço"
              valor={apurado(dados.taxaServico)}
              apoio={informadas(dados.taxaServico, "vendas de salão")}
              comparacao="Parte do valor das vendas"
            />
            <Indicador
              rotulo="Vendas canceladas"
              valor={moeda(dados.canceladas.centavos)}
              apoio={`${numero(dados.canceladas.quantidade)} ${dados.canceladas.quantidade === 1 ? "venda" : "vendas"} · ${apoio}`}
              comparacao="Fora do valor das vendas"
            />
          </div>
          <Bloco
            titulo="Vendas por turno"
            apoio="Nome do turno cadastrado na Saipos. Venda depois da meia-noite fica no turno em que começou."
          >
            <TabelaDeGrupos
              legenda="Vendas por turno"
              coluna="Turno"
              extra="Descontos"
              grupos={dados.turnos}
              vazio="Nenhuma venda neste período."
            />
          </Bloco>
          <Status dados={dados} />
        </>
      )}
      {secao === "produtos" && (
        <>
          {dados.produtos.vendasSemVariacao > 0 && (
            <p
              role="status"
              className="bg-warn-sub text-warn rounded-lg p-4 text-sm"
            >
              {numero(dados.produtos.vendasSemVariacao)} vendas foram importadas
              antes de o tamanho ser guardado e estão separadas só pelo nome do
              produto. Importe ou reprocesse o período em Sincronização para
              corrigir.
            </p>
          )}
          <Bloco
            titulo="Produtos mais vendidos"
            apoio={`Itens importados em ${numero(dados.produtos.comItens)} de ${numero(dados.quantidade)} vendas. O valor inclui adicionais e não desconta descontos da venda.`}
          >
            <Tabela
              legenda="Produtos por quantidade"
              linhas={dados.produtos.produtos.slice(0, 100)}
              chaveDaLinha={(p) => p.id}
              colunas={[
                {
                  chave: "nome",
                  titulo: "Produto",
                  principal: true,
                  celula: (p) => p.nome,
                },
                {
                  chave: "quantidade",
                  titulo: "Quantidade",
                  numerica: true,
                  celula: (p) => numero(p.quantidade, 3),
                },
                {
                  chave: "centavos",
                  titulo: "Valor dos itens",
                  numerica: true,
                  celula: (p) => moeda(p.centavos),
                },
              ]}
              vazio={<Nada>Nenhum item importado neste período.</Nada>}
            />
          </Bloco>
          <Bloco
            titulo="Sabores e complementos"
            apoio="A Saipos envia sabores, bordas e adicionais na mesma lista, sem separar o tipo. Uma pizza de dois sabores conta uma vez em cada sabor."
          >
            <Tabela
              legenda="Sabores e complementos por quantidade"
              linhas={dados.produtos.escolhas.slice(0, 100)}
              chaveDaLinha={(e) => e.nome}
              colunas={[
                {
                  chave: "nome",
                  titulo: "Escolha",
                  principal: true,
                  celula: (e) => e.nome,
                },
                {
                  chave: "quantidade",
                  titulo: "Itens com a escolha",
                  numerica: true,
                  celula: (e) => numero(e.quantidade, 3),
                },
              ]}
              vazio={<Nada>Nenhuma escolha importada neste período.</Nada>}
            />
          </Bloco>
        </>
      )}
      {secao === "delivery" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Indicador
              rotulo="Entregas"
              valor={numero(dados.entregas.quantidade)}
              apoio={apoio}
              comparacao="Sem as canceladas"
            />
            <Indicador
              rotulo="Taxa de entrega"
              valor={apurado(dados.taxaEntrega)}
              apoio={informadas(dados.taxaEntrega, "entregas")}
              comparacao="Cobrada na venda; não é o repasse ao motoboy"
            />
            <Indicador
              rotulo="Entregues pelo parceiro"
              valor={numero(dados.entregas.parceiro)}
              apoio={apoio}
              comparacao="Entrega feita pelo iFood ou outro canal"
            />
          </div>
          <Bloco titulo="Entregas por bairro">
            <TabelaDeGrupos
              legenda="Entregas por bairro"
              coluna="Bairro"
              extra="Taxas de entrega"
              grupos={dados.entregas.bairros}
              vazio="Nenhuma entrega neste período."
            />
          </Bloco>
          <Bloco
            titulo="Entregas por motoboy"
            apoio="Só aparece o nome quando o entregador foi vinculado ao pedido na Saipos."
          >
            <TabelaDeGrupos
              legenda="Entregas por entregador"
              coluna="Entregador"
              extra="Taxas de entrega"
              grupos={dados.entregas.entregadores}
              vazio="Nenhuma entrega neste período."
            />
          </Bloco>
          <Status dados={dados} />
        </>
      )}
      {secao === "salao" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Indicador
              rotulo="Vendas de salão"
              valor={moeda(dados.salao.centavos)}
              apoio={`${numero(dados.salao.quantidade)} vendas · ${apoio}`}
              comparacao="Sem as canceladas"
            />
            <Indicador
              rotulo="Clientes nas mesas"
              valor={
                dados.salao.vendasComPessoas
                  ? numero(dados.salao.pessoas)
                  : null
              }
              apoio={`Informado em ${numero(dados.salao.vendasComPessoas)} vendas`}
              comparacao="Depende de a equipe registrar na mesa"
            />
            <Indicador
              rotulo="Taxa de serviço"
              valor={apurado(dados.taxaServico)}
              apoio={informadas(dados.taxaServico, "vendas de salão")}
              comparacao="Parte do valor das vendas"
            />
          </div>
          <Bloco
            titulo="Vendas por mesa ou comanda"
            apoio="A Saipos envia o código interno, que pode ser diferente do número da mesa."
          >
            <TabelaDeGrupos
              legenda="Vendas por mesa ou comanda"
              coluna="Mesa ou comanda"
              extra="Taxa de serviço"
              grupos={dados.salao.mesas}
              vazio="Nenhuma venda de salão neste período."
            />
          </Bloco>
          <p className="text-ink-3 text-sm">
            Tempo de permanência, ocupação e vacância não são calculados: a API
            não informa quando a mesa foi aberta e fechada nem quantas mesas a
            casa tem disponíveis.
          </p>
        </>
      )}
      {secao === "pagamentos" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Indicador
              rotulo="Vendas com pagamento registrado"
              valor={numero(dados.pagamentos.vendasComPagamento)}
              apoio={`De ${numero(dados.quantidade)} vendas não canceladas`}
              comparacao={apoio}
            />
            <Indicador
              rotulo="Com mais de um pagamento"
              valor={numero(dados.pagamentos.variasFormas)}
              apoio="A venda conta uma vez; cada pagamento entra na sua forma"
              comparacao={apoio}
            />
            <Indicador
              rotulo="Pagamento diferente da venda"
              valor={numero(dados.pagamentos.divergentes)}
              tom={dados.pagamentos.divergentes ? "atencao" : "normal"}
              apoio={`Diferença somada: ${moeda(dados.pagamentos.diferencaCentavos)}`}
              comparacao="Pagamentos menos valor da venda"
            />
          </div>
          <Bloco
            titulo="Formas de pagamento registradas"
            apoio="É o que foi lançado na Saipos. Não comprova que o dinheiro entrou: isso exige o extrato do banco, da maquininha ou do iFood."
          >
            <Tabela
              legenda="Valores por forma de pagamento"
              linhas={dados.pagamentos.formas}
              chaveDaLinha={(f) => f.nome}
              colunas={[
                {
                  chave: "nome",
                  titulo: "Forma",
                  principal: true,
                  celula: (f) => f.nome,
                },
                {
                  chave: "lancamentos",
                  titulo: "Pagamentos",
                  numerica: true,
                  celula: (f) => numero(f.lancamentos),
                },
                {
                  chave: "centavos",
                  titulo: "Valor registrado",
                  numerica: true,
                  celula: (f) => moeda(f.centavos),
                },
              ]}
              vazio={<Nada>Nenhum pagamento importado neste período.</Nada>}
            />
          </Bloco>
          <Bloco
            titulo="Transações de maquininha e TEF"
            apoio="Situação que a Saipos recebeu do SmartPOS ou TEF, incluindo vendas canceladas. Ainda não é o extrato da operadora."
          >
            <Tabela
              legenda="Transações por situação"
              linhas={dados.pagamentos.transacoes}
              chaveDaLinha={(t) => `${t.tipo}:${t.situacao}`}
              colunas={[
                {
                  chave: "situacao",
                  titulo: "Situação",
                  principal: true,
                  celula: (t) => t.situacao,
                },
                { chave: "tipo", titulo: "Origem", celula: (t) => t.tipo },
                {
                  chave: "quantidade",
                  titulo: "Transações",
                  numerica: true,
                  celula: (t) => numero(t.quantidade),
                },
                {
                  chave: "centavos",
                  titulo: "Valor",
                  numerica: true,
                  celula: (t) => moeda(t.centavos),
                },
              ]}
              vazio={<Nada>Nenhuma transação integrada neste período.</Nada>}
            />
          </Bloco>
        </>
      )}
    </div>
  );
}

export function RelatorioLancamentos({
  dados,
}: {
  dados: Awaited<ReturnType<typeof consultarLancamentos>>;
}) {
  const valor = (v: number) =>
    v.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {dados.incompleto && (
        <p
          role="status"
          className="bg-warn-sub text-warn rounded-lg p-4 text-sm"
        >
          A importação ainda não cobre todos os vencimentos deste período: podem
          faltar lançamentos. Peça o histórico em Sincronização para completar.
        </p>
      )}
      <p role="note" className="bg-warn-sub text-warn rounded-lg p-4 text-sm">
        A documentação da Saipos não diz se estes valores estão em reais ou
        centavos. Eles aparecem como chegaram; confira um lançamento conhecido
        antes de usar. Não entram no Financeiro do Tetteo.
      </p>
      <Bloco titulo="Por categoria" apoio="Pela data de vencimento.">
        <Tabela
          legenda="Lançamentos por categoria"
          linhas={dados.grupos}
          chaveDaLinha={(g) => `${g.categoria}:${g.pago}`}
          colunas={[
            {
              chave: "categoria",
              titulo: "Categoria",
              principal: true,
              celula: (g) => g.categoria,
            },
            {
              chave: "pago",
              titulo: "Situação",
              celula: (g) => (g.pago ? "Pago" : "Em aberto"),
            },
            {
              chave: "quantidade",
              titulo: "Lançamentos",
              numerica: true,
              celula: (g) => numero(g.quantidade),
            },
            {
              chave: "valor",
              titulo: "Valor como recebido",
              numerica: true,
              celula: (g) => valor(g.valor),
            },
          ]}
          vazio={<Nada>Nenhum lançamento importado neste período.</Nada>}
        />
      </Bloco>
      {dados.total > 0 && (
        <Bloco
          titulo="Lançamentos"
          apoio={
            dados.total > dados.linhas.length
              ? `Mostrando os ${dados.linhas.length} mais recentes de ${numero(dados.total)}. Reduza o período para ver os demais.`
              : `${numero(dados.total)} no período.`
          }
        >
          <Tabela
            legenda="Lançamentos financeiros da Saipos"
            linhas={dados.linhas}
            chaveDaLinha={(l) => l.id}
            colunas={[
              {
                chave: "descricao",
                titulo: "Descrição",
                principal: true,
                celula: (l) => l.descricao,
              },
              {
                chave: "vencimento",
                titulo: "Vencimento",
                celula: (l) => dia(l.vencimento),
              },
              {
                chave: "fornecedor",
                titulo: "Fornecedor",
                celula: (l) => l.fornecedor ?? "—",
              },
              {
                chave: "categoria",
                titulo: "Categoria",
                celula: (l) => l.categoria,
              },
              {
                chave: "pago",
                titulo: "Situação",
                celula: (l) =>
                  `${l.pago ? "Pago" : "Em aberto"}${l.conciliado ? " · conciliado" : ""}`,
              },
              {
                chave: "valor",
                titulo: "Valor como recebido",
                numerica: true,
                celula: (l) => valor(l.valor),
              },
            ]}
            vazio={null}
          />
        </Bloco>
      )}
    </div>
  );
}
