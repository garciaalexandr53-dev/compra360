# Compra360 — Etapa 2B pronta para revisão

## Entregue

- Orientação de preço por quilo, litro ou unidade conforme o cadastro; aviso curto adaptado à embalagem real e ajuste opcional por divisão do valor digitado. Máscara e envio preservados.
- Script de aplicação para a consulta pública devolver exclusivamente o último preço positivo do próprio fornecedor, com o mesmo comprador e loja, em cotações finalizadas dos últimos 90 dias, excluindo a atual. Preços históricos permanecem unitários.
- Função de envio candidata com avaliação em lote: regras da Etapa 2A, mediana de 90 dias com no mínimo três fornecedores distintos e nenhuma referência confidencial nas respostas. Alertas derivados de mediana são genéricos, sem percentual, direção ou concorrentes.
- Estrutura de validação sem gravação para a futura Etapa 2C. Sem modal de revisão. Envios antigos continuam gravando os valores digitados; não há correção automática.
- Scripts de aplicação e reversão, código candidato, documentação do contrato e testes direcionados.

## Verificado

- **86 testes direcionados aprovados**, com dados simulados e cliente sem acesso ao banco real.
- **24 verificações SQL aprovadas** em Postgres local descartável: referências históricas, isolamento, confidencialidade, permissões, dados preservados e reversão; reaplicação sem erro.
- Compilação do aplicativo e checagem Deno da função candidata aprovadas. A compilação mantém aviso de tamanho de alguns arquivos, sem impedir sua conclusão.
- Não foi executada a suíte completa, auditoria histórica, teste extensivo de concorrência ou nova validação visual.

## Limitações e ativação pendente

- **Nada foi aplicado no banco real, nenhuma função foi publicada e o aplicativo não foi publicado.** Pedidos, economia congelada e exceção temporária de compatibilidade permanecem intocados.
- A confidencialidade das respostas da consulta pública real só passa a valer após a aplicação autorizada do script. Até lá, a API mantém a definição antiga; a tela nova ignora suas referências confidenciais.
- A função candidata está separada do código ativo para evitar publicação acidental. Ativação do script e publicação da função dependem de autorização própria. Falta de referência não bloqueia o envio; o contrato distingue avaliação indisponível de ausência de alertas.
- Correspondência de histórico conservadora exige mesma embalagem e fator. Mudanças desses dados podem excluir referências válidas; não há conversão ou divisão do preço histórico. Quilo/litro dependem de siglas explícitas no cadastro; agrupamentos sem unidade-base continuam “por unidade”.
- **Reversão:** restaura exatamente a consulta anterior e remove as funções internas, sem alterar registros, mas volta a permitir a exposição anterior das medianas ao link público. Essa consequência está destacada no script.

Aguardando aprovação da Etapa 2B. Nenhuma autorização de ativação, publicação ou início da Etapa 2C é presumida.
