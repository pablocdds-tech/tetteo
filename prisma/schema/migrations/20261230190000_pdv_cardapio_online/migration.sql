-- Cardápio online próprio: configuração, vitrine e pedidos à espera de aceite.
-- Só cria tabelas; nenhuma venda, pedido ou produto existente é alterado.
CREATE TABLE "pdv_loja_online" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "publicada" BOOLEAN NOT NULL DEFAULT false,
  "conteudo" JSONB NOT NULL,
  "pausadaAte" TIMESTAMP(3),
  "emFalta" JSONB NOT NULL DEFAULT '[]',
  "versao" INTEGER NOT NULL DEFAULT 1,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "pdv_loja_online_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pdv_loja_online_valida" CHECK ("versao" >= 1 AND jsonb_typeof("conteudo") = 'object' AND jsonb_typeof("emFalta") = 'array')
);
CREATE UNIQUE INDEX "pdv_loja_online_organizacaoId_unidadeId_key" ON "pdv_loja_online" ("organizacaoId","unidadeId");
-- O endereço público é um só: duas unidades publicadas se misturariam.
CREATE UNIQUE INDEX "pdv_loja_online_publicada_unica" ON "pdv_loja_online" ("publicada") WHERE "publicada";
ALTER TABLE "pdv_loja_online" ADD CONSTRAINT "pdv_loja_online_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;

CREATE TABLE "pdv_vitrine" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "chave" TEXT NOT NULL,
  "descricao" TEXT NOT NULL DEFAULT '',
  "arquivoId" TEXT,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "pdv_vitrine_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pdv_vitrine_organizacaoId_unidadeId_chave_key" ON "pdv_vitrine" ("organizacaoId","unidadeId","chave");
CREATE INDEX "pdv_vitrine_arquivoId_idx" ON "pdv_vitrine" ("arquivoId");
ALTER TABLE "pdv_vitrine" ADD CONSTRAINT "pdv_vitrine_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;

CREATE TABLE "pdv_pedido_online" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "codigoHash" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'NOVO',
  "nome" TEXT NOT NULL,
  "telefone" TEXT NOT NULL,
  "modalidade" TEXT NOT NULL,
  "entrega" JSONB,
  "pagamento" TEXT NOT NULL,
  "trocoParaCentavos" INTEGER,
  "observacao" TEXT NOT NULL DEFAULT '',
  "itens" JSONB NOT NULL,
  "subtotalCentavos" INTEGER NOT NULL,
  "freteCentavos" INTEGER NOT NULL DEFAULT 0,
  "totalCentavos" INTEGER NOT NULL,
  "vendaId" TEXT,
  "motivoRecusa" TEXT,
  "decididoEm" TIMESTAMP(3),
  "decididoPorId" TEXT,
  "decididoPor" TEXT,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pdv_pedido_online_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pdv_pedido_online_valido" CHECK (
    "status" IN ('NOVO','ACEITO','RECUSADO')
    AND "modalidade" IN ('ENTREGA','RETIRADA')
    AND "pagamento" IN ('PIX','CREDITO','DEBITO','DINHEIRO')
    AND "subtotalCentavos" >= 0 AND "freteCentavos" >= 0 AND "totalCentavos" > 0
    AND "totalCentavos" = "subtotalCentavos" + "freteCentavos"
    AND (("modalidade" = 'ENTREGA') = ("entrega" IS NOT NULL))
    AND (("status" = 'ACEITO') = ("vendaId" IS NOT NULL))
    AND (("status" = 'NOVO') = ("decididoEm" IS NULL))
    AND (("status" = 'RECUSADO') = ("motivoRecusa" IS NOT NULL))
  )
);
CREATE UNIQUE INDEX "pdv_pedido_online_codigoHash_key" ON "pdv_pedido_online" ("codigoHash");
CREATE UNIQUE INDEX "pdv_pedido_online_vendaId_key" ON "pdv_pedido_online" ("vendaId");
CREATE INDEX "pdv_pedido_online_fila_idx" ON "pdv_pedido_online" ("organizacaoId","unidadeId","status","criadoEm");
CREATE INDEX "pdv_pedido_online_telefone_idx" ON "pdv_pedido_online" ("organizacaoId","unidadeId","telefone","status");
ALTER TABLE "pdv_pedido_online" ADD CONSTRAINT "pdv_pedido_online_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;
ALTER TABLE "pdv_pedido_online" ADD CONSTRAINT "pdv_pedido_online_venda_fkey" FOREIGN KEY ("organizacaoId","unidadeId","vendaId") REFERENCES "pdv_venda" ("organizacaoId","unidadeId","id") ON DELETE RESTRICT;
