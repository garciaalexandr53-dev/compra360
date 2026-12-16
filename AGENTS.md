# AGENTS.md

- Quote-link send queue state lives in `src/lib/filaEnvio.ts` + `src/hooks/useFilaEnvio.ts`, keyed per cotação id in localStorage; never use a key shared across cotações (it marked suppliers of another quote as sent).
- `cotacao_fornecedores.status_envio` tracks order (pedido) dispatch only; do not reuse it for the quote-link send queue.
