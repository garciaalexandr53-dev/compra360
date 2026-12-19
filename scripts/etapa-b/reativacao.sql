-- Reativação após a pausa (reversao.sql). Preserva todos os registros e nunca altera valores.
-- Tudo acontece em uma única operação: ou termina por inteiro, ou nada muda.
do $reativar$
declare
  e record; agora record; v_motivo text;
  mantidos integer := 0; retirados integer := 0;
begin
  -- Impede finalizações e envios durante a conferência: nada escapa entre conferir e religar.
  lock table public.cotacoes, public.pedidos in share row exclusive mode;

  -- 1. Cada registro vigente é conferido contra a situação atual da compra. Os pedidos são
  --    lidos pela MESMA função da economia (mesmo critério: enviado, confirmado ou recebido)
  --    e comparados pela composição: quais pedidos são e o conteúdo de cada um, e não apenas
  --    pela quantidade. Em qualquer diferença, ou se a conferência falhar, o registro deixa
  --    de ser vigente (valores intactos) e a compra passa a ser calculada na hora.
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

  -- 2. Religa os disparos (idênticos aos da migração).
  drop trigger if exists cotacao_economia_ao_mudar_status on public.cotacoes;
  drop trigger if exists cotacao_economia_ao_enviar_pedido on public.pedidos;
  drop trigger if exists cotacao_economia_ao_criar_pedido_enviado on public.pedidos;
  create trigger cotacao_economia_ao_mudar_status after update on public.cotacoes
    for each row when (old.status is distinct from new.status)
    execute function public._cotacao_economia_ao_mudar_status();
  create trigger cotacao_economia_ao_enviar_pedido after update on public.pedidos
    for each row when (old.status = 'rascunho' and new.status <> 'rascunho')
    execute function public._cotacao_economia_ao_enviar_pedido();
  create trigger cotacao_economia_ao_criar_pedido_enviado after insert on public.pedidos
    for each row when (new.status <> 'rascunho')
    execute function public._cotacao_economia_ao_enviar_pedido();

  raise notice 'Reativação: % registro(s) mantido(s) como vigente(s), % retirado(s) de vigência, nenhum valor alterado', mantidos, retirados;
end $reativar$;
