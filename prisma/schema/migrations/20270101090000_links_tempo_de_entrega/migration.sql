-- Tempo de entrega escolhido pela equipe, mostrado na página de links.
-- Só acrescenta uma coluna opcional.
ALTER TABLE "links_pagina" ADD COLUMN "entrega" JSONB;
ALTER TABLE "links_pagina" ADD CONSTRAINT "links_pagina_entrega_valida" CHECK ("entrega" IS NULL OR jsonb_typeof("entrega") = 'object');
