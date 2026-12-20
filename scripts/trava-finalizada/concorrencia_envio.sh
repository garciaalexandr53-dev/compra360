#!/usr/bin/env bash
# Concorrência das duas mudanças finais, no banco isolado (rodar depois de rodar.sh montar):
#  1. 20 preparações simultâneas do primeiro envio resultam em um único rascunho;
#  2. a religação espera uma alteração em andamento e a confere antes de religar.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; . "$AQUI/../etapa-b/env.sh"; cd "$AQUI"
U1=aaaaaaaa-0000-4000-8000-000000000001; F2=11111111-0000-4000-8000-000000000002; F3=11111111-0000-4000-8000-000000000003
como() { L -At -c "select set_config('request.jwt.claim.sub', '$U1', false)" -c "set role authenticated" -c "$1" | tail -1; }
C=$(L -At -c "select t.cotacao('$U1', 'rascunho')")
L -c "insert into cotacao_fornecedores (cotacao_id, fornecedor_id) values ('$C', '$F3')"
echo "== 1. 20 preparações simultâneas do mesmo primeiro envio"
for i in $(seq 20); do como "select coalesce(j ->> 'preparado', j ->> 'motivo') from public.enviar_pedido('$C', '$F3', 25.5, '[]', '{}', null, null, null, null, false, false, true) j" & done | sort | uniq -c | tr '\n' ' '; wait; echo
L -At -c "select 'pedidos do fornecedor: ' || count(*) || ' (' || string_agg(status::text, ',') || ')' from pedidos where cotacao_id = '$C' and fornecedor_id = '$F3'"
echo "== 2. Religação durante uma alteração em andamento"
K=$(L -At -c "select t.cotacao('$U1')"); L -c "select t.finalizar('$K')"
L -f reversao.sql
(L -c "begin" -c "update pedidos set itens = '[{\"produto\":\"Painel Led 24W\",\"quantidade\":3,\"fator\":1,\"preco\":37.98,\"total\":113.94}]' where cotacao_id = '$K' and fornecedor_id = '$F2'" -c "select pg_sleep(3)" -c "commit" >/dev/null &)
sleep 1
INICIO=$(date +%s); L -f reativacao.sql 2>&1 | sed 's/^psql:[^ ]* //; s/^NOTICE:  //'; echo "religação esperou $(( $(date +%s) - INICIO ))s pela alteração em andamento"
L -At -c "select 'economia da compra alterada: vigente=' || vigente || ', motivo=' || coalesce(motivo_substituicao, '-') from cotacao_economias where cotacao_id = '$K'" \
  -c "select 'disparos ligados: ' || count(*) from pg_trigger where not tgisinternal and tgname in ('trava_finalizada_pedidos','trava_finalizada_precos','trava_finalizada_cotacao_produtos','cotacao_economia_ao_alterar_pedido','cotacao_economia_ao_apagar_pedido')" \
  -c "select 'impasses: ' || deadlocks from pg_stat_database where datname = current_database()"
