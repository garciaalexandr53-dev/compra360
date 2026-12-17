import { describe, it, expect } from "vitest";
import { buildCotacaoMensagem } from "./format";

const futuro = new Date(Date.now() + 3 * 864e5).toISOString();

describe("buildCotacaoMensagem", () => {
  it("identifica a loja e apresenta o link sem rodeios", () => {
    const m = buildCotacaoMensagem({ fornecedorNome: "ATACADAO", lojaNome: "Mercado Moura", link: "https://x/l" });
    expect(m).toContain("Olá, ATACADAO! Tudo bem?");
    expect(m).toContain("Aqui é do setor de compras do *Mercado Moura*.");
    expect(m).toContain("Segue o link da nossa cotação de preços:\n🔗 https://x/l");
    expect(m).toContain("basta clicar em *Enviar Preços*");
  });
  it("inclui o prazo quando definido", () => {
    const m = buildCotacaoMensagem({ fornecedorNome: "A", lojaNome: "L", link: "x", prazoIso: futuro });
    expect(m).toContain("Prazo de resposta");
  });
  it("lembrete também identifica a loja e mantém a orientação de envio", () => {
    const m = buildCotacaoMensagem({ fornecedorNome: "A", lojaNome: "Mercado Moura", link: "x", lembrete: true });
    expect(m).toContain("Mercado Moura");
    expect(m).toContain("ainda não foi preenchida");
    expect(m).toContain("🔗 x");
    expect(m).toContain("Precisa de ajuda? Estou à disposição!");
  });
});
