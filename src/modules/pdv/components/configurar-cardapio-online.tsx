"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  LinkIntegrado as Link,
  useAmbienteProprio,
} from "@/core/shell/link-integrado";
import { Botao } from "@/design-system/botao";
import { Campo } from "@/design-system/campo";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";
import { lerNumeroBr } from "@/lib/numero";
import { publicarCardapioAcao, salvarConfigOnlineAcao } from "../acoes-online";
import { categoriasDaLoja, CHAVE_LOGO, nomeBonito } from "../online/cardapio";
import type { ConfigLoja } from "../online/config";
import { FORMAS_ONLINE, NOME_FORMA } from "../online/formas";
import type { RespostaOnline } from "../online/resposta";
import type { ConfigOnline } from "../services/cardapio-online";
import styles from "./cardapio-online-admin.module.css";
import painel from "./configuracoes-pdv.module.css";
import comum from "./secoes-pdv.module.css";
import { ItemDaVitrine, VitrineDoCardapio } from "./vitrine-do-cardapio";

const ABAS = [
  "Loja",
  "Horários",
  "Entrega e pagamento",
  "Vitrine",
  "Fotos e textos",
] as const;
/** Começa na segunda, como a semana da loja; a posição 0 guardada é domingo. */
const SEMANA = [
  [1, "Segunda-feira"],
  [2, "Terça-feira"],
  [3, "Quarta-feira"],
  [4, "Quinta-feira"],
  [5, "Sexta-feira"],
  [6, "Sábado"],
  [0, "Domingo"],
] as const;
const emReais = (centavos: number) =>
  (centavos / 100).toFixed(2).replace(".", ",");
const diaNaTela = (dia: string) => dia.split("-").reverse().join("/");

export function ConfigurarCardapioOnline({
  loja,
  endereco,
  trazer,
}: {
  loja: ConfigOnline;
  endereco: string | null;
  trazer: (
    texto: string,
  ) => Promise<
    RespostaOnline<{ textos: number; fotos: number; falhas: number }>
  >;
}) {
  const router = useRouter();
  const proprio = useAmbienteProprio();
  const [aba, setAba] = useState<(typeof ABAS)[number]>("Loja");
  const [versao, setVersao] = useState(loja.versao);
  const [publicada, setPublicada] = useState(loja.publicada);
  const [salva, setSalva] = useState(loja.config);
  const [config, setConfig] = useState(loja.config);
  const [minimo, setMinimo] = useState(emReais(loja.config.minimoCentavos));
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [ocupado, iniciar] = useTransition();
  const mudou =
    JSON.stringify(config) !== JSON.stringify(salva) ||
    minimo !== emReais(salva.minimoCentavos);
  const alterar = (parte: Partial<ConfigLoja>) => {
    setOk("");
    setConfig((c) => ({ ...c, ...parte }));
  };

  function executar(
    acao: () => Promise<RespostaOnline<number>>,
    mensagem: string,
    depois: () => void,
  ) {
    setErro("");
    setOk("");
    iniciar(async () => {
      try {
        const r = await acao();
        if (r.erro !== undefined) {
          setErro(r.erro);
          return;
        }
        setVersao(r.valor);
        depois();
        setOk(mensagem);
        router.refresh();
      } catch {
        setErro(
          "A confirmação não chegou. Atualize a página para ver como ficou.",
        );
      }
    });
  }
  function salvar() {
    const valor = lerNumeroBr(minimo.trim() || "0");
    if (typeof valor !== "number" || valor < 0) {
      setErro("Confira o valor do pedido mínimo.");
      return;
    }
    const nova = { ...config, minimoCentavos: Math.round(valor * 100) };
    executar(
      () => salvarConfigOnlineAcao({ versao, config: nova }),
      "Mudanças salvas.",
      () => {
        setConfig(nova);
        setSalva(nova);
        setMinimo(emReais(nova.minimoCentavos));
      },
    );
  }
  const publicar = () =>
    executar(
      () => publicarCardapioAcao({ versao, publicada: !publicada }),
      publicada
        ? "Cardápio fora do ar. Quem abrir o endereço vê um aviso."
        : "Cardápio no ar. Os clientes já podem pedir.",
      () => setPublicada(!publicada),
    );

  return (
    <div className={comum.pagina}>
      <h1 className={proprio ? "sr-only" : comum.titulo}>Cardápio online</h1>
      <div className={styles.estado}>
        <div>
          <h2 className={comum.acoes}>
            {publicada ? "Cardápio no ar" : "Cardápio fora do ar"}
            <Etiqueta tom={publicada ? "ok" : "neutro"}>
              {publicada ? loja.situacao : "Só a equipe vê"}
            </Etiqueta>
          </h2>
          <p>
            {endereco ? (
              <a
                className={comum.link}
                href={endereco}
                target="_blank"
                rel="noreferrer"
              >
                {new URL(endereco).host}
              </a>
            ) : (
              "O endereço público ainda não foi ligado no servidor."
            )}
          </p>
        </div>
        <Botao
          peso={publicada ? "secundario" : "primario"}
          disabled={ocupado || mudou || !versao}
          onClick={publicar}
        >
          {publicada ? "Tirar do ar" : "Publicar cardápio"}
        </Botao>
      </div>
      {(mudou || !versao) && !publicada && (
        <p className={comum.legenda}>Salve as mudanças antes de publicar.</p>
      )}
      <div className={painel.painel}>
        <nav aria-label="Partes do cardápio" className={painel.menu}>
          {ABAS.map((nome) => (
            <button
              key={nome}
              type="button"
              aria-pressed={aba === nome}
              onClick={() => setAba(nome)}
            >
              {nome}
            </button>
          ))}
        </nav>
        <section className={painel.conteudo} aria-label={aba}>
          {aba === "Loja" && (
            <DadosDaLoja config={config} alterar={alterar}>
              <ItemDaVitrine
                chave={CHAVE_LOGO}
                nome="Logo"
                detalhe="Aparece no topo do cardápio"
                item={loja.vitrine.find((v) => v.chave === CHAVE_LOGO)}
                semTexto
              />
            </DadosDaLoja>
          )}
          {aba === "Horários" && <Horarios config={config} alterar={alterar} />}
          {aba === "Entrega e pagamento" && (
            <Atendimento
              config={config}
              alterar={alterar}
              areasAtivas={loja.areasAtivas}
              minimo={minimo}
              aoMudarMinimo={(v) => {
                setOk("");
                setMinimo(v);
              }}
            />
          )}
          {aba === "Vitrine" && (
            <Vitrine config={config} alterar={alterar} loja={loja} />
          )}
          {aba === "Fotos e textos" && (
            <VitrineDoCardapio loja={loja} trazer={trazer} />
          )}
          {(aba !== "Fotos e textos" || mudou) && (
            <div className={styles.salvar}>
              {erro ? (
                <p role="alert" className="text-bad">
                  {erro}
                </p>
              ) : ok ? (
                <p role="status" className="text-ok">
                  {ok}
                </p>
              ) : null}
              <Botao
                disabled={!mudou && versao > 0}
                carregando={ocupado}
                onClick={salvar}
              >
                Salvar mudanças
              </Botao>
            </div>
          )}
        </section>
      </div>
      {aba === "Fotos e textos" && !mudou && (erro || ok) && (
        <p role="status" className={erro ? styles.erro : styles.ok}>
          {erro || ok}
        </p>
      )}
    </div>
  );
}

type Parte = {
  config: ConfigLoja;
  alterar: (parte: Partial<ConfigLoja>) => void;
};

function DadosDaLoja({
  config,
  alterar,
  children,
}: Parte & { children: React.ReactNode }) {
  return (
    <>
      <h2>Como a loja aparece</h2>
      <div className={styles.campos}>
        <Campo
          rotulo="Nome da loja"
          value={config.nome}
          maxLength={80}
          onChange={(e) => alterar({ nome: e.target.value })}
        />
        <Campo
          rotulo="WhatsApp para o cliente falar com a loja"
          type="tel"
          inputMode="tel"
          value={config.whatsapp}
          maxLength={25}
          placeholder="84 99999-9999"
          ajuda="Aparece no cardápio e na página do pedido. Deixe vazio para não mostrar."
          onChange={(e) => alterar({ whatsapp: e.target.value })}
        />
        <Campo
          rotulo="Endereço para retirada"
          value={config.endereco}
          maxLength={200}
          onChange={(e) => alterar({ endereco: e.target.value })}
        />
      </div>
      <ul className={styles.vitrine}>{children}</ul>
    </>
  );
}

function Horarios({ config, alterar }: Parte) {
  const [dia, setDia] = useState("");
  const mudarDia = (
    n: number,
    parte: Partial<ConfigLoja["horarios"][number]>,
  ) =>
    alterar({
      horarios: config.horarios.map((d, i) =>
        i === n ? { ...d, ...parte } : d,
      ),
    });
  const segunda = config.horarios[1];
  return (
    <>
      <h2>Quando o cliente pode pedir</h2>
      <div>
        {SEMANA.map(([n, nome]) => {
          const d = config.horarios[n];
          return (
            <div key={n} className={styles.dia}>
              <label className={styles.marca}>
                <input
                  type="checkbox"
                  checked={d.aberto}
                  onChange={(e) => mudarDia(n, { aberto: e.target.checked })}
                />
                {nome}
              </label>
              {d.aberto ? (
                <div className={styles.horas}>
                  <input
                    type="time"
                    required
                    aria-label={`${nome}: abre`}
                    value={d.abre}
                    onChange={(e) => mudarDia(n, { abre: e.target.value })}
                  />
                  às
                  <input
                    type="time"
                    required
                    aria-label={`${nome}: fecha`}
                    value={d.fecha}
                    onChange={(e) => mudarDia(n, { fecha: e.target.value })}
                  />
                </div>
              ) : (
                <span>Fechado</span>
              )}
            </div>
          );
        })}
      </div>
      <div className={comum.acoes}>
        <Botao
          peso="secundario"
          tamanho="pequeno"
          onClick={() =>
            alterar({ horarios: config.horarios.map(() => ({ ...segunda })) })
          }
        >
          Repetir a segunda em todos os dias
        </Botao>
      </div>
      <p className={comum.legenda}>
        Se a loja fecha depois da meia-noite, informe a hora normal. Por
        exemplo: 18:00 às 01:00.
      </p>
      <h2>Dias em que a loja não abre</h2>
      <form
        className={styles.data}
        onSubmit={(e) => {
          e.preventDefault();
          if (dia && !config.fechamentos.includes(dia))
            alterar({ fechamentos: [...config.fechamentos, dia].sort() });
          setDia("");
        }}
      >
        <label>
          Data
          <input
            type="date"
            required
            value={dia}
            onChange={(e) => setDia(e.target.value)}
          />
        </label>
        <Botao type="submit" peso="secundario">
          Adicionar data
        </Botao>
      </form>
      {config.fechamentos.length > 0 && (
        <ul className={styles.fichas}>
          {config.fechamentos.map((d) => (
            <li key={d}>
              {diaNaTela(d)}
              <button
                type="button"
                className={styles.icone}
                aria-label={`Tirar ${diaNaTela(d)}`}
                onClick={() =>
                  alterar({
                    fechamentos: config.fechamentos.filter((x) => x !== d),
                  })
                }
              >
                <Icone nome="fechar" tamanho={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Atendimento({
  config,
  alterar,
  areasAtivas,
  minimo,
  aoMudarMinimo,
}: Parte & {
  areasAtivas: number;
  minimo: string;
  aoMudarMinimo: (valor: string) => void;
}) {
  return (
    <>
      <h2>Como o cliente recebe</h2>
      <label className={styles.marca}>
        <input
          type="checkbox"
          checked={config.aceitaEntrega}
          onChange={(e) => alterar({ aceitaEntrega: e.target.checked })}
        />
        Entrega
      </label>
      <div className={painel.linha}>
        <div>
          <h3>Bairros e taxas</h3>
          <p>
            {areasAtivas
              ? `${areasAtivas} ${areasAtivas === 1 ? "área ativa" : "áreas ativas"}. O cliente escolhe o bairro e vê a taxa da área dele.`
              : "Nenhuma área ativa. Cadastre os bairros e a taxa de cada área para aceitar entrega."}
          </p>
        </div>
        <Link className={comum.link} href="/pdv/entregas/areas">
          Abrir áreas de entrega
        </Link>
      </div>
      <label className={styles.marca}>
        <input
          type="checkbox"
          checked={config.aceitaRetirada}
          onChange={(e) => alterar({ aceitaRetirada: e.target.checked })}
        />
        Retirada na loja
      </label>
      <div className={`${styles.campos} ${styles.dupla}`}>
        <Campo
          rotulo="Tempo para retirar, em minutos"
          type="number"
          min={5}
          max={240}
          value={config.retiradaMinutos || ""}
          onChange={(e) => alterar({ retiradaMinutos: Number(e.target.value) })}
        />
        <Campo
          rotulo="Pedido mínimo, em reais"
          inputMode="decimal"
          value={minimo}
          ajuda="Sem contar a entrega. Use 0 para não exigir."
          onChange={(e) => aoMudarMinimo(e.target.value)}
        />
      </div>
      <h2>Como o cliente paga, na entrega ou na retirada</h2>
      <div className={comum.acoes}>
        {FORMAS_ONLINE.map((f) => (
          <label key={f} className={styles.marca}>
            <input
              type="checkbox"
              checked={config.formas.includes(f)}
              onChange={(e) =>
                alterar({
                  formas: FORMAS_ONLINE.filter((x) =>
                    x === f ? e.target.checked : config.formas.includes(x),
                  ),
                })
              }
            />
            {nomeBonito(NOME_FORMA[f])}
          </label>
        ))}
      </div>
    </>
  );
}

const trocar = <T,>(lista: T[], a: number, b: number) =>
  lista.map((x, i) => (i === a ? lista[b] : i === b ? lista[a] : x));
function Mover({
  nome,
  posicao,
  total,
  aoMover,
}: {
  nome: string;
  posicao: number;
  total: number;
  aoMover: (destino: number) => void;
}) {
  return (
    <>
      <button
        type="button"
        className={`${styles.icone} ${styles.subir}`}
        aria-label={`Subir ${nome}`}
        disabled={posicao === 0}
        onClick={() => aoMover(posicao - 1)}
      >
        <Icone nome="seta-baixo" tamanho={18} />
      </button>
      <button
        type="button"
        className={styles.icone}
        aria-label={`Descer ${nome}`}
        disabled={posicao === total - 1}
        onClick={() => aoMover(posicao + 1)}
      >
        <Icone nome="seta-baixo" tamanho={18} />
      </button>
    </>
  );
}

function Vitrine({ config, alterar, loja }: Parte & { loja: ConfigOnline }) {
  const [produtoId, setProdutoId] = useState("");
  const [opcaoId, setOpcaoId] = useState("");
  const produtos = new Map(loja.produtos.map((p) => [p.id, p]));
  const opcoes = (id: string) =>
    produtos
      .get(id)
      ?.grupos.filter((g) => g.minimo > 0)
      .flatMap((g) => g.opcoes) ?? [];
  const categorias = categoriasDaLoja(loja.produtos, config.categorias);
  const nomeDoDestaque = (d: ConfigLoja["destaques"][number]) => {
    const p = produtos.get(d.produtoId);
    const o = opcoes(d.produtoId).find((x) => x.id === d.opcaoId);
    if (!p || (d.opcaoId && !o))
      return {
        nome: "Saiu do catálogo",
        detalhe: "Não aparece para o cliente",
      };
    return o
      ? { nome: nomeBonito(o.nome), detalhe: nomeBonito(p.nome) }
      : { nome: nomeBonito(p.nome), detalhe: p.categoria };
  };
  return (
    <>
      <h2>As mais pedidas</h2>
      <p className={comum.legenda}>
        Aparecem primeiro no cardápio. Escolha até 12, na ordem em que o cliente
        deve ver.
      </p>
      {config.destaques.length > 0 && (
        <ol className={styles.ordem}>
          {config.destaques.map((d, i) => {
            const { nome, detalhe } = nomeDoDestaque(d);
            return (
              <li key={`${d.produtoId}:${d.opcaoId}`}>
                <span>
                  {nome}
                  <small>{detalhe}</small>
                </span>
                <Mover
                  nome={nome}
                  posicao={i}
                  total={config.destaques.length}
                  aoMover={(j) =>
                    alterar({ destaques: trocar(config.destaques, i, j) })
                  }
                />
                <button
                  type="button"
                  className={styles.icone}
                  aria-label={`Tirar ${nome}`}
                  onClick={() =>
                    alterar({
                      destaques: config.destaques.filter((x) => x !== d),
                    })
                  }
                >
                  <Icone nome="fechar" tamanho={16} />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {config.destaques.length < 12 && (
        <form
          className={styles.escolha}
          onSubmit={(e) => {
            e.preventDefault();
            const novo = { produtoId, opcaoId: opcaoId || null };
            if (
              !config.destaques.some(
                (d) =>
                  d.produtoId === novo.produtoId && d.opcaoId === novo.opcaoId,
              )
            )
              alterar({ destaques: [...config.destaques, novo] });
            setOpcaoId("");
          }}
        >
          <label>
            Produto
            <select
              required
              value={produtoId}
              onChange={(e) => {
                setProdutoId(e.target.value);
                setOpcaoId("");
              }}
            >
              <option value="">Escolha o produto</option>
              {loja.produtos.map((p) => (
                <option key={p.id} value={p.id}>
                  {nomeBonito(p.nome)}
                </option>
              ))}
            </select>
          </label>
          {opcoes(produtoId).length > 0 && (
            <label>
              Sabor
              <select
                value={opcaoId}
                onChange={(e) => setOpcaoId(e.target.value)}
              >
                <option value="">Sem sabor escolhido</option>
                {opcoes(produtoId).map((o) => (
                  <option key={o.id} value={o.id}>
                    {nomeBonito(o.nome)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Botao type="submit" peso="secundario">
            Adicionar
          </Botao>
        </form>
      )}
      <h2>Ordem das categorias</h2>
      <p className={comum.legenda}>
        Desmarque o que não deve aparecer no cardápio online. O caixa continua
        vendendo tudo.
      </p>
      <ol className={styles.ordem}>
        {categorias.map((c, i) => (
          <li key={c.nome}>
            <label className={styles.marca}>
              <input
                type="checkbox"
                checked={c.visivel}
                onChange={(e) =>
                  alterar({
                    categorias: categorias.map((x) =>
                      x.nome === c.nome
                        ? { ...x, visivel: e.target.checked }
                        : x,
                    ),
                  })
                }
              />
              {c.nome}
            </label>
            <Mover
              nome={c.nome}
              posicao={i}
              total={categorias.length}
              aoMover={(j) => alterar({ categorias: trocar(categorias, i, j) })}
            />
          </li>
        ))}
      </ol>
    </>
  );
}
