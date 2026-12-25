# Cotação Inteligente — Etapa 2B

Preparação para revisão. **Nada é aplicado automaticamente.** Não aplicar estes scripts ao Lovable Cloud nem publicar a função ou o aplicativo sem autorização própria.

## O que está pronto

- Orientação por quilo (`KG`/`KGS`/`QUILO`), litro (`L`/`LT`/`LITRO`) ou unidade, conforme a embalagem cadastrada. Não deduz peso/volume do nome de um produto vendido em unidade (por exemplo, “Arroz 5 kg” vendido em `UN` continua por unidade).
- Aviso contextual: “Você informou o preço da caixa? Confira o valor unitário.” A embalagem real determina caixa/fardo/pacote/display/dúzia; sigla desconhecida usa “embalagem”. Ajuste continua opcional, exclusivamente valor digitado ÷ fator atual. Não há correção automática.
- `migracao.sql`: mantém a assinatura e as oito colunas de `get_supplier_cotacao_produtos`; somente `preco_referencia`/`referencia_fonte` mudam de conteúdo. Retorna **último preço positivo do próprio fornecedor** na mesma loja e com o mesmo comprador, em cotações finalizadas nos últimos 90 dias, excluindo a atual. Fonte `proprio` ou `null`. Nenhuma mediana/identificação de concorrentes nessa resposta.
- `_ci_preco_proprio` e `_ci_referencias`: uso exclusivo da função no servidor (`service_role`); execução recusada para `anon` e `authenticated`, `search_path` vazio. Nenhuma leitura pública por ID de fornecedor. `_ci_referencias` recebe o fornecedor identificado pelo token, e só aceita itens de cotações vinculadas a ele.
- Avaliação no servidor preserva as regras da Etapa 2A: embalagem com tolerância de 25%; decimal 10/100 vezes para cima/baixo; divergência genérica de 20%; salvaguarda 1–999 quando não há referência; zero (Sem itens) não gera alerta. Preços históricos já são unitários, nunca divididos pelo fator.
- Mediana histórica de 90 dias com três fornecedores distintos reaproveitada: catálogo mestre = mediana global; sem catálogo = mesmo comprador/nome normalizado, conforme a regra existente. Não se altera essa metodologia nesta etapa. Histórico próprio e mediana são avaliados, mas alerta que depende **somente** da mediana é sempre genérico, sem ajuste sugerido e sem revelar percentual/direção/valor/concorrente.
- `funcao/submit-precos/`: versão candidata **fora da pasta de publicação**, com entrada Deno, validação Zod, CORS oficial do SDK, avaliação em lote e cliente de teste injetável. A função atual em `supabase/functions/submit-precos` permanece intacta para evitar ativação acidental. Com autorização posterior, copiar a pasta candidata para o destino, incluindo `deno.json`, e publicar pela ferramenta de funções.
- Consulta de referências ocorre só no envio/validação em lote; nunca por digitação. Leituras paginadas com ordem estável e contagem exata para não perder itens quando a API limita a resposta.
- Proteções existentes preservadas: identificação pelo token, vínculo fornecedor/cotação, status ativa, prazo, upsert original dos valores digitados, retorno C360F e registro do skip apenas após envio positivo bem-sucedido. Nenhuma alteração em pedidos/economia/exceção temporária.

## Contrato preparado para a Etapa 2C (sem modal)

Envio legado, sem campo `modo`, ou `modo: "enviar"`: valida o token, prazo e vínculos, avalia, grava os preços digitados e devolve os mesmos `success`/`count`, com campos adicionais ignorados por versões anteriores:

```json
{
  "success": true,
  "count": 2,
  "versao": 1,
  "avaliacao_disponivel": true,
  "alertas": [
    { "cotacao_produto_id": "UUID do item enviado", "tipo": "conferir", "ajuste_disponivel": false }
  ]
}
```

`modo: "validar"`: prepara a revisão futura. Mesmas verificações e formato, acrescentando `validado: true`, **sem gravar preços e sem registrar skip**. A validação não reserva/bloqueia a cotação; o envio posterior verifica novamente token/prazo/status e a proteção C360F continua sendo definitiva. Nenhum aparelho chama esse modo nesta etapa.

Tipos: `embalagem`/`decimal` somente quando o histórico é do próprio fornecedor; `conferir` para divergência genérica ou referência confidencial. A resposta contém apenas os itens a conferir (não lista de preços/referências). O ajuste específico se calcula no aparelho pelo preço que ele mesmo digitou e fator atual, nunca por referência. Nenhum campo de percentual ou direção de divergência.

Referências indisponíveis (inclusive SQL ainda não aplicado): **envio não bloqueado**, sem alertas e `avaliacao_disponivel: false`. Isso não significa preço validado; na revisão futura deve ser tratado como avaliação indisponível. Não registrar referência/token/IP/navegador em logs. Erros externos só devolvem mensagens seguras, sem conteúdo da consulta confidencial.

## Aplicação e reversão para revisão

1. Com autorização futura, aplicar `migracao.sql` pela ferramenta de migração, em transação única. Não cria tabela/coluna/índice nem altera registros; substitui a consulta pública e cria duas funções internas.
2. Publicar a versão candidata de `submit-precos` separadamente, somente quando autorizado. Manter o aplicativo existente: envio legado continua gravando e ignora os campos novos.
3. Publicar o aplicativo apenas com aprovação específica. Até a integração 2C, não há revisão antes do envio nem interrupção pelos alertas.
4. `reversao.sql` restaura a definição pública anterior lida em 23/12/2026 e remove as duas funções internas, sem tocar em registros. **A reversão devolve a exposição anterior da mediana ao link público**; não usar como pausa da confidencialidade sem compreender essa consequência. A função candidata, se já publicada, continua enviando sem alertas quando as referências desaparecem. Reaplicação testada.

## Limitações / decisões conservadoras

- **Não ativo em produção:** a consulta pública real ainda devolve suas referências antigas até aplicação autorizada. Ocultar na tela não remove valores da resposta da API. A versão candidata e os scripts não garantem confidencialidade no ambiente atual enquanto não ativados.
- O aplicativo da Etapa 2B usa somente fonte `proprio` para avaliação local em qualquer ambiente; ignora fontes legadas `global`/`comprador`. Até a ativação do SQL, permanecem as salvaguardas sem referência e o envio habitual.
- Correspondência histórica conservadora: catálogo mestre quando existe; caso contrário mesmo ID do produto; nome normalizado somente na ausência dos IDs dos dois produtos. Mesma embalagem normalizada e mesmo fator são exigidos para evitar comparação de unidades incompatíveis. Troca de embalagem/fator pode deixar um histórico unitário válido sem referência nesta preparação; não se presume equivalência nem se converte preço histórico.
- Não há campo separado de unidade-base na projeção atual. Orientação de quilo/litro usa siglas explícitas cadastradas; embalagem de agrupamento `CX`/`FD` sem unidade-base continua “por unidade”. Não é criada coluna nem inferida unidade por nome.
- A metodologia da mediana (global por catálogo / comprador por nome) é a existente e pode abranger outras lojas; só o servidor a recebe. O histórico **próprio exposto** é estritamente do mesmo comprador/loja.
- Se as referências falham, o contrato informa avaliação indisponível, não uma aprovação dos preços.
- Nenhum dado retroativo é criado; nenhum envio ocorre automaticamente; nenhuma auditoria histórica/concorrência extensa/suíte completa ou validação visual anterior foi repetida.

## Validação direcionada (dados simulados)

- `rodar.sh`: cria e encerra seu próprio Postgres 17, com socket exclusivo em `/tmp/ci2b-pg.*/socket`, sem rede, porta `55432`, banco descartável `etapab`. Reaproveita a estrutura de `scripts/etapa-b/base.sql`, adiciona a base mínima desta etapa e aplica/testa/reverte/reaplica **somente no banco local**. Nunca aponta para o Lovable Cloud.
- Testes SQL: escopo de loja/comprador, token/vínculo inválidos, cotações não finalizadas/atual, 90 dias, preço positivo, unidade/fator, fallback por nome sem IDs, confidencialidade da projeção pública, bloqueio das duas funções internas, mediana com 3 fornecedores, preservação dos dados, reversão e reaplicação.
- Testes Vitest direcionados: `avaliacaoLote.test.ts`, `unidadeComercial.test.ts`, `avaliarPreco.test.ts`, `FornecedorCotacaoPage.experiencia.test.tsx`. Cliente simulado, nenhuma chamada ao banco real. Paridade com a regra local, alertas genéricos, nenhuma correção automática, validação sem gravação, envio legado/zero, prazo/token/loja/C360F, truncamento/paginação e entradas inválidas.
- Compilação do aplicativo e checagem Deno da função candidata, sem publicação.

Resultados: **86 testes direcionados**, **24 verificações SQL**, reaplicação, compilação do aplicativo e checagem Deno aprovados. Consulte `RELATORIO.md` para o resumo.
