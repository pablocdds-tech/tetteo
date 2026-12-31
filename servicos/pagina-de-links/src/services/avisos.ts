import "server-only";
import {
  avisosDaMudanca,
  jaAvisado,
  montarAviso,
  numeroParaEnvio,
  paraALoja,
  type RegistroDeAviso,
  type ResultadoDoEnvio,
  type TipoDeAviso,
} from "@/domain/avisos";
import type { Reserva } from "@/domain/reservas";
import type { ConfiguracaoDoSite } from "@/domain/types";
import { acrescentar, comTrava, lerLinhas } from "./armazenamento";
import { enviarWhatsapp, whatsappLigado } from "./whatsapp";

export const lerAvisos = () => lerLinhas<RegistroDeAviso>("avisos");

/**
 * Envia um aviso sobre uma reserva e registra o resultado. Nunca lança erro:
 * um aviso que falha não pode desfazer nem atrasar a reserva.
 *
 * O registro guarda o tipo, o destino e o resultado; não guarda o telefone nem
 * o texto enviado.
 */
export function avisar(
  cfg: ConfiguracaoDoSite,
  reserva: Reserva,
  tipo: TipoDeAviso,
  opcoes: { reenviadoPor?: string; mesmoIncerto?: boolean } = {},
): Promise<ResultadoDoEnvio | null> {
  // Uma trava por reserva e tipo: dois pedidos simultâneos não mandam a mesma mensagem duas vezes.
  return comTrava(`aviso:${reserva.id}:${tipo}`, async () => {
    try {
      // Sem a integração configurada não há o que tentar nem o que registrar.
      if (!whatsappLigado()) return null;
      if (cfg.avisos?.ativos?.[tipo] === false) return null;
      const loja = cfg.lojas.find((l) => l.id === reserva.lojaId);
      if (!loja) return null;
      const anteriores = (await lerAvisos()).filter(
        (r) => r.reservaId === reserva.id && r.tipo === tipo,
      );
      // Reenvio pedido por uma pessoa pode passar por cima de um envio incerto, nunca de um aceito.
      const bloqueia = opcoes.mesmoIncerto
        ? anteriores.some((r) => r.resultado === "aceito")
        : jaAvisado(anteriores, reserva.id, tipo);
      if (bloqueia) return null;
      const destino = paraALoja(tipo) ? "loja" : "cliente";
      const numero = numeroParaEnvio(
        destino === "loja" ? loja.canais.whatsapp?.numero : reserva.telefone,
      );
      const resultado: ResultadoDoEnvio = numero
        ? await enviarWhatsapp(numero, montarAviso(tipo, reserva, loja, cfg))
        : {
            tipo: "nao-chegou",
            motivo:
              destino === "loja"
                ? "A loja não tem WhatsApp cadastrado."
                : "O telefone da reserva não serve para envio.",
          };
      const registro: RegistroDeAviso = {
        reservaId: reserva.id,
        codigo: reserva.codigo,
        tipo,
        destino,
        quando: new Date().toISOString(),
        resultado: resultado.tipo,
        motivo: "motivo" in resultado ? resultado.motivo : undefined,
        idMensagem:
          resultado.tipo === "aceito" ? resultado.idMensagem : undefined,
        reenviadoPor: opcoes.reenviadoPor,
      };
      await comTrava("avisos", () => acrescentar("avisos", registro));
      return resultado;
    } catch {
      return null;
    }
  });
}

/** Dispara os avisos de uma mudança de situação, um depois do outro. */
export async function avisarMudanca(
  cfg: ConfiguracaoDoSite,
  reserva: Reserva,
  evento: Parameters<typeof avisosDaMudanca>[0],
): Promise<void> {
  for (const tipo of avisosDaMudanca(evento)) await avisar(cfg, reserva, tipo);
}
