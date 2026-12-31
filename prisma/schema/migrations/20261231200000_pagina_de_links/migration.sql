-- Página de links da unidade: conteúdo, versões, sugestões e contagem de toques.
-- Só cria tabelas; nada do que já existe é alterado.
CREATE TABLE "links_pagina" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "publicada" BOOLEAN NOT NULL DEFAULT false,
  "revisao" INTEGER NOT NULL DEFAULT 0,
  "conteudo" JSONB NOT NULL,
  "publicadoEm" TIMESTAMP(3),
  "publicadoPor" TEXT,
  "rascunhoNumero" INTEGER NOT NULL DEFAULT 0,
  "rascunho" JSONB,
  "rascunhoEm" TIMESTAMP(3),
  "rascunhoPor" TEXT,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "links_pagina_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "links_pagina_valida" CHECK (
    "revisao" >= 0 AND "rascunhoNumero" >= 0
    AND jsonb_typeof("conteudo") = 'object'
    AND ("rascunho" IS NULL OR jsonb_typeof("rascunho") = 'object')
    AND (NOT "publicada" OR "revisao" >= 1)
  )
);
CREATE UNIQUE INDEX "links_pagina_organizacaoId_unidadeId_key" ON "links_pagina" ("organizacaoId","unidadeId");
-- O endereço público é um só: duas unidades no ar se misturariam.
CREATE UNIQUE INDEX "links_pagina_publicada_unica" ON "links_pagina" ("publicada") WHERE "publicada";
ALTER TABLE "links_pagina" ADD CONSTRAINT "links_pagina_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;

CREATE TABLE "links_versao" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "revisao" INTEGER NOT NULL,
  "mudancas" TEXT NOT NULL,
  "por" TEXT NOT NULL,
  "conteudo" JSONB NOT NULL,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "links_versao_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "links_versao_organizacaoId_unidadeId_revisao_key" ON "links_versao" ("organizacaoId","unidadeId","revisao");
ALTER TABLE "links_versao" ADD CONSTRAINT "links_versao_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;

CREATE TABLE "links_sugestao" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "texto" TEXT NOT NULL,
  "arquivadaEm" TIMESTAMP(3),
  "arquivadaPor" TEXT,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "links_sugestao_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "links_sugestao_organizacaoId_unidadeId_arquivadaEm_criadoEm_idx" ON "links_sugestao" ("organizacaoId","unidadeId","arquivadaEm","criadoEm");
ALTER TABLE "links_sugestao" ADD CONSTRAINT "links_sugestao_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;

CREATE TABLE "links_contagem" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "dia" TEXT NOT NULL,
  "evento" TEXT NOT NULL,
  "total" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "links_contagem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "links_contagem_organizacaoId_unidadeId_dia_evento_key" ON "links_contagem" ("organizacaoId","unidadeId","dia","evento");
ALTER TABLE "links_contagem" ADD CONSTRAINT "links_contagem_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;
