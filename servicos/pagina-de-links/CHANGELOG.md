# Registro de mudanças

## 0.9.0 — 31/12/2026

- Tempos ao vivo medidos nos pedidos de delivery do Cardápio Web: cozinha, entrega e na sua casa.
- Seção "Tempos ao vivo" no painel de conteúdo, com o que está sendo medido.

## 0.8.1 — 31/12/2026

- Cópia de segurança diária do volume `/dados`, com conferência, retenção e passo a passo de restauração.

## 0.8.0 — 31/12/2026

- Imagem Docker de produção (saída `standalone`), verificação de saúde em `/api/saude` e passo a passo de publicação no Dokploy.

## 0.7.0 — 31/12/2026

- Lembrete automático na véspera da reserva, por WhatsApp, para reservas confirmadas.
- Botão no painel para enviar os lembretes de amanhã na hora.
- Hora do lembrete e texto editáveis no painel de conteúdo.

## 0.6.0 — 31/12/2026

- Avisos automáticos por WhatsApp sobre reservas, pela Evolution API: recebida, confirmada e cancelada para o cliente; nova reserva e cancelamento para a loja.
- Situação de cada aviso no painel de reservas, com reenvio.
- Textos e liga/desliga de cada aviso no painel de conteúdo.

## 0.5.0 — 31/12/2026

- Rascunho e prévia no painel de conteúdo: salvar não publica mais; o painel mostra o que muda, abre a prévia das páginas e tem botões de publicar e descartar.
- Carregar uma versão antiga passa pelo rascunho.

## 0.4.0 — 31/12/2026

- Edição de conteúdo pelo painel (`/painel/conteudo`): marca e cores, banner e títulos, lojas (dados, canais, horários, pausa manual, datas especiais, reservas e mesas), links de apoio, dias fechados, avaliações, Instagram, mascote, vagas e textos das reservas.
- Envio de imagens pelo painel e histórico das 20 últimas versões, com restauração.
- Aviso quando duas pessoas editam ao mesmo tempo.

## 0.3.0 — 31/12/2026

- Painel da loja em `/painel`, com login, papéis e registro de auditoria.
- Reservas: confirmar, marcar presença ou falta, cancelar, avisar no WhatsApp e bloquear horário.
- Candidaturas: ler, mudar a situação, baixar o currículo e excluir de vez.
- Sugestões: ler, anotar e marcar como lida.

## 0.2.0 — 31/12/2026

- Reservas em `/reservas`: unidade, pessoas, dia, ambiente, horário, dados, combinados, código, acompanhar e cancelar. Capacidade por mesas configuráveis, com união de mesas, folga, bloqueios e limite simultâneo.
- Trabalhe conosco em `/trabalhe`: candidatura com currículo opcional e consentimento registrado.
- Correção: em modo de prévia a sugestão não é mais gravada.

## 0.1.0 — 31/12/2026

- Mapeamento da página de referência, das reservas e do trabalhe conosco.
- Página de links própria: cabeçalho, herói, lojas, indicadores, apoio, sugestão, avaliações, Instagram, mascote e barra fixa.
- Motor de funcionamento com pausa manual, datas especiais, vários intervalos, retirada e fuso por loja.
- Cálculo de indicadores a partir de eventos de pedido, com proteções contra dado ruim.
- Motor de mensagens do mascote.
- Registro de origem e eventos; recebimento de sugestões.
- 41 testes unitários e 123 execuções de testes de ponta a ponta (64 no perfil celular, 59 no perfil computador).
- Comparação visual automatizada com a referência em 13 tamanhos de tela.
