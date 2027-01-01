-- Análises da página de links. Só cria uma tabela.
CREATE TABLE "links_analise" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "de" TEXT NOT NULL,
  "ate" TEXT NOT NULL,
  "nota" INTEGER NOT NULL,
  "resultado" JSONB NOT NULL,
  "pedidaPorNome" TEXT NOT NULL,
  "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "links_analise_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "links_analise_nota_valida" CHECK ("nota" BETWEEN 0 AND 100)
);
CREATE INDEX "links_analise_organizacaoId_unidadeId_criadaEm_idx" ON "links_analise" ("organizacaoId","unidadeId","criadaEm");
ALTER TABLE "links_analise" ADD CONSTRAINT "links_analise_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;
