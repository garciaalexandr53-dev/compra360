import { describe, expect, it } from "vitest";
import { calcularEconomiaVsMedia, mediasPorProduto } from "./economiaVsMedia";
import type { Scenario, ScenarioItem } from "./scenarios";

const item = (cpId: string, quantidade: number, fator: number, preco: number, fornecedorId = "A"): ScenarioItem =>
  ({ produto: cpId, embalagem: "CX", quantidade, fator, preco, total: preco * quantidade * fator, cpId, fornecedorId });

const cenario = (items: ScenarioItem[]): Scenario => ({
  id: "teste", nome: "Teste", descricao: "", icon: "", diffVsBaseline: 0, semPreco: 0,
  totalGeral: items.reduce((s, i) => s + i.total, 0), numFornecedores: 1,
  fornecedores: [{ fornecedorId: "A", fornecedorNome: "A", items, total: 0, minimoOk: true, pedidoMinimo: 0 }],
});

const precos = [
  { cotacao_produto_id: "arroz", preco: 5 },
  { cotacao_produto_id: "arroz", preco: 7 },
  { cotacao_produto_id: "arroz", preco: null },
  { cotacao_produto_id: "arroz", preco: 0 },
  { cotacao_produto_id: "sal", preco: 3 },
  { cotacao_produto_id: "sal", preco: 5 },
];

describe("economia vs. média por estratégia", () => {
  it("usa a média simples dos preços válidos, ignorando vazios e zerados", () => {
    const medias = mediasPorProduto(precos);
    expect(medias.get("arroz")).toBe(6);
    expect(medias.get("sal")).toBe(4);
  });

  it("aplica a média à quantidade e ao fator de embalagem do cenário", () => {
    // 2 cx c/12 a R$ 5 = 120; média R$ 6 × 24 un = 144
    const r = calcularEconomiaVsMedia(cenario([item("arroz", 2, 12, 5)]), mediasPorProduto(precos));
    expect(r.custoMedio).toBe(144);
    expect(r.economia).toBe(24);
    expect(r.acimaDaMedia).toBe(false);
  });

  it("recalcula a base quando a quantidade do cenário é ajustada, em vez de usar a original", () => {
    const medias = mediasPorProduto(precos);
    const original = calcularEconomiaVsMedia(cenario([item("arroz", 2, 12, 5)]), medias);
    const ajustado = calcularEconomiaVsMedia(cenario([item("arroz", 5, 12, 5)]), medias);
    // 5 cx: compra 300, média 360. Com a base antiga (144) daria -156 e seria mascarado como zero.
    expect(ajustado.custoMedio).toBe(360);
    expect(ajustado.economia).toBe(60);
    expect(ajustado.economia).toBeGreaterThan(original.economia);
  });

  it("não mascara resultado negativo: sinaliza compra acima da média", () => {
    const r = calcularEconomiaVsMedia(cenario([item("arroz", 1, 1, 7), item("sal", 2, 1, 5)]), mediasPorProduto(precos));
    expect(r.economia).toBe(-3);
    expect(r.acimaDaMedia).toBe(true);
  });

  it("deixa fora da conta e sinaliza o item sem preço médio válido, sem inventar valor", () => {
    const r = calcularEconomiaVsMedia(cenario([item("arroz", 1, 1, 5), item("feijao", 3, 1, 8)]), mediasPorProduto(precos));
    expect(r.itensSemMedia).toBe(1);
    expect(r.custoMedio).toBe(6);
    expect(r.totalComparado).toBe(5);
    expect(r.economia).toBe(1);
  });
});
