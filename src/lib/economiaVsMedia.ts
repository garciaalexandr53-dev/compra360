import type { Scenario } from "./scenarios";

interface PrecoCotado {
  cotacao_produto_id: string;
  preco: number | string | null;
}

export interface EconomiaVsMedia {
  /** Custo da mesma composição do cenário pelos preços médios cotados. */
  custoMedio: number;
  /** Valor de aquisição dos itens que possuem preço médio válido. */
  totalComparado: number;
  /** Positivo = economia; negativo = compra acima da média equivalente. */
  economia: number;
  acimaDaMedia: boolean;
  /** Itens do cenário sem preço médio válido, deixados fora dos dois lados da conta. */
  itensSemMedia: number;
}

const centavos = (valor: number) => Math.round(valor * 100) / 100;

/** Média aritmética simples dos preços válidos (> 0) recebidos para cada produto da cotação. */
export function mediasPorProduto(precos: PrecoCotado[]): Map<string, number> {
  const soma = new Map<string, { total: number; n: number }>();
  for (const p of precos) {
    const valor = Number(p.preco);
    if (p.preco === null || !Number.isFinite(valor) || valor <= 0) continue;
    const atual = soma.get(p.cotacao_produto_id) ?? { total: 0, n: 0 };
    atual.total += valor;
    atual.n += 1;
    soma.set(p.cotacao_produto_id, atual);
  }
  const medias = new Map<string, number>();
  soma.forEach((v, cpId) => medias.set(cpId, v.total / v.n));
  return medias;
}

/**
 * Economia vs. média de um cenário: preços médios cotados aplicados às quantidades
 * e fatores de embalagem efetivamente comprados nele, menos o valor de aquisição.
 * Indicador de apresentação; não interfere na otimização nem na recomendação.
 */
export function calcularEconomiaVsMedia(scenario: Scenario, medias: Map<string, number>): EconomiaVsMedia {
  let custoMedio = 0;
  let totalComparado = 0;
  let itensSemMedia = 0;
  for (const fornecedor of scenario.fornecedores) {
    for (const item of fornecedor.items) {
      const media = medias.get(item.cpId);
      if (media === undefined) { itensSemMedia += 1; continue; }
      custoMedio += media * item.quantidade * (item.fator || 1);
      totalComparado += item.total;
    }
  }
  const economia = centavos(custoMedio - totalComparado);
  return {
    custoMedio: centavos(custoMedio),
    totalComparado: centavos(totalComparado),
    economia,
    acimaDaMedia: economia < 0,
    itensSemMedia,
  };
}
