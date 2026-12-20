-- Depois de testes.sql: retirada da exceção temporária, pausa (reversao.sql) e religação.
\echo == 11. Retirada da exceção temporária
insert into t.ids select 'X', t.cotacao('aaaaaaaa-0000-4000-8000-000000000001', 'rascunho'); select t.finalizar(t.c('X'));
\i retirar_excecao.sql
select t.ok(t.recusado(t.u1(format($$update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = '%s' and status = 'rascunho'$$, t.c('X')))), 'sem a exceção: marcar rascunho como enviado em compra finalizada é recusado');
select t.ok(count(*) = 1 and bool_and(vigente), 'e o registro de economia continua vigente') from cotacao_economias where cotacao_id = t.c('X');
insert into t.ids select 'X2', t.cotacao('aaaaaaaa-0000-4000-8000-000000000001', 'rascunho');
insert into cotacao_fornecedores (cotacao_id, fornecedor_id, status_envio) values (t.c('X2'), '11111111-0000-4000-8000-000000000003', 'pendente');
update cotacao_fornecedores set status_envio = 'enviado' where cotacao_id = t.c('X2');
select t.u1(format($$select public.finalizar_cotacao('%s', null, true)$$, t.c('X2'))) as r \gset
select t.ok((:'r'::jsonb ->> 'pedidos_marcados')::int = 1
  and (select count(*) = 2 and bool_and(status = 'enviado') from pedidos where cotacao_id = t.c('X2'))
  and (select count(*) = 1 and bool_and(vigente and pedidos_enviados = 2) from cotacao_economias where cotacao_id = t.c('X2')), 'conclusão do aplicativo novo continua marcando os pedidos e congelando com eles');
\echo == 12. Pausa e religação
\i reversao.sql
select t.u1(format($$update precos set preco = preco + 1 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('X'))) as r \gset
select t.ok(:'r' = 'feito'
  and (t.u1(format($$select public.enviar_pedido('%s', '11111111-0000-4000-8000-000000000003', 9, '[]', '{}')$$, t.c('X')))::jsonb ->> 'motivo') = 'cotacao_encerrada',
  'pausada: o banco volta a aceitar alterações diretas; o envio pelo aplicativo novo continua recusando compra finalizada');
\i reativacao.sql
select t.ok(t.recusado(t.u1(format($$update precos set preco = preco + 1 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('X')))), 'religada: alterações voltam a ser recusadas');
