# Integrações

Ver `INTEGRATIONS.md` na raiz do projeto.

## Administração futura pelo Tetteo (não implementado)

A página lê tudo por `carregarConfiguracao()` em `src/services/configuracao.ts`. Para o Tetteo
administrar o site, essa função passa a buscar a configuração por domínio, na estrutura
de `docs/database/esquema.sql`:

- **Empresa → marca → unidade.** O domínio escolhe a marca; cada marca tem tema, textos e mascote próprios.
- **Por unidade:** horários, datas especiais, pausa, canais e chave dos indicadores.
- **Permissões:** quem edita conteúdo, quem pausa a loja e quem lê sugestões e candidaturas são papéis diferentes; candidaturas têm o acesso mais restrito.
- **Integrações independentes por marca:** cardápio, WhatsApp, Google, Instagram e fonte de indicadores.

Nada foi alterado no Tetteo.
