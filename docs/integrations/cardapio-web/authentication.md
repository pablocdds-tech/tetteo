# Autenticação

## OAuth 2.0 com PKCE (padrão para o que é novo)

1. `iniciarCw` gera `state` (32 bytes) e `code_verifier` (48 bytes). O `state`
   vai em cookie `httpOnly` restrito ao caminho do retorno e seu hash vai ao
   banco; o verifier fica cifrado no servidor. Validade: 10 minutos, uso único.
2. O Proprietário autoriza em `portal[.sandbox].cardapioweb.com/cw-apps`.
3. `/api/cardapioweb/callback` confere sessão, permissão, cookie e `state`,
   consome a tentativa e troca o código em `POST /api/partner/oauth/token`.
4. A loja é consultada com o token novo e **uma pessoa confirma** o vínculo
   loja ↔ unidade antes de qualquer coisa ser ativada.
5. Tokens ficam cifrados (AES-256-GCM, contexto por organização, unidade,
   ambiente e aplicativo). Renovação 90 s antes de expirar, sob trava.
6. Desconectar revoga os dois tokens em `POST /api/partner/oauth/revoke` e
   desliga o recebimento OAuth daquela conexão.

O `redirect_uri` precisa ser `APP_URL` + `/api/cardapioweb/callback`, em HTTPS
(a exceção é `localhost` no Sandbox). Sandbox e produção usam cadastros,
`client_id` e hosts separados; o ambiente do servidor é um só por implantação.

Escopos: hoje a conexão exige `store`, `orders` e `catalog`. `drivers` é
opcional (lista e associação de entregadores) e `auth` é opcional
(`identity/context`). Os escopos vêm do cadastro do aplicativo, não da URL.

## Receber pedidos por OAuth

Depois de conectada, **Receber pedidos por esta conexão** cria o recebimento
com `autenticacao = OAUTH`. O webhook de um app da CW App Store usa um token
único do aplicativo, entregue pelo suporte: `CARDAPIOWEB_WEBHOOK_TOKEN`. A loja
é identificada pelo `merchant_id` do evento, nunca por dados extras.

## Chave da loja (legado)

Continua funcionando para a conexão que já existe (`X-API-KEY` cifrada, token
de webhook guardado só como hash). Não é o padrão de uma integração nova.

## Os dois modelos nunca se misturam

- Um recebimento usa um modelo só (`acesso.ts`).
- Ativar OAuth com um recebimento por chave ativo é recusado: é preciso
  desconectar antes. Não existe troca automática quando o OAuth falha.

## O que nunca acontece

Token no navegador, em log, em auditoria, em mensagem de erro ou no Git. O
corpo de erro do fornecedor é reduzido a motivos curtos antes de ser guardado.
