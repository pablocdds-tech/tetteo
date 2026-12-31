# Mapa de interações

Sequências executadas na referência em 31/12/2026, com relógio simulado (430×932).
Resultado bruto em `docs/discovery/raw/estados.json` (local).

## Cartão de loja

```mermaid
stateDiagram-v2
  [*] --> Recolhido
  [*] --> Aberto: primeira loja em funcionamento
  Recolhido --> Aberto: clique, Enter ou Espaço (280 ms)
  Aberto --> Recolhido: clique, Enter ou Espaço (220 ms)
  Aberto --> Aberto: abrir outra loja (não fecha esta)
```

| Passo executado                 | Resultado observado                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| Abrir a 2ª loja com a 1ª aberta | As duas ficam abertas                                                              |
| Clicar na 1ª (aberta)           | Fecha só a 1ª                                                                      |
| Abrir a 3ª e a última           | Todas abertas ao mesmo tempo                                                       |
| Fechar a selecionada            | Fecha; as outras continuam                                                         |
| Atualizar a página              | Volta ao estado inicial (nada é guardado)                                          |
| Acesso direto com `#lojas`      | A página **não** rola: o alvo ainda não existe quando o navegador procura a âncora |
| Abrir uma loja                  | O mascote conta a história dela (uma vez por loja); nenhuma outra parte reage      |

## Mascote

```mermaid
stateDiagram-v2
  [*] --> Calado
  Calado --> Falando: 1,5 s após abrir / seção 45% visível / loja aberta
  Falando --> Calado: 4,5 s
  Calado --> Menu: toque no botão
  Falando --> Menu: toque no botão ou no balão
  Menu --> Calado: toque no botão, Esc ou clique fora
```

Com o menu aberto nenhuma fala é exibida. Cada fala acontece uma vez por visita.

| Momento                     | Fala observada                                |
| --------------------------- | --------------------------------------------- |
| 1,5 s após abrir            | Saudação                                      |
| Seção de lojas visível      | História da primeira loja e número de casas   |
| Loja aberta                 | História daquela loja pelo ano de inauguração |
| Seção de avaliações visível | Nota e total em milhares                      |
| Seção do Instagram visível  | Não apareceu no teste (NÃO VERIFICADA)        |
| 60 s parado                 | Nenhuma fala nova                             |

## Mudanças automáticas com o tempo

| Momento        | O que muda                                                                               |
| -------------- | ---------------------------------------------------------------------------------------- |
| 1,5 s          | Balão do mascote aparece                                                                 |
| 6 s            | Balão some                                                                               |
| A cada 20 s    | Indicadores são relidos                                                                  |
| A cada 4,5 s   | Brilho do selo de destaque                                                               |
| A cada 3,2 s   | Balanço do mascote                                                                       |
| 30, 60 e 120 s | Nada além do acima (CONFIRMADA por leitura do código; a observação direta foi até 6,6 s) |

O status das lojas na referência é calculado ao abrir a página e **não** se atualiza
sozinho. Na versão própria ele é recalculado a cada 30 s (PROPOSTA).

## Matriz de estados

| Componente              | Padrão | Hover    | Foco        | Pressionado    | Aberto/Recolhido | Desabilitado     | Carregando       | Vazio                        | Erro             |
| ----------------------- | ------ | -------- | ----------- | -------------- | ---------------- | ---------------- | ---------------- | ---------------------------- | ---------------- |
| Cartão de loja          | ✅     | —        | ✅ contorno | —              | ✅               | —                | —                | ✅ "Nenhuma loja disponível" | —                |
| Ação da loja            | ✅     | —        | ✅          | ✅ escala 0,97 | —                | some sem destino | —                | —                            | —                |
| Reserva                 | ✅     | —        | ✅          | —              | —                | ✅ "Em breve"    | —                | —                            | —                |
| Sugestão                | ✅     | —        | ✅          | —              | ✅               | ✅ ao enviar     | ✅ "Enviando..." | —                            | ✅ campo e aviso |
| Avaliação               | ✅     | —        | —           | —              | ✅ Ler tudo      | —                | —                | seção some                   | —                |
| Setas                   | ✅     | —        | ✅          | —              | —                | —                | —                | —                            | —                |
| Item do menu do mascote | ✅     | ✅ fundo | ✅          | —              | —                | —                | —                | —                            | —                |
| Indicadores             | ✅     | —        | —           | —              | faixa/quadro     | —                | —                | some                         | some             |

Não testado em aparelho físico: toque longo, gesto de arrastar com o dedo, teclado virtual,
rotação de tela e área segura do iPhone. A rotação foi emulada (932×430) só quanto a
rolagem horizontal.
