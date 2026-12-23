-- Complemento, somente para teste, da réplica local de scripts/etapa-b/base.sql.
create table public.fornecedores (id uuid primary key, nome text not null, user_id uuid, token text not null unique);
alter table public.fornecedores enable row level security;
alter table public.produtos add column embalagem text;
alter table public.precos add constraint precos_cp_fornecedor_key unique (cotacao_produto_id, fornecedor_id);
