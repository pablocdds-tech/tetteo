# Integrações

## Na referência (observado)

| Integração               | Como aparece                                                     | Tipo    |
| ------------------------ | ---------------------------------------------------------------- | ------- |
| Banco público (Supabase) | A página lê configuração, lojas, avaliações e posts ao abrir     | Interna |
| `/api/google/vitrine`    | Nota, total e destaques do Google por loja; espera no máximo 3 s | Interna |
| `/api/painel/vitrine`    | Tempos de cozinha e entrega por loja, a cada 20 s                | Interna |
| `/api/reservas/unidades` | Unidades do fluxo de reservas                                    | Interna |
| Anota AI, Cardápio Web   | Destino do botão Pedir, em nova aba                              | Externa |
| Google Maps              | Destino de Como chegar                                           | Externa |
| WhatsApp (`wa.me`)       | Loja e SAC, sem mensagem pré-preenchida                          | Externa |
| Instagram                | Perfil e posts                                                   | Externa |

Plataformas externas não foram reconstruídas: a versão própria só encaminha.

## Na versão própria

| Canal                                | Situação                                                       | Onde configurar                  |
| ------------------------------------ | -------------------------------------------------------------- | -------------------------------- |
| Pedido (Cardápio Web, iFood, outro)  | ✅ encaminhamento por link                                     | `lojas[].canais.pedido`          |
| Google Maps                          | ✅ encaminhamento                                              | `lojas[].canais.mapa`            |
| WhatsApp                             | ✅ link `wa.me` com mensagem inicial                           | `lojas[].canais.whatsapp`        |
| Instagram (perfil e posts)           | ✅ exibição a partir da configuração                           | `redes.instagram`, `instagram[]` |
| Indicadores: demonstração e previsão | ✅                                                             | `metricas`                       |
| Sugestões                            | ✅ gravadas em arquivo local                                   | `DATA_DIR`                       |
| Eventos de navegação                 | ✅ gravados em arquivo local                                   | `DATA_DIR`                       |
| Reservas                             | ✅ gravadas em arquivo local; confirmação por link de WhatsApp | `lojas[].reservas`, `reservas`   |
| Candidaturas e currículos            | ✅ gravados em pasta privada                                   | `vagas`, `DATA_DIR`              |

## Dependem de credencial ou de confirmação na documentação oficial

| Integração                             | O que falta                                                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Saipos → indicadores medidos           | Confirmar na documentação oficial quais horários de pedido a API entrega (criação, aceite, pronto, saída, entrega) e com que atraso. Não foi consultada nesta fase. A regra de cálculo (`calcularMetricas`) já aceita eventos incompletos. |
| Tetteo → indicadores e configuração    | Definir o contrato entre os dois sistemas.                                                                                                                                                                                                 |
| Google (avaliações da própria empresa) | Conta e permissão da ficha do Vitaliano; verificar a API disponível.                                                                                                                                                                       |
| Instagram (posts da conta)             | Login oficial da conta do Vitaliano. O Tetteo já tem material sobre a API do Instagram na Kairu.                                                                                                                                           |
| Evolution API (WhatsApp)               | Código pronto e testado contra um servidor de mentira. Falta configurar `WHATSAPP_EVOLUTION_URL`, `WHATSAPP_EVOLUTION_INSTANCIA` e `WHATSAPP_EVOLUTION_CHAVE` no servidor e provar com uma mensagem real.                                  |
| Banco (Postgres/Supabase)              | Credenciais e decisão de onde hospedar. Esquema proposto em `docs/database/esquema.sql`.                                                                                                                                                   |

Nenhuma integração simulada é apresentada como real: a fonte de demonstração é rotulada
"Demonstração" na tela, e a configuração do Vitaliano traz um aviso no topo da página.
