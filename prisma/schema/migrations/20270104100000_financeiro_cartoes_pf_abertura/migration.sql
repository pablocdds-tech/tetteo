-- Cartões: titular PF/PJ, finalidade de cada compra, faturas já em andamento,
-- encargos e estornos. Só acrescenta colunas; as linhas antigas ficam como
-- "compra da operação", que é o que eram.

ALTER TABLE "cartao_de_credito"
    ADD COLUMN "titularTipo" VARCHAR(2) NOT NULL DEFAULT 'PJ',
    ADD COLUMN "titularNome" TEXT,
    ADD COLUMN "emissor" TEXT,
    ADD COLUMN "final" VARCHAR(4);

ALTER TABLE "compra_no_cartao"
    ADD COLUMN "tipo" VARCHAR(20) NOT NULL DEFAULT 'COMPRA',
    ADD COLUMN "finalidade" VARCHAR(20) NOT NULL DEFAULT 'OPERACAO',
    ADD COLUMN "compraDeOrigemId" TEXT;

CREATE INDEX "compra_no_cartao_unidadeId_compraDeOrigemId_idx" ON "compra_no_cartao"("unidadeId", "compraDeOrigemId");

ALTER TABLE "compra_no_cartao" ADD CONSTRAINT "compra_no_cartao_unidadeId_compraDeOrigemId_fkey" FOREIGN KEY ("unidadeId", "compraDeOrigemId") REFERENCES "compra_no_cartao"("unidadeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "cartao_de_credito" ADD CONSTRAINT "cartao_de_credito_titular_check" CHECK ("titularTipo" IN ('PJ', 'PF'));
ALTER TABLE "compra_no_cartao" ADD CONSTRAINT "compra_no_cartao_tipo_check" CHECK ("tipo" IN ('COMPRA', 'EM_ANDAMENTO', 'ENCARGO', 'ESTORNO', 'PAGO_ANTES'));
ALTER TABLE "compra_no_cartao" ADD CONSTRAINT "compra_no_cartao_finalidade_check" CHECK ("finalidade" IN ('OPERACAO', 'PESSOAL', 'A_IDENTIFICAR'));

-- Estorno e pagamento anterior ao controle ABATEM a fatura: são negativos. As
-- travas de valor são trocadas por outras que amarram o sinal ao tipo.
ALTER TABLE "compra_no_cartao" DROP CONSTRAINT "compra_no_cartao_valores_check";
ALTER TABLE "compra_no_cartao" ADD CONSTRAINT "compra_no_cartao_valores_check" CHECK (
    "vezes" BETWEEN 1 AND 60
    AND (("tipo" IN ('ESTORNO', 'PAGO_ANTES') AND "totalCentavos" < 0)
      OR ("tipo" NOT IN ('ESTORNO', 'PAGO_ANTES') AND "totalCentavos" > 0))
);
ALTER TABLE "parcela_de_cartao" DROP CONSTRAINT "parcela_de_cartao_valores_check";
ALTER TABLE "parcela_de_cartao" ADD CONSTRAINT "parcela_de_cartao_valores_check" CHECK ("centavos" <> 0 AND "numero" >= 1);
