-- Testes da proteção da compra finalizada, em banco isolado e descartável.
-- Ordem: scripts/etapa-b/base.sql, etapa-b/migracao.sql, base_extra.sql, etapa-b/testes_base.sql,
-- migracao.sql (este diretório) e então este arquivo.
\set U1 '''aaaaaaaa-0000-4000-8000-000000000001'''
\set U2 '''bbbbbbbb-0000-4000-8000-000000000002'''
\set ADM '''cccccccc-0000-4000-8000-000000000003'''
\set F1 '''11111111-0000-4000-8000-000000000001'''
\set F2 '''11111111-0000-4000-8000-000000000002'''
\set F3 '''11111111-0000-4000-8000-000000000003'''
\set F4 '''11111111-0000-4000-8000-000000000004'''
create function t.c(_k text) returns uuid language sql stable as $$ select id from t.ids where k = _k $$;
create function t.u1(_sql text) returns text language sql as $$ select t.como('authenticated', 'aaaaaaaa-0000-4000-8000-000000000001', _sql) $$;
create function t.foto(_c uuid) returns text language sql stable as $$
  select md5(coalesce((select string_agg(x::text, '|' order by id) from pedidos x where cotacao_id = _c), '') || '#' ||
             coalesce((select string_agg(x::text, '|' order by id) from cotacao_produtos x where cotacao_id = _c), '') || '#' ||
             coalesce((select string_agg((x.id, x.cotacao_produto_id, x.fornecedor_id, x.preco)::text, '|' order by x.id) from precos x join cotacao_produtos cp on cp.id = x.cotacao_produto_id where cp.cotacao_id = _c), '')) $$;
create function t.recusado(r text) returns boolean language sql immutable as $$ select r like 'ERRO C360F %' $$;
insert into user_roles values ('cccccccc-0000-4000-8000-000000000003', 'admin');
grant select on t.ids to authenticated, anon, service_role;

\echo == 1. Cotação ativa: nada muda para quem está comprando
insert into t.ids select 'A', t.cotacao(:U1, 'rascunho');
select t.u1(format($$update pedidos set total = 120, itens = '[{"produto":"Painel Led 24W","quantidade":7,"fator":1,"preco":18.99,"total":132.93}]' where cotacao_id = '%s' and status = 'rascunho'$$, t.c('A'))) as r \gset
select t.ok(:'r' = 'feito' and (select total = 120 from pedidos where cotacao_id = t.c('A') and status = 'rascunho'), 'ativa: rascunho pode ser ajustado');
select t.ok(t.u1(format($$insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by) values ('%s', %L, 'rascunho', 10, auth.uid())$$, t.c('A'), :F3)) = 'feito', 'ativa: pedido pode ser criado');
select t.u1(format($$delete from pedidos where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F3)) as r \gset
select t.ok(:'r' = 'feito' and not exists (select 1 from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F3), 'ativa: rascunho pode ser apagado');
select t.u1(format($$update precos set preco = 5.10 where fornecedor_id = %L and cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s' and nome like 'Limpa%%')$$, :F1, t.c('A'))) as r \gset
select t.ok(:'r' = 'feito' and exists (select 1 from precos p join cotacao_produtos cp on cp.id = p.cotacao_produto_id where cp.cotacao_id = t.c('A') and p.preco = 5.10), 'ativa: preço pode ser alterado');
select t.u1(format($$update cotacao_produtos set quantidade = 2 where cotacao_id = '%s' and nome like 'Limpa%%'$$, t.c('A'))) as r \gset
select t.ok(:'r' = 'feito' and exists (select 1 from cotacao_produtos where cotacao_id = t.c('A') and quantidade = 2), 'ativa: quantidade pode ser alterada');
update precos set preco = 4.99 where preco = 5.10; update cotacao_produtos set quantidade = 1 where cotacao_id = t.c('A') and quantidade = 2;
update pedidos set total = 113.94, itens = '[{"produto":"Painel Led 24W","quantidade":6,"fator":1,"preco":18.99,"total":113.94}]' where cotacao_id = t.c('A') and status = 'rascunho';

\echo == 2. Envio em uma única operação (cotação ativa)
create table t.r (k text primary key, j jsonb);
insert into cotacao_fornecedores (cotacao_id, fornecedor_id) values (t.c('A'), :F3);
insert into t.r select 'novo', t.u1(format($$select public.enviar_pedido('%s', %L, 25.5, '[{"produto":"Painel Led 24W","quantidade":1,"fator":1,"preco":25.5,"total":25.5}]', '{"pagamento":"28 dias"}')$$, t.c('A'), :F3))::jsonb;
select t.ok((j ->> 'gravado')::boolean and (j ->> 'versao')::int = 1 and not (j ->> 'atualizado')::boolean and j ->> 'numero' is not null, 'primeiro envio cria o pedido já enviado, versão 1') from t.r where k = 'novo';
select t.ok(count(*) = 1 and bool_and(status = 'enviado' and total = 25.5 and enviado_at is not null and created_by = :U1::uuid and condicoes ->> 'pagamento' = '28 dias'),
  'pedido gravado com dono, itens, condições e data de envio') from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F3;
insert into t.r select 'semBase', t.u1(format($$select public.enviar_pedido('%s', %L, 25.5, '[]', '{}')$$, t.c('A'), :F3))::jsonb;
select t.ok(not (j ->> 'gravado')::boolean and j ->> 'motivo' = 'pedido_alterado' and j -> 'atual' ->> 'id' = (select j ->> 'id' from t.r where k = 'novo'),
  'segundo envio sem conhecer o pedido existente não duplica: devolve o pedido atual') from t.r where k = 'semBase';
select t.ok(count(*) = 1, 'continua um único pedido para o fornecedor') from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F3;
insert into t.r select 'igual', t.u1(format($$select public.enviar_pedido('%s', %L, 25.5, '[{"produto":"Painel Led 24W","quantidade":1,"fator":1,"preco":25.5,"total":25.5}]', '{"pagamento":"28 dias"}', null, '%s', 'enviado', '%s', false, false)$$,
  t.c('A'), :F3, p.id, p.enviado_at))::jsonb from pedidos p where cotacao_id = t.c('A') and fornecedor_id = :F3;
select t.ok((j ->> 'gravado')::boolean and (j ->> 'versao')::int = 1 and not (j ->> 'atualizado')::boolean, 'reenvio idêntico: mesma versão, sem aviso de atualização') from t.r where k = 'igual';
insert into t.r select 'mudou', t.u1(format($$select public.enviar_pedido('%s', %L, 51, '[{"produto":"Painel Led 24W","quantidade":2,"fator":1,"preco":25.5,"total":51}]', '{"pagamento":"28 dias"}', null, '%s', 'enviado', '%s', true, true)$$,
  t.c('A'), :F3, p.id, p.enviado_at))::jsonb from pedidos p where cotacao_id = t.c('A') and fornecedor_id = :F3;
select t.ok((j ->> 'gravado')::boolean and (j ->> 'versao')::int = 2 and (j ->> 'atualizado')::boolean and j ->> 'id' = (select j ->> 'id' from t.r where k = 'novo')
  and j ->> 'created_at' = (select j ->> 'created_at' from t.r where k = 'novo'), 'reenvio com mudança: nova versão, mesmo pedido e mesma data de emissão') from t.r where k = 'mudou';
insert into t.r select 'velho', t.u1(format($$select public.enviar_pedido('%s', %L, 99, '[]', '{}', null, '%s', 'enviado', '2020-01-01', true, true)$$, t.c('A'), :F3, p.id))::jsonb from pedidos p where cotacao_id = t.c('A') and fornecedor_id = :F3;
select t.ok(not (j ->> 'gravado')::boolean and j ->> 'motivo' = 'pedido_alterado' and (j -> 'atual' ->> 'versao')::int = 2
  and (select total = 51 from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F3), 'aparelho com informação antiga não sobrescreve o envio mais recente') from t.r where k = 'velho';
update pedidos set status = 'recebido' where cotacao_id = t.c('A') and fornecedor_id = :F3;
insert into t.r select 'recIgual', t.u1(format($$select public.enviar_pedido('%s', %L, 51, '[{"produto":"Painel Led 24W","quantidade":2,"fator":1,"preco":25.5,"total":51}]', '{"pagamento":"28 dias"}', null, '%s', 'recebido', '%s', false, false)$$,
  t.c('A'), :F3, p.id, p.enviado_at))::jsonb from pedidos p where cotacao_id = t.c('A') and fornecedor_id = :F3;
select t.ok((select (j ->> 'gravado')::boolean from t.r where k = 'recIgual') and status = 'recebido', 'pedido já conferido reenviado sem mudança continua recebido') from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F3;
insert into t.r select 'recMudou', t.u1(format($$select public.enviar_pedido('%s', %L, 76.5, '[{"produto":"Painel Led 24W","quantidade":3,"fator":1,"preco":25.5,"total":76.5}]', '{"pagamento":"28 dias"}', null, '%s', 'recebido', '%s', true, true)$$,
  t.c('A'), :F3, p.id, p.enviado_at))::jsonb from pedidos p where cotacao_id = t.c('A') and fornecedor_id = :F3;
select t.ok((select (j ->> 'gravado')::boolean from t.r where k = 'recMudou') and status = 'enviado' and versao = 3, 'pedido já conferido reenviado com itens diferentes reabre a conferência') from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F3;
insert into t.r select 'rasc', t.u1(format($$select public.enviar_pedido('%s', %L, 113.94, '[{"produto":"Painel Led 24W","quantidade":6,"fator":1,"preco":18.99,"total":113.94}]', '{"pagamento":""}', null, '%s', 'rascunho', null, false, true)$$,
  t.c('A'), :F2, p.id))::jsonb from pedidos p where cotacao_id = t.c('A') and fornecedor_id = :F2;
select t.ok((select (j ->> 'gravado')::boolean and (j ->> 'versao')::int = 1 from t.r where k = 'rasc') and count(*) = 1 and bool_and(status = 'enviado' and jsonb_array_length(itens) = 1),
  'rascunho vira enviado no mesmo pedido, sem duplicar') from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F2;
select t.ok(t.como('authenticated', :U2, format($$select public.enviar_pedido('%s', %L, 1, '[]', '{}')$$, t.c('A'), :F4)) like 'ERRO %Cotação não encontrada%'
  and not exists (select 1 from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F4), 'outro cliente não envia pedido na cotação alheia');
select t.ok(t.como('anon', null, format($$select public.enviar_pedido('%s', %L, 1, '[]', '{}')$$, t.c('A'), :F4)) like 'ERRO 42501%', 'visitante sem login não executa o envio');
select t.ok(t.como('service_role', null, format($$select public.enviar_pedido('%s', %L, 1, '[]', '{}')$$, t.c('A'), :F4)) like 'ERRO 42501%', 'chamada sem sessão de usuário é recusada');
delete from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F3;

\echo == 3. Compra finalizada: pedidos
select t.ok((t.u1(format($$select public.finalizar_cotacao('%s', null, false)$$, t.c('A')))::jsonb ->> 'finalizada')::boolean, 'compra finalizada pela conclusão do aplicativo');
create table t.fotos as select 'A' k, t.foto(t.c('A')) f, (select to_jsonb(e) from cotacao_economias e where cotacao_id = t.c('A') and vigente) e;
select t.ok((e ->> 'economia')::numeric = 47.04 and (e ->> 'total_comparado')::numeric = 173.82, 'economia congelada de referência: R$ 47,04 sobre R$ 173,82') from t.fotos where k = 'A';
insert into t.r select 'fin', t.u1(format($$select public.enviar_pedido('%s', %L, 9, '[]', '{}')$$, t.c('A'), :F3))::jsonb;
select t.ok(not (j ->> 'gravado')::boolean and j ->> 'motivo' = 'cotacao_encerrada' and j ->> 'status' = 'finalizada', 'envio novo após a finalização: recusado, com o motivo informado') from t.r where k = 'fin';
insert into t.r select 'finRe', t.u1(format($$select public.enviar_pedido('%s', %L, 59.88, '[{"produto":"Limpa Estofado 300 ml","quantidade":1,"fator":12,"preco":4.99,"total":59.88}]', '{}', null, '%s', 'enviado', '%s', false, false)$$,
  t.c('A'), :F1, p.id, p.enviado_at))::jsonb from pedidos p where cotacao_id = t.c('A') and fornecedor_id = :F1;
select t.ok(not (j ->> 'gravado')::boolean and j ->> 'motivo' = 'cotacao_encerrada', 'reenvio idêntico após a finalização: recusado (data de envio preservada)') from t.r where k = 'finRe';
select t.ok(t.recusado(t.u1(format($$insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by) values ('%s', %L, 'rascunho', 10, auth.uid())$$, t.c('A'), :F3))), 'gravação direta: criar rascunho é recusado');
select t.ok(t.recusado(t.u1(format($$insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, enviado_at) values ('%s', %L, 'enviado', 10, auth.uid(), now())$$, t.c('A'), :F3))), 'gravação direta: criar pedido enviado é recusado');
select t.ok(t.recusado(t.u1(format($$delete from pedidos where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F1))), 'gravação direta: apagar pedido é recusado');
select t.ok(t.recusado(t.u1(format($$update pedidos set itens = '[{"produto":"Outro produto","quantidade":12,"fator":1,"preco":4.99,"total":59.88}]' where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F1))), 'itens alterados mantendo o mesmo total: recusado');
select t.ok(t.recusado(t.u1(format($$update pedidos set total = 60 where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F1))), 'total alterado: recusado');
select t.ok(t.recusado(t.u1(format($$update pedidos set condicoes = '{"pagamento":"90 dias"}' where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F1))), 'condições alteradas: recusado');
select t.ok(t.recusado(t.u1(format($$update pedidos set versao = versao + 1 where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F1))), 'versão alterada: recusado');
select t.ok(t.recusado(t.u1(format($$update pedidos set enviado_at = now() + interval '1 day' where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F1))), 'data de envio alterada: recusado');
select t.ok(t.recusado(t.u1(format($$update pedidos set status = 'rascunho' where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F1))), 'voltar para rascunho: recusado');
select t.ok(t.recusado(t.u1(format($$update pedidos set fornecedor_id = %L where cotacao_id = '%s' and fornecedor_id = %L$$, :F4, t.c('A'), :F1))), 'trocar o fornecedor do pedido: recusado para o comprador');
select t.ok(t.recusado(t.u1(format($$update pedidos set cotacao_id = (select id from cotacoes where id <> '%s' limit 1) where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), t.c('A'), :F1))), 'mover o pedido para outra cotação: recusado');
select t.ok(t.u1(format($$update pedidos set total = total, itens = itens where cotacao_id = '%s'$$, t.c('A'))) = 'feito', 'gravação que não muda nada é aceita');
select t.ok(t.foto(t.c('A')) = f and (select to_jsonb(x) from cotacao_economias x where cotacao_id = t.c('A') and vigente) = e, 'depois de todas as tentativas: pedidos, preços, quantidades e economia congelada intactos') from t.fotos where k = 'A';

\echo == 4. Compra finalizada: preços e quantidades
select t.ok(t.recusado(t.u1(format($$update precos set preco = 1 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('A')))), 'comprador: alterar preço é recusado');
select t.ok(t.recusado(t.u1(format($$delete from precos where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('A')))), 'comprador: apagar preço é recusado');
select t.ok(t.recusado(t.u1(format($$insert into precos (cotacao_produto_id, fornecedor_id, preco) select id, %L, 3 from cotacao_produtos where cotacao_id = '%s'$$, :F4, t.c('A')))), 'comprador: incluir preço é recusado');
select t.ok(t.recusado(t.como('service_role', null, format($$insert into precos (cotacao_produto_id, fornecedor_id, preco) select id, %L, 7.77 from cotacao_produtos where cotacao_id = '%s' on conflict (cotacao_produto_id, fornecedor_id) do update set preco = excluded.preco$$, :F2, t.c('A')))),
  'link do fornecedor (chave de serviço): gravar preço é recusado');
select t.ok(t.recusado(t.como('service_role', null, format($$update precos set preco = null where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('A')))), 'chave de serviço: limpar preço é recusado');
select t.ok(t.u1(format($$update precos set preco = preco where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('A'))) = 'feito', 'regravar o mesmo preço é aceito');
select t.ok(t.recusado(t.u1(format($$update cotacao_produtos set quantidade = 99 where cotacao_id = '%s'$$, t.c('A')))), 'alterar quantidade é recusado');
select t.ok(t.recusado(t.u1(format($$update cotacao_produtos set fator_embalagem = 24 where cotacao_id = '%s'$$, t.c('A')))), 'alterar fator de embalagem é recusado');
select t.ok(t.recusado(t.u1(format($$update cotacao_produtos set tipo_embalagem = 'CX' where cotacao_id = '%s'$$, t.c('A')))), 'alterar embalagem é recusado');
select t.ok(t.recusado(t.u1(format($$update cotacao_produtos set nome = 'Outro nome' where cotacao_id = '%s'$$, t.c('A')))), 'renomear produto da cotação é recusado');
select t.ok(t.recusado(t.u1(format($$delete from cotacao_produtos where cotacao_id = '%s'$$, t.c('A')))), 'remover produto é recusado');
select t.ok(t.recusado(t.u1(format($$insert into cotacao_produtos (cotacao_id, nome, quantidade) values ('%s', 'Novo item', 1)$$, t.c('A')))), 'incluir produto é recusado');
select t.ok(t.u1(format($$update cotacao_produtos set ean = '7890000000000' where cotacao_id = '%s'$$, t.c('A'))) = 'feito', 'vínculo de cadastro (código de barras) continua livre');
update cotacao_produtos set ean = null where cotacao_id = t.c('A');
select t.ok(t.foto(t.c('A')) = f, 'preços e quantidades intactos') from t.fotos where k = 'A';
select t.ok(t.como('authenticated', :U2, format($$update precos set preco = 1 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('A'))) = 'feito' and t.foto(t.c('A')) = f,
  'outro cliente continua sem alcançar os dados (isolamento preservado)') from t.fotos where k = 'A';

\echo == 5. Conferência e recebimento depois da finalização
select t.como('service_role', null, format($$update pedidos set status = 'recebido' where cotacao_id = '%s' and fornecedor_id = %L and status = 'enviado'$$, t.c('A'), :F1)) as r \gset
select t.ok(:'r' = 'feito' and (select status = 'recebido' from pedidos where cotacao_id = t.c('A') and fornecedor_id = :F1), 'conferência da loja: enviado -> recebido aceito');
select t.ok(t.u1(format($$update pedidos set status = 'confirmado' where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F2)) = 'feito'
  and t.u1(format($$update pedidos set status = 'recebido' where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F2)) = 'feito', 'enviado -> confirmado -> recebido aceito');
select t.ok(t.recusado(t.u1(format($$update pedidos set status = 'enviado' where cotacao_id = '%s' and fornecedor_id = %L$$, t.c('A'), :F2))), 'recebido -> enviado é recusado');
select t.ok(t.recusado(t.como('service_role', null, format($$update pedidos set status = 'recebido', total = 1 where cotacao_id = '%s'$$, t.c('A')))), 'conferência não pode alterar o valor do pedido');
select t.ok(t.como('service_role', null, format($$insert into conferencias (pedido_id) select id from pedidos where cotacao_id = '%s'$$, t.c('A'))) = 'feito', 'registro da conferência continua sendo gravado');
select t.ok((select to_jsonb(x) from cotacao_economias x where cotacao_id = t.c('A') and vigente) = e, 'recebimento não mexe na economia congelada') from t.fotos where k = 'A';

\echo == 6. Reabertura libera e a nova finalização trava de novo
select t.ok(t.u1(format($$update cotacoes set status = 'ativa', finalizada_at = null, reaberta_em = now() where id = '%s'$$, t.c('A'))) = 'feito', 'cotação reaberta');
select t.ok(t.u1(format($$update precos set preco = 19.50 where fornecedor_id = %L and cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s' and nome like 'Painel%%')$$, :F2, t.c('A'))) = 'feito'
  and t.u1(format($$update cotacao_produtos set quantidade = 8 where cotacao_id = '%s' and nome like 'Painel%%'$$, t.c('A'))) = 'feito', 'reaberta: preço e quantidade liberados');
insert into t.r select 'reab', t.u1(format($$select public.enviar_pedido('%s', %L, 156, '[{"produto":"Painel Led 24W","quantidade":8,"fator":1,"preco":19.5,"total":156}]', '{"pagamento":""}', null, '%s', 'recebido', '%s', true, true)$$,
  t.c('A'), :F2, p.id, p.enviado_at))::jsonb from pedidos p where cotacao_id = t.c('A') and fornecedor_id = :F2;
select t.ok((j ->> 'gravado')::boolean and (j ->> 'atualizado')::boolean and (j ->> 'versao')::int = 2, 'reaberta: reenvio legítimo com alteração gravado como nova versão') from t.r where k = 'reab';
select t.u1(format($$select public.finalizar_cotacao('%s', null, false)$$, t.c('A'))) as r \gset
select t.ok((:'r'::jsonb ->> 'economia_registrada')::boolean
  and (select count(*) = 2 and count(*) filter (where vigente) = 1 from cotacao_economias where cotacao_id = t.c('A'))
  and (select economia = 47.04 from cotacao_economias where cotacao_id = t.c('A') and not vigente)
  and (select total_enviado = 215.88 from cotacao_economias where cotacao_id = t.c('A') and vigente), 'nova finalização grava registro novo (R$ 215,88 enviados) e preserva o anterior (R$ 47,04)');
select t.ok(t.recusado(t.u1(format($$update precos set preco = 1 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('A')))), 'finalizada de novo: preço volta a ser recusado');

\echo == 7. Versão antiga do aplicativo (exceção temporária)
insert into t.ids select 'V', t.cotacao(:U1, 'rascunho');
select t.ok(t.u1(format($$update cotacoes set status = 'finalizada', finalizada_at = now(), nome = 'Cotação antiga' where id = '%s'$$, t.c('V'))) = 'feito', 'versão antiga: finaliza a cotação diretamente');
select t.u1(format($$update pedidos set status = 'enviado', enviado_at = (select finalizada_at from cotacoes where id = '%1$s') where cotacao_id = '%1$s' and status = 'rascunho' and fornecedor_id in (%L)$$, t.c('V'), :F2)) as r \gset
select t.ok(:'r' = 'feito' and (select count(*) = 2 and bool_and(status = 'enviado' and enviado_at is not null) from pedidos where cotacao_id = t.c('V')), 'versão antiga: marcação dos rascunhos logo depois continua funcionando');
select t.ok(count(*) = 1 and bool_and(not vigente and motivo_substituicao = 'envio_fora_da_conclusao'), 'como já acontecia: o registro deixa de ser vigente e a compra é calculada na hora') from cotacao_economias where cotacao_id = t.c('V');
insert into t.ids select 'V2', t.cotacao(:U1, 'rascunho');
select t.finalizar(t.c('V2'));
select t.ok(t.recusado(t.u1(format($$update pedidos set status = 'enviado', enviado_at = now(), total = 500 where cotacao_id = '%s' and status = 'rascunho'$$, t.c('V2')))), 'marcação tardia com mudança de valor: recusada');
select t.ok(t.recusado(t.u1(format($$update pedidos set status = 'recebido' where cotacao_id = '%s' and status = 'rascunho'$$, t.c('V2')))), 'rascunho direto para recebido: recusado');

\echo == 8. Exclusões que já existiam continuam funcionando
insert into t.ids select 'D', t.cotacao(:U1); select t.finalizar(t.c('D'));
select t.u1(format($$delete from cotacoes where id = '%s'$$, t.c('D'))) as r \gset
select t.ok(:'r' = 'feito' and not exists (select 1 from cotacoes where id = t.c('D'))
  and not exists (select 1 from pedidos where cotacao_id = t.c('D')) and not exists (select 1 from cotacao_produtos where cotacao_id = t.c('D'))
  and not exists (select 1 from cotacao_economias where cotacao_id = t.c('D')), 'Histórico: apagar a cotação finalizada remove pedidos, produtos, preços e registro');
insert into t.ids select 'D2', t.cotacao(:U1); select t.finalizar(t.c('D2'));
select t.u1(format($$delete from precos where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = '%s')$$, t.c('D2'))) as r1 \gset
select t.u1(format($$delete from cotacao_produtos where cotacao_id = '%s'$$, t.c('D2'))) as r2 \gset
select t.u1(format($$delete from cotacoes where id = '%s'$$, t.c('D2'))) as r \gset
select t.ok(t.recusado(:'r1') and t.recusado(:'r2') and :'r' = 'feito' and not exists (select 1 from cotacoes where id = t.c('D2')),
  'versão antiga do Histórico: as limpezas avulsas são recusadas e a exclusão da cotação conclui tudo');
insert into t.ids select 'D3', t.cotacao(:U1); select t.finalizar(t.c('D3'));
insert into fornecedores (id, nome) values ('11111111-0000-4000-8000-0000000000aa', 'Será apagado');
insert into t.ids select 'D4', t.cotacao(:U1); 
update precos set fornecedor_id = '11111111-0000-4000-8000-0000000000aa' where fornecedor_id = :F2 and cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = t.c('D4'));
update pedidos set fornecedor_id = '11111111-0000-4000-8000-0000000000aa' where fornecedor_id = :F2 and cotacao_id = t.c('D4');
select t.finalizar(t.c('D4'));
select t.como('service_role', null, $$delete from fornecedores where id = '11111111-0000-4000-8000-0000000000aa'$$) as r \gset
select t.ok(t.recusado(:'r'), 'excluir fornecedor que apagaria pedidos finalizados é recusado');
select t.ok((select count(*) = 2 from pedidos where cotacao_id = t.c('D4')) and (select count(*) = 6 from precos p join cotacao_produtos cp on cp.id = p.cotacao_produto_id where cp.cotacao_id = t.c('D4')),
  'exclusão indireta recusada: pedidos e preços preservados');
select t.ok(count(*) = 1 and bool_and(vigente and economia = 47.04), 'e o valor congelado permanece intacto') from cotacao_economias where cotacao_id = t.c('D4');
insert into produtos (id, nome, user_id) values ('22222222-0000-4000-8000-000000000001', 'Produto de cadastro', :U1);
update cotacao_produtos set produto_id = '22222222-0000-4000-8000-000000000001' where cotacao_id = t.c('D3') and nome like 'Painel%';
select t.u1($$delete from produtos where id = '22222222-0000-4000-8000-000000000001'$$) as r \gset
select t.ok(t.recusado(:'r') and (select count(*) = 2 from cotacao_produtos where cotacao_id = t.c('D3')), 'excluir produto que apagaria quantidades finalizadas é recusado');

\echo == 9. Unificação de fornecedores pelo administrador
insert into t.ids select 'M', t.cotacao(:U1); select t.finalizar(t.c('M'));
select t.ok(t.como('authenticated', :ADM, format($$update pedidos set fornecedor_id = %L where cotacao_id = '%s' and fornecedor_id = %L$$, :F4, t.c('M'), :F2)) = 'feito', 'administrador (RLS): sem acesso direto, nada muda');
create function t.unificar(_de uuid, _para uuid, _c uuid) returns text language plpgsql security definer set search_path = public as $$
begin
  update precos set fornecedor_id = _para where fornecedor_id = _de and cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = _c);
  update pedidos set fornecedor_id = _para where fornecedor_id = _de and cotacao_id = _c;
  return 'unificado';
end $$;
select t.como('authenticated', :ADM, format($$select t.unificar(%L, %L, '%s')$$, :F2, :F4, t.c('M'))) as r \gset
select t.ok(t.recusado(:'r') and (select count(*) = 1 from pedidos where cotacao_id = t.c('M') and fornecedor_id = :F2), 'unificação que moveria pedidos finalizados é recusada, inclusive para administrador');
select t.ok(count(*) = 1 and bool_and(vigente), 'unificação recusada: economia congelada preservada') from cotacao_economias where cotacao_id = t.c('M');
select t.ok(t.recusado(t.u1(format($$select t.unificar(%L, %L, '%s')$$, :F2, :F4, t.c('M')))), 'a mesma troca por quem não é administrador: recusada');

\echo == 10. Permissões
select t.ok(not has_function_privilege('anon', 'public.enviar_pedido(uuid, uuid, numeric, jsonb, jsonb, uuid, uuid, text, timestamptz, boolean, boolean, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.enviar_pedido(uuid, uuid, numeric, jsonb, jsonb, uuid, uuid, text, timestamptz, boolean, boolean, boolean)', 'execute'), 'enviar_pedido: só usuários autenticados');
select t.ok(bool_and(not has_function_privilege(r, p.oid, 'execute')), 'funções internas da proteção: ninguém executa diretamente')
  from pg_proc p cross join (values ('anon'), ('authenticated'), ('service_role')) x(r)
 where p.pronamespace = 'public'::regnamespace and (p.proname like '\_trava\_finalizada%' or p.proname = '_cotacao_economia_ao_alterar_pedido');
select t.ok(t.u1($$select public._trava_finalizada_recusar('x')$$) like 'ERRO 42501%', 'chamada direta de função interna é negada');

insert into t.ids select 'L', t.cotacao(:U1);
select t.ok(t.u1(format($$select public.enviar_pedido('%s', %L, 1, '[]', '{}', 'dddddddd-0000-4000-8000-000000000004')$$, t.c('L'), :F1)) like 'ERRO 42501%', 'loja diferente da cotação é recusada');
select t.ok(t.u1(format($$select public.enviar_pedido('%s', %L, 1, '[]', '{}')$$, t.c('L'), :F4)) like 'ERRO 42501%', 'fornecedor de fora da cotação é recusado');

\echo == 13. Segunda camada: manutenção excepcional não mantém registro falso como congelado
alter table pedidos disable trigger trava_finalizada_pedidos;
update pedidos set itens = '[{"produto":"Outro produto","quantidade":12,"fator":1,"preco":4.99,"total":59.88}]' where cotacao_id = t.c('M') and fornecedor_id = :F1;
alter table pedidos enable trigger trava_finalizada_pedidos;
select t.ok(count(*) = 1 and bool_and(not vigente and motivo_substituicao = 'pedidos_alterados' and economia = 47.04),
 'se itens mudarem com mesmo total durante manutenção: registro aposentado, valor preservado, nenhum recálculo') from cotacao_economias where cotacao_id = t.c('M');

insert into t.ids select 'E', t.cotacao(:U1, 'rascunho'); select t.finalizar(t.c('E'));
select t.ok(t.recusado(t.u1(format($$update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = '%s' and status = 'rascunho'$$, t.c('E')))),
 'a exceção não libera um envio tardio com data diferente da finalização');
insert into t.ids select 'DUP', t.cotacao(:U1);
select t.ok(t.u1(format($$insert into pedidos (cotacao_id, fornecedor_id, created_by) values ('%s', %L, auth.uid())$$, t.c('DUP'), :F1)) like 'ERRO 23505%%',
 'gravação direta não cria um segundo pedido para o mesmo fornecedor');
