/**
 * Edição de conteúdo pelo painel.
 *
 * Duas partes, ambas puras:
 *   - aplicarSecao: transforma os campos de um formulário em uma nova configuração;
 *   - validarConfiguracao: confere a configuração inteira antes de publicar.
 *
 * Nada é publicado sem passar pela validação: é ela que impede link perigoso,
 * horário impossível ou loja sem identificador de irem para a página pública.
 */
import {
  MODELOS_PADRAO,
  ROTULO_AVISO,
  TIPOS_DE_AVISO,
  validarHoraDoLembrete,
  validarModelo,
  type TipoDeAviso,
} from "./avisos";
import { minutos } from "./horarios";
import {
  ICONES_DE_BOTAO,
  type Avaliacao,
  type BotaoLivre,
  type ConfiguracaoDoSite,
  type DataEspecial,
  type Destaque,
  type HorarioDia,
  type Intervalo,
  type Loja,
  type MensagemMascote,
  type Mesa,
  type PostInstagram,
  type RegrasDeReserva,
  type Servico,
} from "./types";
import { errosDoRastreamento } from "./rastreamento";
import { urlSegura } from "./url";
import { lerOpcoes, lerPreco } from "./vitrine";

export type Campos = Record<string, string>;
export type Resultado =
  { ok: true; cfg: ConfiguracaoDoSite } | { ok: false; erros: string[] };

const SERVICOS: Servico[] = ["salao", "delivery", "retirada"];
const ROTULO_SERVICO: Record<Servico, string> = {
  salao: "salão",
  delivery: "delivery",
  retirada: "retirada",
};
export const DIAS_DA_SEMANA = [
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
];
const t = (c: Campos, k: string) => (c[k] ?? "").trim();
const opcional = (c: Campos, k: string) => t(c, k) || undefined;
const marcado = (c: Campos, k: string) => c[k] === "sim";
const linhasDeTexto = (v: string) =>
  v
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
const inteiro = (v: string) => (/^\d+$/.test(v) ? Number(v) : NaN);

/** "18:00", "18h", "18h30" ou "18" viram "18:00" / "18:30". Inválido devolve null. */
export function lerHora(v: string): string | null {
  const m = /^(\d{1,2})(?:[:h](\d{2})?)?$/i.exec(v.trim());
  if (!m) return null;
  const hora = `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
  return minutos(hora) == null ? null : hora;
}

/**
 * "18:00-23:00" ou "11h às 14h e 18h às 23h" viram intervalos.
 * Vazio = serviço não funciona. Texto que não dá para ler devolve null.
 */
export function lerIntervalos(v: string): Intervalo[] | null {
  const texto = v.trim();
  if (!texto) return [];
  const out: Intervalo[] = [];
  for (const parte of texto.split(/\s*(?:,|;|\be\b)\s*/i).filter(Boolean)) {
    const m = /^(.+?)\s*(?:-|–|às|as|até|ate|a)\s*(.+)$/i.exec(parte.trim());
    const abre = m && lerHora(m[1]);
    const fecha = m && lerHora(m[2]);
    if (!abre || !fecha || abre === fecha) return null;
    out.push({ abre, fecha });
  }
  return out;
}

export const escreverIntervalos = (l: Intervalo[] | undefined) =>
  (l ?? []).map((i) => `${i.abre}-${i.fecha}`).join(", ");

/** Linhas de um formulário repetido: campos "prefixo.0.nome", "prefixo.1.nome"... */
export function linhas(
  c: Campos,
  prefixo: string,
  /** Campos que já vêm com valor padrão (seletores) e por isso não provam que a linha foi preenchida. */
  semPeso: string[] = [],
): Campos[] {
  const porIndice = new Map<number, Campos>();
  for (const [k, v] of Object.entries(c)) {
    if (!k.startsWith(`${prefixo}.`)) continue;
    const [i, ...resto] = k.slice(prefixo.length + 1).split(".");
    if (!/^\d+$/.test(i) || !resto.length) continue;
    const linha = porIndice.get(Number(i)) ?? {};
    linha[resto.join(".")] = v;
    porIndice.set(Number(i), linha);
  }
  return [...porIndice.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, l]) => l)
    .filter(
      (l) =>
        l.remover !== "sim" &&
        Object.entries(l).some(
          ([k, v]) => k !== "remover" && !semPeso.includes(k) && v.trim(),
        ),
    );
}

const slug = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

function idLivre(base: string, usados: string[]): string {
  const raiz = slug(base) || "item";
  let id = raiz;
  for (let n = 2; usados.includes(id); n++) id = `${raiz}-${n}`;
  return id;
}

// ── Seções ─────────────────────────────────────────────────────────────────

function lerLoja(atual: Loja, c: Campos, erros: string[]): Loja {
  const horarios: HorarioDia[] = [];
  for (let dia = 0; dia < 7; dia++) {
    const h: HorarioDia = { dia };
    for (const s of SERVICOS) {
      const lido = lerIntervalos(t(c, `horarios.${dia}.${s}`));
      if (lido === null)
        erros.push(
          `Horário de ${ROTULO_SERVICO[s]} de ${DIAS_DA_SEMANA[dia]}: não entendi "${t(c, `horarios.${dia}.${s}`)}". Use, por exemplo, 18:00-23:00.`,
        );
      else if (lido.length) h[s] = lido;
    }
    if (SERVICOS.some((s) => h[s])) horarios.push(h);
  }

  const datasEspeciais: DataEspecial[] = linhas(c, "datas", ["tipo"]).map(
    (l, i) => {
      const d: DataEspecial = {
        data: t(l, "data"),
        tipo: l.tipo === "horario" ? "horario" : "fechado",
        mensagem: opcional(l, "mensagem"),
      };
      if (d.tipo === "horario") {
        for (const s of SERVICOS) {
          const lido = lerIntervalos(t(l, s));
          if (lido === null)
            erros.push(
              `Data especial ${i + 1}: não entendi o horário de ${ROTULO_SERVICO[s]}.`,
            );
          else if (lido.length) d[s] = lido;
        }
      }
      return d;
    },
  );

  const mesas: Mesa[] = linhas(c, "mesas").map((l) => ({
    id: t(l, "id"),
    lugares: inteiro(t(l, "lugares")),
    ambiente: opcional(l, "ambiente"),
    juntaCom: t(l, "juntaCom")
      ? t(l, "juntaCom")
          .split(/[,;\s]+/)
          .filter(Boolean)
      : undefined,
  }));

  const num = (k: string, padrao: number) =>
    t(c, k) === "" ? padrao : inteiro(t(c, k));
  const base = atual.reservas;
  const reservas: RegrasDeReserva | undefined =
    marcado(c, "reservas.ativa") || mesas.length || base
      ? {
          ativa: marcado(c, "reservas.ativa"),
          mesas,
          duracaoMin: num("reservas.duracaoMin", base?.duracaoMin ?? 90),
          intervaloMin: num("reservas.intervaloMin", base?.intervaloMin ?? 15),
          passoMin: num("reservas.passoMin", base?.passoMin ?? 30),
          antecedenciaMinMin: num(
            "reservas.antecedenciaMinMin",
            base?.antecedenciaMinMin ?? 60,
          ),
          antecedenciaMaxDias: num(
            "reservas.antecedenciaMaxDias",
            base?.antecedenciaMaxDias ?? 30,
          ),
          grupoMaximo: num("reservas.grupoMaximo", base?.grupoMaximo ?? 12),
          toleranciaMin: num(
            "reservas.toleranciaMin",
            base?.toleranciaMin ?? 15,
          ),
          limiteSimultaneo:
            t(c, "reservas.limiteSimultaneo") === ""
              ? undefined
              : inteiro(t(c, "reservas.limiteSimultaneo")),
          // janelas próprias e bloqueios do arquivo não são editados aqui: ficam como estão
          janelas: base?.janelas,
          bloqueios: base?.bloqueios,
        }
      : undefined;

  const pedido = t(c, "canais.pedido.url");
  const tipos = ["cardapioweb", "ifood", "whatsapp", "outro"] as const;
  const tipo = tipos.find((x) => x === c["canais.pedido.tipo"]) ?? "outro";
  const zap = t(c, "canais.whatsapp.numero").replace(/\D/g, "");
  const ate = t(c, "pausa.ate");
  return {
    ...atual,
    nome: t(c, "nome"),
    regiao: opcional(c, "regiao"),
    foto: opcional(c, "foto"),
    selo: opcional(c, "selo"),
    inauguracao: t(c, "inauguracao") ? inteiro(t(c, "inauguracao")) : undefined,
    servicos: linhasDeTexto(c.servicos ?? "").flatMap((l) =>
      l
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
    nota: t(c, "nota") ? Number(t(c, "nota").replace(",", ".")) : undefined,
    avaliacoes: t(c, "avaliacoes") ? inteiro(t(c, "avaliacoes")) : undefined,
    fusoHorario: t(c, "fusoHorario") || atual.fusoHorario,
    horarios,
    datasEspeciais: datasEspeciais.length ? datasEspeciais : undefined,
    pausa:
      marcado(c, "pausa.ativa") || t(c, "pausa.mensagem")
        ? {
            ativa: marcado(c, "pausa.ativa"),
            ate: ate ? ate : undefined,
            mensagem: opcional(c, "pausa.mensagem"),
          }
        : undefined,
    canais: {
      pedido: pedido ? { tipo, url: pedido } : undefined,
      mapa: opcional(c, "canais.mapa"),
      whatsapp: zap
        ? { numero: zap, mensagem: opcional(c, "canais.whatsapp.mensagem") }
        : undefined,
    },
    chaveMetricas: opcional(c, "chaveMetricas") ?? atual.chaveMetricas,
    reservas,
  };
}

const GATILHOS = ["inicio", "secao", "loja_aberta"] as const;

/** Aplica os campos de uma seção sobre a configuração atual e valida o resultado inteiro. */
export function aplicarSecao(
  atual: ConfiguracaoDoSite,
  secao: string,
  c: Campos,
): Resultado {
  const cfg: ConfiguracaoDoSite = structuredClone(atual);
  const erros: string[] = [];

  switch (secao) {
    case "marca":
      cfg.marca = {
        nome: t(c, "nome"),
        slogan: opcional(c, "slogan"),
        logo: opcional(c, "logo"),
      };
      cfg.tema = {
        fundo: t(c, "fundo"),
        fundoEscuro: t(c, "fundoEscuro"),
        destaque: t(c, "destaque"),
        destaqueEscuro: opcional(c, "destaqueEscuro"),
      };
      cfg.redes = { instagram: opcional(c, "instagram") };
      cfg.barraFixa = marcado(c, "barraFixa");
      cfg.demonstracao = marcado(c, "demonstracao");
      break;
    case "heroi":
      cfg.heroi = {
        foto: opcional(c, "foto"),
        titulo: opcional(c, "titulo"),
        destaque: opcional(c, "destaque"),
        frase: opcional(c, "frase"),
      };
      cfg.textos = {
        chamada: t(c, "chamada"),
        tituloLojas: t(c, "tituloLojas"),
        tituloAvaliacoes: t(c, "tituloAvaliacoes"),
        subAvaliacoes: opcional(c, "subAvaliacoes"),
        tituloInstagram: t(c, "tituloInstagram"),
      };
      break;
    case "apoio": {
      const item = (p: string, exigeLink: boolean) => {
        const titulo = t(c, `${p}.titulo`);
        const link = t(c, `${p}.link`);
        if (!titulo || (exigeLink && !link)) return undefined;
        return { titulo, sub: opcional(c, `${p}.sub`), link };
      };
      const reserva = item("reserva", false);
      cfg.apoio = {
        trabalhe: item("trabalhe", true),
        reserva: reserva
          ? { ...reserva, link: reserva.link || undefined }
          : undefined,
        sac: item("sac", true),
        sugestoes: t(c, "sugestoes.titulo")
          ? {
              mostrar: marcado(c, "sugestoes.mostrar"),
              titulo: t(c, "sugestoes.titulo"),
              sub: opcional(c, "sugestoes.sub"),
            }
          : undefined,
      };
      cfg.diasFechados = [
        ...new Set(linhasDeTexto(c.diasFechados ?? "")),
      ].sort();
      break;
    }
    case "avaliacoes": {
      const usados: string[] = [];
      cfg.avaliacoes = linhas(c, "avaliacoes").map((l, i): Avaliacao => {
        const id = t(l, "id") || idLivre(`a-${t(l, "autor")}`, usados);
        usados.push(id);
        return {
          id,
          autor: t(l, "autor"),
          lojaId: opcional(l, "lojaId"),
          nota: t(l, "nota") ? inteiro(t(l, "nota")) : undefined,
          texto: t(l, "texto"),
          data: opcional(l, "data"),
          ordem: i,
          // mantém a ordem da tela: a página mostra primeiro o maior valor
          atualizadoEm: String(9999 - i).padStart(4, "0"),
        };
      });
      break;
    }
    case "instagram":
      cfg.instagram = linhas(c, "instagram").map((l): PostInstagram => ({
        imagem: t(l, "imagem"),
        link: t(l, "link"),
        legenda: opcional(l, "legenda"),
      }));
      break;
    case "rastreamento": {
      const codigo = (k: string) => t(c, k).toUpperCase() || undefined;
      cfg.rastreamento = {
        pixel: codigo("pixel"),
        ga4: codigo("ga4"),
        gtm: codigo("gtm"),
      };
      break;
    }
    case "vitrine": {
      const usados: string[] = [];
      cfg.vitrine = {
        titulo: t(c, "titulo"),
        itens: linhas(c, "itens").map((l): Destaque => {
          const id = t(l, "id") || idLivre(`d-${t(l, "titulo")}`, usados);
          usados.push(id);
          const preco = (k: string) =>
            t(l, k) ? lerPreco(t(l, k)) : undefined;
          return {
            id,
            foto: t(l, "foto"),
            titulo: t(l, "titulo"),
            descricao: opcional(l, "descricao"),
            preco: preco("preco"),
            precoAntes: preco("precoAntes"),
            link: opcional(l, "link"),
            dias: [0, 1, 2, 3, 4, 5, 6].filter((d) => marcado(l, `dia${d}`)),
            ate: opcional(l, "ate"),
            oculto: marcado(l, "oculto") || undefined,
          };
        }),
      };
      break;
    }
    case "botoes": {
      const usados: string[] = [];
      cfg.botoes = linhas(c, "botoes", ["icone"]).map((l): BotaoLivre => {
        const id = t(l, "id") || idLivre(`b-${t(l, "titulo")}`, usados);
        usados.push(id);
        return {
          id,
          titulo: t(l, "titulo"),
          sub: opcional(l, "sub"),
          icone: ICONES_DE_BOTAO.find((i) => i === l.icone) ?? "link",
          opcoes: lerOpcoes(l.opcoes ?? "", t(l, "titulo")),
        };
      });
      break;
    }
    case "mascote": {
      const usados: string[] = [];
      cfg.mascote = {
        nome: t(c, "nome"),
        mensagens: linhas(c, "mensagens", ["gatilho", "secao"]).map(
          (l): MensagemMascote => {
            const id = t(l, "id") || idLivre(`m-${t(l, "texto")}`, usados);
            usados.push(id);
            const gatilho =
              GATILHOS.find((g) => g === l.gatilho) ?? ("inicio" as const);
            return {
              id,
              texto: t(l, "texto"),
              gatilho,
              secao: gatilho === "secao" ? opcional(l, "secao") : undefined,
              prioridade: t(l, "prioridade")
                ? inteiro(t(l, "prioridade"))
                : undefined,
            };
          },
        ),
      };
      break;
    }
    case "vagas":
      cfg.vagas = {
        ativa: marcado(c, "ativa"),
        titulo: t(c, "titulo"),
        texto: opcional(c, "texto"),
        cargos: linhasDeTexto(c.cargos ?? ""),
        turnos: linhasDeTexto(c.turnos ?? ""),
        consentimento: t(c, "consentimento"),
      };
      cfg.reservas = {
        titulo: t(c, "reservas.titulo"),
        sub: opcional(c, "reservas.sub"),
        motivos: linhasDeTexto(c["reservas.motivos"] ?? ""),
        combinados: linhasDeTexto(c["reservas.combinados"] ?? ""),
      };
      break;
    case "indicadores": {
      // Desmarcar não apaga uma fonte vinda do arquivo de partida (previsão, demonstração).
      if (marcado(c, "medir")) cfg.metricas.fonte = "pedidos";
      else if (cfg.metricas.fonte === "pedidos") cfg.metricas.fonte = "nenhuma";
      cfg.metricas.baixaNaEntrega = marcado(c, "baixaNaEntrega");
      break;
    }
    case "avisos": {
      const ativos: Partial<Record<TipoDeAviso, boolean>> = {};
      const modelos: Partial<Record<TipoDeAviso, string>> = {};
      for (const tipo of TIPOS_DE_AVISO) {
        ativos[tipo] = marcado(c, `ativos.${tipo}`);
        const texto = t(c, `modelos.${tipo}`);
        // texto igual ao padrão não é guardado: assim o padrão pode melhorar depois
        if (texto && texto !== MODELOS_PADRAO[tipo]) modelos[tipo] = texto;
      }
      const horaBruta = t(c, "horaDoLembrete");
      const hora = horaBruta ? lerHora(horaBruta) : null;
      if (horaBruta && !hora)
        erros.push(
          'Hora do lembrete: não entendi "' +
            horaBruta +
            '". Use, por exemplo, 10:00.',
        );
      cfg.avisos = { ativos, modelos, horaDoLembrete: hora ?? undefined };
      break;
    }
    case "loja": {
      const i = cfg.lojas.findIndex((l) => l.id === c.id);
      if (i < 0) return { ok: false, erros: ["Loja não encontrada."] };
      cfg.lojas[i] = lerLoja(cfg.lojas[i], c, erros);
      break;
    }
    case "lojaNova": {
      const nome = t(c, "nome");
      if (!nome) return { ok: false, erros: ["Dê um nome à nova loja."] };
      cfg.lojas.push({
        id: idLivre(
          nome,
          cfg.lojas.map((l) => l.id),
        ),
        nome,
        servicos: [],
        fusoHorario: cfg.lojas[0]?.fusoHorario ?? "America/Fortaleza",
        horarios: [],
        canais: {},
      });
      break;
    }
    case "lojaRemover": {
      if (!marcado(c, "confirmo"))
        return {
          ok: false,
          erros: ["Marque a caixa para confirmar a remoção da loja."],
        };
      if (!cfg.lojas.some((l) => l.id === c.id))
        return { ok: false, erros: ["Loja não encontrada."] };
      cfg.lojas = cfg.lojas.filter((l) => l.id !== c.id);
      cfg.avaliacoes = cfg.avaliacoes.map((a) =>
        a.lojaId === c.id ? { ...a, lojaId: undefined } : a,
      );
      break;
    }
    case "lojaOrdem": {
      const i = cfg.lojas.findIndex((l) => l.id === c.id);
      const j = c.sentido === "subir" ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= cfg.lojas.length)
        return { ok: false, erros: ["Não dá para mover essa loja."] };
      [cfg.lojas[i], cfg.lojas[j]] = [cfg.lojas[j], cfg.lojas[i]];
      break;
    }
    default:
      return { ok: false, erros: ["Seção desconhecida."] };
  }

  erros.push(...validarConfiguracao(cfg));
  return erros.length ? { ok: false, erros } : { ok: true, cfg };
}

// ── Validação ──────────────────────────────────────────────────────────────

const COR = /^#[0-9a-f]{6}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const dataOk = (d: string) => {
  const t = DATA.test(d) ? Date.parse(`${d}T12:00:00Z`) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
};
const curto = (v: string | undefined, max: number) => (v ?? "").length <= max;

function fusoOk(f: string): boolean {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: f });
    return true;
  } catch {
    return false;
  }
}

function conferirIntervalos(
  l: Intervalo[] | undefined,
  onde: string,
  erros: string[],
) {
  const js = (l ?? []).map((i) => {
    const a = minutos(i.abre);
    const b = minutos(i.fecha);
    return a == null || b == null ? null : { a, b: b <= a ? b + 1440 : b };
  });
  if (js.some((j) => !j)) return void erros.push(`${onde}: horário inválido.`);
  const ord = (js as { a: number; b: number }[]).sort((x, y) => x.a - y.a);
  for (let i = 1; i < ord.length; i++)
    if (ord[i].a < ord[i - 1].b)
      erros.push(`${onde}: os intervalos se sobrepõem.`);
}

/** Confere a configuração inteira. Lista vazia = pode publicar. */
export function validarConfiguracao(cfg: ConfiguracaoDoSite): string[] {
  const e: string[] = [];
  const url = (v: string | undefined, onde: string, relativa = true) => {
    if (v && (!urlSegura(v, relativa) || v.length > 500))
      e.push(
        `${onde}: o endereço precisa começar com https://${relativa ? " ou ser um caminho do próprio site, começando com /" : ""}.`,
      );
  };
  const texto = (v: string | undefined, max: number, onde: string) => {
    if (!curto(v, max)) e.push(`${onde}: no máximo ${max} caracteres.`);
  };

  if (!cfg.marca.nome) e.push("Marca: o nome é obrigatório.");
  texto(cfg.marca.nome, 60, "Nome da marca");
  texto(cfg.marca.slogan, 80, "Slogan");
  url(cfg.marca.logo, "Logo");
  for (const [k, rot] of [
    ["fundo", "Cor dos cartões"],
    ["fundoEscuro", "Cor de fundo"],
    ["destaque", "Cor de destaque"],
  ] as const)
    if (!COR.test(cfg.tema[k])) e.push(`${rot}: use o formato #rrggbb.`);
  if (cfg.tema.destaqueEscuro && !COR.test(cfg.tema.destaqueEscuro))
    e.push("Cor de destaque escura: use o formato #rrggbb.");
  url(cfg.redes.instagram, "Instagram", false);

  url(cfg.heroi?.foto, "Foto do banner");
  texto(cfg.heroi?.titulo, 60, "Título do banner");
  texto(cfg.heroi?.destaque, 60, "Destaque do banner");
  texto(cfg.heroi?.frase, 120, "Frase do banner");
  for (const [k, rot] of [
    ["chamada", "Texto do botão de pedido"],
    ["tituloLojas", "Título das lojas"],
    ["tituloAvaliacoes", "Título das avaliações"],
    ["tituloInstagram", "Título do Instagram"],
  ] as const) {
    if (!cfg.textos[k]) e.push(`${rot}: é obrigatório.`);
    texto(cfg.textos[k], 60, rot);
  }
  texto(cfg.textos.subAvaliacoes, 100, "Subtítulo das avaliações");

  for (const [item, rot] of [
    [cfg.apoio.trabalhe, "Trabalhe com a gente"],
    [cfg.apoio.reserva, "Reserve sua mesa"],
    [cfg.apoio.sac, "SAC"],
  ] as const) {
    if (!item) continue;
    texto(item.titulo, 60, `${rot}: título`);
    texto(item.sub, 80, `${rot}: subtítulo`);
    url(item.link, `${rot}: link`);
  }
  texto(cfg.apoio.sugestoes?.titulo, 60, "Sugestões: título");
  texto(cfg.apoio.sugestoes?.sub, 80, "Sugestões: subtítulo");
  for (const d of cfg.diasFechados)
    if (!dataOk(d))
      e.push(`Dias fechados: "${d}" não é uma data (use AAAA-MM-DD).`);
  if (cfg.diasFechados.length > 60)
    e.push("Dias fechados: no máximo 60 datas.");

  if (cfg.lojas.length > 30) e.push("No máximo 30 lojas.");
  const ids = new Set<string>();
  for (const l of cfg.lojas) {
    const em = `Loja ${l.nome || l.id}`;
    if (!/^[a-z0-9-]{1,40}$/.test(l.id))
      e.push(`${em}: identificador inválido.`);
    if (ids.has(l.id)) e.push(`${em}: identificador repetido.`);
    ids.add(l.id);
    if (!l.nome) e.push("Loja: o nome é obrigatório.");
    texto(l.nome, 40, `${em}: nome`);
    texto(l.regiao, 40, `${em}: região`);
    texto(l.selo, 20, `${em}: selo`);
    url(l.foto, `${em}: foto`);
    if (
      l.inauguracao != null &&
      !(l.inauguracao >= 1900 && l.inauguracao <= 2100)
    )
      e.push(`${em}: ano de inauguração inválido.`);
    if (l.nota != null && !(l.nota >= 1 && l.nota <= 5))
      e.push(`${em}: a nota vai de 1 a 5.`);
    if (
      l.avaliacoes != null &&
      !(Number.isInteger(l.avaliacoes) && l.avaliacoes >= 0)
    )
      e.push(`${em}: quantidade de avaliações inválida.`);
    if (l.servicos.length > 20 || l.servicos.some((s) => s.length > 30))
      e.push(`${em}: até 20 serviços, com até 30 caracteres cada.`);
    if (!fusoOk(l.fusoHorario)) e.push(`${em}: fuso horário desconhecido.`);
    const dias = new Set<number>();
    for (const h of l.horarios) {
      if (!(h.dia >= 0 && h.dia <= 6) || dias.has(h.dia))
        e.push(`${em}: dia da semana inválido ou repetido.`);
      dias.add(h.dia);
      for (const s of SERVICOS)
        conferirIntervalos(
          h[s],
          `${em}, ${DIAS_DA_SEMANA[h.dia] ?? "?"}, ${ROTULO_SERVICO[s]}`,
          e,
        );
    }
    const datas = new Set<string>();
    for (const d of l.datasEspeciais ?? []) {
      if (!dataOk(d.data))
        e.push(`${em}: data especial inválida (${d.data || "vazia"}).`);
      if (datas.has(d.data))
        e.push(`${em}: data especial repetida (${d.data}).`);
      datas.add(d.data);
      texto(d.mensagem, 120, `${em}: mensagem da data especial`);
      if (d.tipo === "horario") {
        if (!SERVICOS.some((s) => d[s]?.length))
          e.push(
            `${em}: a data ${d.data} está como horário diferente, mas sem horário.`,
          );
        for (const s of SERVICOS)
          conferirIntervalos(d[s], `${em}, ${d.data}, ${ROTULO_SERVICO[s]}`, e);
      }
    }
    if ((l.datasEspeciais ?? []).length > 60)
      e.push(`${em}: no máximo 60 datas especiais.`);
    if (l.pausa?.ate && Number.isNaN(Date.parse(l.pausa.ate)))
      e.push(`${em}: data de fim da pausa inválida.`);
    texto(l.pausa?.mensagem, 120, `${em}: mensagem da pausa`);
    url(l.canais.pedido?.url, `${em}: link de pedido`, false);
    url(l.canais.mapa, `${em}: link do mapa`, false);
    const zap = l.canais.whatsapp?.numero ?? "";
    if (l.canais.whatsapp && !/^\d{10,13}$/.test(zap))
      e.push(`${em}: WhatsApp com DDD, só números.`);
    texto(l.canais.whatsapp?.mensagem, 200, `${em}: mensagem do WhatsApp`);

    const r = l.reservas;
    if (r) {
      const pos = (v: number, rot: string, min = 0, max = 10_000) => {
        if (!Number.isInteger(v) || v < min || v > max)
          e.push(`${em}, reservas: ${rot} inválido.`);
      };
      pos(r.duracaoMin, "tempo de mesa", 15, 600);
      pos(r.intervaloMin, "folga entre reservas", 0, 240);
      pos(r.passoMin, "passo dos horários", 5, 240);
      pos(r.antecedenciaMinMin, "antecedência mínima", 0, 10_080);
      pos(r.antecedenciaMaxDias, "antecedência máxima", 0, 365);
      pos(r.grupoMaximo, "grupo máximo", 1, 200);
      pos(r.toleranciaMin, "tolerância", 0, 240);
      if (r.limiteSimultaneo != null)
        pos(r.limiteSimultaneo, "limite de pessoas", 1, 5000);
      if (r.ativa && !r.mesas.length)
        e.push(`${em}: para aceitar reservas, cadastre ao menos uma mesa.`);
      if (r.mesas.length > 200) e.push(`${em}: no máximo 200 mesas.`);
      const mesas = new Set<string>();
      for (const m of r.mesas) {
        if (!/^[\w-]{1,12}$/.test(m.id))
          e.push(
            `${em}: nome de mesa inválido ("${m.id}"). Use letras e números, sem espaço.`,
          );
        if (mesas.has(m.id)) e.push(`${em}: mesa repetida (${m.id}).`);
        mesas.add(m.id);
        if (!Number.isInteger(m.lugares) || m.lugares < 1 || m.lugares > 50)
          e.push(`${em}, mesa ${m.id}: lugares de 1 a 50.`);
        texto(m.ambiente, 30, `${em}, mesa ${m.id}: ambiente`);
      }
      for (const m of r.mesas)
        for (const v of m.juntaCom ?? [])
          if (!mesas.has(v) || v === m.id)
            e.push(
              `${em}, mesa ${m.id}: não existe a mesa "${v}" para juntar.`,
            );
    }
  }

  if (cfg.avaliacoes.length > 60) e.push("No máximo 60 avaliações.");
  cfg.avaliacoes.forEach((a, i) => {
    const em = `Avaliação ${i + 1}`;
    if (!a.autor) e.push(`${em}: falta o nome.`);
    if (!a.texto) e.push(`${em}: falta o texto.`);
    texto(a.autor, 60, `${em}: nome`);
    texto(a.texto, 1200, `${em}: texto`);
    if (
      a.nota != null &&
      !(Number.isInteger(a.nota) && a.nota >= 1 && a.nota <= 5)
    )
      e.push(`${em}: a nota vai de 1 a 5.`);
    if (a.lojaId && !ids.has(a.lojaId)) e.push(`${em}: loja desconhecida.`);
    if (a.data && !dataOk(a.data.slice(0, 10))) e.push(`${em}: data inválida.`);
  });

  if (cfg.instagram.length > 12) e.push("No máximo 12 posts do Instagram.");
  cfg.instagram.forEach((p, i) => {
    const em = `Post ${i + 1}`;
    if (!p.imagem) e.push(`${em}: falta a imagem.`);
    url(p.imagem, `${em}: imagem`);
    if (!/^https:\/\/(www\.)?instagram\.com\//.test(p.link))
      e.push(`${em}: o link precisa ser do instagram.com.`);
    texto(p.legenda, 300, `${em}: legenda`);
  });

  e.push(...errosDoRastreamento(cfg.rastreamento));
  if (cfg.vitrine) {
    const { titulo, itens } = cfg.vitrine;
    if (itens.length && !titulo) e.push("Vitrine: falta o título.");
    texto(titulo, 60, "Título da vitrine");
    if (itens.length > 12) e.push("No máximo 12 itens na vitrine.");
    itens.forEach((d, i) => {
      const em = `Destaque ${d.titulo || i + 1}`;
      if (!d.titulo) e.push(`${em}: falta o nome.`);
      if (!d.foto) e.push(`${em}: falta a foto.`);
      url(d.foto, `${em}: foto`);
      url(d.link, `${em}: link`);
      texto(d.titulo, 60, `${em}: nome`);
      texto(d.descricao, 120, `${em}: descrição`);
      for (const p of [d.preco, d.precoAntes])
        if (p !== undefined && !(Number.isInteger(p) && p > 0 && p < 1e7))
          e.push(`${em}: escreva o preço como 39,90.`);
      if (d.precoAntes && !(d.preco && d.precoAntes > d.preco))
        e.push(`${em}: o preço cheio precisa ser maior que o preço.`);
      if (d.ate && !dataOk(d.ate)) e.push(`${em}: data inválida.`);
    });
  }
  const botoes = cfg.botoes ?? [];
  if (botoes.length > 20) e.push("No máximo 20 botões.");
  botoes.forEach((b, i) => {
    const em = `Botão ${b.titulo || i + 1}`;
    if (!b.titulo) e.push(`${em}: falta o texto.`);
    texto(b.titulo, 60, `${em}: texto`);
    texto(b.sub, 80, `${em}: subtítulo`);
    if (!b.opcoes.length) e.push(`${em}: falta o link.`);
    if (b.opcoes.length > 10) e.push(`${em}: no máximo 10 opções.`);
    for (const o of b.opcoes) {
      if (!o.nome) e.push(`${em}: uma das opções está sem nome.`);
      texto(o.nome, 60, `${em}: opção`);
      url(o.link || "vazio", `${em}: ${o.nome || "opção"}`);
    }
  });

  if (!cfg.mascote.nome) e.push("Mascote: o nome é obrigatório.");
  texto(cfg.mascote.nome, 30, "Nome do mascote");
  if (cfg.mascote.mensagens.length > 40)
    e.push("No máximo 40 falas do mascote.");
  cfg.mascote.mensagens.forEach((m, i) => {
    const em = `Fala ${i + 1}`;
    if (!m.texto) e.push(`${em}: falta o texto.`);
    texto(m.texto, 160, em);
    if (
      m.gatilho === "secao" &&
      !["lojas", "avaliacoes", "instagram"].includes(m.secao ?? "")
    )
      e.push(`${em}: escolha a parte da página.`);
    if (
      m.prioridade != null &&
      !(
        Number.isInteger(m.prioridade) &&
        m.prioridade >= 0 &&
        m.prioridade <= 99
      )
    )
      e.push(`${em}: prioridade de 0 a 99.`);
    const marcadores = [...m.texto.matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
    const validos = [
      "marca",
      "qtd_lojas",
      "primeira_loja",
      "primeiro_ano",
      "nota",
      "total",
      "total_mil",
      "loja",
      "ano",
      "regiao",
      "selo",
      "exclusivos",
    ];
    for (const k of marcadores)
      if (!validos.includes(k)) e.push(`${em}: não existe o marcador {${k}}.`);
  });

  if (cfg.vagas) {
    if (!cfg.vagas.titulo) e.push("Vagas: o título é obrigatório.");
    texto(cfg.vagas.titulo, 60, "Vagas: título");
    texto(cfg.vagas.texto, 300, "Vagas: texto");
    if (cfg.vagas.ativa && !cfg.vagas.cargos.length)
      e.push("Vagas: para receber candidaturas, cadastre ao menos um cargo.");
    if (
      cfg.vagas.cargos.length > 30 ||
      cfg.vagas.cargos.some((c) => c.length > 40)
    )
      e.push("Vagas: até 30 cargos, com até 40 caracteres cada.");
    if (
      cfg.vagas.turnos.length > 10 ||
      cfg.vagas.turnos.some((c) => c.length > 30)
    )
      e.push("Vagas: até 10 turnos, com até 30 caracteres cada.");
    if (cfg.vagas.consentimento.length < 20)
      e.push("Vagas: escreva o texto de autorização do uso dos dados.");
    texto(cfg.vagas.consentimento, 400, "Vagas: texto de autorização");
  }
  if (cfg.reservas) {
    if (!cfg.reservas.titulo) e.push("Reservas: o título é obrigatório.");
    texto(cfg.reservas.titulo, 60, "Reservas: título");
    if (
      cfg.reservas.motivos.length > 12 ||
      cfg.reservas.motivos.some((m) => m.length > 40)
    )
      e.push("Reservas: até 12 ocasiões, com até 40 caracteres cada.");
    if (
      cfg.reservas.combinados.length > 10 ||
      cfg.reservas.combinados.some((m) => m.length > 200)
    )
      e.push("Reservas: até 10 combinados, com até 200 caracteres cada.");
  }
  const erroDaHora = validarHoraDoLembrete(cfg.avisos?.horaDoLembrete);
  if (erroDaHora) e.push(`Hora do lembrete: ${erroDaHora}`);
  for (const tipo of TIPOS_DE_AVISO) {
    const erro = validarModelo(cfg.avisos?.modelos?.[tipo] ?? "");
    if (erro) e.push(`Aviso "${ROTULO_AVISO[tipo]}": ${erro}`);
  }
  return [...new Set(e)];
}

// ── Rascunho ───────────────────────────────────────────────────────────────

/** A ordem dos campos não conta: o banco devolve o JSON com eles em outra ordem. */
const emOrdem = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(emOrdem)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, x]) => [k, emOrdem(x)]),
        )
      : v;
const igual = (a: unknown, b: unknown) =>
  JSON.stringify(emOrdem(a)) === JSON.stringify(emOrdem(b));

/** O que mudou entre o que está no ar e o rascunho, em palavras de quem usa o painel. */
export function resumoDasMudancas(
  noAr: ConfiguracaoDoSite,
  rascunho: ConfiguracaoDoSite,
): string[] {
  const m: string[] = [];
  const mudou = (rotulo: string, ...pares: [unknown, unknown][]) => {
    if (pares.some(([a, b]) => !igual(a, b))) m.push(rotulo);
  };
  mudou(
    "Marca e cores",
    [noAr.marca, rascunho.marca],
    [noAr.tema, rascunho.tema],
    [noAr.redes, rascunho.redes],
    [noAr.barraFixa, rascunho.barraFixa],
    [noAr.demonstracao, rascunho.demonstracao],
  );
  mudou(
    "Banner e títulos",
    [noAr.heroi, rascunho.heroi],
    [noAr.textos, rascunho.textos],
  );
  const antes = new Map(noAr.lojas.map((l) => [l.id, l]));
  const depois = new Map(rascunho.lojas.map((l) => [l.id, l]));
  for (const l of rascunho.lojas) {
    const a = antes.get(l.id);
    if (!a) m.push(`Loja nova: ${l.nome}`);
    else if (!igual(a, l)) m.push(`Loja ${l.nome}`);
  }
  for (const l of noAr.lojas)
    if (!depois.has(l.id)) m.push(`Loja removida: ${l.nome}`);
  const ordem = (c: ConfiguracaoDoSite, outro: Map<string, unknown>) =>
    c.lojas.map((l) => l.id).filter((id) => outro.has(id));
  if (!igual(ordem(noAr, depois), ordem(rascunho, antes)))
    m.push("Ordem das lojas");
  mudou("Links de apoio", [noAr.apoio, rascunho.apoio]);
  mudou("Dias fechados", [noAr.diasFechados, rascunho.diasFechados]);
  mudou("Avaliações", [noAr.avaliacoes, rascunho.avaliacoes]);
  mudou("Rastreamento", [noAr.rastreamento, rascunho.rastreamento]);
  mudou("Vitrine", [noAr.vitrine, rascunho.vitrine]);
  mudou("Botões", [noAr.botoes, rascunho.botoes]);
  mudou("Instagram", [noAr.instagram, rascunho.instagram]);
  mudou("Mascote", [noAr.mascote, rascunho.mascote]);
  mudou("Vagas", [noAr.vagas, rascunho.vagas]);
  mudou("Textos das reservas", [noAr.reservas, rascunho.reservas]);
  mudou("Tempos ao vivo", [noAr.metricas, rascunho.metricas]);
  mudou("Avisos por WhatsApp", [noAr.avisos, rascunho.avisos]);
  return m;
}
