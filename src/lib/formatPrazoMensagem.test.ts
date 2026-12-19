import { describe, it, expect } from "vitest";
import { formatPrazoMensagem } from "./format";

const now = new Date(2026, 8, 25, 10, 0).getTime();
describe("formatPrazoMensagem", () => {
  it("hoje com data completa", () => expect(formatPrazoMensagem(new Date(2026, 8, 25, 18, 0).toISOString(), now)).toBe("Prazo de resposta: 25/09/2026 às 18h00"));
  it("amanhã sem expressão relativa", () => expect(formatPrazoMensagem(new Date(2026, 8, 26, 9, 30).toISOString(), now)).toBe("Prazo de resposta: 26/09/2026 às 09h30"));
  it("outra data", () => expect(formatPrazoMensagem(new Date(2026, 8, 28, 12, 0).toISOString(), now)).toBe("Prazo de resposta: 28/09/2026 às 12h00"));
  it("exemplo aprovado", () => expect(formatPrazoMensagem(new Date(2026, 11, 20, 9, 30).toISOString(), now)).toBe("Prazo de resposta: 20/12/2026 às 09h30"));
  it("virada de ano", () => expect(formatPrazoMensagem(new Date(2027, 0, 1, 0, 5).toISOString(), now)).toBe("Prazo de resposta: 01/01/2027 às 00h05"));
  it("mantém a conversão do fuso para o horário local", () => {
    const iso = "2026-12-20T09:30:00-03:00";
    const d = new Date(iso);
    const data = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
    const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }).replace(":", "h");
    expect(formatPrazoMensagem(iso, now)).toBe(`Prazo de resposta: ${data} às ${hora}`);
  });
  it("nulo", () => expect(formatPrazoMensagem(null, now)).toBe(""));
  it("indefinido", () => expect(formatPrazoMensagem(undefined, now)).toBe(""));
  it("inválido", () => expect(formatPrazoMensagem("inválido", now)).toBe(""));
  it("no instante do vencimento", () => expect(formatPrazoMensagem(new Date(now).toISOString(), now)).toBe(""));
  it("vencido", () => expect(formatPrazoMensagem(new Date(2026, 8, 25, 9, 0).toISOString(), now)).toBe(""));
});
