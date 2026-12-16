import { beforeEach, describe, expect, it } from "vitest";
import { aplicarAjustesPedidos, comporFechamento, alterarAjuste, proximaQuantidade, sugerirDestinoItem, carregarFechamento, salvarFechamento, quantidadePedido, embalagemPedido } from "./ajustesPedidos";
import { snapshotItens } from "./pedidoItens";
import type { Scenario, ScenarioItem } from "./scenarios";

const caixa: ScenarioItem = { cpId: "arroz", fornecedorId: "A", produto: "Arroz", embalagem: "cx", fator: 12, quantidade: 2, preco: 5, total: 120 };
const unidade: ScenarioItem = { cpId: "sal", fornecedorId: "B", produto: "Sal", embalagem: "un", fator: 1, quantidade: 2, preco: 3, total: 6 };
const base = (): Scenario => ({ id: "consolidado", nome: "Menos fornecedores", descricao: "", icon: "", totalGeral: 126, diffVsBaseline: 0, semPreco: 0, numFornecedores: 2, fornecedores: [
  { fornecedorId: "A", fornecedorNome: "A", items: [caixa], total: 120, minimoOk: false, pedidoMinimo: 150 },
  { fornecedorId: "B", fornecedorNome: "B", items: [unidade], total: 6, minimoOk: true, pedidoMinimo: 0 },
] });
const precos = [{ cotacao_produto_id: "arroz", fornecedor_id: "A", preco: 5 }, { cotacao_produto_id: "arroz", fornecedor_id: "B", preco: 6 }, { cotacao_produto_id: "arroz", fornecedor_id: "FORA", preco: 5.5 }];

describe("quantidades finais na embalagem fixa", () => {
  it("cada toque muda uma embalagem e mantém valores fracionados", () => {
    expect(proximaQuantidade(2, 1)).toBe(3);
    expect(proximaQuantidade(2, -1)).toBe(1);
    expect(proximaQuantidade(1.5, -1)).toBe(0.5);
    expect(proximaQuantidade(0.5, -1)).toBe(0);
  });
  it("aumenta caixas, recalcula o mínimo e não altera a embalagem ou o preço", () => {
    const novo = aplicarAjustesPedidos(base(), { arroz: { quantidade: 3 } });
    expect(novo.fornecedores[0].items[0]).toMatchObject({ quantidade: 3, fator: 12, embalagem: "cx", preco: 5, total: 180 });
    expect(novo.fornecedores[0].minimoOk).toBe(true);
    expect(novo.totalGeral).toBe(186);
    expect(base().fornecedores[0].items[0].quantidade).toBe(2);
  });
  it("reduzir caixas volta a deixar o fornecedor abaixo do mínimo", () => {
    const novo = aplicarAjustesPedidos(base(), { arroz: { quantidade: 1 } });
    expect(novo.fornecedores[0].total).toBe(60);
    expect(novo.fornecedores[0].minimoOk).toBe(false);
    expect(novo.totalGeral).toBe(66);
  });
  it("não impõe o limite de 30% ao ajuste manual", () => {
    expect(aplicarAjustesPedidos(base(), { arroz: { quantidade: 10 } }).fornecedores[0].total).toBe(600);
  });
  it("unidades permanecem unidades e respeitam a quantidade final", () => {
    const novo = aplicarAjustesPedidos(base(), { sal: { quantidade: 3 } });
    expect(novo.fornecedores[1].items[0]).toMatchObject({ quantidade: 3, fator: 1, embalagem: "un", total: 9 });
  });
  it("impede valores inválidos e edição de pedido enviado", () => {
    expect(() => alterarAjuste({}, caixa, { quantidade: -1 }, new Set())).toThrow();
    expect(() => alterarAjuste({}, caixa, { quantidade: 0 }, new Set())).toThrow();
    expect(() => alterarAjuste({}, caixa, { quantidade: NaN }, new Set())).toThrow();
    expect(() => alterarAjuste({}, caixa, { quantidade: 3 }, new Set(["A"]))).toThrow();
    expect(() => alterarAjuste({}, caixa, { excluido: true }, new Set(["A"]))).toThrow();
  });
  it("não redistribui produtos ao ajustar quantidades", () => {
    expect(aplicarAjustesPedidos(base(), { arroz: { quantidade: 3 } }).fornecedores.map(f => [f.fornecedorId, f.items.map(i => i.cpId)])).toEqual([["A", ["arroz"]], ["B", ["sal"]]]);
  });
  it("remanejamento preserva a quantidade antes de zerar e usa só destino não enviado com pedido", () => {
    const item = { ...caixa, quantidade: 3, total: 180 };
    expect(sugerirDestinoItem(base(), item, precos, new Set())).toMatchObject({ destinoId: "B", quantidade: 3, custoExtra: 36 });
    expect(sugerirDestinoItem(base(), item, precos, new Set(["B"]))).toBeNull();
    expect(sugerirDestinoItem(base(), item, precos, new Set(["A"]))).toBeNull();
    expect(sugerirDestinoItem(base(), unidade, precos, new Set())).toBeNull();
  });
  it("compõe quantidade e remanejamento sem retornar à distribuição original", () => {
    const novo = comporFechamento(base(), { arroz: "B" }, precos, { arroz: { quantidade: 3 } });
    expect(novo.fornecedores).toHaveLength(1);
    expect(novo.fornecedores[0].items.find(i => i.cpId === "arroz")).toMatchObject({ fornecedorId: "B", quantidade: 3, total: 216 });
    expect(novo.totalGeral).toBe(222);
  });
  it("excluir último item remove o fornecedor e desfazer o restaura", () => {
    const ajustes = alterarAjuste({}, caixa, { excluido: true }, new Set());
    expect(aplicarAjustesPedidos(base(), ajustes).fornecedores.map(f => f.fornecedorId)).toEqual(["B"]);
    expect(aplicarAjustesPedidos(base(), ajustes).totalGeral).toBe(6);
    const desfeito = alterarAjuste(ajustes, caixa, null, new Set());
    expect(aplicarAjustesPedidos(base(), desfeito).totalGeral).toBe(126);
    expect(aplicarAjustesPedidos(base(), desfeito).numFornecedores).toBe(2);
  });
  it("desfazer a quantidade restaura o valor da estratégia sem desfazer o remanejamento", () => {
    const ajustes = alterarAjuste({ arroz: { quantidade: 3 } }, { ...caixa, fornecedorId: "B" }, null, new Set());
    const novo = comporFechamento(base(), { arroz: "B" }, precos, ajustes);
    expect(novo.fornecedores[0].items.find(i => i.cpId === "arroz")).toMatchObject({ fornecedorId: "B", quantidade: 2, total: 144 });
  });
  it("a fotografia enviada contém a mesma quantidade, embalagem e subtotal final", () => {
    const novo = aplicarAjustesPedidos(base(), { arroz: { quantidade: 3 } });
    expect(snapshotItens(novo.fornecedores[0].items)[0]).toEqual({ produto: "Arroz", embalagem: "cx", fator: 12, quantidade: 3, preco: 5, total: 180 });
  });
  it("identifica caixas e equivalência sem inventar fator", () => {
    expect(embalagemPedido(caixa)).toBe("CX c/12 un");
    expect(quantidadePedido(caixa)).toBe("2 cx · 24 un");
    expect(quantidadePedido({ ...caixa, fator: 1 })).toBe("2 cx");
  });
});

describe("persistência da compra final", () => {
  beforeEach(() => localStorage.clear());
  it("recupera a estratégia, quantidades e exclusões só para a mesma cotação", () => {
    const estado = { estrategiaId: "consolidado", aplicada: true, ajustes: { arroz: { quantidade: 3 }, sal: { excluido: true } } };
    salvarFechamento("cotacao-1", estado);
    expect(carregarFechamento("cotacao-1")).toEqual(estado);
    expect(carregarFechamento("cotacao-2")).toEqual({ estrategiaId: null, aplicada: false, ajustes: {} });
  });
  it("desfazer persiste sem afetar ajustes de outro produto", () => {
    const ajustes = alterarAjuste({ arroz: { quantidade: 3 }, sal: { quantidade: 5 } }, caixa, null, new Set());
    salvarFechamento("cotacao-1", { estrategiaId: "consolidado", aplicada: true, ajustes });
    expect(carregarFechamento("cotacao-1").ajustes).toEqual({ sal: { quantidade: 5 } });
  });
});