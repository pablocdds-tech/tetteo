# Contexto do projeto

Página de links própria para o Vitaliano (Mossoró/RN), construída a partir do mapeamento
de uma página de referência de outra empresa. É uma aplicação independente, dentro do
repositório do Tetteo em `servicos/pagina-de-links`, com dependências, testes e
configuração próprios. Não importa nada do Tetteo e o Tetteo não importa nada dela.

## Referência mapeada

- Página principal: `https://grupoiphome.com.br/links?o=site` (e `#lojas`)
- Páginas ligadas: `/reservas`, `/trabalhe` (redireciona para `/#trabalhe`), `/` (site institucional)
- Mapeada em 31/12/2026. Detalhes em `docs/discovery/paginas.md`.

## O que existe hoje

- A página de links completa (cabeçalho, herói, lojas, indicadores, apoio, sugestão,
  avaliações, Instagram, mascote, barra fixa), configurável por um arquivo JSON.
- Regras de negócio em `src/domain`, sem dependência de tela ou rede, com testes.
- Reservas (`/reservas`) e Trabalhe Conosco (`/trabalhe`), com regras e armazenamento próprios. O painel da loja (`/painel`) cuida das reservas, candidaturas, sugestões e da edição de todo o conteúdo do site.

## Contexto do negócio

| Item             | Valor             |
| ---------------- | ----------------- |
| Empresa          | Vitaliano         |
| Cidade           | Mossoró/RN        |
| Unidades         | 1                 |
| Fuso             | America/Fortaleza |
| PDV              | Saipos            |
| Cardápio digital | Cardápio Web      |
| WhatsApp         | Evolution API     |
| Sistema próprio  | Tetteo            |

## Limites combinados

- Nada de deploy, mudança no banco de produção ou alteração no Tetteo sem autorização.
- Marca, contatos, avaliações e fotos da referência não entram no site do Vitaliano.
  Os dados capturados da referência ficam em `docs/discovery/raw/`, fora do git.
- O código é próprio: nenhuma linha do site de referência foi copiada.

## Como retomar

Leia `PROGRESS.md` (onde parou), `PENDING.md` (o que falta) e `DECISIONS.md` (o porquê).
