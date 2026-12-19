create schema t;
create function t.ok(c boolean, rotulo text) returns void language plpgsql as $$
begin if c is true then raise notice 'OK      %', rotulo; else raise notice 'FALHOU  %', rotulo; end if; end $$;
create function t.como(_role text, _uid uuid, _sql text) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(_uid::text, ''), true);
  execute format('set local role %I', _role);
  begin if _sql ~* '^\s*select' then execute _sql into r; else execute _sql; r := 'feito'; end if; exception when others then r := 'ERRO ' || sqlstate || ' ' || sqlerrm; end;
  reset role;
  return coalesce(r, '(nulo)');
end $$;
-- Cotação de referência: R$ 173,82 enviados, média R$ 220,86, economia R$ 47,04 (21,30%).
create function t.cotacao(_user uuid, _f2 text default 'enviado', _nome text default 'Teste') returns uuid language plpgsql as $$
declare c uuid; a uuid; b uuid; f1 uuid := '11111111-0000-4000-8000-000000000001'; f2 uuid := '11111111-0000-4000-8000-000000000002'; f3 uuid := '11111111-0000-4000-8000-000000000003';
begin
  insert into lojas (id, nome, user_id) values (md5('loja ' || _user::text)::uuid, 'Loja de teste', _user) on conflict do nothing;
  insert into cotacoes (nome, created_by, loja_id) values (_nome, _user, md5('loja ' || _user::text)::uuid) returning id into c;
  insert into cotacao_produtos (cotacao_id, nome, quantidade, fator_embalagem) values (c, 'Limpa Estofado 300 ml', 1, 12) returning id into a;
  insert into cotacao_produtos (cotacao_id, nome, quantidade, fator_embalagem) values (c, 'Painel Led 24W', 6, 1) returning id into b;
  insert into precos (cotacao_produto_id, fornecedor_id, preco) values (a, f1, 4.99), (a, f2, 8.90), (a, f3, 9.88), (b, f1, 23.00), (b, f2, 18.99), (b, f3, 20.90);
  insert into cotacao_fornecedores (cotacao_id, fornecedor_id, status_envio) values (c, f1, 'enviado'), (c, f2, 'enviado');
  insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, enviado_at, itens) values
    (c, f1, 'enviado', 59.88, _user, now(), '[{"produto":"Limpa Estofado 300 ml","quantidade":1,"fator":12,"preco":4.99,"total":59.88}]');
  insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, enviado_at, itens) values
    (c, f2, _f2::pedido_status, 113.94, _user, case when _f2 = 'rascunho' then null else now() end, '[{"produto":"Painel Led 24W","quantidade":6,"fator":1,"preco":18.99,"total":113.94}]');
  return c;
end $$;
create function t.finalizar(_c uuid) returns void language sql as $$
  update cotacoes set status = 'finalizada', finalizada_at = now(), nome = 'Cotação finalizada' where id = _c $$;
create table t.ids (k text primary key, id uuid);
grant usage on schema t to authenticated, anon, service_role;
