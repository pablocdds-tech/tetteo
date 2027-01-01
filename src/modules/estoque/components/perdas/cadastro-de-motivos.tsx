"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";

import {
  definirMotivoAtivoAcao,
  salvarMotivoAcao,
} from "../../acoes-dos-cadastros";
import {
  lerNomeDoMotivo,
  LIMITE_DO_NOME_DO_MOTIVO,
} from "../../schemas/perdas";
import type { MotivoCadastrado } from "../../services/motivos-de-perda";

/**
 * O CADASTRO DOS MOTIVOS DE PERDA.
 *
 * Uma lista na ordem em que os botões aparecem na perda rápida. Cada motivo
 * pode ser renomeado, reordenado, desativado (some dos botões, continua
 * aqui) e marcado como "pede explicação".
 *
 * Nada é apagado, e mudar um motivo não muda as perdas já registradas: elas
 * guardam o nome como texto.
 */

const CAMPO =
  "border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-11 w-full rounded-md border px-3 text-base focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none";

export function CadastroDeMotivos({
  motivos,
  personalizado,
  podeEditar,
}: {
  motivos: MotivoCadastrado[];
  personalizado: boolean;
  podeEditar: boolean;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const ativos = motivos.filter((m) => m.ativo).length;
  const proximaOrdem =
    motivos.reduce((maior, m) => Math.max(maior, m.ordem), 0) + 10;

  async function alternar(motivo: MotivoCadastrado) {
    setErro(null);
    setOcupado(motivo.nome);
    const resposta = await definirMotivoAtivoAcao({
      id: motivo.id,
      nome: motivo.nome,
      ativo: !motivo.ativo,
    });
    setOcupado(null);
    if (!resposta.ok) setErro(resposta.erro);
    else router.refresh();
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="border-line bg-surface-2 text-ink-2 rounded-xl border px-4 py-3 text-sm leading-5">
        {personalizado
          ? `${ativos} ${ativos === 1 ? "motivo ativo aparece" : "motivos ativos aparecem"} como botão ao registrar uma perda, nesta ordem.`
          : "Esta é a lista padrão do Tetteo. Ao mudar qualquer coisa, ela passa a ser a lista da sua organização — nenhum motivo se perde."}{" "}
        Perdas já registradas não mudam.
      </p>

      {erro && (
        <p
          role="alert"
          className="bg-bad-sub text-bad rounded-md px-3 py-2 text-sm leading-5"
        >
          {erro}
        </p>
      )}

      <ul className="border-line bg-surface divide-line divide-y rounded-xl border">
        {motivos.map((motivo) => (
          <li key={motivo.id ?? motivo.nome} className="min-w-0 px-4 py-3">
            {editando === motivo.nome ? (
              <Formulario
                motivo={motivo}
                aoFechar={(salvou) => {
                  setEditando(null);
                  if (salvou) router.refresh();
                }}
              />
            ) : (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1 basis-44">
                  <p
                    className={`text-sm leading-5 font-semibold break-words ${motivo.ativo ? "text-ink" : "text-ink-3"}`}
                  >
                    {motivo.nome}
                  </p>
                  <p className="text-ink-3 text-xs leading-[18px]">
                    ordem {motivo.ordem}
                    {motivo.exigeObservacao ? " · pede explicação" : ""}
                  </p>
                </div>
                <Etiqueta tom={motivo.ativo ? "ok" : "neutro"}>
                  {motivo.ativo ? "Ativo" : "Desativado"}
                </Etiqueta>
                {podeEditar && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setErro(null);
                        setEditando(motivo.nome);
                      }}
                      className={`${estiloDeBotao("secundario", "medio")} h-11`}
                    >
                      Editar
                    </button>
                    <Botao
                      type="button"
                      peso="fantasma"
                      carregando={ocupado === motivo.nome}
                      onClick={() => alternar(motivo)}
                      className="h-11"
                      aria-label={`${motivo.ativo ? "Desativar" : "Ativar"} ${motivo.nome}`}
                    >
                      {motivo.ativo ? "Desativar" : "Ativar"}
                    </Botao>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {podeEditar &&
        (editando === "" ? (
          <div className="border-line bg-surface rounded-xl border p-4">
            <h2 className="text-ink mb-3 text-base leading-6 font-semibold">
              Novo motivo
            </h2>
            <Formulario
              motivo={null}
              ordemSugerida={proximaOrdem}
              aoFechar={(salvou) => {
                setEditando(null);
                if (salvou) router.refresh();
              }}
            />
          </div>
        ) : (
          <Botao
            type="button"
            onClick={() => {
              setErro(null);
              setEditando("");
            }}
            className="h-11 self-start"
          >
            Novo motivo
          </Botao>
        ))}
    </div>
  );
}

function Formulario({
  motivo,
  ordemSugerida = 10,
  aoFechar,
}: {
  motivo: MotivoCadastrado | null;
  ordemSugerida?: number;
  aoFechar: (salvou: boolean) => void;
}) {
  const id = useId();
  const [nome, setNome] = useState(motivo?.nome ?? "");
  const [ordem, setOrdem] = useState(String(motivo?.ordem ?? ordemSugerida));
  const [exige, setExige] = useState(motivo?.exigeObservacao ?? false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    const lido = lerNomeDoMotivo(nome);
    if (!lido.ok) {
      setErro(lido.erro);
      return;
    }
    if (!/^\d{1,4}$/.test(ordem.trim())) {
      setErro("A ordem é um número de 0 a 9999. Menor aparece primeiro.");
      return;
    }
    setSalvando(true);
    setErro(null);
    const resposta = await salvarMotivoAcao({
      id: motivo?.id ?? null,
      // Um padrão ainda não copiado não tem id: o servidor o acha pelo nome.
      nomeAtual: motivo && !motivo.id ? motivo.nome : null,
      nome: lido.nome,
      exigeObservacao: exige,
      ordem: Number(ordem.trim()),
    });
    setSalvando(false);
    if (!resposta.ok) {
      setErro(resposta.erro);
      return;
    }
    aoFechar(true);
  }

  return (
    <form
      noValidate
      onSubmit={(evento) => {
        evento.preventDefault();
        void salvar();
      }}
      className="flex min-w-0 flex-col gap-3"
    >
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[1fr_7rem]">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor={`${id}-nome`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Nome do motivo
          </label>
          <input
            id={`${id}-nome`}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            maxLength={LIMITE_DO_NOME_DO_MOTIVO}
            autoFocus
            placeholder="Ex.: Massa passou do ponto"
            className={CAMPO}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label
            htmlFor={`${id}-ordem`}
            className="text-ink-2 text-sm leading-5 font-semibold"
          >
            Ordem
          </label>
          <input
            id={`${id}-ordem`}
            value={ordem}
            onChange={(e) => setOrdem(e.target.value)}
            inputMode="numeric"
            className={`${CAMPO} tabular-nums`}
          />
        </div>
      </div>

      <label className="has-[:focus-visible]:outline-accent flex min-h-11 cursor-pointer items-start gap-2 rounded-md py-2 text-sm leading-5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3">
        <input
          type="checkbox"
          checked={exige}
          onChange={(e) => setExige(e.target.checked)}
          className="accent-accent mt-0.5 size-5 flex-none"
        />
        <span>
          <span className="text-ink font-semibold">Pede explicação</span>
          <span className="text-ink-2 block">
            Quem escolher este motivo precisa escrever o que aconteceu.
          </span>
        </span>
      </label>

      {erro && (
        <p role="alert" className="text-bad text-sm leading-5">
          {erro}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Botao type="submit" carregando={salvando} className="h-11">
          Salvar motivo
        </Botao>
        <button
          type="button"
          onClick={() => aoFechar(false)}
          className={`${estiloDeBotao("fantasma", "medio")} h-11`}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
