# Página de links

> Em mudança para dentro do Tetteo (`docs/pagina-de-links.md`). Esta aplicação continua no ar até as reservas e as candidaturas também mudarem.

Aplicação independente (Next.js). Não depende do Tetteo.

## Rodar localmente

```bash
cd servicos/pagina-de-links
npm install
npm run dev          # http://localhost:3100/links
```

Sem configuração, abre o conteúdo de demonstração (`src/config/site.demo.json`).
Para usar outro arquivo: `SITE_CONFIG=caminho/do/site.json npm run dev`.
Variáveis em `.env.example`.

## Verificar

```bash
npm run check        # typecheck, lint e testes unitários
npm run build
npm run test:e2e     # precisa do build; sobe dois servidores de teste sozinho
```

Os testes de ponta a ponta usam um Chromium já instalado, quando existe
(`CHROME_PATH` ou `/opt/pw-browsers/chromium`); senão rode `npx playwright install chromium`.

## Estrutura

```
src/domain/      regras de negócio puras, com testes (*.test.ts)
src/services/    de onde vêm e para onde vão os dados (arquivo hoje; banco ou Tetteo depois)
src/components/  apresentação
src/app/         rotas e API
src/styles/      tokens e estilos
src/config/      conteúdo de demonstração
tests/           fixture fictício e testes de ponta a ponta
tools/           captura da referência e comparação visual
docs/            evidências e documentação
```

## Manutenção

- **Conteúdo, tema, lojas, horários, links, mensagens do mascote:** arquivo de configuração (formato em `src/domain/types.ts`).
- **Regras:** `src/domain`. Mude a regra e o teste juntos.
- **Trocar arquivo por banco:** só `src/services`.
- **Comparar com a referência:** `tools/comparar.mjs` (instruções no topo do arquivo). Depende dos dados capturados em `docs/discovery/raw/`, que não vão para o git; `tools/capturar-referencia.mjs` e `tools/gerar-fixture-referencia.mjs` os recriam.

Documentos: `PROJECT_CONTEXT.md`, `PROGRESS.md`, `PENDING.md`, `DECISIONS.md`, `REQUIREMENTS.md`,
`FUNCTIONAL_INVENTORY.md`, `VISUAL_INVENTORY.md`, `INTERACTION_MAP.md`, `BUSINESS_RULES.md`,
`INTEGRATIONS.md`, `TEST_MATRIX.md`, `CHANGELOG.md`.

## Painel da loja

`/painel` tem quatro áreas, cada uma liberada por papel: **conteúdo** (marca, cores, lojas, horários, pausa, mesas, avaliações, mascote, imagens e versões), **reservas** (confirmar, marcar presença ou falta, cancelar, bloquear horário), **candidaturas** (ler, mudar a situação, baixar o currículo, excluir de vez) e **sugestões** (ler e anotar).

Para ligar o painel, defina duas variáveis no servidor:

```bash
node tools/gerar-usuario-do-painel.mjs gerente reservas,candidaturas,sugestoes,conteudo
# cole a linha gerada em uma lista: PAINEL_USUARIOS='[{...}]'
# e use o segredo sugerido em PAINEL_SEGREDO (32 caracteres ou mais)
```

Sem as duas variáveis, o painel fica desligado. Toda mudança e todo acesso a candidaturas ficam registrados em `DATA_DIR/auditoria.jsonl`.

Nomes de classe com parte variável usam `classes()` (`src/components/classes.ts`): o formatador do repositório remove espaços de classes escritas como texto com `${}`.

No painel de conteúdo, cada formulário salva em um rascunho (`DATA_DIR/rascunho.json`). "Ver a prévia" abre o site com `?previa=1`, que só mostra o rascunho a quem está logado com o papel de conteúdo. "Publicar" põe o rascunho no ar.

O que o painel publica fica em `DATA_DIR/configuracao.json`; o arquivo de partida (`SITE_CONFIG` ou o de demonstração) não é alterado e continua sendo o ponto de retorno. As imagens enviadas ficam em `DATA_DIR/midia` e são servidas em `/midia/...`. Faça cópia de segurança de `DATA_DIR`.

## Avisos por WhatsApp

Com `WHATSAPP_EVOLUTION_URL`, `WHATSAPP_EVOLUTION_INSTANCIA` e `WHATSAPP_EVOLUTION_CHAVE` definidas no servidor, o site avisa sozinho o cliente e a loja a cada mudança de reserva. A instância é o número que envia: use o WhatsApp de atendimento a clientes, já conectado na Evolution. Sem as três variáveis, nada é enviado e o painel mostra que os avisos estão desligados; o botão "Avisar no WhatsApp" de cada reserva continua funcionando.

Na véspera, as reservas confirmadas do dia seguinte recebem um lembrete (padrão: a partir das 10h, nunca depois das 21h). Quem cuida disso é um agendador dentro do próprio servidor, que verifica de 5 em 5 minutos; `LEMBRETES_AUTOMATICOS=0` o desliga. No painel de reservas há um botão para enviar os lembretes de amanhã na hora.

Os textos e o liga/desliga de cada aviso ficam no painel, em Conteúdo → Avisos por WhatsApp. O resultado de cada envio fica em `DATA_DIR/avisos.jsonl`, sem telefone e sem o texto.

## Publicar (Dokploy)

A página de links é uma aplicação própria no Dokploy, separada do Tetteo. A imagem do Tetteo não a inclui (o `.dockerignore` da raiz deixa `servicos/` de fora).

1. **Aplicação** no projeto `tetteo`:
   - GitHub `tetteo`, branch `main`;
   - build por Dockerfile, com contexto `servicos/pagina-de-links`;
   - watch path `servicos/pagina-de-links/**`;
   - porta 8080.
2. **Volume persistente** montado em `/dados`. Sem ele, reservas, candidaturas, conteúdo publicado e imagens se perdem a cada publicação.
3. **Domínio** com HTTPS (Let's Encrypt) e o registro `A` apontando para o IP da VPS.
4. **Variáveis**, na aba Environment:

| Variável                       | Para quê                                                             | Segredo? |
| ------------------------------ | -------------------------------------------------------------------- | -------- |
| `PAINEL_USUARIOS`              | Usuários do painel (gerados com `tools/gerar-usuario-do-painel.mjs`) | **Sim**  |
| `PAINEL_SEGREDO`               | Assina a sessão do painel; 32 caracteres ou mais                     | **Sim**  |
| `WHATSAPP_EVOLUTION_URL`       | Endereço da Evolution                                                | Não      |
| `WHATSAPP_EVOLUTION_INSTANCIA` | Instância (número) que envia os avisos                               | Não      |
| `WHATSAPP_EVOLUTION_CHAVE`     | Chave da Evolution                                                   | **Sim**  |
| `CARDAPIOWEB_CHAVE`            | Chave da API do Cardápio Web, para medir os tempos ao vivo           | **Sim**  |
| `SITE_CONFIG`                  | Só se quiser outro arquivo de partida                                | Não      |

Sem as variáveis do painel, o site sobe com o conteúdo de demonstração e o painel desligado. Sem as da Evolution, os avisos ficam desligados.

A verificação de saúde é `GET /api/saude`. Faça cópia de segurança do volume `/dados`: é onde estão os dados pessoais de clientes e candidatos.

Nos testes de ponta a ponta, o `next start` avisa que não combina com a saída `standalone`; é só um aviso, e a imagem usa `node server.js`.

## Cópia de segurança

A tarefa `backup-pagina-de-links` do Dokploy (Schedules do servidor) roda `tools/copiar-volume.sh` todo dia às 04h15 (Fortaleza). O script fica gravado na própria tarefa: ao mudar o arquivo aqui, atualize-a também.

- As cópias ficam em `/etc/dokploy/backups-pagina-de-links`, na VPS, legíveis só pelo root. Contêm dados pessoais.
- O volume é montado só para leitura. Cada cópia é extraída e comparada com o volume antes de valer. Se algo mudou no meio, ela é descartada e refeita; sem uma cópia idêntica em 6 tentativas, a tarefa falha.
- São guardados 30 dias, e nunca menos que as 7 cópias mais novas.
- **Fica na mesma VPS.** Protege contra erro, dado apagado ou volume perdido; não protege contra a perda da máquina. Para isso há só a cópia semanal da VPS inteira, feita pela Hostinger.

Para restaurar, pare a aplicação no Dokploy, faça uma cópia do estado atual (rode a tarefa) e, no terminal do servidor, troque o nome do arquivo e execute:

```bash
docker run --rm -v pagina-de-links-dados:/dados -v /etc/dokploy/backups-pagina-de-links:/copias:ro \
  alpine:3.22 sh -c 'tar -tzf /copias/dados-AAAAMMDD-HHMMSS.tar.gz > /dev/null && find /dados -mindepth 1 -delete && tar -xzpf /copias/dados-AAAAMMDD-HHMMSS.tar.gz -C /dados'
```

Depois, inicie a aplicação de novo.
