-- Testes direcionados da Etapa 2B em banco isolado e descartável, com dados simulados.
\set QUIET on
create or replace function pg_temp.ok(_nome text, _cond boolean) returns void language plpgsql as $$
begin if coalesce(_cond, false) then raise notice 'OK      %', _nome; else raise notice 'FALHOU  %', _nome; end if; end $$;

-- Compradores A e B; lojas A1, A2 e B1; fornecedor F1 (link t1) e concorrentes.
insert into public.lojas (id, nome, user_id) values
 ('a1000000-0000-4000-8000-000000000001','Loja A1','aaaaaaaa-0000-4000-8000-000000000001'),
 ('a2000000-0000-4000-8000-000000000002','Loja A2','aaaaaaaa-0000-4000-8000-000000000001'),
 ('b1000000-0000-4000-8000-000000000001','Loja B1','bbbbbbbb-0000-4000-8000-000000000001');
insert into public.fornecedores (id, nome, token) values
 ('f1000000-0000-4000-8000-000000000001','F1','t1'), ('f2000000-0000-4000-8000-000000000002','F2','t2'),
 ('f3000000-0000-4000-8000-000000000003','F3','t3'), ('f4000000-0000-4000-8000-000000000004','F4','t4'),
 ('f5000000-0000-4000-8000-000000000005','F5 sem vínculo','t5');

create or replace function pg_temp.cot(_id int, _dono text, _loja text, _status text, _dias int) returns uuid language sql as $$
  insert into public.cotacoes (id, nome, status, created_by, loja_id, created_at, finalizada_at)
  values (('c0000000-0000-4000-8000-' || lpad(_id::text, 12, '0'))::uuid, 'Cotação ' || _id, _status::public.cotacao_status,
          _dono::uuid, _loja::uuid, now() - make_interval(days => _dias),
          case when _status = 'finalizada' then now() - make_interval(days => _dias) end)
  returning id $$;
create or replace function pg_temp.item(_cot uuid, _n int, _nome text, _emb text, _fator int, _cat uuid) returns uuid language sql as $$
  insert into public.cotacao_produtos (id, cotacao_id, nome, tipo_embalagem, fator_embalagem, catalogo_mestre_id, quantidade)
  values ((substr(_cot::text, 1, 24) || lpad(_n::text, 4, '0') || substr(_cot::text, 29))::uuid, _cot, _nome, _emb, _fator, _cat, 2)
  returning id $$;
create or replace function pg_temp.preco(_cp uuid, _f int, _valor numeric) returns void language sql as $$
  insert into public.precos (cotacao_produto_id, fornecedor_id, preco)
  values (_cp, ('f' || _f || '000000-0000-4000-8000-00000000000' || _f)::uuid, _valor) $$;

do $$
declare A text := 'aaaaaaaa-0000-4000-8000-000000000001'; B text := 'bbbbbbbb-0000-4000-8000-000000000001';
  A1 text := 'a1000000-0000-4000-8000-000000000001'; A2 text := 'a2000000-0000-4000-8000-000000000002'; B1 text := 'b1000000-0000-4000-8000-000000000001';
  M1 uuid := 'dddddddd-0000-4000-8000-000000000001'; M2 uuid := 'dddddddd-0000-4000-8000-000000000002'; M3 uuid := 'dddddddd-0000-4000-8000-000000000003';
  c uuid; i uuid;
begin
  -- 1: finalizada há 40 dias (mais antiga): F1 = 9
  c := pg_temp.cot(1, A, A1, 'finalizada', 40); i := pg_temp.item(c, 1, 'Arroz', 'CX', 12, M1); perform pg_temp.preco(i, 1, 9);
  -- 2: finalizada há 10 dias: F1 = 10 (esperado), concorrentes 11/12/13; Óleo só de concorrentes; Sal com 2 fornecedores
  c := pg_temp.cot(2, A, A1, 'finalizada', 10); i := pg_temp.item(c, 1, 'Arroz', 'cx ', 12, M1);
  perform pg_temp.preco(i, 1, 10); perform pg_temp.preco(i, 2, 11); perform pg_temp.preco(i, 3, 12); perform pg_temp.preco(i, 4, 13);
  i := pg_temp.item(c, 2, 'Óleo', 'UN', 1, M2); perform pg_temp.preco(i, 2, 7); perform pg_temp.preco(i, 3, 8); perform pg_temp.preco(i, 4, 9);
  i := pg_temp.item(c, 3, 'Sal', 'UN', 1, M3); perform pg_temp.preco(i, 2, 2); perform pg_temp.preco(i, 3, 3);
  i := pg_temp.item(c, 4, ' macarrão ', 'UN', 1, null); perform pg_temp.preco(i, 1, 4);
  -- 3: finalizada há 120 dias (fora dos 90): Feijão F1 = 5
  c := pg_temp.cot(3, A, A1, 'finalizada', 120); i := pg_temp.item(c, 1, 'Feijão', 'UN', 1, null); perform pg_temp.preco(i, 1, 5);
  -- 4: outra loja do mesmo comprador, mais recente: F1 = 20
  c := pg_temp.cot(4, A, A2, 'finalizada', 5); i := pg_temp.item(c, 1, 'Arroz', 'CX', 12, M1); perform pg_temp.preco(i, 1, 20);
  -- 5: outro comprador, mais recente: F1 = 30
  c := pg_temp.cot(5, B, B1, 'finalizada', 3); i := pg_temp.item(c, 1, 'Arroz', 'CX', 12, M1); perform pg_temp.preco(i, 1, 30);
  -- 6: mesma loja, ainda ativa (não finalizada): F1 = 40
  c := pg_temp.cot(6, A, A1, 'ativa', 2); i := pg_temp.item(c, 1, 'Arroz', 'CX', 12, M1); perform pg_temp.preco(i, 1, 40);
  -- 7: mesma loja, finalizada há 2 dias, outra unidade (UN/1): F1 = 1; e mesma embalagem com outro fator (CX/6): F1 = 50
  c := pg_temp.cot(7, A, A1, 'finalizada', 2); i := pg_temp.item(c, 1, 'Arroz', 'UN', 1, M1); perform pg_temp.preco(i, 1, 1);
  i := pg_temp.item(c, 2, 'Arroz', 'CX', 6, M1); perform pg_temp.preco(i, 1, 50);
  -- 8: mesma loja, finalizada ontem, "sem item" (zero): não é referência
  c := pg_temp.cot(8, A, A1, 'finalizada', 1); i := pg_temp.item(c, 1, 'Arroz', 'CX', 12, M1); perform pg_temp.preco(i, 1, 0);
  -- 9: cotação ATUAL (ativa), F1 vinculado; preço já digitado nela (99) não é referência
  c := pg_temp.cot(9, A, A1, 'ativa', 0);
  insert into public.cotacao_fornecedores (cotacao_id, fornecedor_id) values (c, 'f1000000-0000-4000-8000-000000000001');
  i := pg_temp.item(c, 1, 'Arroz', 'CX', 12, M1); perform pg_temp.preco(i, 1, 99);
  perform pg_temp.item(c, 2, 'Feijão', 'UN', 1, null);
  perform pg_temp.item(c, 3, 'Arroz', 'UN', 1, M1);
  perform pg_temp.item(c, 4, 'Óleo', 'UN', 1, M2);
  perform pg_temp.item(c, 5, 'Sal', 'UN', 1, M3);
  perform pg_temp.item(c, 6, 'MACARRÃO', 'UN', 1, null);
  -- 10: cotação ativa de outro comprador, à qual F1 NÃO está vinculado
  c := pg_temp.cot(10, B, B1, 'ativa', 0); perform pg_temp.item(c, 1, 'Arroz', 'CX', 12, M1);
end $$;

create table ci2b_antes as select (select count(*) from public.precos) p, (select count(*) from public.cotacao_produtos) cp,
  (select count(*) from public.cotacoes) c, (select md5(string_agg(preco::text, ',' order by id)) from public.precos) h;
grant select on ci2b_antes to public;

\echo == 1. Link público (anon): somente histórico próprio
set role anon;
create temp table r as select * from public.get_supplier_cotacao_produtos('t1', 'c0000000-0000-4000-8000-000000000009');
select pg_temp.ok('devolve os 6 produtos da cotação', (select count(*) = 6 from r));
select pg_temp.ok('último preço positivo, mesma loja, finalizada, mesma unidade = 10', (select preco_referencia = 10 and referencia_fonte = 'proprio' from r where produto_nome = 'Arroz' and fator_embalagem = 12));
select pg_temp.ok('unidade diferente usa só o histórico da própria unidade (UN = 1)', (select preco_referencia = 1 from r where produto_nome = 'Arroz' and fator_embalagem = 1));
select pg_temp.ok('fora dos 90 dias não é referência', (select preco_referencia is null and referencia_fonte is null from r where produto_nome = 'Feijão'));
select pg_temp.ok('produto sem catálogo casa pelo nome normalizado', (select preco_referencia = 4 from r where produto_nome = 'MACARRÃO'));
select pg_temp.ok('sem histórico próprio: mediana de concorrentes NÃO é devolvida', (select preco_referencia is null and referencia_fonte is null from r where produto_nome = 'Óleo'));
select pg_temp.ok('nenhum valor de terceiros, outra loja, outro comprador ou cotação ativa', not exists (select 1 from r where preco_referencia in (11, 12, 13, 12.5, 11.5, 7, 8, 9, 20, 30, 40, 50, 99, 0)));
select pg_temp.ok('link inválido não devolve nada', (select count(*) = 0 from public.get_supplier_cotacao_produtos('nao-existe', 'c0000000-0000-4000-8000-000000000009')));
select pg_temp.ok('fornecedor sem vínculo não devolve nada', (select count(*) = 0 from public.get_supplier_cotacao_produtos('t5', 'c0000000-0000-4000-8000-000000000009')));
select pg_temp.ok('cotação de outro comprador não devolve nada', (select count(*) = 0 from public.get_supplier_cotacao_produtos('t1', 'c0000000-0000-4000-8000-000000000010')));
select pg_temp.ok('cotação finalizada não devolve nada', (select count(*) = 0 from public.get_supplier_cotacao_produtos('t1', 'c0000000-0000-4000-8000-000000000002')));

\echo == 2. Funções confidenciais fechadas ao público
do $$ begin perform * from public._ci_referencias('f1000000-0000-4000-8000-000000000001', array['c0000000-0000-4000-8000-000100000009'::uuid]); raise notice 'FALHOU  anon consegue ler referências confidenciais';
exception when insufficient_privilege then raise notice 'OK      anon não acessa _ci_referencias'; end $$;
do $$ begin perform * from public._ci_preco_proprio('f1000000-0000-4000-8000-000000000001', array['c0000000-0000-4000-8000-000000000009'::uuid]); raise notice 'FALHOU  anon consegue ler histórico por id de fornecedor';
exception when insufficient_privilege then raise notice 'OK      anon não acessa _ci_preco_proprio'; end $$;
reset role; set role authenticated;
do $$ begin perform * from public._ci_referencias('f1000000-0000-4000-8000-000000000001', array['c0000000-0000-4000-8000-000100000009'::uuid]); raise notice 'FALHOU  authenticated consegue ler referências confidenciais';
exception when insufficient_privilege then raise notice 'OK      authenticated não acessa _ci_referencias'; end $$;
reset role;

\echo == 3. Referências do servidor (service_role)
set role service_role;
create temp table s as select * from public._ci_referencias('f1000000-0000-4000-8000-000000000001',
  array(select id from public.cotacao_produtos where cotacao_id in ('c0000000-0000-4000-8000-000000000009', 'c0000000-0000-4000-8000-000000000010')));
select pg_temp.ok('só itens de cotações vinculadas ao fornecedor (6, sem a do outro comprador)', (select count(*) = 6 from s));
select pg_temp.ok('Arroz CX/12: histórico próprio 10 e mediana disponível', (select s.preco_proprio = 10 and s.mediana is not null from s join public.cotacao_produtos cp on cp.id = s.cotacao_produto_id where cp.nome = 'Arroz' and cp.fator_embalagem = 12));
select pg_temp.ok('Óleo: sem histórico próprio, mediana de 3 fornecedores = 8', (select s.preco_proprio is null and s.mediana = 8 from s join public.cotacao_produtos cp on cp.id = s.cotacao_produto_id where cp.nome = 'Óleo'));
select pg_temp.ok('Sal: só 2 fornecedores, sem mediana', (select s.preco_proprio is null and s.mediana is null from s join public.cotacao_produtos cp on cp.id = s.cotacao_produto_id where cp.nome = 'Sal'));
select pg_temp.ok('fornecedor sem vínculo não recebe referência', (select count(*) = 0 from public._ci_referencias('f5000000-0000-4000-8000-000000000005', array(select id from public.cotacao_produtos))));
reset role;

\echo == 4. Estrutura e dados
select pg_temp.ok('search_path vazio nas três funções', (select count(*) = 3 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('_ci_preco_proprio', '_ci_referencias', 'get_supplier_cotacao_produtos') and 'search_path=""' = any(p.proconfig)));
select pg_temp.ok('nenhum registro alterado', (select a.p = (select count(*) from public.precos) and a.cp = (select count(*) from public.cotacao_produtos)
  and a.c = (select count(*) from public.cotacoes) and a.h = (select md5(string_agg(preco::text, ',' order by id)) from public.precos) from ci2b_antes a));
