-- O Duke, marco 3: o canal de WhatsApp, o pareamento, a fila de mensagens
-- recebidas, a conversa e os envios. Só acrescenta.

-- CreateEnum
CREATE TYPE "SituacaoEventoDuke" AS ENUM ('RECEBIDO', 'PROCESSANDO', 'RESPONDIDO', 'IGNORADO', 'FALHOU');

-- CreateEnum
CREATE TYPE "SituacaoSaidaDuke" AS ENUM ('PENDENTE', 'ENVIANDO', 'ENVIADO', 'INCERTO', 'FALHOU', 'DESCARTADO');

-- CreateTable
CREATE TABLE "duke_canal_whatsapp" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "instancia" TEXT NOT NULL,
    "segredoDoWebhookCifrado" TEXT NOT NULL,
    "pausado" BOOLEAN NOT NULL DEFAULT false,
    "unidadePadraoId" TEXT,
    "webhookVistoEm" TIMESTAMP(3),
    "quedaAvisadaEm" TIMESTAMP(3),
    "tetoAvisadoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

CONSTRAINT "duke_canal_whatsapp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duke_pareamento" (
    "id" TEXT NOT NULL,
    "canalId" TEXT NOT NULL,
    "codigoAssinado" TEXT,
    "codigoValidoAte" TIMESTAMP(3),
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "telefone" TEXT,
    "contato" TEXT,
    "confirmadoEm" TIMESTAMP(3),
    "revogadoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

CONSTRAINT "duke_pareamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duke_evento" (
    "id" TEXT NOT NULL,
    "canalId" TEXT NOT NULL,
    "idExterno" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "texto" TEXT,
    "situacao" "SituacaoEventoDuke" NOT NULL DEFAULT 'RECEBIDO',
    "motivo" TEXT,
    "reservadoPor" TEXT,
    "reservadoAte" TIMESTAMP(3),
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "recebidoEm" TIMESTAMP(3) NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processadoEm" TIMESTAMP(3),

CONSTRAINT "duke_evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duke_conversa" (
    "id" TEXT NOT NULL,
    "canalId" TEXT NOT NULL,
    "iniciadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimaMensagemEm" TIMESTAMP(3) NOT NULL,
    "encerradaEm" TIMESTAMP(3),
    "motivoDoEncerramento" TEXT,
    "itens" JSONB NOT NULL DEFAULT '[]',
    "proximaOrdem" INTEGER NOT NULL DEFAULT 1,

CONSTRAINT "duke_conversa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duke_mensagem" (
    "id" TEXT NOT NULL,
    "conversaId" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "direcao" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "texto" TEXT,
    "ferramenta" TEXT,
    "entrada" TEXT,
    "resultado" TEXT,
    "ok" BOOLEAN,
    "duracaoMs" INTEGER,
    "modelo" TEXT,
    "tokensDeEntrada" INTEGER,
    "tokensDeSaida" INTEGER,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

CONSTRAINT "duke_mensagem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duke_saida" (
    "id" TEXT NOT NULL,
    "canalId" TEXT NOT NULL,
    "conversaId" TEXT,
    "chave" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "situacao" "SituacaoSaidaDuke" NOT NULL DEFAULT 'PENDENTE',
    "idNoProvedor" TEXT,
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "erro" TEXT,
    "enviarApos" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reservadoAte" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviadoEm" TIMESTAMP(3),

CONSTRAINT "duke_saida_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "duke_canal_whatsapp_organizacaoId_key" ON "duke_canal_whatsapp"("organizacaoId");

-- CreateIndex
CREATE UNIQUE INDEX "duke_canal_whatsapp_instancia_key" ON "duke_canal_whatsapp"("instancia");

-- CreateIndex
CREATE INDEX "duke_pareamento_canalId_revogadoEm_idx" ON "duke_pareamento"("canalId", "revogadoEm");

-- CreateIndex
CREATE INDEX "duke_evento_situacao_criadoEm_idx" ON "duke_evento"("situacao", "criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "duke_evento_canalId_idExterno_key" ON "duke_evento"("canalId", "idExterno");

-- CreateIndex
CREATE INDEX "duke_conversa_canalId_encerradaEm_idx" ON "duke_conversa"("canalId", "encerradaEm");

-- CreateIndex
CREATE UNIQUE INDEX "duke_mensagem_conversaId_ordem_key" ON "duke_mensagem"("conversaId", "ordem");

-- CreateIndex
CREATE UNIQUE INDEX "duke_saida_chave_key" ON "duke_saida"("chave");

-- CreateIndex
CREATE INDEX "duke_saida_canalId_situacao_criadoEm_idx" ON "duke_saida"("canalId", "situacao", "criadoEm");
