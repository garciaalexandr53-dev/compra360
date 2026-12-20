-- Retira a exceção temporária da versão antiga do aplicativo: em compra finalizada, um pedido
-- em rascunho deixa de poder ser marcado como enviado. Aplicar somente depois de a versão nova
-- estar publicada e de não haver mais aparelhos usando a anterior.
-- Para voltar atrás, basta trocar false por true.
create or replace function public._trava_finalizada_aceita_marcacao_tardia() returns boolean
language sql stable set search_path = '' as $$ select false $$;
revoke all on function public._trava_finalizada_aceita_marcacao_tardia() from public, anon, authenticated, service_role;
