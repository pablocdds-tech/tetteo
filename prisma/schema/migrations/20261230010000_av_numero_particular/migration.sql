-- Número visível só para uma pessoa. Nulo = quem tem permissão na unidade.
ALTER TABLE "AvChannelAccount" ADD COLUMN "privateToUserId" TEXT;
