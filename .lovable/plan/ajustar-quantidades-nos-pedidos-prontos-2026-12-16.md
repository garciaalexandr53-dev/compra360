# Ajustar quantidades nos Pedidos Prontos

## Objetivo
Permitir aumentar ou diminuir a quantidade diretamente em **Ver pedidos prontos**, depois de escolher a forma de compra, mantendo a embalagem fixa e sem desfazer a estratégia ou os remanejamentos.

## 1. Quantidade e embalagem claras
- Adicionar botões **− / +** ao lado da quantidade de cada produto, adequados ao toque no celular.
- Cada toque altera uma embalagem da compra: por exemplo, de **2 caixas** para **3 caixas**, nunca de caixa para unidade.
- Mostrar a embalagem abaixo do produto, como **CX c/12 un**, e a quantidade equivalente: **2 cx · 24 un**. Para unidade, mostrar **2 un**.
- Manter embalagem, fator de conversão e preço unitário sem edição nesta tela. Quando o fator não estiver informado, não inventar a quantidade de unidades por caixa.
- Preservar quantidades fracionadas existentes; o controle não deve arredondá-las silenciosamente nem permitir valores negativos.

## 2. Recalcular a compra imediatamente
- Atualizar subtotal do produto, total do fornecedor, total geral e diferença para o pedido mínimo a cada alteração.
- Se o aumento atingir o mínimo, retirar o aviso; se a redução deixar o fornecedor abaixo, mostrar o valor que falta.
- O ajuste manual não terá o teto de 30% do Ajuste Inteligente: o comprador escolhe a quantidade final.
- Manter os fornecedores escolhidos pela estratégia, sem redistribuir outros produtos automaticamente ao mudar uma quantidade.

## 3. Ao retirar a última embalagem de um item
Antes de zerar, abrir uma confirmação com:
- **Passar para outro fornecedor**, quando houver outro preço válido entre os fornecedores que já têm pedido neste fechamento. Mostrar destino, preço e diferença de custo antes de confirmar, aproveitando a regra do remanejamento existente.
- **Excluir da compra desta cotação**, com confirmação. O item não irá nos pedidos finais; seu cadastro e os preços recebidos serão preservados.
- **Cancelar**, mantendo a quantidade anterior.

O remanejamento transfere a quantidade que o item tinha antes de tentar zerar, não um item com quantidade zero. Se não houver alternativa, oferecer apenas excluir ou cancelar. Se o fornecedor ficar sem itens, ele sai dos Pedidos Prontos e da fila de envio; seu rascunho deixa de representar um pedido a enviar.

## 4. Preservar os ajustes e o pedido enviado
- Guardar os ajustes separados por cotação e recuperar a estratégia escolhida ao sair e voltar, sem misturar lojas ou cotações.
- Oferecer **Desfazer** para restaurar a quantidade ou a retirada de um item e recalcular os totais.
- Usar a mesma lista final na tela, no envio individual, na fila de pedidos e na ficha de conferência.
- Bloquear edição e retirada de itens de pedidos já enviados, confirmados ou recebidos nesta etapa. No remanejamento de um item, utilizar apenas destinos ainda não enviados.
- Preservar os registros de pedidos enviados: a conferência deve continuar correspondendo ao que o fornecedor recebeu.
- A persistência dos ajustes será neste aparelho/navegador, como o remanejamento atual; sincronização entre aparelhos fica fora desta entrega.

## Detalhes técnicos
- A seção solicitada está em `AnalisePage.tsx`; integrar ali os controles e o diálogo de retirada, sem ampliar a mudança para outras telas de pedidos.
- Identificar itens por `cpId`, não pelo nome ou posição na lista, inclusive no caminho de pedidos sem cenário selecionado.
- Criar funções testáveis para aplicar quantidades e exclusões depois dos remanejamentos, recalculando `quantidade × fator × preço` e os mínimos.
- Persistir a escolha de estratégia e os ajustes com escopo por cotação; manter composição consistente entre cenário ativo, oportunidades, pedidos e desfazer.
- Reutilizar a gravação existente de `pedidos.itens` no envio como fotografia da compra final. Sincronizar os rascunhos afetados, tratando erros antes de indicar sucesso.
- Não alterar tabelas, regras de acesso, preços recebidos nem embalagem da cotação.

## Validação
- Testar aumento/redução, caixas e unidades, quantidades fracionadas, mínimo atingido e perdido, cancelamento ao zerar, remanejamento com quantidade preservada, exclusão, último item do fornecedor, desfazer e isolamento entre cotações.
- Testar que a estratégia e os remanejamentos continuam valendo após ajustes e ao retornar à tela, e que pedidos enviados não são modificados.
- Conferir que tela, mensagem de WhatsApp e fotografia do pedido usam as mesmas quantidades e totais.
- Verificar o fluxo com uma conta de teste no celular e no computador, sem enviar mensagens reais a fornecedores ou modificar a cotação do Alexandre.
- Executar os testes e verificar os sinais de compilação antes da entrega; não publicar automaticamente.