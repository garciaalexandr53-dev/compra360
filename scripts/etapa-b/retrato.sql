select 'dados ' || md5(string_agg(h, ',' order by t)) from (
  select 'cotacoes' t, md5(string_agg(x::text, '|' order by id)) h from cotacoes x union all
  select 'pedidos', md5(string_agg(x::text, '|' order by id)) from pedidos x union all
  select 'precos', md5(string_agg(x::text, '|' order by id)) from precos x union all
  select 'cotacao_produtos', md5(string_agg(x::text, '|' order by id)) from cotacao_produtos x union all
  select 'cotacao_fornecedores', md5(string_agg(x::text, '|' order by id)) from cotacao_fornecedores x union all
  select 'produtos', md5(string_agg(x::text, '|' order by id)) from produtos x) q;
select 'estrutura ' || md5(string_agg(o, ',' order by o)) || ' (' || count(*) || ' objetos)' from (
  select 'tab ' || c.relname || ' ' || c.relkind::text || ' ' || c.relrowsecurity::text o from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public'
  union all select 'fn ' || p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  union all select 'trg ' || pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal
  union all select 'pol ' || tablename || ' ' || policyname || ' ' || cmd || coalesce(qual, '') || coalesce(with_check, '') from pg_policies where schemaname = 'public'
  union all select 'col ' || table_name || '.' || column_name || ' ' || data_type || coalesce(column_default, '') || is_nullable from information_schema.columns where table_schema = 'public') q;
