#!/usr/bin/env bash
# Banco local descartável. Nenhuma variável/conexão do Lovable Cloud é utilizada.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; EB="$AQUI/../etapa-b"
if [ "${1:-}" != "--interno" ]; then
  exec nix shell nixpkgs#postgresql_17 -c bash "$0" --interno
fi
RAIZ=$(mktemp -d /tmp/ci2b-pg.XXXXXX)
chmod 755 "$RAIZ"; mkdir "$RAIZ/data" "$RAIZ/socket"
INIT=$(command -v initdb); CTL=$(command -v pg_ctl)
if [ "$(id -u)" = 0 ]; then
  chown nobody:nogroup "$RAIZ/data" "$RAIZ/socket"
  COMO=(runuser -u nobody --)
else COMO=(); fi
"${COMO[@]}" "$INIT" -D "$RAIZ/data" -U postgres -A trust >"$RAIZ/init.log"
"${COMO[@]}" "$CTL" -D "$RAIZ/data" -o "-p 55432 -k $RAIZ/socket -c listen_addresses=''" -l "$RAIZ/socket/server.log" -w start >/dev/null
trap '"${COMO[@]}" "$CTL" -D "$RAIZ/data" -m fast -w stop >/dev/null' EXIT
. "$EB/env.sh"
# Sobrescreve explicitamente a conexão da réplica; o servidor só ouve neste socket local.
L() { env -u PGHOST -u PGPORT -u PGUSER -u PGPASSWORD -u PGDATABASE psql -h "$RAIZ/socket" -p 55432 -U postgres -d "${DB:-etapab}" -v ON_ERROR_STOP=1 -X -q "$@"; }
DB=postgres L -c 'create database etapab'
L -f "$EB/base.sql"
L -f "$AQUI/base_extra.sql"
LOG="$RAIZ/testes.log"
RC=0
(cd "$AQUI" && L --single-transaction -f migracao.sql && L -f testes.sql &&
 L --single-transaction -f reversao.sql && L -f testes_reversao.sql &&
 L --single-transaction -f migracao.sql && echo '== 6. Reaplicação após reversão: sem erro') >"$LOG" 2>&1 || RC=$?
rg "NOTICE|^==|ERROR|ERRO" "$LOG" | sed 's/^psql:[^ ]* //; s/^NOTICE:  //' | cut -c1-240
if [ "$RC" != 0 ] || rg -q 'FALHOU|ERROR:' "$LOG"; then echo "Log local: $LOG"; exit 1; fi
