# Mensagens de WhatsApp mais profissionais e compactas

## Resultado
- Padronizar o pedido pronto com cabeçalho comercial curto, cada item em duas linhas, total e condição de pagamento no fechamento.
- Incluir o pedido de confirmação de recebimento e previsão de entrega.
- Atualizar o link da cotação para uma mensagem curta, com loja, link, prazo e orientação de envio.
- Manter embalagem, fator, quantidades, preços, totais, número do pedido e indicação de pedido atualizado.

## Implementação
- Criar um único formatador de pedido e usá-lo em Análise, Pedidos Prontos e Pedidos, eliminando as três montagens duplicadas.
- Atualizar `buildCotacaoMensagem` para o novo texto, inclusive nos lembretes.
- Adicionar testes de valores, embalagens, campos opcionais, confirmação de entrega e mensagens de cotação.
- Verificar os envios pela tela sem abrir conversas reais no WhatsApp e checar o build.
