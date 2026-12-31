-- Reservas, bloqueios, avisos e candidaturas da página de links.
-- Cria tabelas e acrescenta uma coluna opcional à links_pagina; nada mais é alterado.
ALTER TABLE "links_pagina" ADD COLUMN "canalAvisosId" TEXT;

CREATE TABLE "links_reserva" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "codigo" TEXT NOT NULL,
  "lojaId" TEXT NOT NULL,
  "data" TEXT NOT NULL,
  "hora" TEXT NOT NULL,
  "inicioMin" INTEGER NOT NULL,
  "fimMin" INTEGER NOT NULL,
  "pessoas" INTEGER NOT NULL,
  "mesas" TEXT[],
  "ambiente" TEXT,
  "nome" TEXT NOT NULL,
  "telefone" TEXT NOT NULL,
  "motivo" TEXT,
  "observacoes" TEXT,
  "status" TEXT NOT NULL DEFAULT 'solicitada',
  "historico" JSONB NOT NULL DEFAULT '[]',
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "links_reserva_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "links_reserva_valida" CHECK (
    "status" IN ('solicitada','confirmada','cancelada','compareceu','nao_compareceu')
    AND "pessoas" > 0 AND "fimMin" > "inicioMin"
    AND jsonb_typeof("historico") = 'array'
  )
);
CREATE UNIQUE INDEX "links_reserva_codigo_key" ON "links_reserva" ("codigo");
CREATE INDEX "links_reserva_organizacaoId_unidadeId_data_status_idx" ON "links_reserva" ("organizacaoId","unidadeId","data","status");
ALTER TABLE "links_reserva" ADD CONSTRAINT "links_reserva_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;

CREATE TABLE "links_bloqueio" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "lojaId" TEXT NOT NULL,
  "data" TEXT NOT NULL,
  "inicio" TEXT,
  "fim" TEXT,
  "motivo" TEXT,
  "criadoPor" TEXT NOT NULL,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "links_bloqueio_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "links_bloqueio_valido" CHECK (("inicio" IS NULL) = ("fim" IS NULL))
);
CREATE INDEX "links_bloqueio_organizacaoId_unidadeId_data_idx" ON "links_bloqueio" ("organizacaoId","unidadeId","data");
ALTER TABLE "links_bloqueio" ADD CONSTRAINT "links_bloqueio_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;

CREATE TABLE "links_aviso" (
  "id" TEXT NOT NULL,
  "reservaId" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "destino" TEXT NOT NULL,
  "resultado" TEXT NOT NULL DEFAULT 'incerto',
  "motivo" TEXT,
  "idMensagem" TEXT,
  "reenviadoPor" TEXT,
  "quando" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "links_aviso_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "links_aviso_valido" CHECK ("destino" IN ('cliente','loja') AND "resultado" IN ('aceito','incerto','nao-chegou'))
);
CREATE INDEX "links_aviso_reservaId_tipo_quando_idx" ON "links_aviso" ("reservaId","tipo","quando");
ALTER TABLE "links_aviso" ADD CONSTRAINT "links_aviso_reservaId_fkey" FOREIGN KEY ("reservaId") REFERENCES "links_reserva" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "links_candidatura" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "telefone" TEXT NOT NULL,
  "email" TEXT,
  "bairro" TEXT,
  "cargos" TEXT[],
  "turnos" TEXT[],
  "lojaId" TEXT,
  "fimDeSemana" BOOLEAN,
  "transporte" BOOLEAN,
  "experiencia" TEXT,
  "motivo" TEXT,
  "curriculoId" TEXT,
  "consentimento" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'nova',
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "links_candidatura_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "links_candidatura_valida" CHECK ("status" IN ('nova','em_analise','entrevista','aprovada','recusada'))
);
CREATE UNIQUE INDEX "links_candidatura_curriculoId_key" ON "links_candidatura" ("curriculoId");
CREATE INDEX "links_candidatura_organizacaoId_unidadeId_status_criadoEm_idx" ON "links_candidatura" ("organizacaoId","unidadeId","status","criadoEm");
ALTER TABLE "links_candidatura" ADD CONSTRAINT "links_candidatura_unidade_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT;
