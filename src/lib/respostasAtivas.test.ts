import { describe, it, expect } from "vitest";
import { contarRespostasAtivas } from "./respostasAtivas";

describe("contarRespostasAtivas", () => {
  it("não conta a resposta de um fornecedor removido da cotação", () => {
    expect(contarRespostasAtivas(["b", "c"], new Set(["a", "b"]))).toBe(1);
  });
  it("volta a contar a resposta preservada quando o fornecedor é readicionado", () => {
    expect(contarRespostasAtivas(["a", "b", "c"], new Set(["a", "b"]))).toBe(2);
  });
  it("não muda ao remover um fornecedor pendente", () => {
    expect(contarRespostasAtivas(["a", "c"], new Set(["a"]))).toBe(1);
  });
  it("retorna zero sem fornecedores ativos", () => {
    expect(contarRespostasAtivas([], new Set(["a"]))).toBe(0);
  });
});
