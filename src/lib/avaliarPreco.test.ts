import { describe, it, expect } from "vitest";
import { avaliarPreco } from "./avaliarPreco";

describe("avaliarPreco", () => {
  it("alerta quando divergência é maior que 20% (acima e abaixo)", () => {
    expect(avaliarPreco(20, 10, "global").alerta).toBe(true);
    expect(avaliarPreco(0.93, 93, "global").alerta).toBe(true);
  });

  it("não alerta dentro da tolerância de 20%", () => {
    expect(avaliarPreco(11.5, 10, "comprador")).toEqual({ alerta: false, mensagem: null });
    expect(avaliarPreco(8.5, 10, "comprador")).toEqual({ alerta: false, mensagem: null });
    expect(avaliarPreco(12, 10, "global").alerta).toBe(false);
  });

  it("não revela referências nem distingue a origem para o fornecedor", () => {
    const global = avaliarPreco(20, 10, "global");
    const comprador = avaliarPreco(20, 10, "comprador");
    expect(global.mensagem).toBe("Valor fora do padrão — confirme se está correto.");
    expect(comprador.mensagem).toBe(global.mensagem);
    expect(global.mensagem).not.toMatch(/R\$|referência|mercado|fornecedor|anteriores/i);
  });

  it.each([90, 120, 150])("identifica embalagem no limite de 25%%: %s", (digitado) => {
    const resultado = avaliarPreco(digitado, 10, "comprador", 12);
    expect(resultado.tipo).toBe("embalagem");
    expect(resultado.precoAjustado).toBe(digitado / 12);
  });

  it("fora dos 25% não oferece divisão", () => {
    expect(avaliarPreco(150.12, 10, "global", 12).precoAjustado).toBeUndefined();
    expect(avaliarPreco(89.88, 10, "global", 12).precoAjustado).toBeUndefined();
  });

  it("não divide referência histórica nem preço já unitário", () => {
    expect(avaliarPreco(10, 10, "comprador", 12)).toEqual({ alerta: false, mensagem: null });
    expect(avaliarPreco(120, 10, "comprador", 12).precoAjustado).toBe(10);
  });

  it.each([1, 0, -12, NaN, Infinity])("não oferece ajuste com fator inválido ou unitário %s", (fator) => {
    expect(avaliarPreco(120, 10, "global", fator).precoAjustado).toBeUndefined();
  });

  it.each([100, 1000, 1, 0.1])("identifica erro decimal de 10/100 vezes em %s", (digitado) => {
    const resultado = avaliarPreco(digitado, 10, "global", 1);
    expect(resultado.tipo).toBe("decimal");
    expect(resultado.precoAjustado).toBeUndefined();
  });

  it("prioriza embalagem real com fator 10", () => {
    expect(avaliarPreco(100, 10, "global", 10).tipo).toBe("embalagem");
  });

  it("mantém alerta genérico acima de 20% e não inventa referência", () => {
    expect(avaliarPreco(12.01, 10, "global", 12)).toEqual({ alerta: true, mensagem: "Valor fora do padrão — confirme se está correto." });
    expect(avaliarPreco(120, null, null, 12)).toEqual({ alerta: false, mensagem: null });
    expect(avaliarPreco(0.1, null, null, 12).tipo).toBeUndefined();
  });

  it("preserva os limites da faixa de salvaguarda", () => {
    expect(avaliarPreco(1, null, null).alerta).toBe(false);
    expect(avaliarPreco(999, null, null).alerta).toBe(false);
    expect(avaliarPreco(0.99, null, null).alerta).toBe(true);
    expect(avaliarPreco(999.01, null, null).alerta).toBe(true);
  });

  it("sem referência cai na faixa fixa", () => {
    expect(avaliarPreco(0.3, null, null)).toEqual({
      alerta: true,
      mensagem: "Valor incomum — confirme se está correto",
    });
    expect(avaliarPreco(1500, null, null).alerta).toBe(true);
    expect(avaliarPreco(46.45, null, null)).toEqual({ alerta: false, mensagem: null });
  });

  it("ignora preços vazios ou zero", () => {
    expect(avaliarPreco(0, 10, "global").alerta).toBe(false);
    expect(avaliarPreco(NaN, null, null).alerta).toBe(false);
  });
});
