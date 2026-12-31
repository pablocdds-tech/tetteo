# Descoberta de páginas

Mapeado em 31/12/2026. O Firecrawl não estava conectado; a descoberta foi feita com o
navegador (Playwright), o `robots.txt` e os links das próprias páginas. `sitemap.xml` não existe (404).

## Páginas

| ID    | Nome               | URL                            | Objetivo                                           | Chega-se a partir de   | Ações                                                                                   | Destinos               | Captura                                              | Investigação                        |
| ----- | ------------------ | ------------------------------ | -------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------- | ----------------------------------- |
| PG-01 | Links              | `/links` (`?o=site`, `#lojas`) | Levar ao pedido, ao mapa e ao contato de cada loja | Bio do Instagram, site | Abrir loja, pedir, mapa, WhatsApp, sugerir, ler avaliações                              | PG-02, PG-03, externos | `screenshots/reference/*/links-*.webp`               | Completa                            |
| PG-02 | Reservas           | `/reservas`                    | Reservar mesa                                      | PG-01                  | Escolher unidade, pessoas, dia, espaço, horário; dados; aceite; comprovante; acompanhar | WhatsApp (SAC)         | `screenshots/reference/mobile/reservas-430x932.webp` | Só a primeira tela                  |
| PG-03 | Trabalhe (atalho)  | `/trabalhe`                    | Redirecionar para o formulário                     | PG-01                  | —                                                                                       | PG-04 `#trabalhe`      | `…/trabalhe-430x932.webp`                            | Completa (é só um redirecionamento) |
| PG-04 | Site institucional | `/`                            | Apresentar a marca                                 | Direto                 | Seções: lojas, avaliações, história, redes, trabalhe                                    | Externos               | `…/home-430x932.webp`                                | Só títulos das seções               |

## Mapa

```mermaid
flowchart TD
  IG[Bio do Instagram] --> L["/links"]
  S[Site] -->|"?o=site"| L
  L -->|"#lojas"| L
  L --> R["/reservas"]
  L --> T["/trabalhe"] -->|redireciona| H["/#trabalhe"]
  H --- HOME["/ (institucional)"]
  L -.nova aba.-> P[(Cardápio digital da loja)]
  L -.nova aba.-> M[(Google Maps)]
  L -.nova aba.-> W[(WhatsApp da loja ou SAC)]
  L -.nova aba.-> I[(Instagram)]
  R -.-> W
  classDef ext fill:#eee,stroke:#999,color:#333
  class P,M,W,I,IG ext
```

## Fluxo de navegação da página de links

```mermaid
flowchart LR
  A[Abre a página] --> B{Alguma loja em funcionamento?}
  B -->|sim| C[Primeira loja aberta com ações à vista]
  B -->|não| D[Todas recolhidas]
  C --> E[Pedir / Como chegar / WhatsApp]
  D --> F[Toca na loja] --> E
  A --> G[Pedir agora: herói ou barra] --> H[Rola até as lojas] --> F
  A --> M[Mascote] --> N[Menu: WhatsApp de cada loja ou SAC]
```

## Parâmetros e âncora

| Acesso                             | Diferença observada                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| `/links`                           | Origem registrada como "direto" (ou o site de onde veio)                          |
| `/links?o=site`                    | Origem "site". Mesmo conteúdo.                                                    |
| `/links?o=site#lojas`              | Mesmo conteúdo; **não rola** até as lojas (o conteúdo chega depois)               |
| `?utm_source=…`, `fbclid`, `gclid` | Só `utm_source` é lido, quando não há `o`. Nada muda na tela.                     |
| `?previa=…`                        | Desliga o registro de cliques e o envio de sugestão (lido no código, não testado) |

## Reservas (PG-02)

Primeira tela **confirmada**: título, pergunta de unidade, quatro unidades como botões,
"Continuar" e "Acompanhar minha reserva"; chama `/api/reservas/unidades`.

Demais etapas **inferidas** dos campos presentes no código da página, sem navegar por elas:

1. Unidade
2. Quantidade de pessoas (1 a 999, com botões de mais e menos); grupos grandes vão para atendimento pessoal
3. Data (com opção de ver o mês; dias sem reserva desabilitados)
4. Espaço (com opção "sem escadas no caminho") e horário (horários lotados desabilitados; sugestão do próximo horário com vaga em até 14 dias)
5. Dados: nome (120), WhatsApp com máscara, data de nascimento, motivo (Aniversário, Confraternização, Reunião, Encontro, Outro), preferência de mesa (300), observações (1000)
6. "Nossos combinados": aceite obrigatório das regras, aceite sobre preferência de mesa, opção de receber novidades
7. Pagamento por Pix com envio de comprovante (JPG, PNG, WebP ou PDF até 10 MB)
8. Confirmação com código; acompanhamento por código ou link; avaliação do sistema de reservas (1 a 5 estrelas)

Nenhuma reserva foi iniciada.

## Trabalhe conosco (PG-04 `#trabalhe`)

A seção tem um botão que abre o formulário em uma janela sobre o site. Os campos abaixo
foram **lidos no código da página**; o formulário não foi aberto nem preenchido.

- Dados: nome completo, CPF, data de nascimento, e-mail, WhatsApp, CEP (preenche o bairro por consulta externa), bairro, "conte um pouco sobre você".
- Vaga: cargos de interesse (busca e opção "outro"), turnos, unidade.
- Perguntas: disponibilidade nos fins de semana, transporte próprio, experiência, por que quer trabalhar ali, se conhece alguém da equipe e quem.
- Currículo em PDF ou Word.
- Antes de aceitar, a página consulta o servidor para saber se aquela pessoa pode se candidatar (regra não visível).
- Existe um segundo cadastro, para trabalho por diária, com termo de ciência.

A versão própria é mais enxuta: ver `BUSINESS_RULES.md` e a decisão D15.
