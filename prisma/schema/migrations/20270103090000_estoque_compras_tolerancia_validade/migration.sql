-- ESTOQUE: sugestão de compra, tolerância por insumo e categoria, motivos de
-- perda cadastráveis e lotes com validade.
--
-- SÓ ACRESCENTA. Quatro tabelas novas e uma coluna opcional; nenhuma coluna é
-- removida, renomeada ou tem o tipo trocado, nenhuma linha existente muda.
-- Sem linhas nas tabelas novas o sistema se comporta como antes:
--
--   · sem parâmetro de compra, valem os padrões do cálculo;
--   · sem tolerância de insumo ou categoria, vale a da contagem/rotina;
--   · sem motivo cadastrado, valem os motivos padrão do código;
--   · sem lote, a tela de validades fica vazia.
--
-- Nenhuma das tabelas tem chave estrangeira para "insumo": o cadastro do
-- insumo é do Cardápio, e o Estoque confere o insumo contra a organização no
-- serviço (como já faz em "producao"."insumoProduzidoId").
--
-- Para desfazer: as quatro tabelas podem ser removidas sem tocar nas antigas,
-- e a coluna "nota_entrada_item"."venceEm" pode ficar — o código anterior a
-- ignora.

-- AlterTable
ALTER TABLE "nota_entrada_item" ADD COLUMN     "venceEm" DATE;

-- CreateTable
CREATE TABLE "parametro_de_compra" (
    "id" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "insumoId" TEXT NOT NULL,
    "prazoEntregaDias" INTEGER,
    "coberturaDias" INTEGER,
    "atualizadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parametro_de_compra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tolerancia_de_contagem" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "insumoId" TEXT,
    "categoria" TEXT,
    "toleranciaMilesimos" INTEGER,
    "toleranciaBps" INTEGER,
    "toleranciaCentavos" INTEGER,
    "atualizadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tolerancia_de_contagem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motivo_de_perda" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "exigeObservacao" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "motivo_de_perda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lote_de_validade" (
    "id" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "insumoId" TEXT NOT NULL,
    "localId" TEXT,
    "quantidade" DECIMAL(14,3) NOT NULL,
    "venceEm" DATE NOT NULL,
    "notaId" TEXT,
    "notaItemId" TEXT,
    "observacao" TEXT,
    "registradoPorId" TEXT,
    "baixadoEm" TIMESTAMP(3),
    "baixadoPorId" TEXT,
    "motivoBaixa" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lote_de_validade_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "parametro_de_compra_unidadeId_insumoId_key" ON "parametro_de_compra"("unidadeId", "insumoId");

-- CreateIndex
CREATE UNIQUE INDEX "tolerancia_de_contagem_organizacaoId_insumoId_key" ON "tolerancia_de_contagem"("organizacaoId", "insumoId");

-- CreateIndex
CREATE UNIQUE INDEX "tolerancia_de_contagem_organizacaoId_categoria_key" ON "tolerancia_de_contagem"("organizacaoId", "categoria");

-- CreateIndex
CREATE UNIQUE INDEX "motivo_de_perda_organizacaoId_nome_key" ON "motivo_de_perda"("organizacaoId", "nome");

-- CreateIndex
CREATE INDEX "motivo_de_perda_organizacaoId_ativo_idx" ON "motivo_de_perda"("organizacaoId", "ativo");

-- CreateIndex
CREATE INDEX "lote_de_validade_unidadeId_baixadoEm_venceEm_idx" ON "lote_de_validade"("unidadeId", "baixadoEm", "venceEm");

-- CreateIndex
CREATE INDEX "lote_de_validade_insumoId_idx" ON "lote_de_validade"("insumoId");

-- CreateIndex
CREATE INDEX "lote_de_validade_notaId_idx" ON "lote_de_validade"("notaId");

-- AddForeignKey
ALTER TABLE "lote_de_validade" ADD CONSTRAINT "lote_de_validade_localId_fkey" FOREIGN KEY ("localId") REFERENCES "local_estoque"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_de_validade" ADD CONSTRAINT "lote_de_validade_notaId_fkey" FOREIGN KEY ("notaId") REFERENCES "nota_entrada"("id") ON DELETE SET NULL ON UPDATE CASCADE;
