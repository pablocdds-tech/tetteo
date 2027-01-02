-- O papel Gerente passa a conferir e aprovar contagens (pedido do dono).
--
-- Só acrescenta a permissão a quem já tem o papel; nada é retirado. Continua
-- editável em Configurações › Papéis. Rodar de novo não duplica.
INSERT INTO "papel_permissao" ("id", "papelId", "chave")
SELECT 'conferir_' || p."id", p."id", 'estoque.conferir'
FROM "papel" p
WHERE p."nome" = 'Gerente'
ON CONFLICT ("papelId", "chave") DO NOTHING;
