-- ESTOQUE: contagem por embalagem com conferência, produção e fechamento de CMV.
--
-- SÓ ACRESCENTA. Nenhuma coluna é removida, renomeada ou tem o tipo trocado;
-- nenhuma linha existente é alterada. Toda coluna nova é opcional ou nasce
-- com um padrão que reproduz o comportamento de antes:
--
--   · contagem e rotina antigas ficam `cega = true`, sem tolerância e sem
--     responsável — exatamente como eram tratadas;
--   · embalagem antiga segue valendo na compra e passa a valer na contagem;
--   · contagem FECHADA continua significando "aplicada ao saldo".
--
-- Para desfazer, ver docs/refatoracao-estoque-financeiro/REVERSAO.md ("Plano de
-- reversão"): as tabelas novas podem ser removidas sem tocar nas antigas, e
-- as colunas novas podem ficar — o código anterior simplesmente as ignora.

-- CreateEnum
CREATE TYPE "MarcacaoDeItem" AS ENUM ('NAO_LOCALIZADO', 'A_CONFIRMAR');

-- CreateEnum
CREATE TYPE "StatusProducao" AS ENUM ('REGISTRADA', 'ESTORNADA');

-- CreateEnum
CREATE TYPE "StatusFechamentoCmv" AS ENUM ('FECHADO', 'REABERTO');

-- AlterEnum
-- Valor novo em enum não pode ser USADO na mesma transação em que nasce. Esta
-- migração só o declara; quem usa é o código, depois.
ALTER TYPE "StatusContagem" ADD VALUE IF NOT EXISTS 'ENVIADA';
ALTER TYPE "StatusContagem" ADD VALUE IF NOT EXISTS 'RECONTAGEM';

-- AlterEnum
ALTER TYPE "TipoDeMovimento" ADD VALUE IF NOT EXISTS 'PRODUCAO_CONSUMO';
ALTER TYPE "TipoDeMovimento" ADD VALUE IF NOT EXISTS 'PRODUCAO_ENTRADA';

-- AlterTable
ALTER TABLE "contagem" ADD COLUMN     "cega" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "conferenteId" TEXT,
ADD COLUMN     "corteEm" TIMESTAMP(3),
ADD COLUMN     "enviadaEm" TIMESTAMP(3),
ADD COLUMN     "enviadaPorId" TEXT,
ADD COLUMN     "prazoEm" TIMESTAMP(3),
ADD COLUMN     "recontagemPedidaEm" TIMESTAMP(3),
ADD COLUMN     "recontagemPedidaPorId" TEXT,
ADD COLUMN     "responsavelId" TEXT,
ADD COLUMN     "toleranciaBps" INTEGER,
ADD COLUMN     "toleranciaCentavos" INTEGER;

-- AlterTable
ALTER TABLE "contagem_item" ADD COLUMN     "avariado" DECIMAL(14,3),
ADD COLUMN     "chaveDaEscrita" TEXT,
ADD COLUMN     "corrigidoEm" TIMESTAMP(3),
ADD COLUMN     "corrigidoPorId" TEXT,
ADD COLUMN     "justificativa" TEXT,
ADD COLUMN     "marcacao" "MarcacaoDeItem",
ADD COLUMN     "motivoRecontagem" TEXT,
ADD COLUMN     "quantidadeOriginal" DECIMAL(14,3),
ADD COLUMN     "recontar" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "saldoEsperado" DECIMAL(14,3);

-- AlterTable
ALTER TABLE "embalagem_compra" ADD COLUMN     "ordem" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "usoNaCompra" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "usoNaContagem" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "movimento_estoque" ADD COLUMN     "producaoId" TEXT;

-- AlterTable
ALTER TABLE "posicao_estoque" ADD COLUMN     "ordemNaContagem" INTEGER;

-- AlterTable
ALTER TABLE "rotina_de_contagem" ADD COLUMN     "cega" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "conferenteId" TEXT,
ADD COLUMN     "horarioLimite" TEXT,
ADD COLUMN     "insumoIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "obrigatoria" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "responsavelId" TEXT,
ADD COLUMN     "toleranciaBps" INTEGER,
ADD COLUMN     "toleranciaCentavos" INTEGER;

-- CreateTable
CREATE TABLE "contagem_lancamento" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "embalagemId" TEXT,
    "rotulo" TEXT NOT NULL,
    "fator" DECIMAL(14,4) NOT NULL,
    "quantidade" DECIMAL(14,3) NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "contagem_lancamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producao" (
    "id" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "insumoProduzidoId" TEXT NOT NULL,
    "fichaId" TEXT,
    "descricao" TEXT,
    "quantidadeProduzida" DECIMAL(14,3) NOT NULL,
    "quantidadeBase" DECIMAL(14,3),
    "rendimentoEsperadoBps" INTEGER,
    "custoDosInsumos" DECIMAL(14,2) NOT NULL,
    "custoDaPerdaExtraordinaria" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "custoTotal" DECIMAL(14,2) NOT NULL,
    "custoUnitario" DECIMAL(14,4) NOT NULL,
    "status" "StatusProducao" NOT NULL DEFAULT 'REGISTRADA',
    "chave" TEXT NOT NULL,
    "ocorridaEm" TIMESTAMP(3) NOT NULL,
    "registradaPorId" TEXT,
    "estornadaEm" TIMESTAMP(3),
    "estornadaPorId" TEXT,
    "motivoEstorno" TEXT,
    "observacao" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "producao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuracao_de_cmv" (
    "id" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "metaBps" INTEGER NOT NULL DEFAULT 3800,
    "diaInicialDaSemana" INTEGER NOT NULL DEFAULT 1,
    "horaDeCorte" TEXT NOT NULL DEFAULT '04:00',
    "fuso" TEXT NOT NULL DEFAULT 'America/Fortaleza',
    "categoriasForaDoCmv" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "categoriasDeEmbalagem" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "embalagensNoCmv" BOOLEAN NOT NULL DEFAULT true,
    "consumoInternoNoCmv" BOOLEAN NOT NULL DEFAULT true,
    "doacoesNoCmv" BOOLEAN NOT NULL DEFAULT true,
    "baseDeReceita" TEXT NOT NULL DEFAULT 'PRODUTOS',
    "origemDaReceita" TEXT NOT NULL DEFAULT 'AMBOS',
    "janelaDoInventarioHoras" INTEGER NOT NULL DEFAULT 12,
    "atualizadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracao_de_cmv_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fechamento_de_cmv" (
    "id" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3) NOT NULL,
    "status" "StatusFechamentoCmv" NOT NULL DEFAULT 'FECHADO',
    "versao" INTEGER NOT NULL DEFAULT 1,
    "apuracao" JSONB NOT NULL,
    "fechadoPorId" TEXT NOT NULL,
    "fechadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reabertoPorId" TEXT,
    "reabertoEm" TIMESTAMP(3),
    "motivoReabertura" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fechamento_de_cmv_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revisao_de_fechamento_cmv" (
    "id" TEXT NOT NULL,
    "fechamentoId" TEXT NOT NULL,
    "versao" INTEGER NOT NULL,
    "acao" TEXT NOT NULL,
    "motivo" TEXT,
    "usuarioId" TEXT NOT NULL,
    "apuracao" JSONB NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revisao_de_fechamento_cmv_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contagem_lancamento_itemId_idx" ON "contagem_lancamento"("itemId");

-- CreateIndex
CREATE INDEX "producao_unidadeId_ocorridaEm_idx" ON "producao"("unidadeId", "ocorridaEm");

-- CreateIndex
CREATE INDEX "producao_insumoProduzidoId_idx" ON "producao"("insumoProduzidoId");

-- CreateIndex
CREATE UNIQUE INDEX "producao_unidadeId_chave_key" ON "producao"("unidadeId", "chave");

-- CreateIndex
CREATE UNIQUE INDEX "configuracao_de_cmv_unidadeId_key" ON "configuracao_de_cmv"("unidadeId");

-- CreateIndex
CREATE INDEX "fechamento_de_cmv_unidadeId_fim_idx" ON "fechamento_de_cmv"("unidadeId", "fim");

-- CreateIndex
CREATE UNIQUE INDEX "fechamento_de_cmv_unidadeId_tipo_inicio_key" ON "fechamento_de_cmv"("unidadeId", "tipo", "inicio");

-- CreateIndex
CREATE INDEX "revisao_de_fechamento_cmv_fechamentoId_versao_idx" ON "revisao_de_fechamento_cmv"("fechamentoId", "versao");

-- CreateIndex
CREATE INDEX "movimento_estoque_producaoId_idx" ON "movimento_estoque"("producaoId");

-- AddForeignKey
ALTER TABLE "contagem_lancamento" ADD CONSTRAINT "contagem_lancamento_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "contagem_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contagem_lancamento" ADD CONSTRAINT "contagem_lancamento_embalagemId_fkey" FOREIGN KEY ("embalagemId") REFERENCES "embalagem_compra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimento_estoque" ADD CONSTRAINT "movimento_estoque_producaoId_fkey" FOREIGN KEY ("producaoId") REFERENCES "producao"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producao" ADD CONSTRAINT "producao_localId_fkey" FOREIGN KEY ("localId") REFERENCES "local_estoque"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revisao_de_fechamento_cmv" ADD CONSTRAINT "revisao_de_fechamento_cmv_fechamentoId_fkey" FOREIGN KEY ("fechamentoId") REFERENCES "fechamento_de_cmv"("id") ON DELETE CASCADE ON UPDATE CASCADE;
