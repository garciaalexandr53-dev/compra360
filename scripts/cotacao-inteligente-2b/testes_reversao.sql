-- Depois de reversao.sql: funções internas removidas e definição anterior restaurada, dados intactos.
create or replace function pg_temp.ok(_nome text, _cond boolean) returns void language plpgsql as $$
begin if coalesce(_cond, false) then raise notice 'OK      %', _nome; else raise notice 'FALHOU  %', _nome; end if; end $$;
\echo == 5. Reversão
select pg_temp.ok('funções internas removidas', not exists (select 1 from pg_proc where proname in ('_ci_preco_proprio', '_ci_referencias')));
select pg_temp.ok('definição anterior restaurada (fonte global)', (select referencia_fonte = 'global' from public.get_supplier_cotacao_produtos('t1', 'c0000000-0000-4000-8000-000000000009') where produto_nome = 'Óleo'));
select pg_temp.ok('registros preservados', (select a.p = (select count(*) from public.precos) and a.h = (select md5(string_agg(preco::text, ',' order by id)) from public.precos) from ci2b_antes a));
