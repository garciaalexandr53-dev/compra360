-- Etapa B — preservação da economia histórica (somente aditiva).
-- Não altera nenhuma tabela, coluna, política ou função existente.
-- Não grava nenhum registro ao ser aplicada: compras já finalizadas ficam sem registro
-- (sem preenchimento retroativo) e continuam sendo calculadas na hora pelo aplicativo.
-- Aplicar em uma única transação (a ferramenta de migração já faz isso): ou tudo entra, ou nada.
-- Segurança: todas as funções usam search_path vazio e referências qualificadas; as únicas
-- funções SECURITY DEFINER são as duas de disparo, criadas sem privilégio elevado, com a
-- execução revogada e só então elevadas (seção 8); a seção 9 confere tudo e desfaz a migração
-- inteira se algo estiver diferente do esperado.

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
  pedidos_ids uuid[] not null default '{}',
  pedidos_assinatura text not null default '',
  vigente boolean not null default true,
  substituida_em timestamptz,
  motivo_substituicao text check (motivo_substituicao in ('reabertura', 'nova_finalizacao', 'envio_fora_da_conclusao', 'pedidos_alterados')),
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
-- Leitura: nenhuma regra própria de acesso. O registro só é visível a quem, pelas políticas já
-- existentes, enxerga a cotação e a loja dela (as subconsultas rodam com as permissões de quem
-- consulta). Qualquer mudança futura nas regras de cotações e lojas vale aqui automaticamente.
create policy "Leitura segue o acesso à cotação e à loja" on public.cotacao_economias
  for select to authenticated using (
    exists (select 1 from public.cotacoes c
             where c.id = cotacao_economias.cotacao_id
               and (c.loja_id is null or exists (select 1 from public.lojas l where l.id = c.loja_id)))
  );

-- 2. Imutabilidade: só é permitido marcar um registro vigente como substituído ----------------
create function public._cotacao_economias_imutavel() returns trigger
language plpgsql set search_path = '' as $$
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
language sql immutable set search_path = '' as $$
  select lower(btrim(regexp_replace(normalize(coalesce(v, ''), NFC),
    '[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g')))
$$;

create function public._economia_num(j jsonb) returns double precision
language sql immutable set search_path = '' as $$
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
language sql immutable set search_path = '' as $$
  select floor((v + 2.220446049250313e-16::double precision) * 100 + 0.5) / 100
$$;

create function public.calcular_economia_cotacao(_cotacao_id uuid)
returns table (
  situacao text, cobertura text, custo_medio numeric, total_comparado numeric, economia numeric, percentual numeric,
  total_enviado numeric, itens_comparados integer, itens_sem_media integer, pedidos_enviados integer, pedidos_sem_itens integer, medias jsonb,
  pedidos_ids uuid[], pedidos_assinatura text
)
language sql stable set search_path = '' as $$
  with cps as (
    select cp.id, cp.nome, p.nome as nome_cadastro
    from public.cotacao_produtos cp left join public.produtos p on p.id = cp.produto_id
    where cp.cotacao_id = _cotacao_id
  ),
  chaves as (
    select x.chave, count(distinct x.id) as n, min(x.id::text)::uuid as id
    from (select id, public._economia_chave(nome) as chave from cps
          union all select id, public._economia_chave(nome_cadastro) from cps) x
    where x.chave <> '' group by x.chave
  ),
  medias_atuais as (
    select pr.cotacao_produto_id as cp_id, sum(pr.preco::double precision order by pr.id) / count(*) as media
    from public.precos pr join cps on cps.id = pr.cotacao_produto_id
    where pr.preco > 0 group by pr.cotacao_produto_id having count(*) >= 2
  ),
  enviados_todos as (
    select p.*, min(p.id::text) over (partition by p.fornecedor_id) as ordem
    from public.pedidos p where p.cotacao_id = _cotacao_id and p.status in ('enviado', 'confirmado', 'recebido')
  ),
  enviados as (
    select distinct on (fornecedor_id) id, fornecedor_id, itens, total, ordem
    from enviados_todos
    order by fornecedor_id, date_trunc('milliseconds', enviado_at) desc nulls last, date_trunc('milliseconds', created_at) desc nulls last, id
  ),
  linhas as (
    select e.ordem, i.ord,
      coalesce(public._economia_num(i.item -> 'quantidade'), 0) as q,
      coalesce(nullif(public._economia_num(i.item -> 'fator'), 0), 1) as f,
      coalesce(public._economia_num(i.item -> 'total'), 0) as t,
      coalesce(
        (select c.id from cps c where c.id::text = nullif(i.item ->> 'cotacao_produto_id', '')),
        (select k.id from chaves k where k.chave = public._economia_chave(i.item ->> 'produto') and k.n = 1)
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
    select public._economia_centavos(custo) as base, public._economia_centavos(custo - total) as eco, public._economia_centavos(total) as tot,
           n_comp, n_sem, (n_comp > 0 and public._economia_centavos(custo) > 0) as tem_base
    from soma
  ),
  env as (
    select count(*) as n,
           count(*) filter (where case when jsonb_typeof(itens) = 'array' then jsonb_array_length(itens) = 0 else true end) as sem_itens,
           coalesce(sum(total), 0) as total
    from enviados
  ),
  -- Composição dos pedidos elegíveis (enviado, confirmado ou recebido) no momento do cálculo:
  -- quais são e o conteúdo de cada um. A situação do pedido não entra, porque a conferência
  -- da loja (enviado -> recebido) não muda o que foi comprado.
  composicao as (
    select coalesce(array_agg(id order by id), '{}'::uuid[]) as ids,
           coalesce(md5(string_agg(id::text || ':' || fornecedor_id::text || ':' || coalesce(total::text, '') || ':' || md5(coalesce(itens::text, '')), '|' order by id)), '') as assinatura
    from enviados_todos
  )
  select
    case when not r.tem_base then 'sem-base' when r.eco > 0 then 'economia' when r.eco < 0 then 'acima' else 'neutro' end,
    case when not r.tem_base then 'sem-base' when r.n_sem = 0 and env.sem_itens = 0 then 'completa' else 'parcial' end,
    case when r.tem_base then round(r.base::numeric, 2) end,
    case when r.tem_base then round(r.tot::numeric, 2) end,
    case when r.tem_base then round(r.eco::numeric, 2) end,
    case when r.tem_base then round(public._economia_centavos((r.eco / r.base) * 100)::numeric, 2) end,
    round(env.total, 2),
    r.n_comp::integer, r.n_sem::integer, env.n::integer, env.sem_itens::integer,
    coalesce((select jsonb_object_agg(cp_id, media) from medias_atuais), '{}'::jsonb),
    composicao.ids, composicao.assinatura
  from r cross join env cross join composicao
$$;

-- 4. Gravação do registro, sempre substituindo (nunca sobrescrevendo) o vigente ---------------
-- O registro é calculado uma única vez, no instante em que a cotação passa a finalizada,
-- com os pedidos que já estão enviados nessa mesma transação. Nada o recalcula depois.
-- Não é SECURITY DEFINER e ninguém tem permissão de executá-la: só roda chamada pelo disparo.
create function public._registrar_economia_cotacao(_cotacao_id uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare c record; r record; novo uuid;
begin
  select id, status, created_by, loja_id, finalizada_at into c
    from public.cotacoes where id = _cotacao_id for no key update;
  if not found or c.status <> 'finalizada' then return null; end if;

  select * into r from public.calcular_economia_cotacao(_cotacao_id);
  if coalesce(r.pedidos_enviados, 0) = 0 then return null; end if;

  update public.cotacao_economias set vigente = false, substituida_em = now(), motivo_substituicao = 'nova_finalizacao'
   where cotacao_id = _cotacao_id and vigente;

  insert into public.cotacao_economias (cotacao_id, user_id, loja_id, finalizada_at, origem, motivo, metodologia_versao,
    situacao, cobertura, custo_medio, total_comparado, economia, percentual, total_enviado,
    itens_comparados, itens_sem_media, pedidos_enviados, pedidos_sem_itens, medias, pedidos_ids, pedidos_assinatura)
  values (_cotacao_id, c.created_by, c.loja_id, coalesce(c.finalizada_at, now()), 'finalizacao', 'finalizacao', 1,
    r.situacao, r.cobertura, r.custo_medio, r.total_comparado, r.economia, r.percentual, r.total_enviado,
    r.itens_comparados, r.itens_sem_media, r.pedidos_enviados, r.pedidos_sem_itens, r.medias, r.pedidos_ids, r.pedidos_assinatura)
  returning id into novo;
  return novo;
end $$;

-- 5. Disparos: finalização, reabertura e envio fora da conclusão ------------------------------
-- Uma falha no registro nunca impede a operação do usuário: a cotação fica sem registro
-- vigente e o aplicativo a apresenta como calculada na hora, nunca como valor congelado.
-- As duas funções abaixo nascem SEM privilégio elevado; só passam a SECURITY DEFINER na seção 8,
-- depois de revogada a execução. Em nenhum instante existe função elevada com execução aberta.
create function public._cotacao_economia_ao_mudar_status() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  begin
    if new.status = 'finalizada' then
      perform public._registrar_economia_cotacao(new.id);
    elsif old.status = 'finalizada' then
      update public.cotacao_economias set vigente = false, substituida_em = now(), motivo_substituicao = 'reabertura'
       where cotacao_id = new.id and vigente;
    end if;
  exception when others then
    raise warning 'cotacao_economias: registro não gravado para a cotação % (%)', new.id, sqlerrm;
  end;
  return null;
end $$;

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
language plpgsql security invoker set search_path = '' as $$
declare st public.cotacao_status;
begin
  begin
    select status into st from public.cotacoes where id = new.cotacao_id for no key update;
    if st = 'finalizada' then
      update public.cotacao_economias set vigente = false, substituida_em = now(), motivo_substituicao = 'envio_fora_da_conclusao'
       where cotacao_id = new.cotacao_id and vigente;
    end if;
  exception when others then
    raise warning 'cotacao_economias: registro não atualizado para a cotação % (%)', new.cotacao_id, sqlerrm;
  end;
  return null;
end $$;

-- 6. Conclusão transacional para as próximas versões do aplicativo ---------------------------
-- Marca os pedidos pendentes e, em seguida, finaliza a cotação, tudo na mesma transação:
-- ou as duas coisas acontecem, ou nenhuma. É a única forma de um pedido em rascunho entrar
-- no valor congelado. Roda com as permissões de quem chama (SECURITY INVOKER): as regras de
-- acesso existentes a cotações e pedidos continuam valendo.
-- Marcação de pedidos: só com _marcar_pedidos_enviados = true (hoje, apenas "Concluir compra"
-- na Análise) e pela mesma regra já usada pelo aplicativo nesse ponto: pedido em rascunho da
-- própria cotação cujo fornecedor está com o envio registrado (status_envio = 'enviado'),
-- o que só acontece quando o comprador envia o pedido daquele fornecedor. Nenhum outro
-- rascunho é tocado.
-- Só responde finalizada = true depois de conferir que a cotação ficou de fato finalizada;
-- se a atualização não surtir efeito, a operação inteira é desfeita com erro.
create function public.finalizar_cotacao(_cotacao_id uuid, _nome text default null, _marcar_pedidos_enviados boolean default false)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare c record; f record; agora timestamptz := now(); marcados integer := 0; pendentes integer := 0; linhas integer := 0;
begin
  if (select auth.uid()) is null then raise exception 'Sessão não autenticada' using errcode = '42501'; end if;
  perform 1 from public.pedidos where cotacao_id = _cotacao_id order by id for update;
  select id, status into c from public.cotacoes where id = _cotacao_id for no key update;
  if not found then raise exception 'Cotação não encontrada'; end if;
  if c.status <> 'ativa' then
    return jsonb_build_object('finalizada', false, 'status', c.status);
  end if;
  if _marcar_pedidos_enviados then
    update public.pedidos set status = 'enviado', enviado_at = agora
     where cotacao_id = _cotacao_id and status = 'rascunho'
       and fornecedor_id in (select cf.fornecedor_id from public.cotacao_fornecedores cf
                              where cf.cotacao_id = _cotacao_id and cf.status_envio = 'enviado');
    get diagnostics marcados = row_count;
    select count(*) into pendentes from public.pedidos p
     where p.cotacao_id = _cotacao_id and p.status = 'rascunho'
       and p.fornecedor_id in (select cf.fornecedor_id from public.cotacao_fornecedores cf
                                where cf.cotacao_id = _cotacao_id and cf.status_envio = 'enviado');
    if pendentes > 0 then
      raise exception 'Não foi possível marcar como enviado(s) % pedido(s) já enviado(s) ao fornecedor', pendentes;
    end if;
  end if;
  update public.cotacoes set status = 'finalizada', finalizada_at = agora, nome = coalesce(nullif(btrim(_nome), ''), nome)
   where id = _cotacao_id and status = 'ativa'
   returning status, finalizada_at into f;
  get diagnostics linhas = row_count;
  if linhas <> 1 or f.status is distinct from 'finalizada' or f.finalizada_at is distinct from agora then
    raise exception 'A cotação não pôde ser finalizada';
  end if;
  return jsonb_build_object('finalizada', true, 'finalizada_at', agora, 'pedidos_marcados', marcados,
    'economia_registrada', exists (select 1 from public.cotacao_economias e where e.cotacao_id = _cotacao_id and e.vigente));
end $$;

-- 7. Permissões das funções (antes de qualquer função ganhar privilégio elevado) ---------------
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

-- 8. Elevação das duas funções de disparo e ligação dos disparos ------------------------------
-- Só agora, com a execução já revogada de todos, as duas funções passam a SECURITY DEFINER.
-- (Funções de disparo, além disso, não podem ser chamadas diretamente por ninguém.)
alter function public._cotacao_economia_ao_mudar_status() security definer;
alter function public._cotacao_economia_ao_enviar_pedido() security definer;

create trigger cotacao_economia_ao_mudar_status after update on public.cotacoes
  for each row when (old.status is distinct from new.status)
  execute function public._cotacao_economia_ao_mudar_status();
-- Reenvio de pedido que já estava enviado não dispara nada: o valor congelado permanece.
create trigger cotacao_economia_ao_enviar_pedido after update on public.pedidos
  for each row when (old.status = 'rascunho' and new.status <> 'rascunho')
  execute function public._cotacao_economia_ao_enviar_pedido();
create trigger cotacao_economia_ao_criar_pedido_enviado after insert on public.pedidos
  for each row when (new.status <> 'rascunho')
  execute function public._cotacao_economia_ao_enviar_pedido();

-- 9. Conferência final: qualquer diferença desfaz a migração inteira ---------------------------
do $conf$
declare problemas text;
begin
  select string_agg(x, '; ') into problemas from (
    select p.oid::regprocedure::text || ' executável por ' || r.papel as x
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      cross join (values ('public'), ('anon'), ('authenticated'), ('service_role')) r(papel)
     where n.nspname = 'public'
       and p.proname in ('_cotacao_economias_imutavel', '_economia_chave', '_economia_num', '_economia_centavos', 'calcular_economia_cotacao',
                         '_registrar_economia_cotacao', '_cotacao_economia_ao_mudar_status', '_cotacao_economia_ao_enviar_pedido', 'finalizar_cotacao')
       and pg_catalog.has_function_privilege(r.papel, p.oid, 'execute')
       and not (p.proname = 'finalizar_cotacao' and r.papel in ('authenticated', 'service_role'))
    union all
    select p.oid::regprocedure::text || ' com search_path diferente de vazio'
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('_cotacao_economias_imutavel', '_economia_chave', '_economia_num', '_economia_centavos', 'calcular_economia_cotacao',
                         '_registrar_economia_cotacao', '_cotacao_economia_ao_mudar_status', '_cotacao_economia_ao_enviar_pedido', 'finalizar_cotacao')
       and not (coalesce(p.proconfig, '{}') @> array['search_path=""'])
    union all
    select p.oid::regprocedure::text || ' com SECURITY DEFINER inesperado'
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('_cotacao_economias_imutavel', '_economia_chave', '_economia_num', '_economia_centavos', 'calcular_economia_cotacao',
                         '_registrar_economia_cotacao', 'finalizar_cotacao')
       and p.prosecdef
    union all
    select 'tabela cotacao_economias com ' || g.privilege_type || ' para ' || g.grantee
      from information_schema.role_table_grants g
     where g.table_schema = 'public' and g.table_name = 'cotacao_economias'
       and g.grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
       and not (g.privilege_type = 'SELECT' and g.grantee in ('authenticated', 'service_role'))
    union all
    select 'tabela cotacao_economias sem controle de acesso por linha'
      from pg_catalog.pg_class k where k.oid = 'public.cotacao_economias'::regclass and not k.relrowsecurity
    union all
    select 'registros gravados durante a migração: ' || count(*) from public.cotacao_economias having count(*) > 0
  ) q;
  if problemas is not null then
    raise exception 'Etapa B não aplicada: %', problemas;
  end if;
end $conf$;
