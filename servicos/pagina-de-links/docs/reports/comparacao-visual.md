# Comparação visual com a referência

Rodada r1, 31/12/2026. Ferramenta: `tools/comparar.mjs` (Playwright, Pixelmatch com limite 0,1, Sharp).

## Condições

- Mesmo navegador (Chromium), mesma resolução, escala 1, mesmo fuso e mesmo relógio simulado dos dois lados.
- Página inteira, do topo, depois de as fontes carregarem; animações e transições desligadas.
- Mesmo conteúdo: a implementação usou um arquivo local com os textos da referência, e a referência recebeu de volta as respostas que ela mesma tinha dado na captura.

## Regiões excluídas (pintadas de cinza nos dois lados)

- Logo, foto do herói, fotos das lojas e imagens do Instagram: mídia de terceiros.
- Desenho do mascote: identidade própria de cada lado.
- Balão de fala: depende do instante.

Os ícones **não** foram excluídos: são próprios e respondem por quase toda a diferença medida.

## Resultado

| Cenário        | Tela      | Referência | Implementação | Pixels diferentes | Divergência | Rolagem horizontal |
| -------------- | --------- | ---------- | ------------- | ----------------- | ----------- | ------------------ |
| aberto         | 320x568   | 320x2771   | 320x2771      | 433               | 0,049%      | não                |
| aberto         | 360x800   | 360x2760   | 360x2760      | 301               | 0,03%       | não                |
| aberto         | 375x812   | 375x2767   | 375x2767      | 299               | 0,029%      | não                |
| aberto         | 390x844   | 390x2766   | 390x2766      | 493               | 0,046%      | não                |
| aberto         | 393x852   | 393x2771   | 393x2771      | 727               | 0,067%      | não                |
| aberto         | 412x915   | 412x2788   | 412x2788      | 460               | 0,04%       | não                |
| aberto         | 430x932   | 430x2777   | 430x2777      | 460               | 0,039%      | não                |
| aberto         | 768x1024  | 768x2777   | 768x2777      | 457               | 0,021%      | não                |
| aberto         | 1024x768  | 1024x2777  | 1024x2777     | 313               | 0,011%      | não                |
| aberto         | 1280x720  | 1280x2777  | 1280x2777     | 460               | 0,013%      | não                |
| aberto         | 1366x768  | 1366x2777  | 1366x2777     | 311               | 0,008%      | não                |
| aberto         | 1440x900  | 1440x2777  | 1440x2777     | 466               | 0,012%      | não                |
| aberto         | 1920x1080 | 1920x2777  | 1920x2777     | 460               | 0,009%      | não                |
| antes-de-abrir | 430x932   | 430x2354   | 430x2354      | 303               | 0,03%       | não                |
| fechado-hoje   | 430x932   | 430x2354   | 430x2354      | 303               | 0,03%       | não                |

Maior divergência: **0,067%** (meta: menos de 2%). Largura e altura da página iguais em todos os 15 pares.

## Geometria

Posição e tamanho de 22 blocos (cabeçalho, herói, chamada, cada cartão de loja, status, quadro de indicadores, apoio, sugestão, avaliações, Instagram, barra, mascote) foram comparados em cada par.

- Única diferença de medida: 0,1 px na largura do botão do herói em 393×852.
- Nos cenários com as lojas fechadas, o bloco de ações aparece com medidas diferentes porque está escondido dos dois lados e cada página o esconde de um jeito; não é diferença visível.

## Componentes divergentes

| Componente                                                                              | Diferença                    | Intencional? |
| --------------------------------------------------------------------------------------- | ---------------------------- | ------------ |
| Ícones (sacola, mapa, conversa, estrela, setas, Instagram, pessoa, calendário, lâmpada) | Desenho próprio              | Sim          |
| Tipografia, cores, espaçamentos                                                         | Nenhuma diferença mensurável | —            |

## Não comparado

- Estados com interação (menu do mascote, sugestão aberta, "Ler tudo", várias lojas abertas): conferidos por teste funcional, não por pixels.
- Transições em andamento: conferidas por duração e curva, não quadro a quadro.
- Outros navegadores e aparelhos reais.

## Arquivos

`docs/screenshots/comparisons/r1/<cenário>-<tela>/comparison.png` (referência, implementação e diferença lado a lado). Os três arquivos separados estão guardados para 430×932 e 1440×900.
