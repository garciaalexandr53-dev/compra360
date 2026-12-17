import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { buildExportFromPedidos } from "./cotacaoPdfById";
describe("PDF do fechamento enviado", () => {
  it("mantém fornecedor, caixas, fator, preço, subtotal e total do snapshot", () => {
    const result = buildExportFromPedidos([{ status: "enviado", fornecedores: { nome: "Atacado escolhido" }, total: 180,
      itens: [{ produto: "Arroz", embalagem: "CX", fator: 12, quantidade: 3, preco: 5, total: 180 }] },
      { status: "rascunho", fornecedores: { nome: "Não escolhido" }, total: 120, itens: [] }]);
    expect(result.rows).toEqual([{ nome: "Arroz", embalagem: "CX", fator: 12, qtd: 3, fornecedor: "Atacado escolhido", precoUnit: 5, total: 180, allPrecos: [] }]);
    expect(result.pedidos).toHaveLength(1);
    expect(result.total).toBe(180);
  });
  it("preserva totais em centavos e pedidos confirmados/recebidos", () => {
    const result = buildExportFromPedidos(["enviado", "confirmado", "recebido"].map((status, i) => ({ status, fornecedores: [{ nome: `F${i}` }], total: [1237.08, 828.72, 624.12][i], itens: [{ produto: "Produto", embalagem: "UN", quantidade: 1, fator: 1, preco: [1237.08, 828.72, 624.12][i], total: [1237.08, 828.72, 624.12][i] }] })));
    expect(result.total).toBeCloseTo(2689.92, 2);
    expect(result.pedidos).toHaveLength(3);
  });
  it("não inventa pedidos antigos sem snapshot", () => {
    expect(() => buildExportFromPedidos([{ status: "enviado", total: 100, itens: null }])).toThrow("sem itens gravados");
    expect(() => buildExportFromPedidos([{ status: "rascunho" }])).toThrow("Não há pedidos enviados");
  });
});
