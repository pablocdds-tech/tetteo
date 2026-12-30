-- Libera só as respostas escritas por pessoas. A IA continua em "active".
ALTER TABLE "AvChannelAccount" ADD COLUMN "teamRepliesEnabled" BOOLEAN NOT NULL DEFAULT false;
