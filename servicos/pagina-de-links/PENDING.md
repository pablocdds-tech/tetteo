# Pendências

## Precisa de decisão ou de material do dono

- Dados reais do Vitaliano: logo, fotos, horários, WhatsApp, endereço no Maps, Instagram. Hoje a configuração de demonstração traz só o que era conhecido (nome, cidade, link do cardápio) e horários de exemplo.
- Identidade visual: paleta, tipografia e mascote definitivos. O tema atual é provisório.
- Onde o site vai morar (endereço e hospedagem) e se fica neste repositório ou em um próprio.
- Autorização para integrar ao Tetteo e para qualquer publicação.

## Não implementado

- **Reservas** (RF16): fluxo mapeado em `docs/discovery/paginas.md`; modelo de dados proposto em `docs/database/esquema.sql`.
- **Trabalhe conosco** (RF17): o formulário da referência não foi aberto; falta mapear campos e depois implementar com armazenamento seguro.
- **Fonte medida de indicadores** (Saipos/Tetteo).
- **Banco de dados**: hoje é arquivo local.
- **Painel administrativo**: só documentado.
- **Avaliações e Instagram automáticos**: hoje vêm do arquivo de configuração.

## Não verificado ou bloqueado

- Testes em WebKit (Safari) e Firefox: bloqueado, este ambiente só tem Chromium.
- Aparelho físico: nenhum teste foi feito em iPhone ou Android reais. Tudo é emulação.
- Lighthouse Performance e INP: não medidos.
- LCP de 3,7 s em laboratório com rede lenta: acima da meta de 2,5 s; falta medir em condição normal e otimizar.
- Leitor de tela: não testado com um leitor real; só a árvore de acessibilidade e o Lighthouse.
- Fala do mascote na seção do Instagram da referência: não observada.
- Imagens do Instagram da referência: não carregaram (endereço bloqueado pela rede).
- Envio real de sugestão, reserva e candidatura na referência: não executados, de propósito.
- Documentação oficial da Saipos: não consultada.
