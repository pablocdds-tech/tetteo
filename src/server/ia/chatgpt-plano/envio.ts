import { z } from "zod";

/**
 * O ENVIO DA CREDENCIAL PARA O SERVIDOR — a parte que precisa estar certa.
 *
 * A credencial sai do computador do dono pela ENTRADA PADRÃO de
 * `ssh … docker exec -i <contêiner> node -e …`. Ela nunca aparece em
 * argumento de comando, variável de ambiente, arquivo no servidor ou log.
 *
 * O que vai como argumento é só o programa abaixo, em base64 — sem aspas que
 * o shell remoto possa interpretar — e o filtro do contêiner, que só aceita
 * nome simples.
 */

/**
 * As rotas internas do Duke — as únicas que o comando remoto sabe chamar. São
 * as mesmas exceções exatas do `proxy.ts`.
 */
export const ROTAS_INTERNAS = {
  importar: "/api/duke/conexao/importar",
  modelo: "/api/duke/conexao/modelo",
  prova: "/api/duke/prova",
  canal: "/api/duke/canal",
} as const;

export type RotaInterna = keyof typeof ROTAS_INTERNAS;

/**
 * Roda DENTRO do contêiner: lê o corpo da entrada padrão, pega o segredo desta
 * subida e entrega os dois à própria aplicação, por 127.0.0.1. Imprime só o
 * status e a resposta da rota — que nunca tem token.
 */
export function trechoRemoto(rota: RotaInterna): string {
  return [
    'const fs=require("fs"),os=require("os"),path=require("path");',
    'let d="";process.stdin.setEncoding("utf8");',
    'process.stdin.on("data",(c)=>{d+=c});',
    'process.stdin.on("end",async()=>{try{',
    'const s=fs.readFileSync(path.join(os.tmpdir(),"tetteo-duke-importacao"),"utf8").trim();',
    `const r=await fetch("http://127.0.0.1:"+(process.env.PORT||"3000")+"${ROTAS_INTERNAS[rota]}",`,
    '{method:"POST",headers:{"content-type":"application/json","x-duke-importacao":s},body:d});',
    'const t=await r.text();console.log(r.status+" "+t.slice(0,20000));process.exit(r.ok?0:1);',
    '}catch(e){console.log("0 a aplicacao nao respondeu dentro do conteiner");process.exit(1)}});',
  ].join("");
}

/** O trecho da importação, como no marco 1. */
export const TRECHO_DE_IMPORTACAO = trechoRemoto("importar");

const NOME_SIMPLES = /^[A-Za-z0-9_.-]{1,80}$/;

export const destinoDoEnvio = z
  .object({
    /** usuário@servidor. Vem da configuração local do dono, nunca do Git. */
    ssh: z.string().regex(/^[A-Za-z0-9_.-]+@[A-Za-z0-9_.-]+$/),
    /** Caminho da chave SSH. Opcional: sem ele, vale a configuração do ssh. */
    chave: z.string().min(1).max(500).optional(),
    /** Parte do nome do contêiner do Tetteo, para o `docker ps --filter`. */
    filtroDoConteiner: z.string().regex(NOME_SIMPLES),
  })
  .strict();

export type DestinoDoEnvio = z.infer<typeof destinoDoEnvio>;

export function comandoRemoto(
  filtroDoConteiner: string,
  rota: RotaInterna = "importar",
): string {
  if (!NOME_SIMPLES.test(filtroDoConteiner)) {
    throw new Error("filtro do contêiner inválido");
  }
  const programa = Buffer.from(trechoRemoto(rota), "utf8").toString("base64");
  return [
    `c=$(docker ps --filter name=${filtroDoConteiner} --format '{{.Names}}' | head -n 1);`,
    `[ -n "$c" ] || { echo "0 conteiner do Tetteo nao encontrado"; exit 3; };`,
    `docker exec -i "$c" node -e "eval(Buffer.from('${programa}','base64').toString())"`,
  ].join(" ");
}

export function argumentosDoSsh(
  destino: DestinoDoEnvio,
  rota: RotaInterna = "importar",
): string[] {
  return [
    "-o",
    "BatchMode=yes",
    ...(destino.chave ? ["-i", destino.chave] : []),
    destino.ssh,
    comandoRemoto(destino.filtroDoConteiner, rota),
  ];
}
