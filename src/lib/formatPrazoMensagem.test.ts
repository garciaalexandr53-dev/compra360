import { describe, it, expect } from "vitest";
import { formatPrazoMensagem } from "./format";

const now = new Date(2026, 8, 25, 10, 0).getTime();
describe("formatPrazoMensagem", () => {
  it("hoje", () => expect(formatPrazoMensagem(new Date(2026, 8, 25, 18, 0).toISOString(), now)).toBe("⏰ *Prazo de resposta:* Hoje (25/09) até às 18h00"));
  it("amanhã", () => expect(formatPrazoMensagem(new Date(2026, 8, 26, 9, 30).toISOString(), now)).toContain("Amanhã (26/09) até às 09h30"));
  it("outra data", () => expect(formatPrazoMensagem(new Date(2026, 8, 28, 12, 0).toISOString(), now)).toContain("Dia (28/09) até às 12h00"));
  it("nulo", () => expect(formatPrazoMensagem(null, now)).toBe(""));
  it("vencido", () => expect(formatPrazoMensagem(new Date(2026, 8, 25, 9, 0).toISOString(), now)).toBe(""));
});
