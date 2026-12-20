#!/usr/bin/env bash
# Concorrência da proteção, em banco isolado: dois aparelhos, envio x finalização, envios
# simultâneos ao mesmo fornecedor e gravações diretas. Rodar depois de `bash rodar.sh montar`.
. /tmp/etapa-b/env.sh
U1=aaaaaaaa-0000-4000-8000-000000000001
F3=11111111-0000-4000-8000-000000000003
novo() { local c; c=$(L -At -c "select t.cotacao('$U1', '${1:-enviado}')"); L -c "insert into cotacao_fornecedores (cotacao_id, fornecedor_id) values ('$c', '$F3')" >/dev/null; echo "$c"; }
como() { L -At -c "select t.como('authenticated', '$U1', \$q\$$1\$q\$)" 2>&1; }
FIN="update cotacoes set status = 'finalizada', finalizada_at = now() where id ="
ITENS='[{"produto":"Painel Led 24W","quantidade":1,"fator":1,"preco":25.5,"total":25.5}]'

echo "a) 20 aparelhos enviam, ao mesmo tempo, o primeiro pedido ao mesmo fornecedor"
C=$(novo); for i in $(seq 20); do como "select public.enviar_pedido('$C', '$F3', 25.5, '$ITENS', '{}') ->> 'gravado'" & done | sort | uniq -c | tr '\n' ' '; wait; echo
L -At -c "select 'pedidos do fornecedor: ' || count(*) from pedidos where cotacao_id = '$C' and fornecedor_id = '$F3'"

rm -f /tmp/trava_b_ids.txt
echo "b) envio e finalização no mesmo instante, 40 vezes (o envio entra antes e faz parte do registro, ou é recusado)"
for i in $(seq 40); do
  C=$(novo)
  (como "select public.enviar_pedido('$C', '$F3', 25.5, '$ITENS', '{}') ->> 'gravado'" > /tmp/trava_b_$i.txt &)
  como "select public.finalizar_cotacao('$C', null, false) ->> 'finalizada'" >/dev/null
  echo "$C" >> /tmp/trava_b_ids.txt
done; wait; sleep 1
L -At -c "create table if not exists t.b (id uuid)" -c "truncate t.b" -c "\copy t.b from '/tmp/trava_b_ids.txt'"
L -At -c "select 'entrou antes e está no registro: ' || count(*) filter (where p.id is not null and p.id = any (e.pedidos_ids)) || ', recusado: ' || count(*) filter (where p.id is null) || ', gravado fora do registro (não pode ocorrer): ' || count(*) filter (where p.id is not null and not (p.id = any (e.pedidos_ids))) from t.b b join cotacao_economias e on e.cotacao_id = b.id and e.vigente left join pedidos p on p.cotacao_id = b.id and p.fornecedor_id = '$F3'"
echo "   respostas do envio: $(cat /tmp/trava_b_[0-9]*.txt | sort | uniq -c | tr '\n' ' ')"; rm -f /tmp/trava_b_[0-9]*.txt

echo "c) aparelho A finaliza (transação aberta por 1,5 s) e o aparelho B tenta reenviar com itens diferentes, gravando direto"
C=$(novo); (L -c "begin" -c "$FIN '$C'" -c "select pg_sleep(1.5)" -c "commit" >/dev/null 2>&1 &); sleep 0.4
como "update pedidos set itens = '$ITENS', total = 25.5, enviado_at = (select finalizada_at from cotacoes where id = '$C') where cotacao_id = '$C' and fornecedor_id = '11111111-0000-4000-8000-000000000001'" | cut -c1-90
L -At -c "select 'registro vigente: ' || count(*) filter (where vigente) || ', total do pedido: ' || (select total from pedidos where cotacao_id = '$C' and fornecedor_id = '11111111-0000-4000-8000-000000000001') from cotacao_economias where cotacao_id = '$C'"

echo "d) o mesmo, com o aparelho B alterando preço e quantidade"
C=$(novo); (L -c "begin" -c "$FIN '$C'" -c "select pg_sleep(1.5)" -c "commit" >/dev/null 2>&1 &); sleep 0.4
como "update precos set preco = 1 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '$C')" | cut -c1-90
como "update cotacao_produtos set quantidade = 50 where cotacao_id = '$C'" | cut -c1-90

echo "e) preço sendo gravado (transação aberta) enquanto outra sessão finaliza: a finalização espera e congela com o preço novo"
C=$(novo); (L -c "begin" -c "update precos set preco = 30 where preco = 23.00 and cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '$C')" -c "select pg_sleep(1.5)" -c "commit" >/dev/null 2>&1 &); sleep 0.4
L -c "$FIN '$C'" >/dev/null 2>&1
L -At -c "select 'média congelada do Painel: ' || round((select avg(preco) from precos pr join cotacao_produtos cp on cp.id = pr.cotacao_produto_id where cp.cotacao_id = '$C' and cp.nome like 'Painel%'), 2) || ' (com o preço novo seria 23.30)'"

echo "f) 30 fornecedores respondendo ao mesmo tempo em que a compra é finalizada (sem impasse; depois da finalização, recusados)"
C=$(novo)
for i in $(seq 30); do L -At -c "select t.como('service_role', null, \$q\$update precos set preco = preco + 0.01 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '$C')\$q\$)" 2>&1 | cut -c1-10 & [ $i = 15 ] && (L -c "$FIN '$C'" >/dev/null 2>&1 &); done | sort | uniq -c | tr '\n' ' '; wait; echo

echo "g) versão antiga: dois rascunhos marcados ao mesmo tempo depois da finalização (exceção temporária)"
C=$(novo rascunho); L -c "insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by) values ('$C', '$F3', 'rascunho', 10, '$U1')" -c "update cotacao_fornecedores set status_envio = 'enviado' where cotacao_id = '$C'" -c "$FIN '$C'" >/dev/null
(L -c "begin" -c "update pedidos set status = 'enviado', enviado_at = (select finalizada_at from cotacoes where id = '$C') where cotacao_id = '$C' and fornecedor_id = '11111111-0000-4000-8000-000000000002'" -c "select pg_sleep(1.5)" -c "commit" >/dev/null 2>&1 &); sleep 0.4
L -c "update pedidos set status = 'enviado', enviado_at = (select finalizada_at from cotacoes where id = '$C') where cotacao_id = '$C' and fornecedor_id = '$F3'" 2>&1 | cut -c1-80; sleep 1.5
L -At -c "select 'pedidos enviados: ' || count(*) filter (where status = 'enviado') || ' de ' || count(*) from pedidos where cotacao_id = '$C'"

echo "h) cotação apagada pelo Histórico enquanto outra sessão grava preço nela"
C=$(novo); L -c "update cotacao_fornecedores set status_envio = 'enviado' where cotacao_id = '$C'" -c "$FIN '$C'" >/dev/null
(L -c "begin" -c "delete from cotacoes where id = '$C'" -c "select pg_sleep(1)" -c "commit" >/dev/null 2>&1 &); sleep 0.3
como "update precos set preco = 2 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '$C')" | cut -c1-60; sleep 1
L -At -c "select 'cotação ainda existe: ' || exists (select 1 from cotacoes where id = '$C')"

echo "geral"; L -At -c "select 'impasses (deadlocks) registrados pelo banco: ' || deadlocks from pg_stat_database where datname = 'etapab'" -c "select 'cotações com mais de um registro vigente: ' || count(*) from (select 1 from cotacao_economias where vigente group by cotacao_id having count(*) > 1) x"
