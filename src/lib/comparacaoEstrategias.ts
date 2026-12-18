import type { Scenario } from "./scenarios";
import { formatBRL } from "./format";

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

/** Texto contextual do card, sem alterar os valores dos cenários. */
export function textoComparacaoEstrategia(atual: Scenario, base: Scenario) {
  const comparacao = compararEstrategia(atual, base);
  if (!comparacao.equivalente) return "Composição diferente do menor custo: produtos, quantidades ou embalagens distintos.";
  const reducao = base.numFornecedores - atual.numFornecedores;
  if (atual.id === "consolidado" && reducao > 0) {
    const fornecedores = `${reducao} ${reducao === 1 ? "fornecedor a menos" : "fornecedores a menos"}`;
    return comparacao.diferenca === 0
      ? `Mesmo custo para comprar de ${fornecedores}`
      : `Apenas ${formatBRL(comparacao.diferenca!)} a mais para comprar de ${fornecedores}`;
  }
  return comparacao.diferenca === 0
    ? "Menor custo · mesma composição da compra"
    : `+ ${formatBRL(comparacao.diferenca!)} vs. menor custo · mesmas quantidades`;
}