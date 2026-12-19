-- Reversão da Etapa B. Nenhuma tabela ou regra existente é tocada.
-- Fase 1 — desligar (sem perda de dados): interrompe novos registros; a finalização volta a ser exatamente a anterior.
drop trigger if exists cotacao_economia_ao_mudar_status on public.cotacoes;
drop trigger if exists cotacao_economia_ao_enviar_pedido on public.pedidos;
drop trigger if exists cotacao_economia_ao_criar_pedido_enviado on public.pedidos;

-- Fase 2 — remover (apaga os registros congelados; executar só se a Etapa B for abandonada).
drop function if exists public.finalizar_cotacao(uuid, text, boolean);
drop function if exists public._cotacao_economia_ao_enviar_pedido();
drop function if exists public._cotacao_economia_ao_mudar_status();
drop function if exists public._registrar_economia_cotacao(uuid, text);
drop function if exists public.calcular_economia_cotacao(uuid, jsonb);
drop function if exists public._economia_centavos(double precision);
drop function if exists public._economia_num(jsonb);
drop function if exists public._economia_chave(text);
drop table if exists public.cotacao_economias;
drop function if exists public._cotacao_economias_imutavel();
