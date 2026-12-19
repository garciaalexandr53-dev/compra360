\set U1 '''aaaaaaaa-0000-4000-8000-000000000001'''
\set U2 '''bbbbbbbb-0000-4000-8000-000000000002'''
\echo == 1. Finalização, referência e repetição
insert into t.ids select 'A', t.cotacao(:U1);
select t.finalizar(id) from t.ids where k = 'A';
select t.ok(count(*) = 1 and bool_and(vigente), 'finalização direta gera um único registro vigente') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'A');
select t.ok(custo_medio = 220.86 and total_comparado = 173.82 and economia = 47.04 and percentual = 21.30 and situacao = 'economia' and cobertura = 'completa',
  format('referência: média %s, pedidos %s, economia %s, %s%%', custo_medio, total_comparado, economia, percentual)) from cotacao_economias where cotacao_id = (select id from t.ids where k = 'A');
select t.ok(e.user_id = c.created_by and e.loja_id = c.loja_id and e.finalizada_at = c.finalizada_at and e.origem = 'finalizacao' and e.metodologia_versao = 1 and e.calculada_em is not null,
  'registro guarda dono, loja, data da finalização, origem, versão e data do cálculo') from cotacao_economias e join cotacoes c on c.id = e.cotacao_id where c.id = (select id from t.ids where k = 'A');
update cotacoes set status = 'finalizada', finalizada_at = now() where id = (select id from t.ids where k = 'A');
update cotacoes set nome = 'outro nome' where id = (select id from t.ids where k = 'A');
select t.ok(count(*) = 1, 'finalização repetida não cria outro registro') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'A');

\echo == 2. Congelamento: preços, produtos e reenvio depois da finalização
create table t.antes as select to_jsonb(e) j from cotacao_economias e where cotacao_id = (select id from t.ids where k = 'A');
update precos set preco = preco * 3 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = (select id from t.ids where k = 'A'));
update cotacao_produtos set nome = 'Renomeado', quantidade = 99 where cotacao_id = (select id from t.ids where k = 'A') and nome like 'Limpa%';
delete from cotacao_produtos where cotacao_id = (select id from t.ids where k = 'A') and nome like 'Painel%';
update pedidos set itens = '[{"produto":"Painel Led 24W","quantidade":60,"fator":1,"total":1139.40}]', total = 1139.40, versao = versao + 1, enviado_at = now(), status = 'enviado'
  where cotacao_id = (select id from t.ids where k = 'A') and fornecedor_id = '11111111-0000-4000-8000-000000000002';
update pedidos set status = 'recebido' where cotacao_id = (select id from t.ids where k = 'A') and fornecedor_id = '11111111-0000-4000-8000-000000000001';
select t.ok(count(*) = 1 and bool_and(to_jsonb(e) = (select j from t.antes)), 'preço alterado, produto renomeado/excluído, reenvio com itens alterados e conferência não mudam o registro')
  from cotacao_economias e where cotacao_id = (select id from t.ids where k = 'A');

\echo == 3. Reabertura e nova finalização
update cotacoes set status = 'ativa', finalizada_at = null, reaberta_em = now() where id = (select id from t.ids where k = 'A');
select t.ok(count(*) = 1 and bool_and(not vigente and motivo_substituicao = 'reabertura' and substituida_em is not null and economia = 47.04 and custo_medio = 220.86),
  'reabertura preserva o registro anterior, com os mesmos valores, e ele deixa de ser o vigente') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'A');
select t.finalizar(id) from t.ids where k = 'A';
select t.ok(count(*) = 2 and count(*) filter (where vigente) = 1 and count(distinct finalizacao_id) = 2, 'nova finalização cria outro registro, de outro evento, e só um fica vigente')
  from cotacao_economias where cotacao_id = (select id from t.ids where k = 'A');
select t.ok((select economia from cotacao_economias where cotacao_id = i.id and not vigente) = 47.04
  and (select economia is distinct from 47.04 from cotacao_economias where cotacao_id = i.id and vigente), 'o registro antigo mantém R$ 47,04; o novo reflete os dados da nova finalização') from t.ids i where k = 'A';
select t.ok(count(*) filter (where vigente) = 1, 'na soma dos vigentes a cotação entra uma única vez') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'A');

\echo == 4. Pedido marcado como enviado depois da finalização (fora da conclusão)
insert into t.ids select 'B', t.cotacao(:U1, 'rascunho');
select t.finalizar(id) from t.ids where k = 'B';
select t.ok(count(*) = 1 and bool_and(vigente and pedidos_enviados = 1 and total_comparado = 59.88), 'na finalização entra só o pedido já enviado') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'B');
create table t.antes_b as select to_jsonb(e) - 'vigente' - 'substituida_em' - 'motivo_substituicao' j from cotacao_economias e where cotacao_id = (select id from t.ids where k = 'B');
update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = (select id from t.ids where k = 'B') and status = 'rascunho';
select t.ok(count(*) = 1, 'o primeiro envio após a finalização NÃO gera novo registro nem recalcula a economia') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'B');
select t.ok(count(*) filter (where vigente) = 0, 'a compra fica sem valor congelado vigente (será apresentada como calculada na hora)') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'B');
select t.ok(bool_and(not vigente and motivo_substituicao = 'envio_fora_da_conclusao' and substituida_em is not null and to_jsonb(e) - 'vigente' - 'substituida_em' - 'motivo_substituicao' = (select j from t.antes_b)),
  'o registro anterior fica preservado, com os mesmos valores, marcado como envio fora da conclusão') from cotacao_economias e where cotacao_id = (select id from t.ids where k = 'B');
update pedidos set status = 'enviado', enviado_at = now(), total = 1, itens = '[]' where cotacao_id = (select id from t.ids where k = 'B');
insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, enviado_at, itens) select id, '11111111-0000-4000-8000-000000000003', 'enviado', 5, :U1, now(), '[]' from t.ids where k = 'B';
select t.ok(count(*) = 1 and count(*) filter (where vigente) = 0, 'reenvios e novos pedidos posteriores continuam sem gerar registro') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'B');
update cotacoes set status = 'ativa', finalizada_at = null, reaberta_em = now() where id = (select id from t.ids where k = 'B');
select t.finalizar(id) from t.ids where k = 'B';
select t.ok(count(*) = 2 and count(*) filter (where vigente and motivo = 'finalizacao' and pedidos_enviados = 3) = 1, 'reabrir e finalizar de novo volta a congelar, em novo registro, com todos os pedidos') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'B');
insert into t.ids select 'B2', t.cotacao(:U1);
update pedidos set status = 'rascunho', enviado_at = null where cotacao_id = (select id from t.ids where k = 'B2');
select t.finalizar(id) from t.ids where k = 'B2';
update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = (select id from t.ids where k = 'B2');
select t.ok(count(*) = 0, 'finalizada sem pedido enviado e marcada depois: nenhum registro (calculada na hora)') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'B2');
insert into t.ids select 'B3', t.cotacao(:U1, 'rascunho');
alter table cotacoes disable trigger cotacao_economia_ao_mudar_status;
select t.finalizar(id) from t.ids where k = 'B3';
alter table cotacoes enable trigger cotacao_economia_ao_mudar_status;
update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = (select id from t.ids where k = 'B3') and status = 'rascunho';
select t.ok(count(*) = 0, 'compra antiga (finalizada antes da migração) com pedido marcado depois: nenhum registro é criado') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'B3');
insert into t.ids select 'B4', t.cotacao(:U1, 'rascunho');
update pedidos set status = 'enviado', enviado_at = now() where cotacao_id = (select id from t.ids where k = 'B4') and status = 'rascunho';
select t.ok(count(*) = 0, 'envio com a cotação ainda ativa não gera nada') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'B4');
select t.finalizar(id) from t.ids where k = 'B4';
select t.ok(count(*) = 1 and bool_and(vigente and pedidos_enviados = 2 and economia = 47.04), 'e a finalização seguinte congela com os dois pedidos') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'B4');

\echo == 5. Conclusão transacional (próximas versões do app)
insert into t.ids select 'C', t.cotacao(:U1, 'rascunho');
select t.ok(r like '%"finalizada": true%' and r like '%"pedidos_marcados": 1%' and r like '%"economia_registrada": true%', 'conclusão transacional: ' || r)
  from (select t.como('authenticated', :U1, format('select public.finalizar_cotacao(%L, %L, true)::text', (select id from t.ids where k = 'C'), 'Cotação 19/12/2026'))) x(r);
select t.ok(count(*) = 1 and bool_and(vigente and pedidos_enviados = 2 and economia = 47.04 and motivo = 'finalizacao'), 'um único registro, já com os dois pedidos')
  from cotacao_economias where cotacao_id = (select id from t.ids where k = 'C');
select t.ok(status = 'finalizada' and finalizada_at is not null and nome = 'Cotação 19/12/2026', 'cotação finalizada com data e nome') from cotacoes where id = (select id from t.ids where k = 'C');
select t.ok(r like '%"finalizada": false%', 'chamada repetida não refaz a conclusão: ' || r)
  from (select t.como('authenticated', :U1, format('select public.finalizar_cotacao(%L)::text', (select id from t.ids where k = 'C')))) x(r);
select t.ok(count(*) = 1, 'continua um único registro') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'C');
insert into t.ids select 'C2', t.cotacao(:U1, 'rascunho');
alter table public.cotacao_economias add constraint falha_simulada check (loja_id is distinct from 'eeeeeeee-0000-4000-8000-00000000000e') not valid;
update cotacoes set loja_id = 'eeeeeeee-0000-4000-8000-00000000000e' where id = (select id from t.ids where k = 'C2');
select t.ok(r like '%"finalizada": true%' and r like '%"pedidos_marcados": 1%' and r like '%"economia_registrada": false%', 'conclusão com falha simulada na gravação: conclui, marca o pedido e informa que não há registro: ' || r)
  from (select t.como('authenticated', :U1, format('select public.finalizar_cotacao(%L, null, true)::text', (select id from t.ids where k = 'C2')))) x(r);
alter table public.cotacao_economias drop constraint falha_simulada;
select t.ok(count(*) = 0, 'e a compra fica sem registro congelado') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'C2');
insert into t.ids select 'C3', t.cotacao(:U1, 'rascunho');
do $$ declare c uuid := (select id from t.ids where k = 'C3'); begin
  begin
    perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
    perform public.finalizar_cotacao(c, null, true);
    raise exception 'queda simulada no meio da operação';
  exception when others then null; end;
end $$;
select t.ok((select status = 'ativa' from cotacoes where id = i.id) and (select count(*) = 1 from pedidos where cotacao_id = i.id and status = 'rascunho') and (select count(*) = 0 from cotacao_economias where cotacao_id = i.id),
  'conclusão interrompida desfaz tudo: cotação segue ativa, pedido segue rascunho, nenhum registro') from t.ids i where k = 'C3';

\echo == 5b. Conclusão transacional: só confirma o que de fato aconteceu
insert into t.ids select 'C4', t.cotacao(:U1, 'rascunho');
create function t.bloqueia() returns trigger language plpgsql as $$ begin if new.nome = 'bloqueada' or old.nome = 'bloqueada' then return null; end if; return new; end $$;
create trigger t_bloqueia before update on public.cotacoes for each row execute function t.bloqueia();
alter table cotacoes disable trigger t_bloqueia; update cotacoes set nome = 'bloqueada' where id = (select id from t.ids where k = 'C4'); alter table cotacoes enable trigger t_bloqueia;
select t.ok(r like 'ERRO %A cotação não pôde ser finalizada%', 'atualização que não surte efeito: a conclusão responde com erro, nunca com finalizada = true: ' || r)
  from (select t.como('authenticated', :U1, format('select public.finalizar_cotacao(%L, null, true)::text', (select id from t.ids where k = 'C4')))) x(r);
select t.ok((select status = 'ativa' and finalizada_at is null from cotacoes where id = i.id) and (select count(*) = 1 from pedidos where cotacao_id = i.id and status = 'rascunho' and enviado_at is null) and (select count(*) = 0 from cotacao_economias where cotacao_id = i.id),
  'e tudo é desfeito: cotação segue ativa, pedido segue rascunho, nenhum registro') from t.ids i where k = 'C4';
drop trigger t_bloqueia on public.cotacoes; drop function t.bloqueia();
select t.ok(r like 'ERRO %Cotação não encontrada%', 'cotação inexistente: erro, sem confirmação: ' || r)
  from (select t.como('authenticated', :U1, $q$select public.finalizar_cotacao('99999999-0000-4000-8000-000000000009', null, true)::text$q$)) x(r);
select t.ok(r like 'ERRO 42501%', 'sessão sem usuário: erro, sem confirmação: ' || r)
  from (select t.como('authenticated', null, format('select public.finalizar_cotacao(%L, null, true)::text', (select id from t.ids where k = 'C4')))) x(r);

\echo == 5c. Marcação de pedidos: exatamente a regra atual de autorização de envio
-- f1 enviado (pedido já enviado), f2 enviado (rascunho), f3 pendente, f4 entregue, f5 falhou, f6 sem vínculo: só f2 pode ser marcado.
insert into t.ids select 'M', t.cotacao(:U1, 'rascunho');
insert into cotacao_fornecedores (cotacao_id, fornecedor_id, status_envio) select id, f, s::envio_status from t.ids, (values
  ('11111111-0000-4000-8000-000000000003'::uuid, 'pendente'), ('11111111-0000-4000-8000-000000000004', 'entregue'), ('11111111-0000-4000-8000-000000000005', 'falhou')) v(f, s) where k = 'M';
insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, itens) select id, f, 'rascunho', 10, :U1, '[{"produto":"Painel Led 24W","quantidade":1,"fator":1,"total":10}]' from t.ids, (values
  ('11111111-0000-4000-8000-000000000003'::uuid), ('11111111-0000-4000-8000-000000000004'), ('11111111-0000-4000-8000-000000000005'), ('11111111-0000-4000-8000-000000000006')) v(f) where k = 'M';
insert into t.ids select 'M2', t.cotacao(:U1, 'rascunho');
select t.ok(r like '%"finalizada": true%' and r like '%"pedidos_marcados": 1%', 'conclusão marca exatamente 1 pedido: ' || r)
  from (select t.como('authenticated', :U1, format('select public.finalizar_cotacao(%L, null, true)::text', (select id from t.ids where k = 'M')))) x(r);
select t.ok(count(*) filter (where status = 'enviado') = 2 and count(*) filter (where status = 'rascunho') = 4
  and bool_and(status = 'enviado') filter (where fornecedor_id in ('11111111-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002'))
  and bool_and(status = 'rascunho' and enviado_at is null) filter (where fornecedor_id not in ('11111111-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002')),
  'só o rascunho do fornecedor com envio registrado vira enviado; pendente, entregue, falhou e sem vínculo continuam rascunho') from pedidos where cotacao_id = (select id from t.ids where k = 'M');
select t.ok(pedidos_enviados = 2 and economia = 47.04 and cardinality(pedidos_ids) = 2, 'o registro congela só com os dois pedidos autorizados') from cotacao_economias where vigente and cotacao_id = (select id from t.ids where k = 'M');
select t.ok(count(*) filter (where status = 'rascunho') = 1 and (select status = 'ativa' from cotacoes where id = (select id from t.ids where k = 'M2')), 'pedido em rascunho de outra cotação não é tocado') from pedidos where cotacao_id = (select id from t.ids where k = 'M2');
select t.ok(r like '%"finalizada": true%' and r like '%"pedidos_marcados": 0%', 'sem pedir a marcação (demais pontos de finalização), nenhum pedido é marcado: ' || r)
  from (select t.como('authenticated', :U1, format('select public.finalizar_cotacao(%L)::text', (select id from t.ids where k = 'M2')))) x(r);
select t.ok(count(*) filter (where status = 'rascunho') = 1 and count(*) filter (where status = 'enviado') = 1, 'e o rascunho continua rascunho, mesmo com envio registrado') from pedidos where cotacao_id = (select id from t.ids where k = 'M2');
insert into t.ids select 'M3', t.cotacao(:U1, 'rascunho');
update pedidos set created_by = :U2 where cotacao_id = (select id from t.ids where k = 'M3') and status = 'rascunho';
select t.ok(r like '%"finalizada": true%' and r like '%"pedidos_marcados": 0%', 'pedido que o comprador não tem permissão de alterar não é marcado: ' || r)
  from (select t.como('authenticated', :U1, format('select public.finalizar_cotacao(%L, null, true)::text', (select id from t.ids where k = 'M3')))) x(r);
select t.ok(count(*) = 1, 'e ele segue em rascunho') from pedidos where cotacao_id = (select id from t.ids where k = 'M3') and status = 'rascunho';

\echo == 6. Sem pedido enviado, pontos residuais, sem base, acima e neutro
insert into t.ids select 'D', t.cotacao(:U1);
update pedidos set status = 'rascunho', enviado_at = null where cotacao_id = (select id from t.ids where k = 'D');
select t.finalizar(id) from t.ids where k = 'D';
select t.ok(count(*) = 0, 'finalização sem pedido enviado não gera registro') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'D');
with x as (insert into cotacoes (nome, created_by) values ('vazia', :U1) returning id) insert into t.ids select 'R1', id from x;
update cotacoes set status = 'finalizada' where id = (select id from t.ids where k = 'R1');
select t.ok((select count(*) from cotacao_economias where cotacao_id = i.id) = 0 and (select status = 'finalizada' and finalizada_at is null from cotacoes where id = i.id),
  'ponto residual (encerramento sem data, cotação vazia): finaliza como hoje e não gera registro') from t.ids i where k = 'R1';
insert into t.ids select 'R2', t.cotacao(:U1);
update cotacoes set status = 'finalizada' where id = (select id from t.ids where k = 'R2');
select t.ok((select count(*) = 1 and bool_and(finalizada_at is not null and economia = 47.04) from cotacao_economias where cotacao_id = i.id) and (select finalizada_at is null from cotacoes where id = i.id),
  'ponto residual com pedido enviado e sem data: registro usa a data do próprio registro; a cotação não é alterada') from t.ids i where k = 'R2';
insert into t.ids select 'S', t.cotacao(:U1);
delete from precos where fornecedor_id <> '11111111-0000-4000-8000-000000000001' and cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = (select id from t.ids where k = 'S'));
select t.finalizar(id) from t.ids where k = 'S';
select t.ok(count(*) = 1 and bool_and(situacao = 'sem-base' and cobertura = 'sem-base' and economia is null and custo_medio is null and total_comparado is null and percentual is null and total_enviado = 173.82 and itens_sem_media = 2),
  'sem dois preços válidos: registro "sem base", sem valor (nunca R$ 0,00)') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'S');
insert into t.ids select 'P', t.cotacao(:U1);
delete from precos where fornecedor_id <> '11111111-0000-4000-8000-000000000001' and cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = (select id from t.ids where k = 'P') and nome like 'Painel%');
select t.finalizar(id) from t.ids where k = 'P';
select t.ok(situacao = 'economia' and cobertura = 'parcial' and custo_medio = 95.08 and total_comparado = 59.88 and economia = 35.20 and itens_comparados = 1 and itens_sem_media = 1 and total_enviado = 173.82,
  'comparação parcial: item sem base sai dos dois lados da conta') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'P');
insert into t.ids select 'N', t.cotacao(:U1);
update precos set preco = 2 where cotacao_produto_id in (select id from cotacao_produtos where cotacao_id = (select id from t.ids where k = 'N'));
select t.finalizar(id) from t.ids where k = 'N';
select t.ok(situacao = 'acima' and economia < 0 and percentual < 0, format('acima da média: economia %s, %s%%', economia, percentual)) from cotacao_economias where cotacao_id = (select id from t.ids where k = 'N');
insert into t.ids select 'Z', t.cotacao(:U1);
update precos set preco = case when cp.nome like 'Limpa%' then 4.99 else 18.99 end from cotacao_produtos cp where cp.id = precos.cotacao_produto_id and cp.cotacao_id = (select id from t.ids where k = 'Z');
select t.finalizar(id) from t.ids where k = 'Z';
select t.ok(situacao = 'neutro' and economia = 0 and percentual = 0 and custo_medio = 173.82, 'neutro: igual à média, registrado como zero com base') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'Z');

\echo == 7. Segurança, permissões e isolamento
insert into t.ids select 'X', t.cotacao(:U2);
select t.finalizar(id) from t.ids where k = 'X';
select t.ok(t.como('authenticated', :U1, 'select count(*) from cotacao_economias where user_id <> auth.uid()') = '0' and t.como('authenticated', :U1, 'select count(*) > 0 from cotacao_economias') = 'true', 'cliente 1 lê só os próprios registros');
select t.ok(t.como('authenticated', :U1, 'select count(*) from cotacao_economias') = (select count(*)::text from cotacao_economias e join cotacoes c on c.id = e.cotacao_id join lojas l on l.id = c.loja_id where c.created_by = :U1 and l.user_id = :U1), 'e lê todos eles (mesmo conjunto das cotações e lojas que acessa)');
select t.ok(t.como('authenticated', :U2, 'select count(*) from cotacao_economias') = '1', 'cliente 2 lê só o seu (1 registro)');
select t.ok(t.como('authenticated', 'dddddddd-0000-4000-8000-000000000009', 'select count(*) from cotacao_economias') = '0', 'outro usuário autenticado não lê nada');
select t.ok(t.como('anon', null, 'select count(*) from cotacao_economias') like 'ERRO 42501%', 'visitante sem login não lê a tabela');
select t.ok(t.como('authenticated', :U1, 'insert into cotacao_economias (cotacao_id, finalizada_at, situacao, cobertura) select id, now(), ''sem-base'', ''sem-base'' from cotacoes limit 1') like 'ERRO 42501%', 'app não consegue incluir registro');
select t.ok(t.como('authenticated', :U1, 'update cotacao_economias set economia = 999999') like 'ERRO 42501%', 'app não consegue alterar valores');
select t.ok(t.como('authenticated', :U1, 'delete from cotacao_economias') like 'ERRO 42501%', 'app não consegue apagar registros');
select t.ok(t.como('service_role', null, 'update cotacao_economias set economia = 1') like 'ERRO 42501%', 'funções do servidor também não alteram registros');
select t.ok(t.como('authenticated', :U1, format('select (public.calcular_economia_cotacao(%L)).situacao', (select id from t.ids where k = 'X'))) like 'ERRO 42501%', 'cálculo interno não é acessível ao app');
select t.ok(t.como('authenticated', :U1, format('select public._registrar_economia_cotacao(%L)', (select id from t.ids where k = 'X'))) like 'ERRO 42501%', 'gravação interna não é acessível ao app');
select t.ok(t.como('anon', null, format('select public.finalizar_cotacao(%L)', (select id from t.ids where k = 'X'))) like 'ERRO 42501%', 'visitante sem login não executa a conclusão');
insert into t.ids select 'L1', t.cotacao(:U1); select t.finalizar(id) from t.ids where k = 'L1';
insert into lojas (id, nome, user_id) values ('cccccccc-0000-4000-8000-0000000000b2', 'Loja de outro cliente', :U2);
select t.ok(t.como('authenticated', :U1, format('select count(*) from cotacao_economias where cotacao_id = %L', (select id from t.ids where k = 'L1'))) = '1', 'registro visível quando o usuário acessa a cotação e a loja');
update cotacoes set loja_id = 'cccccccc-0000-4000-8000-0000000000b2' where id = (select id from t.ids where k = 'L1');
select t.ok(t.como('authenticated', :U1, format('select count(*) from cotacao_economias where cotacao_id = %L', (select id from t.ids where k = 'L1'))) = '0'
  and t.como('authenticated', :U2, format('select count(*) from cotacao_economias where cotacao_id = %L', (select id from t.ids where k = 'L1'))) = '0',
  'cotação em loja de outro cliente: nem o dono da cotação nem o dono da loja leem o registro (é preciso acessar as duas)');
update cotacoes set loja_id = null where id = (select id from t.ids where k = 'L1');
select t.ok(t.como('authenticated', :U1, format('select count(*) from cotacao_economias where cotacao_id = %L', (select id from t.ids where k = 'L1'))) = '1', 'cotação sem loja: vale só o acesso à cotação');
update cotacoes set created_by = :U2 where id = (select id from t.ids where k = 'L1');
select t.ok(t.como('authenticated', :U1, format('select count(*) from cotacao_economias where cotacao_id = %L', (select id from t.ids where k = 'L1'))) = '0'
  and t.como('authenticated', :U2, format('select count(*) from cotacao_economias where cotacao_id = %L', (select id from t.ids where k = 'L1'))) = '1',
  'a leitura acompanha o acesso atual à cotação, não uma cópia do dono guardada no registro');
update cotacoes set created_by = :U1, loja_id = md5('loja ' || :U1)::uuid where id = (select id from t.ids where k = 'L1');
select t.ok((select count(*) from pg_policies where schemaname = 'public' and tablename = 'cotacao_economias') = 1
  and (select cmd = 'SELECT' and roles = '{authenticated}' from pg_policies where schemaname = 'public' and tablename = 'cotacao_economias'), 'a tabela tem uma única política, só de leitura, só para usuários autenticados');
select t.ok(count(*) = 9 and count(*) filter (where prosecdef) = 2 and bool_and(prorettype = 'trigger'::regtype) filter (where prosecdef) and bool_and(proconfig @> array['search_path=""']),
  format('%s funções: só as %s de disparo são SECURITY DEFINER e todas usam search_path vazio', count(*), count(*) filter (where prosecdef)))
  from pg_proc where pronamespace = 'public'::regnamespace and (proname like '%economia%' or proname = 'finalizar_cotacao');
select t.ok(count(*) = 2 and bool_and(proname = 'finalizar_cotacao' and papel in ('authenticated', 'service_role')), 'só finalizar_cotacao é executável, e só por usuários autenticados e pelo servidor')
  from pg_proc p cross join (values ('public'), ('anon'), ('authenticated'), ('service_role')) r(papel)
  where pronamespace = 'public'::regnamespace and (proname like '%economia%' or proname = 'finalizar_cotacao') and has_function_privilege(r.papel, p.oid, 'execute');
select t.ok(t.como('authenticated', :U1, 'select public._cotacao_economia_ao_mudar_status()') like 'ERRO %' and t.como('authenticated', :U1, 'select public._cotacao_economia_ao_enviar_pedido()') like 'ERRO %', 'funções de disparo não podem ser chamadas pelo app');
create schema armadilha; grant usage, create on schema armadilha to authenticated;
select t.como('authenticated', :U1, 'create table armadilha.cotacao_economias (cotacao_id uuid, vigente boolean, economia numeric)');
select t.como('authenticated', :U1, 'create table armadilha.pedidos (id uuid, cotacao_id uuid, status text, fornecedor_id uuid, total numeric, itens jsonb, enviado_at timestamptz, created_at timestamptz)');
select t.como('authenticated', :U1, 'create table armadilha.cotacoes (id uuid, status text, created_by uuid, loja_id uuid, finalizada_at timestamptz)');
insert into t.ids select 'H2', t.cotacao(:U1, 'rascunho');
select t.como('authenticated', :U1, format($q$select set_config('search_path', 'armadilha, public', true) || (public.finalizar_cotacao(%L, null, true))::text$q$, (select id from t.ids where k = 'H2')));
select t.ok((select count(*) = 1 and bool_and(vigente and economia = 47.04 and pedidos_enviados = 2) from public.cotacao_economias where cotacao_id = i.id) and (select count(*) = 0 from armadilha.cotacao_economias)
  and (select status = 'finalizada' from public.cotacoes where id = i.id),
  'esquema com tabelas homônimas à frente no search_path da sessão: a conclusão age sobre as tabelas verdadeiras e o registro sai correto') from t.ids i where k = 'H2';
drop schema armadilha cascade;
insert into t.ids select 'Y', t.cotacao(:U2);
select t.ok(t.como('authenticated', :U1, format('select public.finalizar_cotacao(%L)', (select id from t.ids where k = 'Y'))) like 'ERRO %Cotação não encontrada%'
  and (select status = 'ativa' from cotacoes where id = (select id from t.ids where k = 'Y')), 'cliente 1 não conclui cotação do cliente 2');
select t.ok(t.como('authenticated', :U1, format('update cotacoes set status = ''finalizada'' where id = %L', (select id from t.ids where k = 'Y'))) = 'feito'
  and (select status = 'ativa' from cotacoes where id = (select id from t.ids where k = 'Y')) and (select count(*) = 0 from cotacao_economias where cotacao_id = (select id from t.ids where k = 'Y')), 'atualização direta em cotação alheia não tem efeito nem gera registro');
select t.ok(t.como('authenticated', :U2, format('update cotacoes set status = ''finalizada'', finalizada_at = now() where id = %L', (select id from t.ids where k = 'Y'))) = 'feito', 'versão atual do app: atualização direta com as permissões do usuário é aceita');
select t.ok(count(*) = 1 and bool_and(user_id = :U2 and vigente and economia = 47.04), 'e passa a gerar o registro, sem o app ter permissão de escrita na tabela') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'Y');
insert into t.ids select 'W', t.cotacao(:U2, 'rascunho');
select t.como('authenticated', :U2, format('update cotacoes set status = ''finalizada'', finalizada_at = now() where id = %L', (select id from t.ids where k = 'W')));
select t.como('authenticated', :U2, format('update pedidos set status = ''enviado'', enviado_at = now() where cotacao_id = %L and status = ''rascunho''', (select id from t.ids where k = 'W')));
select t.ok(count(*) = 1 and bool_and(not vigente and motivo_substituicao = 'envio_fora_da_conclusao' and pedidos_enviados = 1 and economia = 35.20), 'sequência exata da versão publicada (finaliza e depois marca os pedidos), com as permissões do usuário: sem valor congelado vigente, registro anterior preservado') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'W');
do $$ begin
  begin update cotacao_economias set economia = 1 where vigente; perform t.ok(false, 'imutabilidade dos valores'); exception when others then perform t.ok(true, 'nem o administrador do banco altera valores de um registro: ' || sqlerrm); end;
  begin update cotacao_economias set vigente = true, substituida_em = null, motivo_substituicao = null where not vigente; perform t.ok(false, 'registro substituído não volta a vigente'); exception when others then perform t.ok(true, 'registro substituído não pode ser reativado: ' || sqlerrm); end;
  begin insert into cotacao_economias (cotacao_id, finalizada_at, situacao, cobertura) select cotacao_id, now(), 'sem-base', 'sem-base' from cotacao_economias where vigente limit 1; perform t.ok(false, 'dois vigentes'); exception when unique_violation then perform t.ok(true, 'índice único impede dois registros vigentes da mesma cotação'); end;
  begin insert into cotacao_economias (cotacao_id, finalizada_at, situacao, cobertura, economia) select id, now(), 'sem-base', 'sem-base', 0 from cotacoes where id = (select id from t.ids where k = 'D'); perform t.ok(false, 'sem base com valor'); exception when check_violation then perform t.ok(true, 'registro "sem base" com valor é recusado pelo banco'); end;
end $$;

\echo == 8. Falha na gravação não bloqueia a finalização
insert into t.ids select 'F', t.cotacao(:U1);
alter function public.calcular_economia_cotacao(uuid) rename to calcular_economia_cotacao_off;
select t.finalizar(id) from t.ids where k = 'F';
alter function public.calcular_economia_cotacao_off(uuid) rename to calcular_economia_cotacao;
select t.ok((select status = 'finalizada' from cotacoes where id = i.id) and (select count(*) = 0 from cotacao_economias where cotacao_id = i.id),
  'com falha simulada no cálculo, a compra é finalizada e fica SEM registro congelado') from t.ids i where k = 'F';
select t.ok(count(*) = 1, 'finalizadas com pedido enviado e sem registro ficam identificáveis (1 caso: a falha simulada)')
  from cotacoes c where c.created_by = :U1 and c.status = 'finalizada' and c.nome = 'Cotação finalizada' and exists (select 1 from pedidos p where p.cotacao_id = c.id and p.status <> 'rascunho')
  and not exists (select 1 from cotacao_economias e where e.cotacao_id = c.id) and c.id = (select id from t.ids where k = 'F');

\echo == 9. Exclusão da cotação
delete from cotacoes where id = (select id from t.ids where k = 'C');
select t.ok(count(*) = 0, 'excluir a cotação remove seus registros, como já ocorre com os pedidos') from cotacao_economias where cotacao_id = (select id from t.ids where k = 'C');
select t.ok(count(*) = count(*) filter (where n = 1), format('%s cotações com registro, todas com exatamente um vigente', count(*))) from (select count(*) filter (where vigente) n from cotacao_economias group by cotacao_id having bool_or(vigente)) x;
