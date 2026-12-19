-- Pausa (reversao.sql) e reativação (reativacao.sql): composição dos pedidos durante a pausa.
\set U1 '''aaaaaaaa-0000-4000-8000-000000000001'''
\set F3 '''11111111-0000-4000-8000-000000000003'''
create table t.rp (k text primary key, id uuid);
insert into t.rp select k, t.cotacao(:U1) from unnest(array['igual','conferida','reaberta','refinalizada','novo_fornecedor','troca','itens','voltou_rascunho','excluido','confirmado','total','duplicado']) k;
select t.finalizar(id) from t.rp;
select t.ok(count(*) = 12 and bool_and(vigente and economia = 47.04 and cardinality(pedidos_ids) = 2 and pedidos_assinatura <> ''), 'antes da pausa: 12 compras congeladas, cada uma com a lista e a assinatura dos seus pedidos') from cotacao_economias where cotacao_id in (select id from t.rp);
create table t.rp_antes as select e.id, to_jsonb(e) - 'vigente' - 'substituida_em' - 'motivo_substituicao' j from cotacao_economias e where cotacao_id in (select id from t.rp);
\i reversao.sql
select t.ok(count(*) = 0, 'pausa: os três disparos desligados') from pg_trigger where tgname like 'cotacao_economia_ao%';
-- alterações feitas durante a pausa
update pedidos set status = 'recebido' where cotacao_id = (select id from t.rp where k = 'conferida');
update cotacoes set status = 'ativa', finalizada_at = null, reaberta_em = now() where id = (select id from t.rp where k = 'reaberta');
update cotacoes set status = 'ativa', finalizada_at = null, reaberta_em = now() where id = (select id from t.rp where k = 'refinalizada');
update cotacoes set status = 'finalizada', finalizada_at = now() + interval '1 second' where id = (select id from t.rp where k = 'refinalizada');
insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, enviado_at, itens) select id, :F3, 'enviado', 5, :U1, now(), '[]' from t.rp where k = 'novo_fornecedor';
-- troca: sai um pedido e entra outro, de outro fornecedor: a QUANTIDADE de pedidos e de fornecedores continua 2
delete from pedidos where cotacao_id = (select id from t.rp where k = 'troca') and fornecedor_id = '11111111-0000-4000-8000-000000000002';
insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, enviado_at, itens) select id, :F3, 'confirmado', 113.94, :U1, now(), '[{"produto":"Painel Led 24W","quantidade":6,"fator":1,"preco":18.99,"total":113.94}]' from t.rp where k = 'troca';
update pedidos set itens = '[{"produto":"Painel Led 24W","quantidade":60,"fator":1,"preco":18.99,"total":1139.40}]' where cotacao_id = (select id from t.rp where k = 'itens') and fornecedor_id = '11111111-0000-4000-8000-000000000002';
update pedidos set status = 'rascunho' where cotacao_id = (select id from t.rp where k = 'voltou_rascunho') and fornecedor_id = '11111111-0000-4000-8000-000000000002';
delete from pedidos where cotacao_id = (select id from t.rp where k = 'excluido') and fornecedor_id = '11111111-0000-4000-8000-000000000002';
insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, itens) select id, :F3, 'rascunho', 5, :U1, '[]' from t.rp where k = 'confirmado';
update pedidos set status = 'confirmado' where cotacao_id = (select id from t.rp where k = 'confirmado') and fornecedor_id = :F3;
update pedidos set total = total + 1 where cotacao_id = (select id from t.rp where k = 'total') and fornecedor_id = '11111111-0000-4000-8000-000000000002';
-- segundo pedido enviado para um fornecedor que já tinha pedido: a quantidade de FORNECEDORES continua 2
insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, enviado_at, itens) select id, '11111111-0000-4000-8000-000000000002', 'enviado', 1, :U1, now() - interval '1 day', '[]' from t.rp where k = 'duplicado';
-- rascunho novo não é pedido elegível: não pode retirar o registro
insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, itens) select id, :F3, 'rascunho', 5, :U1, '[]' from t.rp where k = 'igual';
select t.ok(count(*) = 12 and bool_and(vigente), 'durante a pausa nada é registrado: os 12 seguem marcados como vigentes até a reativação') from cotacao_economias where cotacao_id in (select id from t.rp);
\i reativacao.sql
select t.ok(e.vigente = (r.k in ('igual', 'conferida')) and coalesce(e.motivo_substituicao, '-') = esperado, format('%s: %s', r.k, case when e.vigente then 'continua vigente' else 'retirado de vigência (' || e.motivo_substituicao || ')' end))
  from t.rp r join cotacao_economias e on e.cotacao_id = r.id and e.id in (select id from t.rp_antes)
  join (values ('igual', '-'), ('conferida', '-'), ('reaberta', 'reabertura'), ('refinalizada', 'reabertura'), ('novo_fornecedor', 'envio_fora_da_conclusao'), ('troca', 'envio_fora_da_conclusao'),
    ('itens', 'pedidos_alterados'), ('voltou_rascunho', 'pedidos_alterados'), ('excluido', 'pedidos_alterados'), ('confirmado', 'envio_fora_da_conclusao'), ('total', 'pedidos_alterados'), ('duplicado', 'envio_fora_da_conclusao')) v(k, esperado) on v.k = r.k
  order by r.k;
select t.ok(count(*) = 12 and bool_and(to_jsonb(e) - 'vigente' - 'substituida_em' - 'motivo_substituicao' = a.j), 'os 12 registros continuam existindo, com todos os valores idênticos aos de antes da pausa')
  from cotacao_economias e join t.rp_antes a on a.id = e.id;
select t.ok(count(*) = 12, 'nenhum registro novo foi criado pela reativação') from cotacao_economias where cotacao_id in (select id from t.rp);
select t.ok(count(*) = 3, 'os três disparos religados') from pg_trigger where tgname like 'cotacao_economia_ao%';
\i reativacao.sql
select t.ok(count(*) filter (where vigente) = 2 and count(*) = 12 and (select count(*) = 3 from pg_trigger where tgname like 'cotacao_economia_ao%'), 'reativar de novo não muda nada') from cotacao_economias where cotacao_id in (select id from t.rp);
-- falha na conferência de uma compra: tratamento seguro
insert into t.rp select 'falha', t.cotacao(:U1); select t.finalizar(id) from t.rp where k = 'falha';
\i reversao.sql
alter function public.calcular_economia_cotacao(uuid) rename to calcular_economia_cotacao_off;
\i reativacao.sql
alter function public.calcular_economia_cotacao_off(uuid) rename to calcular_economia_cotacao;
select t.ok(count(*) filter (where vigente) = 0 and bool_and(economia = 47.04), 'se a conferência falhar, os registros saem de vigência (valores intactos) em vez de ficarem como congelados') from cotacao_economias where cotacao_id in (select id from t.rp where k in ('falha', 'igual', 'conferida'));
-- depois de religado, tudo volta a funcionar
update cotacoes set status = 'ativa', finalizada_at = null, reaberta_em = now() where id = (select id from t.rp where k = 'falha');
select t.finalizar(id) from t.rp where k = 'falha';
select t.ok(count(*) = 2 and count(*) filter (where vigente and economia = 47.04) = 1, 'após a reativação, reabrir e finalizar volta a congelar em novo registro') from cotacao_economias where cotacao_id = (select id from t.rp where k = 'falha');
