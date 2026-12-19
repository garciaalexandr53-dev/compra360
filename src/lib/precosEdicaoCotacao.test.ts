import { describe, it, expect } from "vitest";
import { preservarPrecosEditados } from "./precosEdicaoCotacao";

describe("preços compartilhados durante edição da cotação", () => {
  it("preserva preço não salvo ao atualizar quantidade ou embalagem", () => {
    expect(preservarPrecosEditados({ p: { f: "8,50" } }, { p: { f: "10,00" } }, { p: { f: "10,00" } })).toEqual({ p: { f: "8,50" } });
  });
  it("mantém preços alterados após salvar quantidade e alternar antes do salvamento geral", () => {
    const seed = { p: { f: "10,00", outro: "11,00" } };
    const edits = { p: { f: "8,50", outro: "9,90" } };
    const afterQuantity = preservarPrecosEditados(edits, seed, seed);
    const afterViewSwitch = preservarPrecosEditados(afterQuantity, seed, seed);
    expect(afterViewSwitch).toEqual(edits);
    const saved = preservarPrecosEditados(afterViewSwitch, seed, edits);
    expect(saved).toEqual(edits);
    expect(preservarPrecosEditados(saved, edits, edits)).toEqual(edits);
  });
  it("atualiza células não editadas com o novo preço recebido", () => {
    expect(preservarPrecosEditados({ p: { f: "10,00" } }, { p: { f: "10,00" } }, { p: { f: "11,00" } })).toEqual({ p: { f: "11,00" } });
  });
  it("preserva limpeza de preço e incorpora novos fornecedores sem ressuscitar removidos", () => {
    expect(preservarPrecosEditados({ p: { f: "", removido: "12,00" } }, { p: { f: "10,00" } }, { p: { f: "10,00", novo: "5,00" } })).toEqual({ p: { f: "", novo: "5,00" } });
  });
});
