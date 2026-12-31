# Pendências

## Precisa de decisão ou de material do dono

- Dados reais do Vitaliano: logo, fotos, horários, WhatsApp, endereço no Maps, Instagram. Hoje a configuração de demonstração traz só o que era conhecido (nome, cidade, link do cardápio) e horários de exemplo.
- Identidade visual: paleta, tipografia e mascote definitivos. O tema atual é provisório.
- Onde o site vai morar (endereço e hospedagem) e se fica neste repositório ou em um próprio.
- Autorização para integrar ao Tetteo e para qualquer publicação.

## Publicação

- No ar desde 31/12/2026 em `links.vitalianopizzaria.com.br`, ainda com o conteúdo de demonstração.
- A cópia de segurança diária fica na mesma VPS; falta uma cópia diária fora dela (destino S3 no Dokploy).

## Não implementado

- **Avisos por WhatsApp sem prova real**: o envio foi testado contra uma Evolution de mentira. Falta ligar a uma instância de verdade (endereço, instância e chave no servidor) e mandar uma mensagem real. O número de atendimento a clientes precisa estar conectado na Evolution.
- **Avisos**: não há aviso para candidaturas ou sugestões; a confirmação de entrega e a resposta do cliente não voltam para o painel.
- **Agendador dos lembretes**: roda dentro do servidor, de 5 em 5 minutos. Se o servidor ficar fora do ar durante todo o horário de envio (da hora configurada até as 21h), os lembretes daquele dia não saem sozinhos; o botão do painel resolve. Com mais de uma instância do servidor, só uma deve manter o agendador ligado.
- **Tempos ao vivo**: falta a chave do Cardápio Web no servidor, ligar no painel e confirmar quem dá a baixa da entrega.
- **Banco de dados**: hoje é arquivo local.
- **Prévia**: mostra as três páginas com o rascunho, mas os links internos da página (reserva, trabalhe) saem da prévia; use os atalhos da faixa do topo. As imagens enviadas valem na hora, sem passar pelo rascunho.
- **Um rascunho só**: é compartilhado por todos os usuários com o papel de conteúdo; não há rascunho por pessoa.
- **Imagens**: o painel aceita JPG, PNG e WebP até 2 MB e guarda como vieram; não redimensiona nem converte.
- Janelas próprias de horário de reserva: ainda só no arquivo de partida.
- **Usuários do painel** ficam em variável de ambiente; trocar senha exige gerar o hash de novo e reiniciar. Não há segundo fator.
- **Prazo de guarda** de candidaturas: a exclusão é manual, uma a uma.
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
- Etapas de reserva da referência depois da primeira tela e o formulário de vagas dela: lidos no código, não percorridos.
- O freio de login bloqueia por 10 minutos um usuário depois de 5 senhas erradas: quem souber o nome do usuário consegue travá-lo por esse tempo.
- O freio por origem confia no cabeçalho `x-forwarded-for`: só vale atrás de um proxy que o defina (o Traefik do Dokploy define). Exposto direto, o freio pode ser burlado.
- Com mais de uma instância do servidor, a trava que impede reserva dupla deixa de valer: precisa do banco.
- Documentação oficial da Saipos: não consultada.
