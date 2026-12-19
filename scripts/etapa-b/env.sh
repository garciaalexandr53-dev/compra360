L() { env -u PGHOST -u PGPORT -u PGUSER -u PGPASSWORD -u PGDATABASE psql -h /tmp/pg -p 55432 -U postgres -d "${DB:-etapab}" -v ON_ERROR_STOP=1 -X -q "$@"; }
reset_db() {
  DB=postgres L -c "drop database if exists etapab with (force)" 2>/dev/null
  DB=postgres L -c "drop role if exists anon" -c "drop role if exists authenticated" -c "drop role if exists service_role" 2>/dev/null
  DB=postgres L -c "create database etapab" && L -f /tmp/etapa-b/base.sql
}
