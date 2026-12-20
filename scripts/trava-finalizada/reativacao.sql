-- Religa a proteção depois de reversao.sql. As funções não foram removidas na pausa.
-- Preserva todos os registros e nunca altera valores. Tudo acontece em uma única operação:
-- ou termina por inteiro (conferência + religação), ou nada muda.
--
-- Antes de religar, confere os registros vigentes da economia congelada com a MESMA lógica de
-- scripts/etapa-b/reativacao.sql: durante a pausa, o conteúdo de um pedido enviado pode ter
-- mudado (ou um pedido pode ter sido apagado) sem que o registro fosse retirado. Em qualquer
-- diferença, o registro deixa de ser vigente (valores intactos, motivo gravado) e a compra
-- passa a ser apresentada como calculada na hora. Nada é recalculado nem apagado.
-- Alterações de preço ou de quantidade feitas durante a pausa não deixam rastro no banco e
-- por isso não são detectadas nem desfeitas aqui.
do $religar$
declare
  e record; agora record; v_motivo text; faltando text; ligados integer;
  mantidos integer := 0; retirados integer := 0;
begin
  -- Ninguém envia, finaliza, reabre nem altera pedidos, preços ou quantidades entre a
  -- conferência e a religação. Se o banco estiver ocupado por mais de 10 segundos, o script
  -- para sem mudar nada e pode ser executado de novo.
  perform set_config('lock_timeout', '10s', true);
  lock table public.pedidos, public.precos, public.cotacao_produtos, public.cotacoes, public.cotacao_economias
    in share row exclusive mode;

  if exists (select 1 from pg_catalog.pg_trigger where not tgisinternal
              and tgname in ('trava_finalizada_pedidos', 'trava_finalizada_precos', 'trava_finalizada_cotacao_produtos',
                             'cotacao_economia_ao_alterar_pedido', 'cotacao_economia_ao_apagar_pedido')) then
    raise exception 'A proteção já está ligada';
  end if;
  select string_agg(n, ', ') into faltando
    from unnest(array['_trava_finalizada_pedidos', '_trava_finalizada_precos', '_trava_finalizada_cotacao_produtos',
                      '_cotacao_economia_ao_alterar_pedido', 'calcular_economia_cotacao']) n
   where not exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace s on s.oid = p.pronamespace
                      where s.nspname = 'public' and p.proname = n);
  if faltando is not null then
    raise exception 'Funções ausentes (%): aplicar migracao.sql em vez de reativar', faltando;
  end if;

  -- 1. Conferência da economia congelada (idêntica à da Etapa B). Os pedidos são lidos pela
  --    mesma função da economia (enviado, confirmado ou recebido) e comparados pela composição:
  --    quais pedidos são e o conteúdo de cada um. Se a conferência de uma compra falhar, o
  --    registro dela também deixa de ser vigente.
  for e in
    select r.id, r.cotacao_id, r.finalizada_at, r.calculada_em, r.pedidos_ids, r.pedidos_assinatura,
           c.status, c.reaberta_em, c.finalizada_at as finalizada_agora
      from public.cotacao_economias r join public.cotacoes c on c.id = r.cotacao_id
     where r.vigente
     order by r.id
  loop
    v_motivo := null;
    begin
      if e.status <> 'finalizada' or e.reaberta_em > e.calculada_em
         or (e.finalizada_agora is not null and e.finalizada_agora is distinct from e.finalizada_at) then
        v_motivo := 'reabertura';
      else
        select k.pedidos_ids, k.pedidos_assinatura into agora from public.calcular_economia_cotacao(e.cotacao_id) k;
        if not (agora.pedidos_ids <@ e.pedidos_ids) then
          v_motivo := 'envio_fora_da_conclusao';   -- entrou pedido que não fazia parte do registro
        elsif agora.pedidos_ids is distinct from e.pedidos_ids
           or agora.pedidos_assinatura is distinct from e.pedidos_assinatura then
          v_motivo := 'pedidos_alterados';         -- pedido saiu ou teve o conteúdo alterado
        end if;
      end if;
    exception when others then
      v_motivo := 'pedidos_alterados';
      raise warning 'cotacao_economias: conferência falhou para a cotação % (%); registro retirado de vigência', e.cotacao_id, sqlerrm;
    end;
    if v_motivo is null then
      mantidos := mantidos + 1;
    else
      update public.cotacao_economias set vigente = false, substituida_em = now(), motivo_substituicao = v_motivo where id = e.id;
      retirados := retirados + 1;
    end if;
  end loop;

  -- 2. Religa os cinco disparos (idênticos aos da migração).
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

  -- 3. Conferência final: qualquer diferença desfaz a operação inteira.
  select count(*) into ligados from pg_catalog.pg_trigger t
   where not t.tgisinternal and t.tgenabled = 'O'
     and t.tgname in ('trava_finalizada_pedidos', 'trava_finalizada_precos', 'trava_finalizada_cotacao_produtos',
                      'cotacao_economia_ao_alterar_pedido', 'cotacao_economia_ao_apagar_pedido');
  if ligados <> 5 then raise exception 'Proteção não religada: % de 5 disparos ligados', ligados; end if;

  raise notice 'Proteção religada: % registro(s) de economia mantido(s) como vigente(s), % retirado(s) de vigência, nenhum valor alterado', mantidos, retirados;
end $religar$;
