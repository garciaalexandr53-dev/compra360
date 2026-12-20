#!/usr/bin/env bash
# Monta o banco isolado do zero e roda todos os testes da proteção. Nunca aponta para o projeto.
# Uso: bash scripts/trava-finalizada/rodar.sh   (com o Postgres local de scripts/etapa-b/LEIAME.md ligado)
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; EB="$AQUI/../etapa-b"
mkdir -p /tmp/etapa-b && cp "$EB"/*.sql "$EB"/env.sh /tmp/etapa-b/
. /tmp/etapa-b/env.sh
montar() {
  (cd /tmp/etapa-b && reset_db >/dev/null 2>&1 && L --single-transaction -f migracao.sql && L -f "$AQUI/base_extra.sql" && L -f testes_base.sql) >/dev/null
  (cd "$AQUI" && L --single-transaction -f migracao.sql)
}
filtrar() { rg "NOTICE|^==|ERROR|ERRO" | sed 's/^psql:[^ ]* //; s/^NOTICE:  //' | cut -c1-240; }
montar
cd "$AQUI"
if [ "${1:-}" = "montar" ]; then exit 0; fi
LOG=$(mktemp /tmp/trava-sql.XXXXXX)
L -f testes.sql >"$LOG" 2>&1
L -f testes_envio.sql >>"$LOG" 2>&1
L -f testes_pausa.sql >>"$LOG" 2>&1
cat "$LOG" | filtrar
if rg -q 'FALHOU|ERROR:' "$LOG"; then exit 1; fi
