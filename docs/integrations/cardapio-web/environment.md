# Ambiente

Valores reais ficam só no painel do Dokploy. `.env.example` lista os nomes.

| Variável                     | Para quê                                                           | Obrigatória        |
| ---------------------------- | ------------------------------------------------------------------ | ------------------ |
| `APP_URL`                    | Origem do Tetteo; base do retorno OAuth e da URL de webhook        | Sim                |
| `AUTH_SECRET`                | Sessão; também deriva a chave de cifra se a variável abaixo faltar | Sim                |
| `CARDAPIOWEB_ENCRYPTION_KEY` | 64 caracteres hexadecimais; cifra tokens, chaves e a fila de saída | Recomendada        |
| `CARDAPIOWEB_ENVIRONMENT`    | `sandbox` ou `producao` (um por implantação)                       | Para OAuth         |
| `CARDAPIOWEB_CLIENT_ID`      | Identificador do aplicativo na CW App Store                        | Para OAuth         |
| `CARDAPIOWEB_REDIRECT_URI`   | `APP_URL` + `/api/cardapioweb/callback`                            | Para OAuth         |
| `CARDAPIOWEB_WEBHOOK_TOKEN`  | Token de webhook do aplicativo, entregue pelo suporte              | Para webhook OAuth |
| `CARDAPIOWEB_WORKER_ENABLED` | `false` pausa todo o processamento em segundo plano                | Não                |

Sandbox e produção têm `client_id`, `webhook_token` e hosts diferentes. Uma
implantação atende um ambiente OAuth; a conexão por chave da loja guarda o
ambiente em cada vínculo. Credencial de produção nunca entra em teste.

Trocar `AUTH_SECRET` sem fixar `CARDAPIOWEB_ENCRYPTION_KEY` antes torna
ilegíveis os tokens e os envios pendentes (ver `docs/cardapioweb.md`).

## O que pedir à Cardápio Web

Por e-mail a `integracao@cardapioweb.com`, para Sandbox e depois produção:

- cadastro da integradora e do aplicativo (privado), com Redirect URI, URL de
  instalação e URL de webhook `…/api/cardapioweb/webhook?ambiente=<ambiente>`;
- permissões: `store`, `orders`, `catalog`; `drivers` se o entregador for
  informado; `auth` se o contexto da instalação for usado;
- a loja de testes do Sandbox, o `client_id` e o `webhook_token`.

Permissão não pode ser removida depois, e acrescentar exige novo
consentimento da loja: peça só o que será usado.
