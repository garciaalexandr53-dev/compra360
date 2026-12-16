# Remanejar para o 2º colocado

## O que acontece hoje (conferido no código)

- Na tela de Análise, o botão **Remanejar** de um fornecedor abaixo do pedido mínimo só anota os itens numa lista guardada no aparelho ("Itens salvos para a próxima cotação").
- Ele não tira os itens do pedido daquele fornecedor nem passa para outro. Por isso o fornecedor continua abaixo do mínimo e o produto corre o risco de faltar na gôndola.
- O **Ajuste** só fica disponível quando o fornecedor já atingiu 85% do mínimo e o aumento de até 30% nas quantidades resolve.

## O que vai mudar

Ao tocar em **Remanejar**, abre uma janela com os itens daquele fornecedor e duas opções:

1. **Passar para o 2º colocado** (opção principal)
   - Para cada item, o sistema procura o próximo menor preço entre os fornecedores que **já têm pedido neste fechamento**.
   - Dá preferência a quem já atingiu o pedido mínimo. Se só existir fornecedor que também está abaixo do mínimo, ele aparece com um aviso.
   - A janela mostra, item por item: para quem vai, o novo preço e quanto custa a mais.
   - No rodapé: custo extra total da troca e como fica o pedido de cada fornecedor que recebe os itens.
   - Itens sem outro preço entre os fornecedores com pedido ficam marcados como **"Sem outra opção"** e permanecem com o fornecedor original, para você decidir (negociar ou deixar para a próxima).

2. **Deixar para a próxima cotação** (opção secundária)
   - Mantém exatamente o comportamento atual.

Depois de confirmar a troca:

- O pedido do fornecedor original perde os itens movidos; se ficar vazio, sai do fechamento e da fila de envio.
- Os pedidos de destino já aparecem com os itens novos e o total atualizado, inclusive em "Ver pedidos prontos" e no envio pelo WhatsApp.
- O cartão do fornecedor mostra "Itens passados para: Fulano, Beltrano" com um botão **Desfazer**.
- A troca continua valendo se você sair da tela e voltar, ou se usar o Ajuste em outro fornecedor depois.

## Proteções

- Se o pedido do fornecedor original **já foi enviado**, a troca é bloqueada com a explicação (o fornecedor já recebeu aquele pedido).
- Se o pedido do fornecedor de destino já foi enviado, a janela avisa que ele precisará ser reenviado; o reenvio sai marcado como pedido atualizado, como já acontece hoje.
- Nenhuma quantidade é alterada: só muda quem fornece o item.
- A troca vale só para a cotação em que foi feita; nunca passa para outra cotação ou outra loja.

## Detalhes técnicos

- `src/lib/scenarios.ts`: duas funções puras novas.
  - `sugerirRemanejo(scenario, fornecedorId, cotacaoProdutos, precos, fornecedores)`: devolve, por item, destino, preço novo, diferença e a lista de itens sem alternativa. Candidatos = fornecedores presentes em `scenario.fornecedores`, exceto a origem; ordena por preço, priorizando `minimoOk`.
  - `aplicarRemanejos(scenario, remanejos, ...)`: recebe o mapa `cpId -> fornecedorId` e devolve um novo `Scenario` com itens, totais, `minimoOk`, `numFornecedores` e `totalGeral` recalculados (reaproveita `buildPriceMap`/`buildSupplierResult`).
- `src/lib/remanejos.ts` + `src/hooks/useRemanejos.ts`: guarda o mapa em localStorage com chave por cotação (`remanejos-<cotacaoId>`), no mesmo padrão de `filaEnvio`. Entradas cujo destino não tem mais preço ou saiu da cotação são descartadas ao carregar.
- `src/pages/AnalisePage.tsx`:
  - `scenarioAtivo` e o cenário selecionado passam por `aplicarRemanejos`, de modo que `activeOrders`, `getSupplierItems`, `gapAnalyses`, `applyScenario`, a fila de envio e os recibos usem o resultado já remanejado.
  - `openRemanejar` passa a abrir o novo diálogo; a gravação em `compra360_backlog` vira a ação secundária, sem mudança.
  - Ao confirmar: atualiza `total` dos `pedidos` em rascunho de origem e destinos; rascunho de origem que ficou sem itens é removido. Pedidos com status diferente de `rascunho` nunca são rebaixados (regra já existente em `applyScenario`).
- `src/components/analise/RemanejarDialog.tsx`: novo diálogo (bottom sheet no celular), só apresentação.
- Sem mudança de banco de dados.
- Testes (`src/lib/scenariosRemanejo.test.ts`, `src/lib/remanejos.test.ts`): move para o próximo menor preço com pedido ativo; ignora fornecedor sem pedido no fechamento; prefere quem já bateu o mínimo; item sem alternativa permanece na origem; totais e mínimos recalculados; origem vazia some do cenário; chave separada por cotação.
- Verificação: `tsgo`, `vitest` completo e conferência na tela de Análise.

## Ideias opcionais (fora deste plano)

- Fazer "Deixar para a próxima cotação" também retirar o item do pedido atual.
- Gravar os remanejos no banco para valerem em outro aparelho.
