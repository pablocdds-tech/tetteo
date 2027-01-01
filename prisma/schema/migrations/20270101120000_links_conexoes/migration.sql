-- Contas de fora ligadas à página de links. Só cria uma tabela.
CREATE TABLE "links_conexao" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "segredo" TEXT NOT NULL,
  "dados" JSONB NOT NULL,
  "conectadaPorId" TEXT NOT NULL,
  "venceEm" TIMESTAMP(3),
  "tentadaEm" TIMESTAMP(3),
  "lidaEm" TIMESTAMP(3),
  "erro" TEXT,
  "usoDia" TEXT NOT NULL DEFAULT '',
  "uso" INTEGER NOT NULL DEFAULT 0,
  "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "links_conexao_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "links_conexao_valida" CHECK ("tipo" IN ('INSTAGRAM','GOOGLE') AND "uso" >= 0)
);
CREATE UNIQUE INDEX "links_conexao_organizacaoId_unidadeId_tipo_key" ON "links_conexao" ("organizacaoId","unidadeId","tipo");
ALTER TABLE "links_conexao" ADD CONSTRAINT "links_conexao_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;
