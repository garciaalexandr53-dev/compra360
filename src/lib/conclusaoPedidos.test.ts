import { describe, expect, it } from "vitest";
import { podeMostrarConclusao, calcularEconomiaEnviada } from "./conclusaoPedidos";
const enviado = { status: "enviado", enviado_at: "2026-12-17T12:00:00Z" };
describe("conclusão do fechamento", () => {
  it("mostra a finalização explícita da Análise mesmo com rascunhos de outras estratégias", () => {
    expect(podeMostrarConclusao({ status: "finalizada" }, [enviado, { status: "rascunho" }])).toBe(true);
  });
  it("mostra o envio completo sem depender da quantidade de fornecedores convidados", () => {
    expect(podeMostrarConclusao({ status: "ativa" }, [enviado])).toBe(true);
  });
  it("não finaliza automaticamente com pedido ainda pendente", () => {
    expect(podeMostrarConclusao({ status: "ativa" }, [enviado, { status: "rascunho" }])).toBe(false);
  });
  it("não comemora cotação sem envio", () => {
    expect(podeMostrarConclusao({ status: "finalizada" }, [{ status: "rascunho" }])).toBe(false);
    expect(podeMostrarConclusao({ status: "ativa" }, [])).toBe(false);
  });
  it("reabertura exige reenvio posterior, mas a finalização explícita permite conclusão", () => {
    const cot = { status: "ativa", reaberta_em: "2026-12-17T13:00:00Z" };
    expect(podeMostrarConclusao(cot, [enviado])).toBe(false);
    expect(podeMostrarConclusao(cot, [{ ...enviado, enviado_at: "2026-12-17T14:00:00Z" }])).toBe(true);
    expect(podeMostrarConclusao({ ...cot, status: "finalizada" }, [enviado])).toBe(true);
  });
});

describe("economia dos pedidos enviados", () => {
  const produtos = [{ id: "arroz", nome: "Arroz" }, { id: "sal", nome: "Sal" }];
  const precos = [
    { cotacao_produto_id: "arroz", fornecedor_id: "A", preco: 5 }, { cotacao_produto_id: "arroz", fornecedor_id: "B", preco: 9 },
    { cotacao_produto_id: "sal", fornecedor_id: "A", preco: 2 }, { cotacao_produto_id: "sal", fornecedor_id: "B", preco: 4 },
  ];
  const arroz3 = { produto: "Arroz", quantidade: 3, fator: 12, preco: 5, total: 180 };

  it("compara a média com o custo enviado nas três caixas ajustadas", () => {
    const r = calcularEconomiaEnviada([{ status: "enviado", itens: [arroz3] }], produtos, precos);
    expect(r).toMatchObject({ custoMedio: 252, totalComparado: 180, economia: 72, percentual: 28.57, situacao: "economia" });
  });

  it("não contabiliza rascunhos nem inventa economia sem comparativo", () => {
    expect(calcularEconomiaEnviada([{ status: "rascunho", itens: [arroz3] }], produtos, precos).situacao).toBe("sem-base");
    const umPreco = calcularEconomiaEnviada([{ status: "enviado", itens: [arroz3] }], produtos, precos.slice(0, 1));
    expect(umPreco).toMatchObject({ situacao: "sem-base", economia: 0, itensSemMedia: 1 });
  });

  it("não esconde compra acima da média", () => {
    const r = calcularEconomiaEnviada([{ status: "enviado", itens: [{ produto: "Arroz", quantidade: 1, fator: 1, total: 9 }] }], produtos, precos);
    expect(r).toMatchObject({ economia: -2, situacao: "acima", acimaDaMedia: true });
  });

  it("versionamento: o reenvio substitui os itens do mesmo pedido e não duplica a economia", () => {
    const v1 = { status: "enviado", versao: 1, itens: [{ produto: "Arroz", quantidade: 2, fator: 12, total: 120 }] };
    const v2 = { ...v1, versao: 2, itens: [arroz3] };
    expect(calcularEconomiaEnviada([v1], produtos, precos).economia).toBe(48);
    expect(calcularEconomiaEnviada([v2], produtos, precos).economia).toBe(72);
  });

  it("troca de estratégia após envio: o pedido antigo que continua enviado segue contado como compra real", () => {
    const antigo = { status: "enviado", fornecedor_id: "B", itens: [{ produto: "Sal", quantidade: 10, fator: 1, total: 40 }] };
    const novo = { status: "enviado", fornecedor_id: "A", itens: [{ produto: "Sal", quantidade: 10, fator: 1, total: 20 }] };
    const r = calcularEconomiaEnviada([antigo, novo], produtos, precos);
    // Os dois pedidos foram enviados: 20 unidades, média 3 → 60, pagos 60. Nada é descartado em silêncio.
    expect(r).toMatchObject({ custoMedio: 60, totalComparado: 60, economia: 0, situacao: "neutro", itensComparados: 2 });
  });

  it("produto renomeado ou excluído após o envio sai dos dois lados e aparece na cobertura", () => {
    const pedido = { status: "enviado", itens: [arroz3, { produto: "Sal Grosso 1kg", quantidade: 10, fator: 1, total: 20 }] };
    const r = calcularEconomiaEnviada([pedido], produtos, precos);
    expect(r).toMatchObject({ economia: 72, totalComparado: 180, itensComparados: 1, itensSemMedia: 1 });
    const excluido = calcularEconomiaEnviada([pedido], produtos.slice(0, 1), precos);
    expect(excluido).toMatchObject({ economia: 72, itensSemMedia: 1 });
  });

  it("reconhece o produto pelo nome gravado na cotação ou pelo nome do cadastro", () => {
    const comCadastro = [{ id: "arroz", nome: "Arroz Tipo 1", produtos: { nome: "Arroz" } }];
    expect(calcularEconomiaEnviada([{ status: "enviado", itens: [arroz3] }], comCadastro, precos).economia).toBe(72);
  });

  it("nome repetido em dois produtos da cotação não é adivinhado: fica fora da conta", () => {
    const duplicados = [{ id: "arroz", nome: "Arroz" }, { id: "sal", nome: "arroz " }];
    const r = calcularEconomiaEnviada([{ status: "enviado", itens: [arroz3] }], duplicados, precos);
    expect(r).toMatchObject({ situacao: "sem-base", itensSemMedia: 1 });
  });

  it("preços reaproveitados em nova cotação são comparados só dentro da cotação que os contém", () => {
    const novaCotacao = [{ id: "arroz-2", nome: "Arroz" }];
    const copiados = precos.filter(p => p.cotacao_produto_id === "arroz").map(p => ({ ...p, cotacao_produto_id: "arroz-2" }));
    const pedido = [{ status: "enviado", itens: [arroz3] }];
    expect(calcularEconomiaEnviada(pedido, novaCotacao, [...precos, ...copiados]).economia).toBe(72);
    // Sem os preços copiados para a nova cotação, os da anterior não servem de base.
    expect(calcularEconomiaEnviada(pedido, novaCotacao, precos).situacao).toBe("sem-base");
  });
});
