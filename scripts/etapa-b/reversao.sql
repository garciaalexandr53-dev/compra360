-- Reversão NÃO destrutiva da Etapa B (pausa). Nenhuma tabela ou regra existente é tocada.
-- Interrompe novos registros e mantém tudo o que já foi gravado: a tabela, os registros,
-- as permissões e as funções ficam como estão. A finalização volta a ser exatamente a anterior
-- e finalizar_cotacao continua funcionando (conclui a compra, sem gravar registro).
-- Enquanto estiver pausado, compras finalizadas ficam sem registro e são calculadas na hora.
-- Registros que ficarem desatualizados durante a pausa são tratados por reativacao.sql.
-- Tudo em uma única operação: ou os três disparos são desligados, ou nenhum.
do $pausar$
begin
  drop trigger if exists cotacao_economia_ao_mudar_status on public.cotacoes;
  drop trigger if exists cotacao_economia_ao_enviar_pedido on public.pedidos;
  drop trigger if exists cotacao_economia_ao_criar_pedido_enviado on public.pedidos;
end $pausar$;
