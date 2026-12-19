\copy cotacoes (id, nome, status, created_by, created_at, finalizada_at, loja_id, prazo_resposta, reaberta_em) from 'real/cotacoes.csv' csv
\copy produtos (id, nome, user_id) from 'real/produtos.csv' csv
\copy cotacao_produtos (id, cotacao_id, produto_id, quantidade, tipo_embalagem, fator_embalagem, nome) from 'real/cotacao_produtos.csv' csv
\copy precos (id, cotacao_produto_id, fornecedor_id, preco, updated_at) from 'real/precos.csv' csv
\copy pedidos (id, cotacao_id, fornecedor_id, status, total, created_by, created_at, enviado_at, numero, loja_id, itens, versao) from 'real/pedidos.csv' csv
\copy cotacao_fornecedores (id, cotacao_id, fornecedor_id, created_at, status_envio) from 'real/cotacao_fornecedores.csv' csv
