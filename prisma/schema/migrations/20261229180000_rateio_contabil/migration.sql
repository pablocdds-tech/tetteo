-- Aditiva: rateio contábil — divide um lançamento entre vários centros de custo
-- pela regra apontada. Lançamentos antigos continuam com centroCustoId único.

-- AlterTable
ALTER TABLE "lancamento" ADD COLUMN "regraRateioId" TEXT;

-- CreateTable
CREATE TABLE "regra_de_rateio" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "regra_de_rateio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "linha_de_rateio" (
    "id" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "regraId" TEXT NOT NULL,
    "centroCustoId" TEXT NOT NULL,
    "pontosBase" INTEGER NOT NULL,
    "ordem" INTEGER NOT NULL,

    CONSTRAINT "linha_de_rateio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "regra_de_rateio_unidadeId_nome_key" ON "regra_de_rateio"("unidadeId", "nome");

-- CreateIndex
CREATE UNIQUE INDEX "regra_de_rateio_unidadeId_id_key" ON "regra_de_rateio"("unidadeId", "id");

-- CreateIndex
CREATE INDEX "regra_de_rateio_unidadeId_ativa_idx" ON "regra_de_rateio"("unidadeId", "ativa");

-- CreateIndex
CREATE UNIQUE INDEX "linha_de_rateio_regraId_centroCustoId_key" ON "linha_de_rateio"("regraId", "centroCustoId");

-- CreateIndex
CREATE UNIQUE INDEX "linha_de_rateio_unidadeId_id_key" ON "linha_de_rateio"("unidadeId", "id");

-- CreateIndex
CREATE INDEX "linha_de_rateio_unidadeId_regraId_idx" ON "linha_de_rateio"("unidadeId", "regraId");

-- AddForeignKey
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_unidadeId_regraRateioId_fkey" FOREIGN KEY ("unidadeId", "regraRateioId") REFERENCES "regra_de_rateio"("unidadeId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "linha_de_rateio" ADD CONSTRAINT "linha_de_rateio_unidadeId_regraId_fkey" FOREIGN KEY ("unidadeId", "regraId") REFERENCES "regra_de_rateio"("unidadeId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "linha_de_rateio" ADD CONSTRAINT "linha_de_rateio_unidadeId_centroCustoId_fkey" FOREIGN KEY ("unidadeId", "centroCustoId") REFERENCES "centro_custo_financeiro"("unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
