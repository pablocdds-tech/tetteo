-- ESTOQUE: o máximo de um insumo numa loja.
--
-- SÓ ACRESCENTA uma coluna opcional. Nula significa "sem máximo", que é como
-- o sistema se comporta hoje. Nenhuma linha existente muda.
--
-- Para desfazer: ALTER TABLE "parametro_de_compra" DROP COLUMN "estoqueMaximo";
-- o código anterior ignora a coluna, então ela também pode ficar.

-- AlterTable
ALTER TABLE "parametro_de_compra" ADD COLUMN     "estoqueMaximo" DECIMAL(14,3);
