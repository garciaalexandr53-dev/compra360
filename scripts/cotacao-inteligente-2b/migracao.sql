-- Cotação Inteligente — Etapa 2B: histórico próprio do fornecedor e referências confidenciais.
-- PREPARADO PARA REVISÃO. Não é aplicado automaticamente; aplicar somente com autorização,
-- pela ferramenta de migração, em transação única. Não cria tabelas, não altera registros,
-- pedidos, economia, a proteção C360F nem a exceção temporária de compatibilidade.

-- 1) Histórico do PRÓPRIO fornecedor, com o mesmo comprador e a mesma loja (uso interno).
--    Último preço positivo dos últimos 90 dias, em cotações finalizadas, exceto a atual,
--    para o mesmo produto e a mesma unidade (embalagem e fator). O preço já é unitário:
--    nunca é dividido pelo fator.
create or replace function public._ci_preco_proprio(_fornecedor_id uuid, _cotacao_ids uuid[])
returns table (cotacao_produto_id uuid, preco numeric)
language sql stable security definer set search_path = ''
as $$
  select cp.id, h.preco
  from public.cotacao_produtos cp
  join public.cotacoes c on c.id = cp.cotacao_id
  left join public.produtos p on p.id = cp.produto_id
  join lateral (
    select pr.preco
    from public.precos pr
    join public.cotacao_produtos cp2 on cp2.id = pr.cotacao_produto_id
    join public.cotacoes c2 on c2.id = cp2.cotacao_id
    left join public.produtos p2 on p2.id = cp2.produto_id
    where pr.fornecedor_id = _fornecedor_id
      and pr.preco > 0
      and c2.id <> c.id
      and c2.status = 'finalizada'::public.cotacao_status
      and c2.created_by = c.created_by
      and c2.loja_id = c.loja_id
      and coalesce(c2.finalizada_at, c2.created_at) >= now() - interval '90 days'
      and (
        (cp.catalogo_mestre_id is not null and cp2.catalogo_mestre_id = cp.catalogo_mestre_id)
        or (cp.catalogo_mestre_id is null and cp2.catalogo_mestre_id is null
            and (cp2.produto_id = cp.produto_id
                 or (cp.produto_id is null and cp2.produto_id is null
                     and lower(btrim(cp2.nome)) = lower(btrim(cp.nome)))))
      )
      and upper(btrim(coalesce(cp2.tipo_embalagem, p2.embalagem, ''))) = upper(btrim(coalesce(cp.tipo_embalagem, p.embalagem, '')))
      and cp2.fator_embalagem = cp.fator_embalagem
    order by coalesce(c2.finalizada_at, c2.created_at) desc, pr.updated_at desc, pr.id desc
    limit 1
  ) h on true
  where cp.cotacao_id = any(_cotacao_ids)
$$;

-- 2) Referências para a avaliação em lote no servidor (uso exclusivo da função submit-precos).
--    Reaproveita a mediana de 90 dias já existente, com no mínimo três fornecedores distintos.
--    A mediana é CONFIDENCIAL: esta função não pode ser chamada por anon/authenticated.
create or replace function public._ci_referencias(_fornecedor_id uuid, _cp_ids uuid[])
returns table (cotacao_produto_id uuid, fator_embalagem integer, preco_proprio numeric, mediana numeric)
language sql stable security definer set search_path = ''
as $$
  with alvo as (
    select cp.id, cp.cotacao_id, cp.fator_embalagem, cp.catalogo_mestre_id, cp.nome, c.created_by
    from public.cotacao_produtos cp
    join public.cotacoes c on c.id = cp.cotacao_id
    -- só cotações às quais o fornecedor está vinculado
    join public.cotacao_fornecedores cf on cf.cotacao_id = cp.cotacao_id and cf.fornecedor_id = _fornecedor_id
    where cp.id = any(_cp_ids)
  ), proprio as (
    select pp.cotacao_produto_id, pp.preco
    from public._ci_preco_proprio(_fornecedor_id, array(select distinct a.cotacao_id from alvo a)) pp
  )
  select a.id, a.fator_embalagem, pp.preco, ref.mediana
  from alvo a
  left join proprio pp on pp.cotacao_produto_id = a.id
  left join lateral (
    select g.mediana from (
      select percentile_cont(0.5) within group (order by pr.preco)::numeric as mediana,
             count(distinct pr.fornecedor_id) as n_forn
      from public.precos pr
      join public.cotacao_produtos cp2 on cp2.id = pr.cotacao_produto_id
      join public.cotacoes c2 on c2.id = cp2.cotacao_id
      where a.catalogo_mestre_id is not null
        and cp2.catalogo_mestre_id = a.catalogo_mestre_id
        and cp2.cotacao_id <> a.cotacao_id
        and pr.preco > 0
        and c2.created_at >= now() - interval '90 days'
    ) g where g.mediana is not null and g.n_forn >= 3
    union all
    select b.mediana from (
      select percentile_cont(0.5) within group (order by pr.preco)::numeric as mediana,
             count(distinct pr.fornecedor_id) as n_forn
      from public.precos pr
      join public.cotacao_produtos cp2 on cp2.id = pr.cotacao_produto_id
      join public.cotacoes c2 on c2.id = cp2.cotacao_id
      where a.catalogo_mestre_id is null
        and c2.created_by = a.created_by
        and cp2.cotacao_id <> a.cotacao_id
        and lower(btrim(cp2.nome)) = lower(btrim(a.nome))
        and pr.preco > 0
        and c2.created_at >= now() - interval '90 days'
    ) b where b.mediana is not null and b.n_forn >= 3
    limit 1
  ) ref on true
$$;

revoke all on function public._ci_preco_proprio(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public._ci_referencias(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public._ci_preco_proprio(uuid, uuid[]) to service_role;
grant execute on function public._ci_referencias(uuid, uuid[]) to service_role;

-- 3) Link público: mesma assinatura e mesmas colunas (compatível com aparelhos na versão
--    anterior). `preco_referencia` deixa de ser a mediana de mercado/comprador e passa a ser
--    somente o histórico do próprio fornecedor; `referencia_fonte` = 'proprio'.
create or replace function public.get_supplier_cotacao_produtos(_token text, _cotacao_id uuid)
returns table (id uuid, quantidade numeric, fator_embalagem integer, produto_nome text,
               produto_embalagem text, produto_ean text, preco_referencia numeric, referencia_fonte text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  _supplier_id uuid;
begin
  select f.id into _supplier_id from public.fornecedores f where f.token = _token limit 1;
  if _supplier_id is null then return; end if;

  if not exists (
    select 1 from public.cotacao_fornecedores cf
    join public.cotacoes c on c.id = cf.cotacao_id
    where cf.cotacao_id = _cotacao_id
      and cf.fornecedor_id = _supplier_id
      and c.status = 'ativa'::public.cotacao_status
  ) then
    return;
  end if;

  return query
  select
    cp.id,
    cp.quantidade,
    cp.fator_embalagem,
    cp.nome as produto_nome,
    coalesce(cp.tipo_embalagem, p.embalagem) as produto_embalagem,
    cp.ean as produto_ean,
    pp.preco as preco_referencia,
    case when pp.preco is not null then 'proprio'::text end as referencia_fonte
  from public.cotacao_produtos cp
  left join public.produtos p on p.id = cp.produto_id
  left join public._ci_preco_proprio(_supplier_id, array[_cotacao_id]) pp on pp.cotacao_produto_id = cp.id
  where cp.cotacao_id = _cotacao_id;
end;
$$;

grant execute on function public.get_supplier_cotacao_produtos(text, uuid) to anon, authenticated, service_role;

-- 4) Conferência final: desfaz tudo se permissões ou search_path estiverem diferentes do esperado.
do $$
declare r record;
begin
  for r in select p.oid, p.proname, p.proconfig from pg_catalog.pg_proc p
           join pg_catalog.pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('_ci_preco_proprio', '_ci_referencias', 'get_supplier_cotacao_produtos')
  loop
    if r.proconfig is null or not ('search_path=""' = any(r.proconfig)) then
      raise exception 'search_path inesperado em %', r.proname;
    end if;
    if r.proname like '\_ci\_%' and (has_function_privilege('anon', r.oid, 'execute') or has_function_privilege('authenticated', r.oid, 'execute')) then
      raise exception 'função confidencial % acessível ao público', r.proname;
    end if;
    if r.proname like '\_ci\_%' and not has_function_privilege('service_role', r.oid, 'execute') then
      raise exception 'service_role sem acesso a %', r.proname;
    end if;
  end loop;
  if not has_function_privilege('anon', 'public.get_supplier_cotacao_produtos(text, uuid)', 'execute') then
    raise exception 'link público sem acesso a get_supplier_cotacao_produtos';
  end if;
end $$;
