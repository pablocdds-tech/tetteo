-- Open Delivery 1.7.1 (Software Service): loja, conexões, caixa de entrada,
-- pedidos e caixa de saída. Só cria tabelas; nada existente é alterado.
CREATE TABLE "opendelivery_loja" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "merchantId" TEXT NOT NULL,
  "dados" JSONB NOT NULL,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "opendelivery_loja_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "opendelivery_loja_valida" CHECK (jsonb_typeof("dados") = 'object' AND char_length("merchantId") BETWEEN 36 AND 100)
);
CREATE UNIQUE INDEX "opendelivery_loja_merchantId_key" ON "opendelivery_loja" ("merchantId");
CREATE UNIQUE INDEX "opendelivery_loja_organizacaoId_unidadeId_key" ON "opendelivery_loja" ("organizacaoId","unidadeId");
ALTER TABLE "opendelivery_loja" ADD CONSTRAINT "opendelivery_loja_organizacaoId_unidadeId_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "opendelivery_conexao" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "appId" TEXT,
  "baseUrl" TEXT NOT NULL,
  "authBaseUrl" TEXT,
  "clientId" TEXT NOT NULL,
  "clientSecretCifrado" TEXT NOT NULL,
  "apiKeyHash" TEXT NOT NULL,
  "tokenCifrado" TEXT,
  "tokenExpiraEm" TIMESTAMP(3),
  "ativa" BOOLEAN NOT NULL DEFAULT true,
  "usarPolling" BOOLEAN NOT NULL DEFAULT false,
  "revisao" INTEGER NOT NULL DEFAULT 1,
  "concessaoDono" TEXT,
  "concessaoAte" TIMESTAMP(3),
  "ultimaConsultaEm" TIMESTAMP(3),
  "ultimoEventoEm" TIMESTAMP(3),
  "ultimoErro" TEXT,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "opendelivery_conexao_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "opendelivery_conexao_valida" CHECK ("revisao" >= 1 AND char_length("nome") BETWEEN 1 AND 80)
);
CREATE UNIQUE INDEX "opendelivery_conexao_organizacaoId_unidadeId_id_key" ON "opendelivery_conexao" ("organizacaoId","unidadeId","id");
CREATE UNIQUE INDEX "opendelivery_conexao_organizacaoId_unidadeId_nome_key" ON "opendelivery_conexao" ("organizacaoId","unidadeId","nome");
CREATE INDEX "opendelivery_conexao_ativa_concessaoAte_idx" ON "opendelivery_conexao" ("ativa","concessaoAte");
ALTER TABLE "opendelivery_conexao" ADD CONSTRAINT "opendelivery_conexao_organizacaoId_unidadeId_fkey" FOREIGN KEY ("organizacaoId","unidadeId") REFERENCES "unidade" ("organizacaoId","id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "opendelivery_evento" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "conexaoId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "origem" TEXT NOT NULL DEFAULT 'WEBHOOK',
  "tipo" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "ocorridoEm" TIMESTAMP(3) NOT NULL,
  "recebidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "estado" TEXT NOT NULL DEFAULT 'PENDENTE',
  "tentativas" INTEGER NOT NULL DEFAULT 0,
  "proximaTentativaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processadoEm" TIMESTAMP(3),
  "confirmadoEm" TIMESTAMP(3),
  "ultimoErro" TEXT,
  CONSTRAINT "opendelivery_evento_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "opendelivery_evento_valido" CHECK ("origem" IN ('WEBHOOK','POLLING') AND "estado" IN ('PENDENTE','PROCESSADO','IGNORADO','FALHOU') AND "tentativas" >= 0)
);
CREATE UNIQUE INDEX "opendelivery_evento_conexaoId_eventId_key" ON "opendelivery_evento" ("conexaoId","eventId");
CREATE INDEX "opendelivery_evento_conexaoId_estado_proximaTentativaEm_idx" ON "opendelivery_evento" ("conexaoId","estado","proximaTentativaEm");
ALTER TABLE "opendelivery_evento" ADD CONSTRAINT "opendelivery_evento_organizacaoId_unidadeId_conexaoId_fkey" FOREIGN KEY ("organizacaoId","unidadeId","conexaoId") REFERENCES "opendelivery_conexao" ("organizacaoId","unidadeId","id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "opendelivery_pedido" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "conexaoId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "displayId" TEXT NOT NULL,
  "estado" TEXT NOT NULL DEFAULT 'RECEBIDO',
  "motivo" TEXT,
  "detalheCifrado" TEXT NOT NULL,
  "resumo" JSONB NOT NULL,
  "vendaId" TEXT,
  "statusEnviado" TEXT,
  "cancelamentoPedido" BOOLEAN NOT NULL DEFAULT false,
  "criadoNoAplicativoEm" TIMESTAMP(3) NOT NULL,
  "recebidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "opendelivery_pedido_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "opendelivery_pedido_valido" CHECK ("estado" IN ('RECEBIDO','ACEITO','AGUARDANDO_EQUIPE','RECUSADO','CANCELADO_APP','CONCLUIDO') AND jsonb_typeof("resumo") = 'object')
);
CREATE UNIQUE INDEX "opendelivery_pedido_conexaoId_orderId_key" ON "opendelivery_pedido" ("conexaoId","orderId");
CREATE UNIQUE INDEX "opendelivery_pedido_organizacaoId_unidadeId_id_key" ON "opendelivery_pedido" ("organizacaoId","unidadeId","id");
CREATE INDEX "opendelivery_pedido_organizacaoId_unidadeId_estado_recebidoEm_idx" ON "opendelivery_pedido" ("organizacaoId","unidadeId","estado","recebidoEm");
CREATE INDEX "opendelivery_pedido_vendaId_idx" ON "opendelivery_pedido" ("vendaId");
ALTER TABLE "opendelivery_pedido" ADD CONSTRAINT "opendelivery_pedido_organizacaoId_unidadeId_conexaoId_fkey" FOREIGN KEY ("organizacaoId","unidadeId","conexaoId") REFERENCES "opendelivery_conexao" ("organizacaoId","unidadeId","id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "opendelivery_acao" (
  "id" TEXT NOT NULL,
  "organizacaoId" TEXT NOT NULL,
  "unidadeId" TEXT NOT NULL,
  "pedidoId" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "corpo" JSONB NOT NULL,
  "estado" TEXT NOT NULL DEFAULT 'PENDENTE',
  "tentativas" INTEGER NOT NULL DEFAULT 0,
  "proximaTentativaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "enviadaEm" TIMESTAMP(3),
  "ultimoErro" TEXT,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "opendelivery_acao_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "opendelivery_acao_valida" CHECK ("tipo" IN ('CONFIRM','READY_FOR_PICKUP','DISPATCH','DELIVERED','REQUEST_CANCELLATION','ACCEPT_CANCELLATION','DENY_CANCELLATION') AND "estado" IN ('PENDENTE','ENVIADA','FALHOU','DISPENSADA') AND "tentativas" >= 0)
);
CREATE UNIQUE INDEX "opendelivery_acao_pedidoId_tipo_key" ON "opendelivery_acao" ("pedidoId","tipo");
CREATE INDEX "opendelivery_acao_estado_proximaTentativaEm_idx" ON "opendelivery_acao" ("estado","proximaTentativaEm");
ALTER TABLE "opendelivery_acao" ADD CONSTRAINT "opendelivery_acao_organizacaoId_unidadeId_pedidoId_fkey" FOREIGN KEY ("organizacaoId","unidadeId","pedidoId") REFERENCES "opendelivery_pedido" ("organizacaoId","unidadeId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
