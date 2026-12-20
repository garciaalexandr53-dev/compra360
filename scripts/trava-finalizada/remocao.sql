-- Remoção definitiva da proteção. Só executar com autorização própria, depois de reversao.sql
-- e de o aplicativo publicado já não chamar enviar_pedido. Não apaga nenhum registro.
drop trigger if exists trava_finalizada_pedidos on public.pedidos;
drop trigger if exists trava_finalizada_precos on public.precos;
drop trigger if exists trava_finalizada_cotacao_produtos on public.cotacao_produtos;
drop trigger if exists cotacao_economia_ao_alterar_pedido on public.pedidos;
drop trigger if exists cotacao_economia_ao_apagar_pedido on public.pedidos;
drop function if exists public.enviar_pedido(uuid, uuid, numeric, jsonb, jsonb, uuid, uuid, text, timestamptz, boolean, boolean, boolean);
drop function if exists public._cotacao_economia_ao_alterar_pedido();
drop function if exists public._trava_finalizada_cotacao_produtos();
drop function if exists public._trava_finalizada_precos();
drop function if exists public._trava_finalizada_pedidos();
drop function if exists public._trava_finalizada_aceita_marcacao_tardia();
drop function if exists public._trava_finalizada_recusar(text);
