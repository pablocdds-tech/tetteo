# Inventário visual

Medidas lidas da folha de estilo pública e conferidas por comparação de pixels
(`docs/reports/comparacao-visual.md`). Tokens em `src/styles/tokens.css` e
`docs/design-system/design-tokens.json`.

## Estrutura

- Uma coluna única de **430 px** no máximo, centralizada, com 18 px de margem lateral.
- **Não há breakpoints de layout.** Em tablet e computador a mesma coluna aparece no centro.
  A única regra por largura é `max-width: 400px`, que encolhe o cartão quando o status tem duas linhas.
- A barra e o mascote são fixos; o cabeçalho rola com a página.
- Altura da página em 430 px: 2354 px com as lojas fechadas, 2777 px com uma aberta e indicadores.

## Cores

| Uso                     | Valor                                      |
| ----------------------- | ------------------------------------------ |
| Fundo da página (tema)  | `#7228af` na captura; padrão `#2A1250`     |
| Base dos cartões (tema) | `#4a2185`                                  |
| Cartão                  | 60% da base + 40% do fundo                 |
| Borda do cartão         | base com 8% de branco                      |
| Cartões de apoio        | 82% do fundo + 18% de preto                |
| Destaque (botões)       | `#f0902f`; texto sobre ele `#2B1500`       |
| Texto / texto suave     | `#fff` / branco a 72%                      |
| Estrela                 | `#FFD166` (texto), `#FFC93C` (ícone)       |
| Aberto                  | `#2ECC71`, texto `#0A3D22`                 |
| Fechado                 | branco a 14%                               |
| Selo dourado            | gradiente `#F6D88E → #D9A03A → #F3CF7A`    |
| Erro                    | borda `#FF9AA8`, texto `#FFB3BE`           |
| Barra fixa              | `rgba(42,18,80,.94)` com desfoque de 12 px |

## Tipografia

Títulos em **Fredoka**, texto em **Nunito** (Google Fonts, licença aberta).

| Papel                  | Fonte   | Tamanho / linha                                     | Peso      |
| ---------------------- | ------- | --------------------------------------------------- | --------- |
| Nome da marca          | Fredoka | 22 / 1.05                                           | 600       |
| Slogan                 | Nunito  | 13                                                  | 600       |
| Nota geral             | Nunito  | 13.5                                                | 800       |
| Título de seção        | Fredoka | 22                                                  | 600       |
| Nome da loja           | Fredoka | 21 / 1.1 (19 com status em duas linhas, até 400 px) | 600       |
| Região, nota           | Nunito  | 13                                                  | 400 / 700 |
| Status                 | Nunito  | 12                                                  | 700       |
| Ação                   | Nunito  | 13                                                  | 700       |
| Número dos indicadores | Fredoka | 24 / 1.1, algarismos tabulares                      | 600       |
| Avaliação              | Nunito  | 14.5 / 1.55, máximo de 5 linhas                     | 400       |
| Botão principal        | Nunito  | 16                                                  | 800       |
| Balão do mascote       | Nunito  | 13.5 / 1.35                                         | 700       |

## Geometria

| Elemento              | Medida                                                                   |
| --------------------- | ------------------------------------------------------------------------ |
| Logo                  | 64×64, círculo                                                           |
| Botão de rede         | 38×38, raio 12                                                           |
| Herói                 | altura 300, sangra as margens, raio inferior 28                          |
| Chamada do herói      | padding 14×22, pílula                                                    |
| Cartão de loja        | raio 22; topo com padding 16/16/16/18, gap 14                            |
| Foto da loja          | 56×56, raio 16 (48×48 no caso estreito)                                  |
| Ações                 | 3 colunas, gap 8; cada uma com raio 16, ícone 26                         |
| Quadro de indicadores | margem 2/12/10, padding 12, raio 16, 3 colunas com divisória             |
| Cartão de apoio       | padding 14×16, raio 18, ícone 22                                         |
| Campo de formulário   | raio 12, padding 12×14, fonte 16 (evita zoom no iPhone)                  |
| Cartão de avaliação   | 84% da largura, gap 10, divisória à esquerda                             |
| Setas                 | 32×32, círculo                                                           |
| Instagram             | 2 colunas, gap 8, raio 16; primeiro item 16:10                           |
| Barra fixa            | padding 10/18 + área segura; botão até 394 de largura, padding 15        |
| Mascote               | 64×64, 14 px da borda (ou alinhado à coluna), 88 px do fundo com a barra |
| Menu do mascote       | até 280 de largura, raio 18, itens de 48 de altura                       |

## Animações

| Elemento         | Gatilho      | De → para                                         | Duração e curva                    | Repetição |
| ---------------- | ------------ | ------------------------------------------------- | ---------------------------------- | --------- |
| Altura do cartão | abrir        | altura fechada → aberta                           | 280 ms, `cubic-bezier(.2,.8,.2,1)` | —         |
| Altura do cartão | fechar       | aberta → fechada                                  | 220 ms, mesma curva                | —         |
| Seta             | abrir/fechar | 0° ↔ 180°                                         | 250 ms, ease                       | —         |
| Ação da loja     | pressionar   | escala 1 → 0,97                                   | imediata                           | —         |
| Brilho do selo   | sempre       | faixa atravessa a pílula nos últimos 30% do ciclo | 4,5 s, ease-in-out                 | infinita  |
| Ponto verde      | sempre       | halo de 3 px → 6 px                               | 2 s, ease-in-out                   | infinita  |
| Mascote          | sempre       | gira −6° e sobe 2 px                              | 3,2 s, ease-in-out                 | infinita  |
| Balão            | falar        | opacidade 0 → 1, desloca 10 px e escala 0,92 → 1  | 250 ms                             | —         |
| Menu do mascote  | abrir        | opacidade 0 → 1, sobe 8 px, escala 0,96 → 1       | 200 ms                             | —         |
| Carrossel        | setas        | rolagem suave nativa                              | do navegador                       | —         |

Não há animação de entrada da página nem de aparição do herói. Interromper a animação do
cartão no meio cancela a anterior e parte da altura atual. Com `prefers-reduced-motion`,
tudo acima é desligado.

## Diferenças intencionais da referência

- Ícones e mascote próprios.
- Sem estado "Carregando…" (D06).
- Acesso direto com `#lojas` rola até a seção.
- Foco de teclado visível também no cartão da loja.
