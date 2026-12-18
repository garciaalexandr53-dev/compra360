import { describe, it, expect } from "vitest";
import { buildCotacaoMensagem } from "./format";

const futuro = new Date(Date.now() + 3 * 864e5).toISOString();
const SEM_EMOJI = /\p{Extended_Pictographic}/u;

describe("buildCotacaoMensagem", () => {
  it("segue o padrão visual dos pedidos, sem emojis", () => {
    const m = buildCotacaoMensagem({ fornecedorNome: "ATACADAO", lojaNome: "Mercado Moura", link: "https://x/l" });
    expect(m).toBe([
      "*COMPRA360 | SOLICITAÇÃO DE COTAÇÃO*",
      "",
      "Fornecedor: ATACADAO",
      "Cliente: *Mercado Moura*",
      "",
      "────────────────",
      "Informe seus preços pelo link:",
      "https://x/l",
      "",
      "Ao concluir, toque em *Enviar Preços*.",
      "",
      "_Enviado via Compra360_",
    ].join("\n"));
    expect(m).not.toMatch(SEM_EMOJI);
  });
  it("inclui o prazo logo abaixo do cliente quando definido", () => {
    const m = buildCotacaoMensagem({ fornecedorNome: "A", lojaNome: "L", link: "x", prazoIso: futuro });
    expect(m).toMatch(/Cliente: \*L\*\nPrazo de resposta: Dia \(\d{2}\/\d{2}\) até às \d{2}h\d{2}\n\n─/);
  });
  it("não deixa linha vazia sobrando quando não há loja nem prazo", () => {
    const m = buildCotacaoMensagem({ fornecedorNome: "A", link: "x" });
    expect(m).toContain("Fornecedor: A\n\n────────────────");
    expect(m).not.toContain("\n\n\n");
  });
  it("lembrete mantém loja, link e orientação de envio", () => {
    const m = buildCotacaoMensagem({ fornecedorNome: "A", lojaNome: "Mercado Moura", link: "https://x/l", lembrete: true });
    expect(m).toContain("*COMPRA360 | LEMBRETE DE COTAÇÃO*");
    expect(m).toContain("Cliente: *Mercado Moura*");
    expect(m).toContain("Ainda não recebemos seus preços. Acesse pelo link:\nhttps://x/l\n");
    expect(m).toContain("toque em *Enviar Preços*");
    expect(m.endsWith("_Enviado via Compra360_")).toBe(true);
  });
});
