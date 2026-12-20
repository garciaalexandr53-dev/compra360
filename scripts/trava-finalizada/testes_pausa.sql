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
  and (select count(*) = 1 and bool_and(vigente and pedidos_enviados = 2) from cotacao_economias where cotacao_id = t.c('X2')), 'finalizar_cotacao com marcação pedida (compatibilidade) continua marcando e congelando com eles');
\echo == 12. Pausa e religação
insert into t.ids select k, t.cotacao('aaaaaaaa-0000-4000-8000-000000000001') from unnest(array['RI','RD','RK','RC']) k;
select t.finalizar(id) from t.ids where k in ('RI','RD','RK','RC');
create table t.pausa_antes as select e.id, to_jsonb(e) - 'vigente' - 'substituida_em' - 'motivo_substituicao' j from cotacao_economias e;
\i reversao.sql
-- Durante a pausa: itens trocados com o MESMO total (RI), pedido enviado apagado (RD),
-- conferência da loja (RC) e nada (RK).
update pedidos set itens = '[{"produto":"Painel Led 24W","quantidade":3,"fator":1,"preco":37.98,"total":113.94}]' where cotacao_id = t.c('RI') and fornecedor_id = '11111111-0000-4000-8000-000000000002';
delete from pedidos where cotacao_id = t.c('RD') and fornecedor_id = '11111111-0000-4000-8000-000000000002';
update pedidos set status = 'recebido' where cotacao_id = t.c('RC');
select t.ok(count(*) = 4 and bool_and(vigente), 'pausada: os registros de economia ainda aparecem como vigentes') from cotacao_economias where cotacao_id in (t.c('RI'), t.c('RD'), t.c('RK'), t.c('RC'));
select t.u1(format($$update precos set preco = preco + 1 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('X'))) as r \gset
select t.ok(:'r' = 'feito'
  and (t.u1(format($$select public.enviar_pedido('%s', '11111111-0000-4000-8000-000000000003', 9, '[]', '{}')$$, t.c('X')))::jsonb ->> 'motivo') = 'cotacao_encerrada',
  'pausada: o banco volta a aceitar alterações diretas; o envio pelo aplicativo novo continua recusando compra finalizada');
\i reativacao.sql
select t.ok(t.recusado(t.u1(format($$update precos set preco = preco + 1 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('X')))), 'religada: alterações voltam a ser recusadas');
select t.ok(count(*) = 2 and bool_and(not vigente and motivo_substituicao = 'pedidos_alterados' and substituida_em is not null),
  'religação: economia de compra com itens trocados (mesmo total) ou pedido apagado na pausa deixa de ser vigente') from cotacao_economias where cotacao_id in (t.c('RI'), t.c('RD'));
select t.ok(count(*) = 3 and bool_and(vigente), 'religação: compra intacta, compra só conferida e compra com preço alterado seguem vigentes') from cotacao_economias where cotacao_id in (t.c('RK'), t.c('RC'), t.c('X'));
select t.ok(count(*) = (select count(*) from t.pausa_antes) and bool_and(to_jsonb(e) - 'vigente' - 'substituida_em' - 'motivo_substituicao' = a.j),
  'religação: nenhum registro apagado e nenhum valor alterado') from cotacao_economias e join t.pausa_antes a on a.id = e.id;
select t.ok(count(*) = 5 and bool_and(tgenabled = 'O'), 'religação: os cinco disparos ligados') from pg_trigger where not tgisinternal
  and tgname in ('trava_finalizada_pedidos', 'trava_finalizada_precos', 'trava_finalizada_cotacao_produtos', 'cotacao_economia_ao_alterar_pedido', 'cotacao_economia_ao_apagar_pedido');
select t.ok(t.recusado(t.u1(format($$update pedidos set itens = '[]' where cotacao_id = '%s'$$, t.c('RK')))), 'religada: conteúdo de pedido enviado volta a ser recusado');
