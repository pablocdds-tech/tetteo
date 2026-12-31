-- Origem da visita e item tocado na contagem, e links de parceiros.
-- As somas já guardadas continuam, com origem e item vazios.
ALTER TABLE "links_contagem" ADD COLUMN "origem" TEXT NOT NULL DEFAULT '';
ALTER TABLE "links_contagem" ADD COLUMN "item" TEXT NOT NULL DEFAULT '';
DROP INDEX "links_contagem_organizacaoId_unidadeId_dia_evento_key";
CREATE UNIQUE INDEX "links_contagem_chave" ON "links_contagem" ("organizacaoId","unidadeId","dia","evento","origem","item");

CREATE TABLE "links_parceiro" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "codigo" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "arquivadoEm" TIMESTAMP(3),
  CONSTRAINT "links_parceiro_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "links_parceiro_organizacaoId_unidadeId_codigo_key" ON "links_parceiro" ("organizacaoId","unidadeId","codigo");
ALTER TABLE "links_parceiro" ADD CONSTRAINT "links_parceiro_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;
