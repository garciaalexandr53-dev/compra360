. /tmp/etapa-b/env.sh
U1=aaaaaaaa-0000-4000-8000-000000000001
novo() { L -At -c "select t.cotacao('$U1', '${1:-enviado}')"; }
conta() { L -At -c "select count(*) || ' registro(s), ' || count(*) filter (where vigente) || ' vigente(s), pedidos no vigente: ' || coalesce(max(pedidos_enviados) filter (where vigente), 0) || ', economia vigente: ' || coalesce(max(economia) filter (where vigente)::text, '-') || ', eventos: ' || count(distinct finalizacao_id) from cotacao_economias where cotacao_id = '$1'"; }
FIN="update cotacoes set status = 'finalizada', finalizada_at = now() where id ="

echo "a) duas finalizações diretas simultâneas (a primeira segura a transação por 1,5 s)"
C=$(novo); (L -c "begin" -c "$FIN '$C'" -c "select pg_sleep(1.5)" -c "commit" >/dev/null 2>&1 &) ; sleep 0.4; L -c "$FIN '$C'" >/dev/null 2>&1; wait; sleep 1.5; conta $C

echo "b) 25 finalizações diretas disparadas ao mesmo tempo"
C=$(novo); for i in $(seq 25); do L -c "$FIN '$C'" >/dev/null 2>&1 & done; wait; conta $C

echo "c) 12 conclusões transacionais simultâneas da mesma cotação (uma deve concluir, as demais não)"
C=$(novo rascunho); for i in $(seq 12); do L -At -c "select t.como('authenticated', '$U1', \$\$select (public.finalizar_cotacao('$C', null, true) ->> 'finalizada')\$\$)" 2>&1 & done | sort | uniq -c | tr '\n' ' '; wait; echo; conta $C

echo "d) dois envios fora da conclusão ao mesmo tempo, em transações diferentes (registro preservado, nenhum vigente, nenhum recálculo)"
C=$(novo rascunho); L -c "insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, itens) values ('$C', '11111111-0000-4000-8000-000000000003', 'rascunho', 10, '$U1', '[{\"produto\":\"Painel Led 24W\",\"quantidade\":1,\"fator\":1,\"total\":10}]')" -c "$FIN '$C'" >/dev/null
(L -c "begin" -c "update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = '$C' and fornecedor_id = '11111111-0000-4000-8000-000000000002'" -c "select pg_sleep(1.5)" -c "commit" >/dev/null 2>&1 &); sleep 0.4
L -c "update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = '$C' and fornecedor_id = '11111111-0000-4000-8000-000000000003'" >/dev/null 2>&1; sleep 1.5; conta $C

echo "e) pedido sendo marcado como enviado enquanto outra sessão finaliza (finalização espera e inclui o pedido)"
C=$(novo rascunho)
(L -c "begin" -c "update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = '$C' and status = 'rascunho'" -c "select pg_sleep(1.5)" -c "commit" >/dev/null 2>&1 &); sleep 0.4
L -c "$FIN '$C'" >/dev/null 2>&1; sleep 1.5; conta $C

echo "f) conclusão transacional enquanto outra sessão marca o mesmo pedido (ordem de bloqueio pedidos -> cotação)"
C=$(novo rascunho)
(L -c "begin" -c "update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = '$C' and status = 'rascunho'" -c "select pg_sleep(1.5)" -c "commit" >/dev/null 2>&1 &); sleep 0.4
L -At -c "select t.como('authenticated', '$U1', \$\$select public.finalizar_cotacao('$C', null, true)::text\$\$)" 2>&1 | cut -c1-160; sleep 1.5; conta $C

echo "g) reabertura e nova finalização repetidas 10 vezes, com 3 sessões concorrentes em cada passo"
C=$(novo); for i in $(seq 10); do for j in 1 2 3; do L -c "$FIN '$C'" >/dev/null 2>&1 & done; wait; for j in 1 2 3; do L -c "update cotacoes set status = 'ativa', finalizada_at = null, reaberta_em = now() where id = '$C'" >/dev/null 2>&1 & done; wait; done; L -c "$FIN '$C'" >/dev/null; conta $C
L -At -c "select 'registros anteriores preservados com R\$ 47,04: ' || count(*) filter (where not vigente and economia = 47.04) || ' de ' || count(*) filter (where not vigente) from cotacao_economias where cotacao_id = '$C'"
echo "geral"; L -At -c "select 'cotações com mais de um vigente: ' || count(*) from (select 1 from cotacao_economias where vigente group by cotacao_id having count(*) > 1) x" -c "select 'impasses (deadlocks) registrados pelo banco: ' || deadlocks from pg_stat_database where datname = 'etapab'"
echo "h) envio de pedido enquanto outra sessão está no meio de uma finalização direta (o envio espera e o registro deixa de ser vigente)"
C=$(novo rascunho)
(L -c "begin" -c "$FIN '$C'" -c "select pg_sleep(1.5)" -c "commit" >/dev/null 2>&1 &); sleep 0.4
L -c "update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = '$C' and status = 'rascunho'" >/dev/null 2>&1; sleep 1.5; conta $C
