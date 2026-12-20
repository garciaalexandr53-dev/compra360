-- Religa a proteção depois de reversao.sql. As funções não foram removidas na pausa.
-- Alterações feitas em compras finalizadas durante a pausa não são desfeitas nem conferidas
-- aqui; registros de economia afetados por elas são tratados por scripts/etapa-b/reativacao.sql.
do $religar$
begin
  if exists (select 1 from pg_catalog.pg_trigger where not tgisinternal and tgname like 'trava_finalizada_%') then
    raise exception 'A proteção já está ligada';
  end if;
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
end $religar$;
