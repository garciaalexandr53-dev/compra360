# Proteção da compra finalizada

Preparação autorizada em 20/12/2026: aplicativo e scripts do banco com teste isolado, sem publicar.

**Situação (20/12/2026, 14:25 UTC):** `migracao.sql` aplicado ao Lovable Cloud em transação única (`drizzle/migrations/0008_protecao_compra_finalizada.sql`, idêntico byte a byte), com autorização do dono. Conferido depois: 7 funções, 5 disparos ligados, permissões esperadas, funções e estrutura da Etapa B inalteradas, registros de pedidos, preços, produtos e cotações idênticos aos de antes. Exceção temporária **ativa**. Ainda pendentes de autorização própria: publicar o aplicativo e a função `submit-precos`, e aplicar `retirar_excecao.sql`. Os demais scripts não executam automaticamente.

## Comportamento

- Compra finalizada: bloqueia criação, exclusão avulsa e alteração comercial de pedidos; bloqueia preços e quantidades/embalagem/fator/nome de produtos da cotação.
- Itens alterados com o mesmo total também são recusados.
- Reabrir libera os ajustes e o reenvio; a nova finalização congela um registro novo, preservando o anterior.
- Confirmação e recebimento podem avançar (enviado → confirmado → recebido), sem mudar conteúdo ou valores.
- Apagar a cotação inteira continua removendo seus filhos em cascata. O Histórico novo apaga apenas a cotação, em uma operação.
- Exclusão/unificação de fornecedor ou exclusão de produto que atingiria dados de compra finalizada é recusada. Não há exceção por ser administrador. Reabrir as cotações afetadas primeiro.
- Novas duplicidades de pedido por fornecedor/cotação são recusadas; registros antigos não são apagados, unificados nem corrigidos.
- `enviar_pedido` serializa envio/finalização, usa as permissões existentes, confere a loja e o fornecedor e informa se outro aparelho enviou/conferiu antes da gravação. O aplicativo reconsidera o pedido atual até três vezes, incluindo a confirmação de reenvio de recebido.
- Envio em duas etapas: `enviar_pedido` com `_preparar = true` só reserva o número em rascunho (primeiro envio) e não toca em pedido já enviado; só depois de o WhatsApp abrir o aplicativo chama o registro (`_preparar = false`), que grava o pedido como enviado. WhatsApp bloqueado: o primeiro envio continua rascunho, o reenvio deixa o pedido anterior idêntico, e a nova tentativa reaproveita o mesmo rascunho e o mesmo número.
- A conclusão do aplicativo novo nunca marca rascunhos como enviados (`_marcar_pedidos_enviados = false`): só entram na compra, nos totais e na economia os pedidos cujo envio foi registrado, mesmo que o fornecedor tenha envio anterior registrado na fila.
- Falha ao salvar, recusa do usuário ou janela bloqueada não registra o envio na fila. WhatsApp aberto é passagem ao aplicativo, **não comprovação de mensagem entregue**.
- Se a conexão cair logo depois de o WhatsApp abrir, o aplicativo tenta o registro mais duas vezes; sem sucesso, avisa que o envio não ficou registrado e o pedido continua como estava.
- A camada de proteção da economia aposenta o registro, sem recalcular, se o conteúdo de um pedido enviado for alterado excepcionalmente com os disparos de bloqueio desligados. Valores anteriores ficam intactos.

## Compatibilidade e sequência de ativação

A versão publicada é `8fd11c1d8f72b700925b4d740d43ed6755ab7d49` (conferida nas configurações de publicação). Ela finaliza com a data `_now` e depois marca os rascunhos com essa mesma data. A exceção temporária aceita somente essa marcação: rascunho → enviado, conteúdo idêntico, data de envio igual à finalização e envio registrado para o fornecedor. Continua aposentando a economia como na Etapa B. Não permite reenvio/alteração de enviado.

1. Aplicar `migracao.sql` pela ferramenta de migração, em transação única, quando houver autorização de ativação. Não há alterações de dados durante a aplicação.
2. Publicar a versão nova do aplicativo (somente com autorização). Ela usa `enviar_pedido`; sem essa função instalada, o envio é interrompido com aviso, sem alternativa insegura de gravação direta.
3. Publicar também a função `submit-precos`, cujo único ajuste é traduzir a recusa concorrente `C360F` para aviso de cotação encerrada. O banco protege o link mesmo enquanto essa atualização não está publicada, mas a função antiga pode mostrar erro genérico.
4. Retirar a exceção (`retirar_excecao.sql`) somente depois de confirmar que os aparelhos não estão usando a versão antiga.

A proteção da transação não pode impedir que uma mensagem **já aberta no WhatsApp** seja enviada manualmente depois da finalização. Também não há como retirar uma mensagem já entregue. O bloqueio garante que o banco não seja alterado por uma tentativa tardia.

## Arquivos e reversão

- `migracao.sql`: funções e disparos aditivos, privilégio mínimo, `search_path` vazio, conferência final; depende da Etapa B já aplicada.
- `reversao.sql`: pausa não destrutiva dos cinco disparos. Nenhum registro ou função existente é apagado. `enviar_pedido` permanece disponível ao aplicativo novo.
- `reativacao.sql`: em uma única operação, bloqueia pedidos, preços, quantidades, cotações e registros de economia, confere os registros vigentes da economia com a mesma lógica de `scripts/etapa-b/reativacao.sql` (retira de vigência, sem alterar valores, os de compras cujos pedidos mudaram na pausa) e religa os cinco disparos. Se o banco estiver ocupado por mais de 10 segundos, para sem mudar nada. Alterações de preço ou quantidade feitas na pausa não deixam rastro e não são detectadas.
- `retirar_excecao.sql`: torna definitivo o bloqueio da marcação tardia de rascunhos; reversível trocando `false` por `true`.
- `remocao.sql`: remoção das funções novas; somente com autorização própria e depois de o aplicativo deixar de chamar `enviar_pedido`.
- `base_extra.sql`, `testes.sql`, `testes_envio.sql`, `testes_pausa.sql`, `rodar.sh`, `concorrencia.sh`, `concorrencia_envio.sh`: testes no Postgres 17 local e descartável. Nunca apontar para o banco do projeto.
- `navegador/`: aplicativo com respostas simuladas em memória e WhatsApp substituído por registro local; nenhuma mensagem nem escrita real.

## Validação

```text
bash scripts/trava-finalizada/rodar.sh
bash scripts/trava-finalizada/rodar.sh montar
bash scripts/trava-finalizada/concorrencia.sh
bash scripts/trava-finalizada/rodar.sh montar
bash scripts/trava-finalizada/concorrencia_envio.sh
```

O Postgres local precisa estar ligado na conexão de `scripts/etapa-b/env.sh`. Os testes SQL interrompem a execução em erro/falha; os testes de concorrência devem ser lidos para conferir os resultados e o contador de impasses.

Resultados: 89 verificações SQL; 20 primeiros envios simultâneos produziram 1 pedido; 40 corridas envio/finalização sem pedido gravado fora do registro; 30 gravações de preço concorrentes; nenhum impasse; recepção, reabertura, compatibilidade antiga, exclusão da cotação e segunda camada verificadas. Navegador: 17 cenários em 1280 e 411 px, claro e escuro.

Dados reais consultados somente por leitura: total R$ 416.102,59, 48 compras com pedido, ticket R$ 8.668,80, 0 registros de economia. Nenhum registro real foi alterado ou preenchido retroativamente.

Ajuste final (20/12/2026, envio em duas etapas e religação com conferência): 106 verificações SQL; 20 preparações simultâneas do mesmo primeiro envio produziram 1 rascunho; a religação esperou uma alteração em andamento e retirou de vigência a economia afetada, com os cinco disparos ligados e nenhum impasse. Navegador (`navegador/envio.py`): 9 cenários em 411 e 1280 px. A bateria completa anterior (concorrência geral, Histórico, visual) não foi repetida nesta etapa: fica para a validação final antes da publicação.
