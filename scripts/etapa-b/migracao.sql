-- Etapa B — preservação da economia histórica (somente aditiva).
-- Não altera nenhuma tabela, coluna, política ou função existente.
-- Não grava nenhum registro ao ser aplicada: compras já finalizadas ficam sem registro
-- (sem preenchimento retroativo) e continuam sendo calculadas na hora pelo aplicativo.

-- 1. Registros de economia, um por evento de finalização -------------------------------------
create table public.cotacao_economias (
  id uuid primary key default gen_random_uuid(),
  cotacao_id uuid not null references public.cotacoes(id) on delete cascade,
  finalizacao_id uuid not null default gen_random_uuid(),
  user_id uuid,
  loja_id uuid,
  finalizada_at timestamptz not null,
  calculada_em timestamptz not null default now(),
  origem text not null default 'finalizacao' check (origem in ('finalizacao', 'reconstruido')),
  motivo text not null default 'finalizacao' check (motivo in ('finalizacao', 'reconstrucao')),
  metodologia_versao smallint not null default 1,
  situacao text not null check (situacao in ('economia', 'acima', 'neutro', 'sem-base')),
  cobertura text not null check (cobertura in ('completa', 'parcial', 'sem-base')),
  custo_medio numeric(14,2),
  total_comparado numeric(14,2),
  economia numeric(14,2),
  percentual numeric(12,2),
  total_enviado numeric(14,2) not null default 0,
  itens_comparados integer not null default 0,
  itens_sem_media integer not null default 0,
  pedidos_enviados integer not null default 0,
  pedidos_sem_itens integer not null default 0,
  medias jsonb not null default '{}'::jsonb,
  vigente boolean not null default true,
  substituida_em timestamptz,
  motivo_substituicao text check (motivo_substituicao in ('reabertura', 'nova_finalizacao', 'envio_fora_da_conclusao')),
  constraint cotacao_economias_sem_base_sem_valor check (
    (situacao = 'sem-base' and custo_medio is null and total_comparado is null and economia is null and percentual is null and cobertura = 'sem-base')
    or (situacao <> 'sem-base' and custo_medio is not null and total_comparado is not null and economia is not null and percentual is not null and cobertura <> 'sem-base')
  ),
  constraint cotacao_economias_substituicao check ((vigente and substituida_em is null and motivo_substituicao is null) or (not vigente and substituida_em is not null and motivo_substituicao is not null))
);
comment on table public.cotacao_economias is 'Economia vs. média cotada congelada em cada finalização de cotação. Somente inclusão; valores financeiros nunca são alterados. Cotação finalizada sem registro vigente não tem valor congelado e é calculada na hora.';
create unique index cotacao_economias_uma_vigente on public.cotacao_economias (cotacao_id) where vigente;
create index cotacao_economias_cotacao on public.cotacao_economias (cotacao_id, calculada_em desc);
create index cotacao_economias_dono on public.cotacao_economias (user_id, finalizada_at desc) where vigente;
create index cotacao_economias_loja on public.cotacao_economias (loja_id, finalizada_at desc) where vigente;

alter table public.cotacao_economias enable row level security;
revoke all on public.cotacao_economias from public, anon, authenticated, service_role;
grant select on public.cotacao_economias to authenticated, service_role;
create policy "Dono lê a economia das próprias cotações" on public.cotacao_economias
  for select to authenticated using (user_id = (select auth.uid()));

-- 2. Imutabilidade: só é permitido marcar um registro vigente como substituído ----------------
create function public._cotacao_economias_imutavel() returns trigger
language plpgsql set search_path = public as $$
begin
  if not old.vigente then
    raise exception 'Registro de economia já substituído não pode ser alterado';
  end if;
  if new.vigente
     or (to_jsonb(new) - 'vigente' - 'substituida_em' - 'motivo_substituicao')
        is distinct from (to_jsonb(old) - 'vigente' - 'substituida_em' - 'motivo_substituicao') then
    raise exception 'Os valores de um registro de economia não podem ser alterados';
  end if;
  return new;
end $$;
create trigger cotacao_economias_imutavel before update on public.cotacao_economias
  for each row execute function public._cotacao_economias_imutavel();

-- 3. Fórmula (metodologia 1), espelho de calcularEconomiaEnviada do aplicativo ---------------
create function public._economia_chave(v text) returns text
language sql immutable set search_path = public as $$
  select lower(btrim(regexp_replace(normalize(coalesce(v, ''), NFC),
    '[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')))
$$;

create function public._economia_num(j jsonb) returns double precision
language sql immutable set search_path = public as $$
  select case jsonb_typeof(j)
    when 'number' then (j #>> '{}')::double precision
    when 'boolean' then case when (j #>> '{}') = 'true' then 1 else 0 end
    when 'string' then case
      when btrim(j #>> '{}') = '' then 0
      when btrim(j #>> '{}') ~ '^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$' then btrim(j #>> '{}')::double precision
    end
  end
$$;

create function public._economia_centavos(v double precision) returns double precision
language sql immutable set search_path = public as $$
  select floor((v + 2.220446049250313e-16::double precision) * 100 + 0.5) / 100
$$;

create function public.calcular_economia_cotacao(_cotacao_id uuid)
returns table (
  situacao text, cobertura text, custo_medio numeric, total_comparado numeric, economia numeric, percentual numeric,
  total_enviado numeric, itens_comparados integer, itens_sem_media integer, pedidos_enviados integer, pedidos_sem_itens integer, medias jsonb
)
language sql stable set search_path = public as $$
  with cps as (
    select cp.id, cp.nome, p.nome as nome_cadastro
    from cotacao_produtos cp left join produtos p on p.id = cp.produto_id
    where cp.cotacao_id = _cotacao_id
  ),
  chaves as (
    select x.chave, count(distinct x.id) as n, min(x.id::text)::uuid as id
    from (select id, _economia_chave(nome) as chave from cps
          union all select id, _economia_chave(nome_cadastro) from cps) x
    where x.chave <> '' group by x.chave
  ),
  medias_atuais as (
    select pr.cotacao_produto_id as cp_id, sum(pr.preco::double precision order by pr.id) / count(*) as media
    from precos pr join cps on cps.id = pr.cotacao_produto_id
    where pr.preco > 0 group by pr.cotacao_produto_id having count(*) >= 2
  ),
  enviados_todos as (
    select p.*, min(p.id::text) over (partition by p.fornecedor_id) as ordem
    from pedidos p where p.cotacao_id = _cotacao_id and p.status in ('enviado', 'confirmado', 'recebido')
  ),
  enviados as (
    select distinct on (fornecedor_id) id, fornecedor_id, itens, total, ordem
    from enviados_todos
    order by fornecedor_id, date_trunc('milliseconds', enviado_at) desc nulls last, date_trunc('milliseconds', created_at) desc nulls last, id
  ),
  linhas as (
    select e.ordem, i.ord,
      coalesce(_economia_num(i.item -> 'quantidade'), 0) as q,
      coalesce(nullif(_economia_num(i.item -> 'fator'), 0), 1) as f,
      coalesce(_economia_num(i.item -> 'total'), 0) as t,
      coalesce(
        (select c.id from cps c where c.id::text = nullif(i.item ->> 'cotacao_produto_id', '')),
        (select k.id from chaves k where k.chave = _economia_chave(i.item ->> 'produto') and k.n = 1)
      ) as cp_id
    from enviados e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e.itens) = 'array' then e.itens else '[]'::jsonb end) with ordinality as i(item, ord)
  ),
  comparadas as (
    select l.*, m.media from linhas l left join medias_atuais m on m.cp_id = l.cp_id
  ),
  soma as (
    select coalesce(sum(media * q * f order by ordem, ord) filter (where media is not null), 0) as custo,
           coalesce(sum(t order by ordem, ord) filter (where media is not null), 0) as total,
           count(*) filter (where media is not null) as n_comp,
           count(*) filter (where media is null) as n_sem
    from comparadas
  ),
  r as (
    select _economia_centavos(custo) as base, _economia_centavos(custo - total) as eco, _economia_centavos(total) as tot,
           n_comp, n_sem, (n_comp > 0 and _economia_centavos(custo) > 0) as tem_base
    from soma
  ),
  env as (
    select count(*) as n,
           count(*) filter (where case when jsonb_typeof(itens) = 'array' then jsonb_array_length(itens) = 0 else true end) as sem_itens,
           coalesce(sum(total), 0) as total
    from enviados
  )
  select
    case when not r.tem_base then 'sem-base' when r.eco > 0 then 'economia' when r.eco < 0 then 'acima' else 'neutro' end,
    case when not r.tem_base then 'sem-base' when r.n_sem = 0 and env.sem_itens = 0 then 'completa' else 'parcial' end,
    case when r.tem_base then round(r.base::numeric, 2) end,
    case when r.tem_base then round(r.tot::numeric, 2) end,
    case when r.tem_base then round(r.eco::numeric, 2) end,
    case when r.tem_base then round(_economia_centavos((r.eco / r.base) * 100)::numeric, 2) end,
    round(env.total, 2),
    r.n_comp::integer, r.n_sem::integer, env.n::integer, env.sem_itens::integer,
    coalesce((select jsonb_object_agg(cp_id, media) from medias_atuais), '{}'::jsonb)
  from r cross join env
$$;

-- 4. Gravação do registro, sempre substituindo (nunca sobrescrevendo) o vigente ---------------
-- O registro é calculado uma única vez, no instante em que a cotação passa a finalizada,
-- com os pedidos que já estão enviados nessa mesma transação. Nada o recalcula depois.
create function public._registrar_economia_cotacao(_cotacao_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c record; r record; novo uuid;
begin
  select id, status, created_by, loja_id, finalizada_at into c
    from cotacoes where id = _cotacao_id for no key update;
  if not found or c.status <> 'finalizada' then return null; end if;

  select * into r from calcular_economia_cotacao(_cotacao_id);
  if coalesce(r.pedidos_enviados, 0) = 0 then return null; end if;

  update cotacao_economias set vigente = false, substituida_em = now(), motivo_substituicao = 'nova_finalizacao'
   where cotacao_id = _cotacao_id and vigente;

  insert into cotacao_economias (cotacao_id, user_id, loja_id, finalizada_at, origem, motivo, metodologia_versao,
    situacao, cobertura, custo_medio, total_comparado, economia, percentual, total_enviado,
    itens_comparados, itens_sem_media, pedidos_enviados, pedidos_sem_itens, medias)
  values (_cotacao_id, c.created_by, c.loja_id, coalesce(c.finalizada_at, now()), 'finalizacao', 'finalizacao', 1,
    r.situacao, r.cobertura, r.custo_medio, r.total_comparado, r.economia, r.percentual, r.total_enviado,
    r.itens_comparados, r.itens_sem_media, r.pedidos_enviados, r.pedidos_sem_itens, r.medias)
  returning id into novo;
  return novo;
end $$;

-- 5. Disparos: finalização, reabertura e envio fora da conclusão ------------------------------
-- Uma falha no registro nunca impede a operação do usuário: a cotação fica sem registro
-- vigente e o aplicativo a apresenta como calculada na hora, nunca como valor congelado.
create function public._cotacao_economia_ao_mudar_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.status = 'finalizada' then
      perform _registrar_economia_cotacao(new.id);
    elsif old.status = 'finalizada' then
      update cotacao_economias set vigente = false, substituida_em = now(), motivo_substituicao = 'reabertura'
       where cotacao_id = new.id and vigente;
    end if;
  exception when others then
    raise warning 'cotacao_economias: registro não gravado para a cotação % (%)', new.id, sqlerrm;
  end;
  return null;
end $$;
create trigger cotacao_economia_ao_mudar_status after update on public.cotacoes
  for each row when (old.status is distinct from new.status)
  execute function public._cotacao_economia_ao_mudar_status();

-- Primeiro envio de um pedido (rascunho -> enviado, ou pedido já criado como enviado).
-- Dentro da conclusão transacional (finalizar_cotacao) os pedidos são marcados ANTES de a
-- cotação ser finalizada, na mesma transação: aqui a cotação ainda está ativa e nada acontece;
-- o registro nasce, logo depois, já com esses pedidos.
-- Se a cotação JÁ está finalizada, o envio não faz parte da conclusão original (versão antiga
-- do aplicativo, que finaliza e só depois marca os pedidos, ou correção posterior). Ser o
-- primeiro envio não comprova o vínculo, então o valor NÃO é recalculado: o registro vigente é
-- preservado como histórico, deixa de ser vigente (envio_fora_da_conclusao) e a compra passa
-- a ser apresentada como calculada na hora. Compra sem registro (as antigas) não recebe nada.
-- O bloqueio da cotação serializa este disparo com uma finalização simultânea.
create function public._cotacao_economia_ao_enviar_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
declare st cotacao_status;
begin
  begin
    select status into st from cotacoes where id = new.cotacao_id for no key update;
    if st = 'finalizada' then
      update cotacao_economias set vigente = false, substituida_em = now(), motivo_substituicao = 'envio_fora_da_conclusao'
       where cotacao_id = new.cotacao_id and vigente;
    end if;
  exception when others then
    raise warning 'cotacao_economias: registro não atualizado para a cotação % (%)', new.cotacao_id, sqlerrm;
  end;
  return null;
end $$;
-- Reenvio de pedido que já estava enviado não dispara nada: o valor congelado permanece.
create trigger cotacao_economia_ao_enviar_pedido after update on public.pedidos
  for each row when (old.status = 'rascunho' and new.status <> 'rascunho')
  execute function public._cotacao_economia_ao_enviar_pedido();
create trigger cotacao_economia_ao_criar_pedido_enviado after insert on public.pedidos
  for each row when (new.status <> 'rascunho')
  execute function public._cotacao_economia_ao_enviar_pedido();

-- 6. Conclusão transacional para as próximas versões do aplicativo ---------------------------
-- Marca os pedidos pendentes e, em seguida, finaliza a cotação, tudo na mesma transação:
-- ou as duas coisas acontecem, ou nenhuma. É a única forma de um pedido em rascunho entrar
-- no valor congelado. Roda com as permissões de quem chama: as regras de acesso existentes
-- continuam valendo.
create function public.finalizar_cotacao(_cotacao_id uuid, _nome text default null, _marcar_pedidos_enviados boolean default false)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare c record; agora timestamptz := now(); marcados integer := 0;
begin
  if (select auth.uid()) is null then raise exception 'Sessão não autenticada'; end if;
  perform 1 from pedidos where cotacao_id = _cotacao_id order by id for update;
  select id, status into c from cotacoes where id = _cotacao_id for no key update;
  if not found then raise exception 'Cotação não encontrada'; end if;
  if c.status <> 'ativa' then
    return jsonb_build_object('finalizada', false, 'status', c.status);
  end if;
  if _marcar_pedidos_enviados then
    update pedidos set status = 'enviado', enviado_at = agora
     where cotacao_id = _cotacao_id and status = 'rascunho'
       and fornecedor_id in (select fornecedor_id from cotacao_fornecedores where cotacao_id = _cotacao_id and status_envio = 'enviado');
    get diagnostics marcados = row_count;
  end if;
  update cotacoes set status = 'finalizada', finalizada_at = agora, nome = coalesce(nullif(btrim(_nome), ''), nome)
   where id = _cotacao_id;
  return jsonb_build_object('finalizada', true, 'finalizada_at', agora, 'pedidos_marcados', marcados,
    'economia_registrada', exists (select 1 from cotacao_economias where cotacao_id = _cotacao_id and vigente));
end $$;

-- 7. Permissões das funções -------------------------------------------------------------------
revoke all on function public._cotacao_economias_imutavel() from public, anon, authenticated, service_role;
revoke all on function public._economia_chave(text) from public, anon, authenticated, service_role;
revoke all on function public._economia_num(jsonb) from public, anon, authenticated, service_role;
revoke all on function public._economia_centavos(double precision) from public, anon, authenticated, service_role;
revoke all on function public.calcular_economia_cotacao(uuid) from public, anon, authenticated, service_role;
revoke all on function public._registrar_economia_cotacao(uuid) from public, anon, authenticated, service_role;
revoke all on function public._cotacao_economia_ao_mudar_status() from public, anon, authenticated, service_role;
revoke all on function public._cotacao_economia_ao_enviar_pedido() from public, anon, authenticated, service_role;
revoke all on function public.finalizar_cotacao(uuid, text, boolean) from public, anon;
grant execute on function public.finalizar_cotacao(uuid, text, boolean) to authenticated, service_role;
