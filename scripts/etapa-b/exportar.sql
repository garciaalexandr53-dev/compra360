select json_build_object(
  'id', c.id,
  'pedidos', (select coalesce(json_agg(p order by p.id::text), '[]') from (select id, cotacao_id, fornecedor_id, status, total, itens, enviado_at, created_at from pedidos where cotacao_id = c.id) p),
  'produtos', (select coalesce(json_agg(json_build_object('id', cp.id, 'cotacao_id', cp.cotacao_id, 'nome', cp.nome, 'produtos', case when pr.id is null then null else json_build_object('nome', pr.nome) end) order by cp.id::text), '[]') from cotacao_produtos cp left join produtos pr on pr.id = cp.produto_id where cp.cotacao_id = c.id),
  'precos', (select coalesce(json_agg(json_build_object('cotacao_produto_id', x.cotacao_produto_id, 'fornecedor_id', x.fornecedor_id, 'preco', x.preco) order by x.id), '[]') from precos x join cotacao_produtos cp on cp.id = x.cotacao_produto_id where cp.cotacao_id = c.id and x.preco > 0),
  'sql', (select row_to_json(r) from calcular_economia_cotacao(c.id) r)
)::jsonb from cotacoes c where c.status = 'finalizada';
