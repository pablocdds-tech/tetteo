-- De onde o produto do PDV veio. Nulo = cadastrado à mão no Tetteo.
ALTER TABLE "pdv_produto" ADD COLUMN "origem" TEXT;

CREATE UNIQUE INDEX "pdv_produto_organizacaoId_origem_key" ON "pdv_produto"("organizacaoId", "origem");
