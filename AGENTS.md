# AGENTS.md

- Quote-link send queue state lives in `src/lib/filaEnvio.ts` + `src/hooks/useFilaEnvio.ts`, keyed per cotação id in localStorage; never use a key shared across cotações (it marked suppliers of another quote as sent).
- `cotacao_fornecedores.status_envio` tracks order (pedido) dispatch only; do not reuse it for the quote-link send queue.
- Price browser notifications are best-effort and use only an existing active worker registration; invalidate price queries independently so mobile notification failures cannot block updates.
- Every query under the `["cotacao-ativa", lojaId]` key must `select("*")`; the cache is shared across pages and the sidebar, and a partial select wiped `prazo_resposta` from the Painel.
- Final order quantity overrides and strategy selection live in `ajustesPedidos`/`useFechamentoPedidos`, scoped per quote; compose them after supplier remaps so changing quantity never redistributes the chosen strategy. Send, queue and receipt must consume that same final list, while dispatched snapshots remain unchanged until an explicit resend.
- Public whitepaper submissions may insert only validated form columns; identifiers and timestamps are database-generated. Public brand/email images retain direct public URLs but object listing is admin-only, preventing enumeration without breaking rendering.
- Sent-order change detection goes through `assinaturaItens`/`condicoesMudaram` in `src/lib/pedidoItens.ts`; never compare `pedidos.itens` with `JSON.stringify`, because jsonb reorders keys and every resend looked like an update. Commercial terms of the last send live in `pedidos.condicoes`.
