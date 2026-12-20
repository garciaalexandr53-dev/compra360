-- Complemento, somente para teste, da réplica local de scripts/etapa-b/base.sql: o que a
-- proteção da compra finalizada usa em produção e a réplica da Etapa B não tinha.
create table public.fornecedores (id uuid primary key default gen_random_uuid(), nome text not null, user_id uuid);
insert into public.fornecedores (id, nome) values
  ('11111111-0000-4000-8000-000000000001', 'Fornecedor 1'), ('11111111-0000-4000-8000-000000000002', 'Fornecedor 2'),
  ('11111111-0000-4000-8000-000000000003', 'Fornecedor 3'), ('11111111-0000-4000-8000-000000000004', 'Fornecedor 4');
alter table public.pedidos add constraint pedidos_fornecedor_id_fkey foreign key (fornecedor_id) references public.fornecedores(id) on delete cascade;
alter table public.precos add constraint precos_fornecedor_id_fkey foreign key (fornecedor_id) references public.fornecedores(id) on delete cascade;
alter table public.precos add constraint precos_cp_fornecedor_key unique (cotacao_produto_id, fornecedor_id);
alter table public.cotacao_produtos drop constraint cotacao_produtos_produto_id_fkey;
alter table public.cotacao_produtos add constraint cotacao_produtos_produto_id_fkey foreign key (produto_id) references public.produtos(id) on delete cascade;
create table public.conferencias (id uuid primary key default gen_random_uuid(), pedido_id uuid not null references public.pedidos(id) on delete cascade, conferido_por text not null default 'Loja');
create table public.user_roles (user_id uuid not null, role text not null);
create function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin') $$;
create function public.update_updated_at_column() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
create trigger update_precos_updated_at before update on public.precos for each row execute function public.update_updated_at_column();
create policy "fornecedores de teste" on public.fornecedores for all using (true) with check (true);
