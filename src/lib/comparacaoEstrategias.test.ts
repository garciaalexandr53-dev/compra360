import { describe, expect, it } from "vitest";
import { compararEstrategia, textoComparacaoEstrategia } from "./comparacaoEstrategias";
import type { Scenario } from "./scenarios";

const scenario = (total: number, cpId = "arroz", quantidade = 2, fator = 12, embalagem = "CX"): Scenario => ({
  id: "teste", nome: "Teste", descricao: "", icon: "", totalGeral: total, diffVsBaseline: 0,
  semPreco: 0, numFornecedores: 1,
  fornecedores: [{ fornecedorId: "A", fornecedorNome: "A", total, minimoOk: true, pedidoMinimo: 0,
    items: [{ cpId, produto: "Arroz", quantidade, fator, embalagem, fornecedorId: "A", preco: total / (quantidade * fator), total }] }],
});

describe("comparação visual das estratégias", () => {
  it("contextualiza o custo adicional e a redução real de fornecedores", () => {
    const atual = { ...scenario(3985), id: "consolidado", numFornecedores: 7 };
    const base = { ...scenario(3961.6), numFornecedores: 10 };
    expect(textoComparacaoEstrategia(atual, base)).toBe("Apenas R$\u00a023,40 a mais para comprar de 3 fornecedores a menos");
  });
  it("mostra mesmo custo e fornecedor no singular quando aplicável", () => {
    const atual = { ...scenario(100), id: "consolidado", numFornecedores: 1 };
    expect(textoComparacaoEstrategia(atual, { ...scenario(100), numFornecedores: 2 })).toBe("Mesmo custo para comprar de 1 fornecedor a menos");
  });
  it("não promete redução de fornecedores quando não há redução", () => {
    expect(textoComparacaoEstrategia({ ...scenario(120), id: "consolidado" }, scenario(100))).toBe("+ R$\u00a020,00 vs. menor custo · mesmas quantidades");
  });
  it("não contextualiza custo e redução com quantidades diferentes", () => {
    const atual = { ...scenario(120, "arroz", 3), id: "consolidado" };
    expect(textoComparacaoEstrategia(atual, { ...scenario(100), numFornecedores: 3 })).toBe("Composição diferente do menor custo: produtos, quantidades ou embalagens distintos.");
  });
  it("mostra diferença financeira quando as quantidades e produtos são equivalentes", () => {
    expect(compararEstrategia(scenario(120.1), scenario(100))).toEqual({ equivalente: true, diferenca: 20.1 });
  });
  it("identifica o menor custo sem diferença", () => {
    expect(compararEstrategia(scenario(100), scenario(100)).diferenca).toBe(0);
  });
  it("não compara financeiramente quantidades diferentes", () => {
    expect(compararEstrategia(scenario(120, "arroz", 3), scenario(100))).toEqual({ equivalente: false, diferenca: null });
  });
  it("não confunde produtos diferentes com a mesma quantidade total", () => {
    expect(compararEstrategia(scenario(120, "feijao"), scenario(100)).equivalente).toBe(false);
  });
  it("sinaliza fator ou embalagem diferentes", () => {
    expect(compararEstrategia(scenario(120, "arroz", 2, 24), scenario(100)).equivalente).toBe(false);
    expect(compararEstrategia(scenario(120, "arroz", 2, 12, "UN"), scenario(100)).equivalente).toBe(false);
  });
  it("a troca de fornecedor não muda a composição da compra", () => {
    const atual = scenario(120);
    atual.fornecedores[0].fornecedorId = "B";
    atual.fornecedores[0].items[0].fornecedorId = "B";
    expect(compararEstrategia(atual, scenario(100)).equivalente).toBe(true);
  });
  it("não compara compras com cobertura diferente de itens sem preço", () => {
    const atual = scenario(120);
    atual.semPreco = 1;
    expect(compararEstrategia(atual, scenario(100)).equivalente).toBe(false);
  });
});