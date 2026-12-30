import NextAuth from "next-auth";
import {
  NextResponse,
  NextRequest,
  type NextFetchEvent,
  type NextMiddleware,
} from "next/server";
import {
  ambienteDaRequisicao,
  configurarDominios,
  destinoEntreAmbientes,
  urlDaRequisicaoPublica,
} from "@/lib/dominios-publicos";

import { authConfigBase } from "@/core/auth/config-base";

/**
 * Roda antes de qualquer página, no servidor.
 *
 * Nada no Tetteo é público: só a tela de login e os arquivos estáticos
 * passam; todo o resto exige sessão válida.
 *
 * (No Next.js 16 este arquivo se chamava `middleware.ts`. Foi renomeado para
 * `proxy.ts` — mesma função, nome novo.)
 */
const { auth } = NextAuth(authConfigBase);
// A chamada direta conserva o authorized e o redirecionamento do Auth.js.
const verificarSessao = auth as NextMiddleware;

export default async function proxy(
  request: NextRequest,
  event: NextFetchEvent,
) {
  const config = configurarDominios(
    process.env.APP_URL,
    process.env.APP_OPERACAO_URL,
    process.env.APP_OPERACAO_ROTA,
  );
  const ambiente = ambienteDaRequisicao(request.headers, config);
  if (!ambiente)
    return new NextResponse("Domínio de acesso não reconhecido.", {
      status: 400,
    });
  const destino = destinoEntreAmbientes(
    config,
    ambiente,
    request.nextUrl.pathname,
    request.nextUrl.search,
    request.method,
  );
  if (destino?.url) return NextResponse.redirect(destino.url);
  if (destino?.status)
    return new NextResponse("Endereço indisponível neste ambiente.", {
      status: destino.status,
    });
  const publica = urlDaRequisicaoPublica(request.url, request.headers, config);
  return verificarSessao(
    publica ? new NextRequest(publica, request) : request,
    event,
  );
}

/**
 * As exceções, e o motivo de cada uma.
 *
 * `api/auth`    — o próprio login precisa acontecer antes de haver sessão
 * `_next/*`     — arquivos estáticos, sem dado dentro
 * `login`       — a tela de entrar
 * `api/severina` — MÁQUINA, não gente
 *
 * A última é a que merece explicação. O relógio da Severina é chamado por uma
 * tarefa agendada às 7h da manhã: não existe navegador, não existe cookie, e
 * não existe ninguém para ser redirecionado ao login. Sem esta exceção, a
 * resposta é um 307 para `/login` — que o `curl` recebe calado, e a cobrança
 * simplesmente nunca sai.
 *
 * Isso NÃO abre a rota: ela exige `x-severina-segredo` e recusa com 401 sem
 * ele. A autenticação dela é outra, não é nenhuma.
 *
 * `api/whatsapp` — também máquina: é a Evolution entregando webhook. A rota
 * exige o passe HS256 assinado com a senha do servidor, recusa o que chegou
 * pelo proxy público, e só aceita instância que está no cadastro.
 *
 * `api/compras/tick` — o relógio de Compras, pelo mesmo motivo: máquina, e
 *                      com o próprio segredo (`x-compras-segredo`).
 * `fornecedor/`      — a página onde o FORNECEDOR responde a cotação. Ele não
 *                      tem conta no Tetteo; quem autentica é o código do link,
 *                      conferido a cada leitura e a cada envio. A página não
 *                      mostra nada sem um código válido.
 * `api/assistente-privado/registros` — o OpenClaw da VPS contando o que fez.
 *                      Máquina, com segredo próprio (`x-assistente-segredo`);
 *                      sem ele configurado, a rota recusa tudo com 401. A
 *                      exceção é exatamente ESTA rota, não o prefixo: uma
 *                      rota nova sob `api/assistente-privado/` no futuro (uma
 *                      listagem, por exemplo) NÃO herda a exceção — precisa
 *                      da sua própria entrada aqui, ou fica atrás do login.
 * `api/duke/conexao/importar`, `api/duke/conexao/modelo`, `api/duke/prova` e
 * `api/duke/canal` — as rotas internas do Duke: a credencial do ChatGPT do
 *                      dono chegando, a escolha do modelo, a pergunta de
 *                      prova e o número de WhatsApp. Chamadas por
 *                      `docker exec`, de dentro do contêiner. Máquina, com
 *                      o segredo da subida (`x-duke-importacao`).
 * `api/duke/whatsapp/<canal>` — as mensagens do número do Duke, entregues
 *                      pelo Evolution e assinadas com o segredo do canal.
 *                      As exceções são ESTAS rotas exatas: o resto de
 *                      `api/duke/` continua atrás do login.
 * `api/cardapioweb/callback` — valida sessão, state e cookie na própria rota.
 * `api/cardapioweb/webhook` — valida token e vínculo da loja antes de gravar.
 *                      As exceções são exatas; outros caminhos exigem login.
 * `api/atendimento/webhook` — ensaio assinado HMAC, somente destinatários demo:.
 *                      Desativado sem segredo próprio; não é webhook WhatsApp.
 * `api/atendimento/meta|evolution/<UUID>` — somente os webhooks autenticados
 *                      de contas configuradas; outras rotas continuam privadas.
 */
export const config = {
  matcher: [
    "/((?!api/auth|api/severina|api/whatsapp|api/compras/tick|api/assistente-privado/registros|api/duke/conexao/(?:importar|modelo)$|api/duke/(?:prova|canal)$|api/duke/whatsapp/[0-9a-fA-F-]{36}$|api/saipos/maquina(?:/|$)|api/cardapioweb/(?:callback|webhook)$|api/atendimento/webhook$|api/atendimento/(?:meta|evolution)/[0-9a-fA-F-]{36}$|fornecedor/|_next/static|_next/image|favicon.ico|login(?:/|$)|recuperar-senha(?:/|$)|redefinir-senha(?:/|$)|sobre$|privacidade$|termos$).*)",
  ],
};
