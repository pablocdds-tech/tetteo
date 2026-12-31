#!/usr/bin/env node
// Gera a entrada de um usuário do painel para a variável PAINEL_USUARIOS.
// Uso: node tools/gerar-usuario-do-painel.mjs <usuario> <papeis separados por vírgula>
//      A senha é pedida no terminal (ou lida da variável SENHA) e nunca é gravada.
// Papéis: reservas, candidaturas, sugestoes, conteudo
import { randomBytes, scryptSync } from "node:crypto";
import readline from "node:readline";

const PAPEIS = ["reservas", "candidaturas", "sugestoes", "conteudo"];
const [usuario, papeisTxt = PAPEIS.join(",")] = process.argv.slice(2);
if (!usuario || !/^[a-z0-9._-]{3,40}$/.test(usuario)) {
  console.error(
    "Informe o usuário: 3 a 40 caracteres, só letras minúsculas, números, ponto, hífen e sublinhado.",
  );
  process.exit(2);
}
const papeis = papeisTxt
  .split(",")
  .map((p) => p.trim())
  .filter((p) => PAPEIS.includes(p));
if (!papeis.length) {
  console.error("Nenhum papel válido.");
  process.exit(2);
}

function perguntar() {
  return new Promise((ok) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stderr,
      terminal: true,
    });
    rl.question("Senha: ", (s) => {
      rl.close();
      ok(s);
    });
  });
}
const senha = process.env.SENHA ?? (await perguntar());
if (String(senha).length < 10) {
  console.error("Use uma senha com pelo menos 10 caracteres.");
  process.exit(2);
}

const sal = randomBytes(16);
const hash = `scrypt$${sal.toString("hex")}$${scryptSync(senha, sal, 64).toString("hex")}`;
console.log(JSON.stringify({ usuario, hash, papeis }));
console.error(
  "\nJunte as entradas em uma lista JSON na variável PAINEL_USUARIOS.",
);
console.error(
  "PAINEL_SEGREDO precisa de pelo menos 32 caracteres aleatórios, por exemplo:",
);
console.error("  " + randomBytes(32).toString("base64url"));
