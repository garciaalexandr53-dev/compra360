import { describe, it, expect, beforeEach } from "vitest";
import { carregarFila, salvarFila, filaConcluida, faltamReceberLink, statusNaFila } from "./filaEnvio";

beforeEach(() => localStorage.clear());

describe("fila de envio do link da cotação", () => {
  it("o que foi enviado em uma cotação não marca fornecedores de outra", () => {
    salvarFila("cotacao-cianorte", { marco: "sent", martins: "sent", zappa: "sent" });
    expect(carregarFila("cotacao-sao-tome")).toEqual({});
    expect(statusNaFila(carregarFila("cotacao-sao-tome"), "martins")).toBe("pending");
  });

  it("a fila sobrevive a sair da tela e voltar", () => {
    salvarFila("c1", { adega: "sent", marco: "sent" });
    expect(carregarFila("c1")).toEqual({ adega: "sent", marco: "sent" });
  });

  it("memória antiga compartilhada entre cotações é ignorada", () => {
    localStorage.setItem("send-queue-state", JSON.stringify({ martins: "sent" }));
    expect(carregarFila("c1")).toEqual({});
  });

  it("envio só é concluído quando todos foram enviados ou pulados", () => {
    const ids = ["adega", "marco", "martins"];
    expect(filaConcluida(ids, { adega: "sent", marco: "sent" })).toBe(false);
    expect(filaConcluida(ids, {})).toBe(false);
    expect(filaConcluida(ids, { adega: "sent", marco: "sent", martins: "skipped" })).toBe(true);
    expect(filaConcluida([], {})).toBe(false);
  });

  it("aponta quem ficou sem receber o link quando o envio parou no meio", () => {
    const ids = ["adega", "marco", "martins", "zappa"];
    expect(faltamReceberLink(ids, { adega: "sent", marco: "sent" })).toEqual(["martins", "zappa"]);
  });

  it("quem já respondeu não aparece como sem link", () => {
    const ids = ["adega", "marco", "martins"];
    expect(faltamReceberLink(ids, { adega: "sent" }, new Set(["marco"]))).toEqual(["martins"]);
  });

  it("sem registro de envio neste aparelho não acusa pendência", () => {
    expect(faltamReceberLink(["adega", "marco"], {})).toEqual([]);
  });

  it("fornecedor pulado não é cobrado como pendente", () => {
    expect(faltamReceberLink(["adega", "marco"], { adega: "sent", marco: "skipped" })).toEqual([]);
  });
});
