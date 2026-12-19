-- Reativação após a pausa (reversao.sql). Preserva todos os registros.
-- 1. Registros que ficaram desatualizados durante a pausa deixam de ser vigentes (valores intactos):
--    compra reaberta, finalizada de novo ou com pedido enviado depois do cálculo.
update public.cotacao_economias e
   set vigente = false, substituida_em = now(),
       motivo_substituicao = case when c.status <> 'finalizada' or c.reaberta_em > e.calculada_em
                                    or c.finalizada_at is distinct from e.finalizada_at and c.finalizada_at is not null
                                  then 'reabertura' else 'envio_fora_da_conclusao' end
  from public.cotacoes c
 where c.id = e.cotacao_id and e.vigente
   and (c.status <> 'finalizada'
        or c.reaberta_em > e.calculada_em
        or (c.finalizada_at is not null and c.finalizada_at is distinct from e.finalizada_at)
        or e.pedidos_enviados <> (select count(distinct p.fornecedor_id) from public.pedidos p
                                   where p.cotacao_id = c.id and p.status <> 'rascunho'));
-- 2. Religa os disparos (idênticos aos da migração).
create trigger cotacao_economia_ao_mudar_status after update on public.cotacoes
  for each row when (old.status is distinct from new.status)
  execute function public._cotacao_economia_ao_mudar_status();
create trigger cotacao_economia_ao_enviar_pedido after update on public.pedidos
  for each row when (old.status = 'rascunho' and new.status <> 'rascunho')
  execute function public._cotacao_economia_ao_enviar_pedido();
create trigger cotacao_economia_ao_criar_pedido_enviado after insert on public.pedidos
  for each row when (new.status <> 'rascunho')
  execute function public._cotacao_economia_ao_enviar_pedido();
