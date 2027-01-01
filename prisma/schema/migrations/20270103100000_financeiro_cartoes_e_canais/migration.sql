-- Financeiro: cartões de crédito, faturas e taxa por canal de venda.
--
-- Só ACRÉSCIMOS: cinco tabelas novas, nenhuma coluna alterada ou removida.
-- Escrita à mão (o diff automático traz diferenças de outros módulos).
--
-- A compra no cartão não é um lançamento: mora em "compra_no_cartao" e compõe
-- o resultado pela data da compra. Cada fatura tem UM lançamento a pagar (que
-- não compõe o resultado); pagar a fatura é uma baixa comum nesse lançamento.
--
-- As cinco tabelas seguem o isolamento por linha das tabelas novas do
-- Financeiro (política "financeiro_escopo"): só enxerga a linha quem abriu a
-- transação com a organização e a unidade dela (`transacaoFinanceira`).

-- CreateTable
CREATE TABLE "cartao_de_credito" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "contaId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "diaFechamento" INTEGER NOT NULL,
    "diaVencimento" INTEGER NOT NULL,
    "limiteCentavos" INTEGER,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "versao" INTEGER NOT NULL DEFAULT 0,
    "chave" TEXT NOT NULL,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "cartao_de_credito_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fatura_de_cartao" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "cartaoId" TEXT NOT NULL,
    "referencia" VARCHAR(7) NOT NULL,
    "fechamento" DATE NOT NULL,
    "vencimento" DATE NOT NULL,
    "lancamentoId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "fatura_de_cartao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compra_no_cartao" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "cartaoId" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "totalCentavos" INTEGER NOT NULL,
    "vezes" INTEGER NOT NULL,
    "categoriaId" TEXT NOT NULL,
    "composeDre" BOOLEAN NOT NULL DEFAULT true,
    "observacao" TEXT,
    "chave" TEXT NOT NULL,
    "assinatura" TEXT NOT NULL,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canceladaEm" TIMESTAMP(3),
    "canceladaPorId" TEXT,
    CONSTRAINT "compra_no_cartao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcela_de_cartao" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "compraId" TEXT NOT NULL,
    "faturaId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "centavos" INTEGER NOT NULL,
    "canceladaEm" TIMESTAMP(3),
    CONSTRAINT "parcela_de_cartao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxa_de_canal" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "unidadeId" TEXT NOT NULL,
    "canal" VARCHAR(120) NOT NULL,
    "percentualBps" INTEGER NOT NULL,
    "fixoCentavos" INTEGER NOT NULL DEFAULT 0,
    "vigenteDesde" DATE NOT NULL,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "taxa_de_canal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cartao_de_credito_unidadeId_id_key" ON "cartao_de_credito"("unidadeId", "id");
-- CreateIndex
CREATE UNIQUE INDEX "cartao_de_credito_unidadeId_nome_key" ON "cartao_de_credito"("unidadeId", "nome");
-- CreateIndex
CREATE UNIQUE INDEX "cartao_de_credito_unidadeId_chave_key" ON "cartao_de_credito"("unidadeId", "chave");
-- CreateIndex
CREATE UNIQUE INDEX "fatura_de_cartao_lancamentoId_key" ON "fatura_de_cartao"("lancamentoId");
-- CreateIndex
CREATE INDEX "fatura_de_cartao_unidadeId_vencimento_idx" ON "fatura_de_cartao"("unidadeId", "vencimento");
-- CreateIndex
CREATE UNIQUE INDEX "fatura_de_cartao_unidadeId_id_key" ON "fatura_de_cartao"("unidadeId", "id");
-- CreateIndex
CREATE UNIQUE INDEX "fatura_de_cartao_unidadeId_lancamentoId_key" ON "fatura_de_cartao"("unidadeId", "lancamentoId");
-- CreateIndex
CREATE UNIQUE INDEX "fatura_de_cartao_cartaoId_referencia_key" ON "fatura_de_cartao"("cartaoId", "referencia");
-- CreateIndex
CREATE INDEX "compra_no_cartao_unidadeId_data_idx" ON "compra_no_cartao"("unidadeId", "data");
-- CreateIndex
CREATE INDEX "compra_no_cartao_cartaoId_idx" ON "compra_no_cartao"("cartaoId");
-- CreateIndex
CREATE UNIQUE INDEX "compra_no_cartao_unidadeId_id_key" ON "compra_no_cartao"("unidadeId", "id");
-- CreateIndex
CREATE UNIQUE INDEX "compra_no_cartao_unidadeId_chave_key" ON "compra_no_cartao"("unidadeId", "chave");
-- CreateIndex
CREATE INDEX "parcela_de_cartao_unidadeId_faturaId_idx" ON "parcela_de_cartao"("unidadeId", "faturaId");
-- CreateIndex
CREATE UNIQUE INDEX "parcela_de_cartao_compraId_numero_key" ON "parcela_de_cartao"("compraId", "numero");
-- CreateIndex
CREATE UNIQUE INDEX "taxa_de_canal_unidadeId_canal_vigenteDesde_key" ON "taxa_de_canal"("unidadeId", "canal", "vigenteDesde");

-- AddForeignKey
ALTER TABLE "cartao_de_credito" ADD CONSTRAINT "cartao_de_credito_unidadeId_empresaId_fkey" FOREIGN KEY ("unidadeId", "empresaId") REFERENCES "empresa_financeira"("unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "cartao_de_credito" ADD CONSTRAINT "cartao_de_credito_unidadeId_empresaId_contaId_fkey" FOREIGN KEY ("unidadeId", "empresaId", "contaId") REFERENCES "conta_financeira"("unidadeId", "empresaId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "fatura_de_cartao" ADD CONSTRAINT "fatura_de_cartao_unidadeId_cartaoId_fkey" FOREIGN KEY ("unidadeId", "cartaoId") REFERENCES "cartao_de_credito"("unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "fatura_de_cartao" ADD CONSTRAINT "fatura_de_cartao_unidadeId_lancamentoId_fkey" FOREIGN KEY ("unidadeId", "lancamentoId") REFERENCES "lancamento"("unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "compra_no_cartao" ADD CONSTRAINT "compra_no_cartao_unidadeId_cartaoId_fkey" FOREIGN KEY ("unidadeId", "cartaoId") REFERENCES "cartao_de_credito"("unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "compra_no_cartao" ADD CONSTRAINT "compra_no_cartao_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "categoria_financeira"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "parcela_de_cartao" ADD CONSTRAINT "parcela_de_cartao_unidadeId_compraId_fkey" FOREIGN KEY ("unidadeId", "compraId") REFERENCES "compra_no_cartao"("unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "parcela_de_cartao" ADD CONSTRAINT "parcela_de_cartao_unidadeId_faturaId_fkey" FOREIGN KEY ("unidadeId", "faturaId") REFERENCES "fatura_de_cartao"("unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Valores que o banco recusa mesmo se a aplicação errar.
ALTER TABLE "cartao_de_credito" ADD CONSTRAINT "cartao_de_credito_dias_check" CHECK ("diaFechamento" BETWEEN 1 AND 31 AND "diaVencimento" BETWEEN 1 AND 31);
ALTER TABLE "cartao_de_credito" ADD CONSTRAINT "cartao_de_credito_limite_check" CHECK ("limiteCentavos" IS NULL OR "limiteCentavos" > 0);
ALTER TABLE "compra_no_cartao" ADD CONSTRAINT "compra_no_cartao_valores_check" CHECK ("totalCentavos" > 0 AND "vezes" BETWEEN 1 AND 60);
ALTER TABLE "parcela_de_cartao" ADD CONSTRAINT "parcela_de_cartao_valores_check" CHECK ("centavos" > 0 AND "numero" >= 1);
ALTER TABLE "taxa_de_canal" ADD CONSTRAINT "taxa_de_canal_valores_check" CHECK ("percentualBps" BETWEEN 0 AND 10000 AND "fixoCentavos" >= 0);

-- Isolamento por linha, igual ao das demais tabelas novas do Financeiro.
ALTER TABLE "cartao_de_credito" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cartao_de_credito" FORCE ROW LEVEL SECURITY;
CREATE POLICY financeiro_escopo ON "cartao_de_credito" USING ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true)) WITH CHECK ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true));

ALTER TABLE "fatura_de_cartao" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fatura_de_cartao" FORCE ROW LEVEL SECURITY;
CREATE POLICY financeiro_escopo ON "fatura_de_cartao" USING ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true)) WITH CHECK ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true));

ALTER TABLE "compra_no_cartao" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "compra_no_cartao" FORCE ROW LEVEL SECURITY;
CREATE POLICY financeiro_escopo ON "compra_no_cartao" USING ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true)) WITH CHECK ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true));

ALTER TABLE "parcela_de_cartao" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "parcela_de_cartao" FORCE ROW LEVEL SECURITY;
CREATE POLICY financeiro_escopo ON "parcela_de_cartao" USING ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true)) WITH CHECK ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true));

ALTER TABLE "taxa_de_canal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "taxa_de_canal" FORCE ROW LEVEL SECURITY;
CREATE POLICY financeiro_escopo ON "taxa_de_canal" USING ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true)) WITH CHECK ("organizacaoId" = current_setting('tetteo.financeiro_organizacao', true) AND "unidadeId" = current_setting('tetteo.financeiro_unidade', true));

