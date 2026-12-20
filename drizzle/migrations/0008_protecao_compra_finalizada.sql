-- Proteção da compra finalizada (pedidos, preços e quantidades). Somente aditiva.
-- Não altera nenhuma tabela, coluna, política, função ou registro existente e não grava nada
-- ao ser aplicada. Depende da Etapa B (cotacao_economias) já aplicada.
-- Aplicar em uma única transação (a ferramenta de migração já faz isso): ou tudo entra, ou nada.
--
-- O que passa a valer enquanto a cotação estiver "finalizada":
--   pedidos           não podem ser criados, apagados, voltar a rascunho nem ter itens, total,
--                     condições, versão, número, loja ou data de envio alterados;
--   precos            não podem ser criados, apagados nem ter o preço alterado;
--   cotacao_produtos  não podem ser criados, apagados nem ter quantidade, embalagem, fator
--                     ou nome alterados.
-- O que continua funcionando:
--   reabrir a cotação (volta a "ativa" e tudo é liberado de novo);
--   conferência e recebimento (enviado -> confirmado -> recebido, sem tocar no conteúdo);
--   apagar a cotação inteira pelo Histórico (os filhos só são removidos depois do pai).
-- Exclusões de fornecedor/produto e unificações que apagariam ou moveriam dados de compras
-- finalizadas são recusadas: a cotação precisa ser reaberta primeiro.
-- Exceção temporária (seção 2): a versão antiga do aplicativo finaliza a cotação e só depois
-- marca os rascunhos como enviados. Essa marcação, sem nenhuma mudança de conteúdo, continua
-- aceita até retirar_excecao.sql ser aplicado.
-- Erro devolvido ao aplicativo: SQLSTATE C360F, com mensagem em português.
-- Segurança: search_path vazio e referências qualificadas; só as funções de disparo são
-- SECURITY DEFINER, criadas sem privilégio elevado, com a execução revogada e só então
-- elevadas (seção 8); a seção 9 confere tudo e desfaz a migração inteira em qualquer diferença.

-- 1. Erro único da proteção ------------------------------------------------------------------
create function public._trava_finalizada_recusar(_o_que text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'C360F',
    message = 'Esta compra já foi finalizada e não aceita mais alterações.',
    detail = _o_que,
    hint = 'Reabra a cotação no Painel para alterar pedidos, preços ou quantidades.';
end $$;

-- 2. Exceção temporária para a versão antiga do aplicativo -----------------------------------
-- true: aceita rascunho -> enviado sem mudança, com a data exata da finalização
-- e o envio já registrado para o fornecedor (o que a versão publicada faz).
-- retirar_excecao.sql troca para false quando não houver mais aparelhos com a versão antiga.
create function public._trava_finalizada_aceita_marcacao_tardia() returns boolean
language sql stable set search_path = '' as $$ select true $$;

-- 3. Pedidos ---------------------------------------------------------------------------------
-- O bloqueio da cotação (o mesmo usado por finalizar_cotacao e enviar_pedido, na mesma ordem:
-- pedido, depois cotação) faz a gravação esperar uma finalização em andamento e vice-versa:
-- ou o pedido entra antes e faz parte da compra, ou é recusado. Nunca fica no meio.
create function public._trava_finalizada_pedidos() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare st public.cotacao_status; alvo uuid; fim timestamptz;
begin
  if tg_op = 'INSERT' then alvo := new.cotacao_id; else alvo := old.cotacao_id; end if;
  select c.status, c.finalizada_at into st, fim from public.cotacoes c where c.id = alvo for no key update;
  if tg_op = 'UPDATE' and new.cotacao_id is distinct from old.cotacao_id then
    if st = 'finalizada' then perform public._trava_finalizada_recusar('O pedido não pode sair de uma compra finalizada.'); end if;
    select c.status into st from public.cotacoes c where c.id = new.cotacao_id for no key update;
    if st = 'finalizada' then perform public._trava_finalizada_recusar('O pedido não pode entrar em uma compra finalizada.'); end if;
    return new;
  end if;
  if st is distinct from 'finalizada' then
    if tg_op = 'INSERT' and exists (select 1 from public.pedidos p where p.cotacao_id = new.cotacao_id and p.fornecedor_id = new.fornecedor_id) then
      raise exception 'Já existe pedido deste fornecedor nesta cotação. Atualize a tela.' using errcode = '23505';
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    perform public._trava_finalizada_recusar('Não é possível criar pedido em uma compra finalizada.');
  elsif tg_op = 'DELETE' then
    perform public._trava_finalizada_recusar('Não é possível apagar pedido de uma compra finalizada.');
  end if;

  if (to_jsonb(new) - 'status' - 'enviado_at' - 'fornecedor_id') is distinct from (to_jsonb(old) - 'status' - 'enviado_at' - 'fornecedor_id') then
    perform public._trava_finalizada_recusar('Itens, total, condições e demais dados do pedido não podem mudar em uma compra finalizada.');
  end if;
  if new.fornecedor_id is distinct from old.fornecedor_id then
    perform public._trava_finalizada_recusar('O fornecedor do pedido não pode mudar em uma compra finalizada.');
  end if;
  if new.status = old.status
     or (old.status = 'enviado' and new.status in ('confirmado', 'recebido'))
     or (old.status = 'confirmado' and new.status = 'recebido') then
    if new.enviado_at is distinct from old.enviado_at then
      perform public._trava_finalizada_recusar('A data de envio do pedido não pode mudar em uma compra finalizada.');
    end if;
  elsif old.status = 'rascunho' and new.status = 'enviado' and public._trava_finalizada_aceita_marcacao_tardia()
    and new.enviado_at = fim
    and exists (select 1 from public.cotacao_fornecedores cf where cf.cotacao_id = new.cotacao_id and cf.fornecedor_id = new.fornecedor_id and cf.status_envio = 'enviado') then
    null; -- versão antiga do aplicativo: marcação logo após finalizar (exceção temporária)
  else
    perform public._trava_finalizada_recusar('A situação do pedido só pode avançar para confirmado ou recebido em uma compra finalizada.');
  end if;
  return new;
end $$;

-- 4. Preços ----------------------------------------------------------------------------------
-- Vale também para o link do fornecedor (que grava com a chave de serviço).
create function public._trava_finalizada_precos() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare st public.cotacao_status; alvo uuid;
begin
  if tg_op = 'UPDATE'
     and new.preco is not distinct from old.preco
     and new.cotacao_produto_id is not distinct from old.cotacao_produto_id
     and new.fornecedor_id is not distinct from old.fornecedor_id then
    return new;
  end if;
  if tg_op = 'INSERT' then alvo := new.cotacao_produto_id; else alvo := old.cotacao_produto_id; end if;
  select c.status into st from public.cotacao_produtos cp join public.cotacoes c on c.id = cp.cotacao_id
   where cp.id = alvo for share of c;
  if st = 'finalizada' then
    if tg_op = 'INSERT' then
      perform public._trava_finalizada_recusar('Não é possível incluir preço em uma compra finalizada.');
    elsif tg_op = 'DELETE' then
      perform public._trava_finalizada_recusar('Não é possível apagar preço de uma compra finalizada.');
    elsif new.preco is distinct from old.preco or new.cotacao_produto_id is distinct from old.cotacao_produto_id then
      perform public._trava_finalizada_recusar('O preço não pode mudar em uma compra finalizada.');
    else
      perform public._trava_finalizada_recusar('O fornecedor do preço não pode mudar em uma compra finalizada.');
    end if;
  end if;
  if tg_op = 'UPDATE' and new.cotacao_produto_id is distinct from old.cotacao_produto_id then
    select c.status into st from public.cotacao_produtos cp join public.cotacoes c on c.id = cp.cotacao_id
     where cp.id = new.cotacao_produto_id for share of c;
    if st = 'finalizada' then perform public._trava_finalizada_recusar('O preço não pode entrar em uma compra finalizada.'); end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- 5. Produtos e quantidades da cotação -------------------------------------------------------
-- Vínculos de cadastro (produto_id, catalogo_mestre_id, ean) não são quantidade nem preço e
-- continuam livres.
create function public._trava_finalizada_cotacao_produtos() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare st public.cotacao_status; alvo uuid;
begin
  if tg_op = 'UPDATE'
     and new.quantidade is not distinct from old.quantidade
     and new.fator_embalagem is not distinct from old.fator_embalagem
     and new.tipo_embalagem is not distinct from old.tipo_embalagem
     and new.nome is not distinct from old.nome
     and new.cotacao_id is not distinct from old.cotacao_id then
    return new;
  end if;
  if tg_op = 'INSERT' then alvo := new.cotacao_id; else alvo := old.cotacao_id; end if;
  select c.status into st from public.cotacoes c where c.id = alvo for share;
  if st = 'finalizada' then
    if tg_op = 'INSERT' then
      perform public._trava_finalizada_recusar('Não é possível incluir produto em uma compra finalizada.');
    elsif tg_op = 'DELETE' then
      perform public._trava_finalizada_recusar('Não é possível remover produto de uma compra finalizada.');
    else
      perform public._trava_finalizada_recusar('Quantidade, embalagem, fator e nome do produto não podem mudar em uma compra finalizada.');
    end if;
  end if;
  if tg_op = 'UPDATE' and new.cotacao_id is distinct from old.cotacao_id then
    select c.status into st from public.cotacoes c where c.id = new.cotacao_id for share;
    if st = 'finalizada' then perform public._trava_finalizada_recusar('O produto não pode entrar em uma compra finalizada.'); end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- 6. Segunda camada: valor congelado nunca fica desatualizado --------------------------------
-- Se, apesar da proteção, o conteúdo de um pedido já enviado mudar em compra finalizada
-- (por exemplo, durante uma manutenção com a proteção pausada), o registro vigente da
-- economia é preservado como histórico, deixa de ser vigente (pedidos_alterados) e a compra
-- passa a ser apresentada como calculada na hora. Nada é recalculado.
-- Uma falha aqui nunca impede a operação: fica apenas o aviso no registro do banco.
create function public._cotacao_economia_ao_alterar_pedido() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare st public.cotacao_status;
begin
  begin
    select c.status into st from public.cotacoes c where c.id = old.cotacao_id for no key update;
    if st = 'finalizada' then
      update public.cotacao_economias set vigente = false, substituida_em = now(), motivo_substituicao = 'pedidos_alterados'
       where cotacao_id = old.cotacao_id and vigente;
    end if;
  exception when others then
    raise warning 'cotacao_economias: registro não atualizado para a cotação % (%)', old.cotacao_id, sqlerrm;
  end;
  return null;
end $$;

-- 7. Envio de pedido em uma única operação ---------------------------------------------------
-- Bloqueia os pedidos e a cotação na mesma ordem de finalizar_cotacao, confirma que a cotação
-- está ativa e grava o pedido como enviado. Se a compra já foi finalizada, nada é alterado e
-- a resposta informa (gravado = false, motivo = cotacao_encerrada).
-- Com os dois aparelhos na fila do mesmo bloqueio, dois envios ao mesmo fornecedor resultam em
-- um único pedido: o segundo encontra o primeiro e o atualiza.
-- O aplicativo informa o pedido que leu antes de decidir (_pedido_id, _base_status,
-- _base_enviado_at). Se outro aparelho mexeu nesse meio-tempo, nada é gravado e a resposta
-- devolve o pedido atual (motivo = pedido_alterado) para o aplicativo decidir de novo.
-- Envio em duas etapas (_preparar): o aplicativo só registra o pedido como enviado depois de o
-- WhatsApp abrir. Com _preparar = true, nada vira "enviado": sem pedido, cria o rascunho que
-- reserva o número; com rascunho, atualiza o seu conteúdo; com pedido já enviado, não grava
-- nada. A resposta traz preparado = true e o pedido a informar na chamada seguinte
-- (_preparar = false), que faz o registro do envio. Se o WhatsApp não abrir, a segunda chamada
-- não acontece: o primeiro envio continua rascunho e o pedido anterior continua intacto.
-- Roda com as permissões de quem chama (SECURITY INVOKER): as regras de acesso existentes a
-- cotações e pedidos continuam valendo.
create function public.enviar_pedido(
  _cotacao_id uuid, _fornecedor_id uuid, _total numeric, _itens jsonb, _condicoes jsonb,
  _loja_id uuid default null,
  _pedido_id uuid default null, _base_status text default null, _base_enviado_at timestamptz default null,
  _atualizado boolean default false, _itens_mudaram boolean default false, _preparar boolean default false
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare c record; alvo record; g record; agora timestamptz := now(); nova_versao integer;
begin
  if (select auth.uid()) is null then raise exception 'Sessão não autenticada' using errcode = '42501'; end if;
  if _fornecedor_id is null then raise exception 'Fornecedor não informado'; end if;
  if _itens is null or jsonb_typeof(_itens) <> 'array' then raise exception 'Lista de itens inválida'; end if;

  perform 1 from public.pedidos where cotacao_id = _cotacao_id order by id for update;
  select id, status, loja_id into c from public.cotacoes where id = _cotacao_id for no key update;
  if not found then raise exception 'Cotação não encontrada'; end if;
  if c.status <> 'ativa' then
    return jsonb_build_object('gravado', false, 'motivo', 'cotacao_encerrada', 'status', c.status);
  end if;

  if _loja_id is not null and _loja_id is distinct from c.loja_id then raise exception 'A loja não corresponde à cotação' using errcode = '42501'; end if;
  if not exists (select 1 from public.cotacao_fornecedores cf where cf.cotacao_id = _cotacao_id and cf.fornecedor_id = _fornecedor_id)
     and not exists (select 1 from public.fornecedores f where f.id = _fornecedor_id and f.user_id = (select auth.uid())) then
    raise exception 'Fornecedor não pertence à cotação' using errcode = '42501';
  end if;

  -- Pedido deste fornecedor: o já enviado mais recente; na falta, o rascunho mais recente.
  select p.* into alvo from public.pedidos p
   where p.cotacao_id = _cotacao_id and p.fornecedor_id = _fornecedor_id
   order by (p.status <> 'rascunho') desc, p.enviado_at desc nulls last, p.created_at desc, p.id
   limit 1;

  if not found then
    if _pedido_id is not null then
      return jsonb_build_object('gravado', false, 'motivo', 'pedido_alterado', 'atual', null);
    end if;
    if _preparar then
      insert into public.pedidos (cotacao_id, fornecedor_id, status, total, itens, condicoes, created_by, loja_id)
      values (_cotacao_id, _fornecedor_id, 'rascunho', _total, _itens, _condicoes, (select auth.uid()), c.loja_id)
      returning id, numero, created_at, versao, enviado_at into g;
      return jsonb_build_object('gravado', false, 'preparado', true, 'id', g.id, 'numero', g.numero,
        'created_at', g.created_at, 'versao', coalesce(g.versao, 1), 'status', 'rascunho', 'enviado_at', g.enviado_at);
    end if;
    insert into public.pedidos (cotacao_id, fornecedor_id, status, total, itens, condicoes, enviado_at, created_by, loja_id)
    values (_cotacao_id, _fornecedor_id, 'enviado', _total, _itens, _condicoes, agora, (select auth.uid()), c.loja_id)
    returning id, numero, created_at, versao into g;
    return jsonb_build_object('gravado', true, 'id', g.id, 'numero', g.numero, 'created_at', g.created_at,
      'versao', g.versao, 'atualizado', false, 'enviado_at', agora);
  end if;

  if alvo.id is distinct from _pedido_id
     or alvo.status::text is distinct from _base_status
     or alvo.enviado_at is distinct from _base_enviado_at then
    return jsonb_build_object('gravado', false, 'motivo', 'pedido_alterado', 'atual', jsonb_build_object(
      'id', alvo.id, 'numero', alvo.numero, 'status', alvo.status, 'enviado_at', alvo.enviado_at,
      'itens', alvo.itens, 'versao', alvo.versao, 'created_at', alvo.created_at, 'condicoes', alvo.condicoes));
  end if;

  if _preparar then
    if alvo.status = 'rascunho' then
      update public.pedidos set total = _total, itens = _itens, condicoes = _condicoes where id = alvo.id;
    end if;
    return jsonb_build_object('gravado', false, 'preparado', true, 'id', alvo.id, 'numero', alvo.numero,
      'created_at', alvo.created_at, 'versao', coalesce(alvo.versao, 1), 'status', alvo.status, 'enviado_at', alvo.enviado_at);
  end if;

  nova_versao := coalesce(alvo.versao, 1) + case when _atualizado then 1 else 0 end;
  update public.pedidos
     set total = _total, itens = _itens, condicoes = _condicoes, versao = nova_versao,
         status = case when alvo.status = 'recebido' and not coalesce(_itens_mudaram, false) then 'recebido'::public.pedido_status
                       else 'enviado'::public.pedido_status end,
         enviado_at = agora
   where id = alvo.id
   returning id, numero, created_at into g;
  if not found then raise exception 'O pedido não pôde ser gravado'; end if;
  return jsonb_build_object('gravado', true, 'id', g.id, 'numero', g.numero, 'created_at', g.created_at,
    'versao', nova_versao, 'atualizado', coalesce(_atualizado, false), 'enviado_at', agora);
end $$;

-- 8. Permissões, elevação das funções de disparo e ligação dos disparos ------------------------
revoke all on function public._trava_finalizada_recusar(text) from public, anon, authenticated, service_role;
revoke all on function public._trava_finalizada_aceita_marcacao_tardia() from public, anon, authenticated, service_role;
revoke all on function public._trava_finalizada_pedidos() from public, anon, authenticated, service_role;
revoke all on function public._trava_finalizada_precos() from public, anon, authenticated, service_role;
revoke all on function public._trava_finalizada_cotacao_produtos() from public, anon, authenticated, service_role;
revoke all on function public._cotacao_economia_ao_alterar_pedido() from public, anon, authenticated, service_role;
revoke all on function public.enviar_pedido(uuid, uuid, numeric, jsonb, jsonb, uuid, uuid, text, timestamptz, boolean, boolean, boolean) from public, anon;
grant execute on function public.enviar_pedido(uuid, uuid, numeric, jsonb, jsonb, uuid, uuid, text, timestamptz, boolean, boolean, boolean) to authenticated, service_role;

-- Só agora, com a execução já revogada de todos, as funções de disparo passam a SECURITY
-- DEFINER: precisam enxergar e bloquear a cotação seja quem for que esteja gravando
-- (comprador, link do fornecedor ou conferência da loja).
alter function public._trava_finalizada_pedidos() security definer;
alter function public._trava_finalizada_precos() security definer;
alter function public._trava_finalizada_cotacao_produtos() security definer;
alter function public._cotacao_economia_ao_alterar_pedido() security definer;

create trigger trava_finalizada_pedidos before insert or update or delete on public.pedidos
  for each row execute function public._trava_finalizada_pedidos();
create trigger trava_finalizada_precos before insert or update or delete on public.precos
  for each row execute function public._trava_finalizada_precos();
create trigger trava_finalizada_cotacao_produtos before insert or update or delete on public.cotacao_produtos
  for each row execute function public._trava_finalizada_cotacao_produtos();
create trigger cotacao_economia_ao_alterar_pedido after update on public.pedidos
  for each row when (old.status <> 'rascunho' and (new.status = 'rascunho'
    or old.total is distinct from new.total or old.itens is distinct from new.itens
    or old.fornecedor_id is distinct from new.fornecedor_id or old.cotacao_id is distinct from new.cotacao_id))
  execute function public._cotacao_economia_ao_alterar_pedido();
create trigger cotacao_economia_ao_apagar_pedido after delete on public.pedidos
  for each row when (old.status <> 'rascunho')
  execute function public._cotacao_economia_ao_alterar_pedido();

-- 9. Conferência final: qualquer diferença desfaz a migração inteira ---------------------------
do $conf$
declare problemas text;
  nomes text[] := array['_trava_finalizada_recusar', '_trava_finalizada_aceita_marcacao_tardia', '_trava_finalizada_pedidos',
    '_trava_finalizada_precos', '_trava_finalizada_cotacao_produtos', '_cotacao_economia_ao_alterar_pedido', 'enviar_pedido'];
  elevadas text[] := array['_trava_finalizada_pedidos', '_trava_finalizada_precos', '_trava_finalizada_cotacao_produtos', '_cotacao_economia_ao_alterar_pedido'];
begin
  select string_agg(x, '; ') into problemas from (
    select p.oid::regprocedure::text || ' executável por ' || r.papel as x
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      cross join (values ('public'), ('anon'), ('authenticated'), ('service_role')) r(papel)
     where n.nspname = 'public' and p.proname = any (nomes)
       and pg_catalog.has_function_privilege(r.papel, p.oid, 'execute')
       and not (p.proname = 'enviar_pedido' and r.papel in ('authenticated', 'service_role'))
    union all
    select p.oid::regprocedure::text || ' com search_path diferente de vazio'
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = any (nomes)
       and not (coalesce(p.proconfig, '{}') @> array['search_path=""'])
    union all
    select p.oid::regprocedure::text || ' com privilégio elevado diferente do esperado'
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = any (nomes)
       and p.prosecdef is distinct from (p.proname = any (elevadas))
    union all
    select 'funções esperadas: 7, encontradas: ' || count(*)
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = any (nomes) having count(*) <> 7
    union all
    select 'disparos esperados: 5, ligados: ' || count(*)
      from pg_catalog.pg_trigger t
     where not t.tgisinternal and t.tgenabled = 'O'
       and t.tgname in ('trava_finalizada_pedidos', 'trava_finalizada_precos', 'trava_finalizada_cotacao_produtos',
                        'cotacao_economia_ao_alterar_pedido', 'cotacao_economia_ao_apagar_pedido')
     having count(*) <> 5
  ) q;
  if problemas is not null then
    raise exception 'Proteção da compra finalizada não aplicada: %', problemas;
  end if;
end $conf$;
