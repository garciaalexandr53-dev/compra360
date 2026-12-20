-- Depois de testes.sql: envio em duas etapas (preparação, WhatsApp, registro do envio).
\set U1 '''aaaaaaaa-0000-4000-8000-000000000001'''
\set F1 '''11111111-0000-4000-8000-000000000001'''
\set F2 '''11111111-0000-4000-8000-000000000002'''
\set F3 '''11111111-0000-4000-8000-000000000003'''
\echo == 14. Envio em duas etapas: o WhatsApp não abriu
-- Cotação EV: fornecedor 1 com pedido enviado; fornecedor 2 com rascunho e envio anterior
-- registrado (status_envio = enviado); fornecedor 3 sem pedido.
insert into t.ids select 'EV', t.cotacao(:U1, 'rascunho');
insert into cotacao_fornecedores (cotacao_id, fornecedor_id) values (t.c('EV'), :F3);
insert into t.r select 'e_prep', t.u1(format($$select public.enviar_pedido('%s', %L, 25.5, '[{"produto":"Painel Led 24W","quantidade":1,"fator":1,"preco":25.5,"total":25.5}]', '{"pagamento":"28 dias"}', null, null, null, null, false, false, true)$$, t.c('EV'), :F3))::jsonb;
select t.ok((select (j ->> 'preparado')::boolean and not (j ->> 'gravado')::boolean and j ->> 'status' = 'rascunho' and (j ->> 'numero')::int = p.numero from t.r where k = 'e_prep')
  and p.status = 'rascunho' and p.enviado_at is null and p.total = 25.5 and jsonb_array_length(p.itens) = 1,
  'primeiro envio preparado: rascunho com número reservado, sem data de envio') from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F3;
insert into t.r select 'e_prep2', t.u1(format($$select public.enviar_pedido('%s', %L, 25.5, '[]', '{}', null, null, null, null, false, false, true)$$, t.c('EV'), :F3))::jsonb;
select t.ok((select j ->> 'motivo' = 'pedido_alterado' and j -> 'atual' ->> 'status' = 'rascunho' from t.r where k = 'e_prep2') and count(*) = 1,
  'nova tentativa sem conhecer o rascunho: nada duplicado, o pedido atual é devolvido') from pedidos where cotacao_id = t.c('EV') and fornecedor_id = :F3;
insert into t.r select 'e_prep3', t.u1(format($$select public.enviar_pedido('%s', %L, 51, '[{"produto":"Painel Led 24W","quantidade":2,"fator":1,"preco":25.5,"total":51}]', '{"pagamento":"28 dias"}', null, '%s', 'rascunho', null, false, true, true)$$, t.c('EV'), :F3, p.id))::jsonb
  from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F3;
select t.ok((select (j ->> 'preparado')::boolean and (j ->> 'numero')::int = (select (j ->> 'numero')::int from t.r where k = 'e_prep') from t.r where k = 'e_prep3')
  and count(*) = 1 and bool_and(status = 'rascunho' and enviado_at is null and total = 51),
  'nova tentativa: mesmo rascunho e mesmo número, conteúdo atualizado, sem duplicidade') from pedidos where cotacao_id = t.c('EV') and fornecedor_id = :F3;
select t.ok((select cardinality(k.pedidos_ids) = 1 from public.calcular_economia_cotacao(t.c('EV')) k), 'tentativa não concluída fica fora da economia (só o pedido enviado conta)');

\echo == 15. Reenvio: o pedido anterior só muda depois de o WhatsApp abrir
create table t.e_antes as select to_jsonb(p) j from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F1;
insert into t.r select 'e_re', t.u1(format($$select public.enviar_pedido('%s', %L, 999, '[{"produto":"Limpa Estofado 300 ml","quantidade":9,"fator":12,"preco":9.25,"total":999}]', '{"pagamento":"7 dias"}', null, '%s', 'enviado', '%s', true, true, true)$$, t.c('EV'), :F1, p.id, p.enviado_at))::jsonb
  from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F1;
select t.ok((select (j ->> 'preparado')::boolean and j ->> 'status' = 'enviado' from t.r where k = 'e_re')
  and to_jsonb(p) = (select j from t.e_antes), 'reenvio preparado: pedido anterior integralmente preservado (itens, total, condições, versão e data)')
  from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F1;

\echo == 16. WhatsApp aberto: registro do envio
insert into t.r select 'e_conf', t.u1(format($$select public.enviar_pedido('%s', %L, 51, '[{"produto":"Painel Led 24W","quantidade":2,"fator":1,"preco":25.5,"total":51}]', '{"pagamento":"28 dias"}', null, '%s', 'rascunho', null, false, false, false)$$, t.c('EV'), :F3, p.id))::jsonb
  from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F3;
select t.ok((select (j ->> 'gravado')::boolean and (j ->> 'numero')::int = (select (j ->> 'numero')::int from t.r where k = 'e_prep') and (j ->> 'versao')::int = 1 from t.r where k = 'e_conf')
  and count(*) = 1 and bool_and(status = 'enviado' and enviado_at is not null and total = 51),
  'registro do envio: o mesmo rascunho vira enviado, com o número reservado e sem duplicar') from pedidos where cotacao_id = t.c('EV') and fornecedor_id = :F3;

\echo == 17. Finalização não promove a tentativa não concluída
-- Fornecedor 2: rascunho de uma tentativa em que o WhatsApp não abriu, com envio anterior registrado.
insert into t.r select 'e_f2', t.u1(format($$select public.enviar_pedido('%s', %L, 113.94, '[{"produto":"Painel Led 24W","quantidade":6,"fator":1,"preco":18.99,"total":113.94}]', '{"pagamento":""}', null, '%s', 'rascunho', null, false, false, true)$$, t.c('EV'), :F2, p.id))::jsonb
  from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F2;
select t.ok((select status_envio = 'enviado' from cotacao_fornecedores where cotacao_id = t.c('EV') and fornecedor_id = :F2)
  and (select (j ->> 'preparado')::boolean from t.r where k = 'e_f2'), 'cenário: rascunho preparado de fornecedor com envio anterior registrado');
select t.ok((t.u1(format($$select public.finalizar_cotacao('%s', null, false)$$, t.c('EV')))::jsonb ->> 'finalizada')::boolean
  and (select status = 'rascunho' and enviado_at is null from pedidos where cotacao_id = t.c('EV') and fornecedor_id = :F2),
  'conclusão do aplicativo novo: o rascunho não é promovido, mesmo com envio anterior registrado');
select t.ok(count(*) = 1 and bool_and(vigente and pedidos_enviados = 2
  and not (pedidos_ids @> array[(select id from pedidos where cotacao_id = t.c('EV') and fornecedor_id = :F2)])),
  'economia congelada só com os dois pedidos realmente enviados') from cotacao_economias where cotacao_id = t.c('EV');

\echo == 18. Finalizada em outro aparelho antes do registro do envio
create table t.e_f2 as select to_jsonb(p) j from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F2;
insert into t.r select 'e_tarde', t.u1(format($$select public.enviar_pedido('%s', %L, 113.94, '[{"produto":"Painel Led 24W","quantidade":6,"fator":1,"preco":18.99,"total":113.94}]', '{"pagamento":""}', null, '%s', 'rascunho', null, false, false, false)$$, t.c('EV'), :F2, p.id))::jsonb
  from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F2;
insert into t.r select 'e_tarde_prep', t.u1(format($$select public.enviar_pedido('%s', %L, 1, '[]', '{}', null, null, null, null, false, false, true)$$, t.c('EV'), :F2))::jsonb;
select t.ok((select j ->> 'motivo' = 'cotacao_encerrada' from t.r where k = 'e_tarde') and (select j ->> 'motivo' = 'cotacao_encerrada' from t.r where k = 'e_tarde_prep')
  and to_jsonb(p) = (select j from t.e_f2), 'registro e preparação após a finalização: recusados com o motivo, rascunho intacto')
  from pedidos p where cotacao_id = t.c('EV') and fornecedor_id = :F2;
select t.ok(count(*) = 1 and bool_and(vigente), 'e a economia congelada continua vigente') from cotacao_economias where cotacao_id = t.c('EV');
