-- Remoção definitiva da Etapa B. DESTRUTIVA: apaga os registros congelados.
-- Não faz parte da reversão. Só executar com autorização própria, depois de reversao.sql
-- e de o aplicativo publicado já não ler a tabela nem chamar finalizar_cotacao.
drop trigger if exists cotacao_economia_ao_mudar_status on public.cotacoes;
drop trigger if exists cotacao_economia_ao_enviar_pedido on public.pedidos;
drop trigger if exists cotacao_economia_ao_criar_pedido_enviado on public.pedidos;
drop function if exists public.finalizar_cotacao(uuid, text, boolean);
drop function if exists public._cotacao_economia_ao_enviar_pedido();
drop function if exists public._cotacao_economia_ao_mudar_status();
drop function if exists public._registrar_economia_cotacao(uuid);
drop function if exists public.calcular_economia_cotacao(uuid);
drop function if exists public._economia_centavos(double precision);
drop function if exists public._economia_num(jsonb);
drop function if exists public._economia_chave(text);
drop table if exists public.cotacao_economias;
drop function if exists public._cotacao_economias_imutavel();
