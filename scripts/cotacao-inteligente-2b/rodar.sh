#!/usr/bin/env bash
# Monta um banco isolado e descartável e roda os testes da Etapa 2B. Nunca aponta para o projeto.
# Uso: bash scripts/cotacao-inteligente-2b/rodar.sh  (com o Postgres local de scripts/etapa-b/LEIAME.md ligado)
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; EB="$AQUI/../etapa-b"
mkdir -p /tmp/etapa-b && cp "$EB"/base.sql "$EB"/env.sh /tmp/etapa-b/
. /tmp/etapa-b/env.sh
reset_db >/dev/null 2>&1
cd "$AQUI"
L -f base_extra.sql >/dev/null
LOG=$(mktemp /tmp/ci2b-sql.XXXXXX)
{ L --single-transaction -f migracao.sql; L -f testes.sql
  L --single-transaction -f reversao.sql; L -f testes_reversao.sql
  L --single-transaction -f migracao.sql; echo "== 6. Reaplicação após reversão: sem erro"; } >"$LOG" 2>&1 || true
rg "NOTICE|^==|ERROR|ERRO" "$LOG" | sed 's/^psql:[^ ]* //; s/^NOTICE:  //' | cut -c1-240
if rg -q 'FALHOU|ERROR:' "$LOG"; then exit 1; fi
