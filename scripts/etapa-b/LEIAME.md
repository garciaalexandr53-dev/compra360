# Etapa B — economia histórica (validação em banco isolado)

Nada aqui é aplicado automaticamente. `migracao.sql` só vai para produção com autorização do dono, pela ferramenta de migração.

- `base.sql`: réplica local das tabelas, políticas e papéis usados pela Etapa B.
- `migracao.sql` / `reversao.sql`: script aprovado para análise e sua reversão (`reversao.sql` pausa sem apagar nada, `reativacao.sql` religa, `remocao.sql` é a remoção definitiva e destrutiva, fora da reversão).
- `testes_base.sql` + `testes.sql`: finalização, congelamento, reabertura, pedido tardio, conclusão transacional, segurança e falha.
- `testes_reativacao.sql`: pausa e reativação com mudanças na composição dos pedidos durante a pausa.
- `concorrencia.sh`: finalizações e envios simultâneos.
- `fuzz.py` + `exportar.sql` + `paridade.ts`: paridade entre `calcular_economia_cotacao` (banco) e `calcularEconomiaEnviada` (app).
- `retrato.sql`: resumo de dados e estrutura para conferir que migração e reversão não tocam no que já existe.

Rodar em um Postgres 17 local e descartável (`env.sh` define a conexão e `reset_db`). Nunca apontar para o banco do projeto.

Aplicar `migracao.sql` sempre em uma única transação (`psql --single-transaction`; a ferramenta de migração já faz isso). A seção 9 do script desfaz tudo se permissões, `search_path` ou privilégio elevado estiverem diferentes do esperado.

`navegador/`: conferência do aplicativo no navegador com o backend inteiro simulado em memória (`sim.py`); nenhuma chamada chega ao banco do projeto. Copiar para `/tmp/browser/<pasta>/` e rodar `painel.py`, `fluxos.py` e `insights.py` com o servidor de desenvolvimento ligado.
