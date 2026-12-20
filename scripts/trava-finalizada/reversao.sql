-- Reversão NÃO destrutiva da proteção (pausa). Nenhuma tabela, registro ou regra existente é
-- tocado. Desliga os cinco disparos; as funções ficam como estão e enviar_pedido continua
-- funcionando (o aplicativo novo depende dela). Enquanto estiver pausado, o banco volta a
-- aceitar alterações em compra finalizada como antes. reativacao.sql religa tudo.
do $pausar$
begin
  drop trigger if exists trava_finalizada_pedidos on public.pedidos;
  drop trigger if exists trava_finalizada_precos on public.precos;
  drop trigger if exists trava_finalizada_cotacao_produtos on public.cotacao_produtos;
  drop trigger if exists cotacao_economia_ao_alterar_pedido on public.pedidos;
  drop trigger if exists cotacao_economia_ao_apagar_pedido on public.pedidos;
end $pausar$;
