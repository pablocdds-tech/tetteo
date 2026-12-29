-- Aditiva: complementos, pagamentos, lançamentos e períodos importados da Saipos.
-- AlterTable
ALTER TABLE "saipos_vinculo" ADD COLUMN     "relatoriosAte" TIMESTAMP(3),
ADD COLUMN     "relatoriosCursor" VARCHAR(19),
ADD COLUMN     "relatoriosDono" TEXT,
ADD COLUMN     "relatoriosPausaAte" TIMESTAMP(3),
ADD COLUMN     "relatoriosSucessoEm" TIMESTAMP(3),
ADD COLUMN     "relatoriosTentativaEm" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "saipos_venda_complemento" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "vendaId" TEXT NOT NULL,
    "versaoSaiposEm" TIMESTAMP(3) NOT NULL,
    "numeroPedido" VARCHAR(40),
    "turnoNome" VARCHAR(120),
    "agendadaPara" VARCHAR(40),
    "itensCentavos" INTEGER,
    "descontoCentavos" INTEGER,
    "acrescimoCentavos" INTEGER,
    "entregaCentavos" INTEGER,
    "servicoCentavos" INTEGER,
    "entregaPor" VARCHAR(20),
    "bairro" VARCHAR(120),
    "cidade" VARCHAR(120),
    "entregadorId" VARCHAR(40),
    "entregadorNome" VARCHAR(120),
    "mesaId" VARCHAR(40),
    "comandaId" VARCHAR(40),
    "mesaStatus" INTEGER,
    "clientesMesa" INTEGER,
    "ficha" VARCHAR(40),
    "qtdPagamentos" INTEGER,
    "diferencaPagamentos" INTEGER,
    "blocosRecusados" TEXT[],
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saipos_venda_complemento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saipos_pagamento" (
    "id" TEXT NOT NULL,
    "complementoId" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "forma" VARCHAR(120),
    "valorCentavos" INTEGER NOT NULL,
    "trocoParaCentavos" INTEGER,

    CONSTRAINT "saipos_pagamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saipos_transacao" (
    "id" TEXT NOT NULL,
    "complementoId" TEXT NOT NULL,
    "tipo" VARCHAR(10) NOT NULL,
    "ordem" INTEGER NOT NULL,
    "valorCentavos" INTEGER NOT NULL,
    "aprovada" BOOLEAN,
    "cancelada" BOOLEAN,
    "bandeira" VARCHAR(80),
    "metodo" VARCHAR(80),

    CONSTRAINT "saipos_transacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saipos_lancamento" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "lancamentoExternoId" VARCHAR(40) NOT NULL,
    "valorInformado" DECIMAL(16,2) NOT NULL,
    "vencimento" VARCHAR(10) NOT NULL,
    "pagamento" VARCHAR(10),
    "emissao" VARCHAR(10),
    "pago" BOOLEAN NOT NULL,
    "conciliado" BOOLEAN,
    "descricao" VARCHAR(300),
    "categoria" VARCHAR(200),
    "conta" VARCHAR(200),
    "forma" VARCHAR(200),
    "fornecedor" VARCHAR(200),
    "versaoSaiposEm" TIMESTAMP(3) NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saipos_lancamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saipos_periodo" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "tipo" VARCHAR(12) NOT NULL,
    "origem" VARCHAR(12) NOT NULL,
    "de" VARCHAR(10) NOT NULL,
    "ate" VARCHAR(10) NOT NULL,
    "estado" VARCHAR(12) NOT NULL DEFAULT 'PENDENTE',
    "quantidade" INTEGER,
    "execucoes" INTEGER NOT NULL DEFAULT 0,
    "mensagem" TEXT,
    "iniciadoEm" TIMESTAMP(3),
    "concluidoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saipos_periodo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saipos_venda_complemento_organizacaoId_unidadeId_idx" ON "saipos_venda_complemento"("organizacaoId", "unidadeId");

-- CreateIndex
CREATE UNIQUE INDEX "saipos_venda_complemento_unidadeId_vendaId_key" ON "saipos_venda_complemento"("unidadeId", "vendaId");

-- CreateIndex
CREATE UNIQUE INDEX "saipos_pagamento_complementoId_ordem_key" ON "saipos_pagamento"("complementoId", "ordem");

-- CreateIndex
CREATE UNIQUE INDEX "saipos_transacao_complementoId_tipo_ordem_key" ON "saipos_transacao"("complementoId", "tipo", "ordem");

-- CreateIndex
CREATE INDEX "saipos_lancamento_organizacaoId_unidadeId_vencimento_idx" ON "saipos_lancamento"("organizacaoId", "unidadeId", "vencimento");

-- CreateIndex
CREATE UNIQUE INDEX "saipos_lancamento_organizacaoId_unidadeId_lancamentoExterno_key" ON "saipos_lancamento"("organizacaoId", "unidadeId", "lancamentoExternoId");

-- CreateIndex
CREATE INDEX "saipos_periodo_organizacaoId_unidadeId_estado_ate_idx" ON "saipos_periodo"("organizacaoId", "unidadeId", "estado", "ate");

-- CreateIndex
CREATE UNIQUE INDEX "saipos_periodo_organizacaoId_unidadeId_tipo_origem_de_ate_key" ON "saipos_periodo"("organizacaoId", "unidadeId", "tipo", "origem", "de", "ate");

-- AddForeignKey
ALTER TABLE "saipos_venda_complemento" ADD CONSTRAINT "saipos_venda_complemento_organizacaoId_unidadeId_fkey" FOREIGN KEY ("organizacaoId", "unidadeId") REFERENCES "saipos_vinculo"("organizacaoId", "unidadeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saipos_venda_complemento" ADD CONSTRAINT "saipos_venda_complemento_unidadeId_vendaId_fkey" FOREIGN KEY ("unidadeId", "vendaId") REFERENCES "saipos_venda"("unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saipos_pagamento" ADD CONSTRAINT "saipos_pagamento_complementoId_fkey" FOREIGN KEY ("complementoId") REFERENCES "saipos_venda_complemento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saipos_transacao" ADD CONSTRAINT "saipos_transacao_complementoId_fkey" FOREIGN KEY ("complementoId") REFERENCES "saipos_venda_complemento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saipos_lancamento" ADD CONSTRAINT "saipos_lancamento_organizacaoId_unidadeId_fkey" FOREIGN KEY ("organizacaoId", "unidadeId") REFERENCES "saipos_vinculo"("organizacaoId", "unidadeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saipos_periodo" ADD CONSTRAINT "saipos_periodo_organizacaoId_unidadeId_fkey" FOREIGN KEY ("organizacaoId", "unidadeId") REFERENCES "saipos_vinculo"("organizacaoId", "unidadeId") ON DELETE RESTRICT ON UPDATE CASCADE;
