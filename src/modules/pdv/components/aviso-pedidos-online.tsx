"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LinkIntegrado as Link } from "@/core/shell/link-integrado";
import { Icone } from "@/design-system/icones";
import styles from "./cardapio-online-admin.module.css";

const TELA = "/pdv/pedidos-online";
const INTERVALO = 15_000;
/** Um minuto sem resposta já pode ter pedido esperando sem ninguém saber. */
const FALHAS_PARA_AVISAR = 4;

/** Dois toques curtos. Feito na hora: não há arquivo de som para baixar. */
function tocar(audio: AudioContext) {
  [0, 0.28].forEach((inicio, i) => {
    const nota = audio.createOscillator();
    const volume = audio.createGain();
    const quando = audio.currentTime + inicio;
    nota.frequency.value = i ? 1175 : 880;
    volume.gain.setValueAtTime(0.0001, quando);
    volume.gain.exponentialRampToValueAtTime(0.4, quando + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, quando + 0.24);
    nota.connect(volume).connect(audio.destination);
    nota.start(quando);
    nota.stop(quando + 0.25);
  });
}

/**
 * O aviso acompanha a pessoa por todo o PDV e insiste no som até alguém
 * decidir. O navegador só libera som depois de um toque na página, então a
 * tela diz quando ele está bloqueado em vez de ficar muda em silêncio.
 */
export function AvisoPedidosOnline() {
  const router = useRouter();
  const naTela = usePathname() === TELA;
  const [novos, setNovos] = useState(0);
  const [mudo, setMudo] = useState(false);
  const [semResposta, setSemResposta] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const anterior = useRef<number | null>(null);

  useEffect(() => {
    const liberar = () => {
      audio.current ??= new AudioContext();
      if (audio.current.state === "suspended") void audio.current.resume();
      setMudo(false);
    };
    // "click", e não "pointerdown": o botão do som some ao ser liberado, e o
    // aviso não pode encolher embaixo do dedo antes de o clique valer.
    window.addEventListener("click", liberar);
    window.addEventListener("keydown", liberar);
    return () => {
      window.removeEventListener("click", liberar);
      window.removeEventListener("keydown", liberar);
      void audio.current?.close();
      audio.current = null;
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    let falhas = 0;
    let publicada = false;
    async function conferir() {
      try {
        const resposta = await fetch(`${TELA}/novos`, {
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
        });
        if (!resposta.ok) throw new Error(String(resposta.status));
        const dados = (await resposta.json()) as {
          novos: number;
          publicada: boolean;
        };
        if (!vivo) return;
        falhas = 0;
        publicada = dados.publicada;
        setSemResposta(false);
        setNovos(dados.novos);
        if (anterior.current !== null && anterior.current !== dados.novos)
          router.refresh();
        anterior.current = dados.novos;
        if (!dados.novos) return;
        if (audio.current?.state === "running") tocar(audio.current);
        else setMudo(true);
      } catch {
        // Só importa para quem tem cardápio no ar ou pedido esperando.
        if (
          vivo &&
          ++falhas >= FALHAS_PARA_AVISAR &&
          (publicada || anterior.current)
        )
          setSemResposta(true);
      }
    }
    void conferir();
    const relogio = setInterval(conferir, INTERVALO);
    return () => {
      vivo = false;
      clearInterval(relogio);
    };
  }, [router]);

  const mostrar = semResposta || (novos > 0 && (!naTela || mudo));
  return (
    <div role="status" className={styles.avisoArea}>
      {mostrar && (
        <div className={styles.aviso} data-erro={semResposta || undefined}>
          <Icone nome={semResposta ? "sem-sinal" : "alerta"} tamanho={18} />
          {semResposta ? (
            <>
              <span>Sem resposta dos pedidos online.</span>
              <button type="button" onClick={() => window.location.reload()}>
                Atualizar
              </button>
            </>
          ) : (
            <>
              <span>
                {novos === 1
                  ? "1 pedido online esperando"
                  : `${novos} pedidos online esperando`}
              </span>
              {mudo && <button type="button">Ligar o som</button>}
              {!naTela && <Link href={TELA}>Ver</Link>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
