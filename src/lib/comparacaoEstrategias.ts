import type { Scenario } from "./scenarios";

/** Comparativo de apresentação; não interfere na seleção ou otimização. */
export function compararEstrategia(atual: Scenario, base: Scenario) {
  const composicao = (scenario: Scenario) => {
    const itens = new Map<string, number>();
    for (const fornecedor of scenario.fornecedores) {
      for (const item of fornecedor.items) {
        const chave = JSON.stringify([item.cpId, item.embalagem, item.fator]);
        itens.set(chave, (itens.get(chave) ?? 0) + item.quantidade);
      }
    }
    return itens;
  };
  const a = composicao(atual);
  const b = composicao(base);
  const equivalente = atual.semPreco === base.semPreco && a.size === b.size &&
    [...a].every(([chave, quantidade]) => b.has(chave) && Math.abs(quantidade - b.get(chave)!) < 0.000001);
  return {
    equivalente,
    diferenca: equivalente ? (Math.round(atual.totalGeral * 100) - Math.round(base.totalGeral * 100)) / 100 : null,
  };
}