-- Integração Cardápio Web: modos de operação por unidade, vínculo de pedidos
-- criados no Tetteo, fila de saída, de-para, importação histórica,
-- divergências, histórico de execuções e controle de cota.
-- Somente acréscimos: nenhuma tabela ou coluna existente é alterada ou removida.

-- AlterTable
ALTER TABLE "cardapioweb_recebimento" ADD COLUMN     "autenticacao" TEXT NOT NULL DEFAULT 'API_KEY',
ADD COLUMN     "cadastros" JSONB,
ADD COLUMN     "cadastrosEm" TIMESTAMP(3),
ADD COLUMN     "conexaoId" TEXT,
ADD COLUMN     "falhasSeguidas" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "cardapioweb_pedido" ADD COLUMN     "gerencial" JSONB,
ADD COLUMN     "registro" TEXT NOT NULL DEFAULT 'AO_VIVO';

-- CreateTable
CREATE TABLE "cardapioweb_configuracao" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "ambiente" TEXT NOT NULL,
    "modo" TEXT NOT NULL DEFAULT 'OBSERVACAO',
    "capacidades" JSONB NOT NULL,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "atualizadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cardapioweb_configuracao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cardapioweb_vinculo" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "recebimentoId" TEXT NOT NULL,
    "referencia" TEXT NOT NULL,
    "pdvPedidoId" TEXT NOT NULL,
    "vendaId" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "modalidade" TEXT NOT NULL,
    "totalCentavos" INTEGER NOT NULL,
    "orderId" INTEGER,
    "estado" TEXT NOT NULL DEFAULT 'PENDENTE',
    "statusRemoto" TEXT,
    "marcoEnviado" TEXT,
    "entregadorEnviado" INTEGER,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cardapioweb_vinculo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cardapioweb_saida" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "recebimentoId" TEXT NOT NULL,
    "vinculoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'CRIAR_PEDIDO',
    "chave" TEXT NOT NULL,
    "cargaCifrada" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'PENDENTE',
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "proximaTentativaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimoErro" TEXT,
    "detalheErro" JSONB,
    "solicitadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "concluidaEm" TIMESTAMP(3),

    CONSTRAINT "cardapioweb_saida_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cardapioweb_mapeamento" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "ambiente" TEXT NOT NULL,
    "merchantId" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "chaveInterna" TEXT NOT NULL,
    "idExterno" INTEGER NOT NULL,
    "nomeExterno" TEXT NOT NULL,
    "criadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cardapioweb_mapeamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cardapioweb_importacao" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "recebimentoId" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3) NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'EXECUTANDO',
    "proximaPagina" INTEGER NOT NULL DEFAULT 1,
    "totalPaginas" INTEGER,
    "totalPedidos" INTEGER,
    "lidos" INTEGER NOT NULL DEFAULT 0,
    "novos" INTEGER NOT NULL DEFAULT 0,
    "existentes" INTEGER NOT NULL DEFAULT 0,
    "ultimoErro" TEXT,
    "solicitadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "concluidaEm" TIMESTAMP(3),

    CONSTRAINT "cardapioweb_importacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cardapioweb_divergencia" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "recebimentoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "orderId" INTEGER,
    "vinculoId" TEXT,
    "detalhe" JSONB NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'ABERTA',
    "resolucao" TEXT,
    "resolvidaPorId" TEXT,
    "resolvidaEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cardapioweb_divergencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cardapioweb_execucao" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "recebimentoId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "iniciadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "terminadaEm" TIMESTAMP(3),
    "lidos" INTEGER NOT NULL DEFAULT 0,
    "novos" INTEGER NOT NULL DEFAULT 0,
    "erro" TEXT,

    CONSTRAINT "cardapioweb_execucao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cardapioweb_cota" (
    "chave" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "usados" INTEGER NOT NULL,

    CONSTRAINT "cardapioweb_cota_pkey" PRIMARY KEY ("chave")
);

-- CreateIndex
CREATE UNIQUE INDEX "cardapioweb_configuracao_organizacaoId_unidadeId_ambiente_key" ON "cardapioweb_configuracao"("organizacaoId", "unidadeId", "ambiente");

-- CreateIndex
CREATE INDEX "cardapioweb_vinculo_recebimentoId_estado_idx" ON "cardapioweb_vinculo"("recebimentoId", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "cardapioweb_vinculo_recebimentoId_referencia_key" ON "cardapioweb_vinculo"("recebimentoId", "referencia");

-- CreateIndex
CREATE UNIQUE INDEX "cardapioweb_vinculo_recebimentoId_orderId_key" ON "cardapioweb_vinculo"("recebimentoId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "cardapioweb_vinculo_recebimentoId_pdvPedidoId_key" ON "cardapioweb_vinculo"("recebimentoId", "pdvPedidoId");

-- CreateIndex
CREATE UNIQUE INDEX "cardapioweb_vinculo_organizacaoId_unidadeId_id_key" ON "cardapioweb_vinculo"("organizacaoId", "unidadeId", "id");

-- CreateIndex
CREATE INDEX "cardapioweb_saida_recebimentoId_estado_proximaTentativaEm_idx" ON "cardapioweb_saida"("recebimentoId", "estado", "proximaTentativaEm");

-- CreateIndex
CREATE UNIQUE INDEX "cardapioweb_saida_recebimentoId_chave_key" ON "cardapioweb_saida"("recebimentoId", "chave");

-- CreateIndex
CREATE UNIQUE INDEX "cardapioweb_mapeamento_organizacaoId_unidadeId_ambiente_mer_key" ON "cardapioweb_mapeamento"("organizacaoId", "unidadeId", "ambiente", "merchantId", "tipo", "chaveInterna");

-- CreateIndex
CREATE INDEX "cardapioweb_importacao_recebimentoId_estado_idx" ON "cardapioweb_importacao"("recebimentoId", "estado");

-- CreateIndex
CREATE INDEX "cardapioweb_divergencia_organizacaoId_unidadeId_estado_cria_idx" ON "cardapioweb_divergencia"("organizacaoId", "unidadeId", "estado", "criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "cardapioweb_divergencia_recebimentoId_chave_key" ON "cardapioweb_divergencia"("recebimentoId", "chave");

-- CreateIndex
CREATE INDEX "cardapioweb_execucao_recebimentoId_iniciadaEm_idx" ON "cardapioweb_execucao"("recebimentoId", "iniciadaEm");

-- AddForeignKey
ALTER TABLE "cardapioweb_recebimento" ADD CONSTRAINT "cardapioweb_recebimento_conexaoId_fkey" FOREIGN KEY ("conexaoId") REFERENCES "cardapioweb_conexao"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cardapioweb_configuracao" ADD CONSTRAINT "cardapioweb_configuracao_organizacaoId_unidadeId_fkey" FOREIGN KEY ("organizacaoId", "unidadeId") REFERENCES "unidade"("organizacaoId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cardapioweb_vinculo" ADD CONSTRAINT "cardapioweb_vinculo_organizacaoId_unidadeId_recebimentoId_fkey" FOREIGN KEY ("organizacaoId", "unidadeId", "recebimentoId") REFERENCES "cardapioweb_recebimento"("organizacaoId", "unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cardapioweb_saida" ADD CONSTRAINT "cardapioweb_saida_organizacaoId_unidadeId_recebimentoId_fkey" FOREIGN KEY ("organizacaoId", "unidadeId", "recebimentoId") REFERENCES "cardapioweb_recebimento"("organizacaoId", "unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cardapioweb_saida" ADD CONSTRAINT "cardapioweb_saida_organizacaoId_unidadeId_vinculoId_fkey" FOREIGN KEY ("organizacaoId", "unidadeId", "vinculoId") REFERENCES "cardapioweb_vinculo"("organizacaoId", "unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cardapioweb_mapeamento" ADD CONSTRAINT "cardapioweb_mapeamento_organizacaoId_unidadeId_fkey" FOREIGN KEY ("organizacaoId", "unidadeId") REFERENCES "unidade"("organizacaoId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cardapioweb_importacao" ADD CONSTRAINT "cardapioweb_importacao_organizacaoId_unidadeId_recebimento_fkey" FOREIGN KEY ("organizacaoId", "unidadeId", "recebimentoId") REFERENCES "cardapioweb_recebimento"("organizacaoId", "unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cardapioweb_divergencia" ADD CONSTRAINT "cardapioweb_divergencia_organizacaoId_unidadeId_recebiment_fkey" FOREIGN KEY ("organizacaoId", "unidadeId", "recebimentoId") REFERENCES "cardapioweb_recebimento"("organizacaoId", "unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cardapioweb_execucao" ADD CONSTRAINT "cardapioweb_execucao_organizacaoId_unidadeId_recebimentoId_fkey" FOREIGN KEY ("organizacaoId", "unidadeId", "recebimentoId") REFERENCES "cardapioweb_recebimento"("organizacaoId", "unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Preserva o comportamento de quem já está conectado: as unidades com
-- recebimento cadastrado continuam mostrando os pedidos na gestão de pedidos
-- (modo Gestão). Conexões novas nascem em Observação.
INSERT INTO "cardapioweb_configuracao"
  ("id", "organizacaoId", "unidadeId", "ambiente", "modo", "capacidades", "versao", "criadoEm", "atualizadoEm")
SELECT 'cwcfg_' || md5(r."organizacaoId" || ':' || r."unidadeId" || ':' || r."ambiente"),
       r."organizacaoId", r."unidadeId", r."ambiente", 'GESTAO',
       '{"receberPedidos": true, "publicarNoPdv": true}'::jsonb, 1, now(), now()
FROM (SELECT DISTINCT "organizacaoId", "unidadeId", "ambiente" FROM "cardapioweb_recebimento") r
ON CONFLICT ("organizacaoId", "unidadeId", "ambiente") DO NOTHING;
