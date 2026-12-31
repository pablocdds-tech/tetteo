#!/bin/bash
# Copia diaria do volume da pagina de links (reservas, candidaturas, curriculos, conteudo e imagens).
# O volume e montado SO PARA LEITURA. A copia so conta depois de ser extraida e conferida.
set -euo pipefail
docker volume inspect pagina-de-links-dados > /dev/null
docker run --rm -i --network none \
  -v pagina-de-links-dados:/dados:ro \
  -v /etc/dokploy/backups-pagina-de-links:/copias \
  alpine:3.22 sh -s <<'DENTRO'
set -eu
umask 077
chmod 700 /copias
nome="dados-$(date -u +%Y%m%d-%H%M%S).tar.gz"
parcial="/copias/.parcial-$nome"
trap 'rm -f "$parcial"' EXIT
# Prova de restauracao: extrai e compara com o volume. O site segue no ar, entao algo pode
# mudar no meio e deixar a copia incoerente (um registro sem o seu curriculo, por exemplo).
# So vale copia identica ao volume: havendo diferenca, descarta e refaz.
tentativa=1
while :; do
  rm -rf /tmp/prova "$parcial"; mkdir /tmp/prova
  if tar -czf "$parcial" -C /dados . && tar -xzf "$parcial" -C /tmp/prova && diff -rq /tmp/prova /dados > /dev/null; then break; fi
  if [ "$tentativa" -ge 6 ]; then echo "COPIA FALHOU: o volume mudou em todas as tentativas" >&2; exit 1; fi
  tentativa=$((tentativa+1)); sleep 10
done
arquivos=$(find /tmp/prova -type f | wc -l)
mv "$parcial" "/copias/$nome"
# guarda 30 dias, e nunca menos que as 7 copias mais novas
ls -1 /copias | grep '^dados-.*\.tar\.gz$' | sort -r | tail -n +8 | while read -r velha; do
  find "/copias/$velha" -mtime +30 -delete
done
echo "COPIA OK $nome tamanho=$(stat -c %s "/copias/$nome") arquivos=$arquivos tentativas=$tentativa guardadas=$(ls -1 /copias | grep -c '^dados-')"
DENTRO
