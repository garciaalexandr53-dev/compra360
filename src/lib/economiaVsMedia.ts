import type { Scenario } from "./scenarios";
import { formatBRL } from "./format";

interface PrecoCotado {
  cotacao_produto_id: string;
  fornecedor_id?: string | null;
  preco: number | string | null;
}

/** Linha comprada (simulada ou enviada) a comparar com a média cotada do mesmo produto. */
export interface LinhaComparavel {
  /** Produto da cotação; ausente quando a linha não pôde ser ligada a um produto. */
  cpId?: string | null;
  quantidade: number;
  fator: number;
  total: number;
}

export type SituacaoEconomia = "economia" | "acima" | "neutro" | "sem-base";

export interface EconomiaVsMedia {
  /** Custo dos itens comparáveis pelos preços médios cotados. */
  custoMedio: number;
  /** Valor de aquisição dos mesmos itens comparáveis. */
  totalComparado: number;
  /** Positivo = economia; negativo = compra acima da média equivalente. */
  economia: number;
  /** Economia sobre o custo pela média, em % com duas casas; null sem base de comparação. */
  percentual: number | null;
  acimaDaMedia: boolean;
  situacao: SituacaoEconomia;
  itensComparados: number;
  /** Itens sem base suficiente (menos de dois preços válidos ou produto não identificado), fora dos dois lados da conta. */
  itensSemMedia: number;
}

/** Mínimo de preços válidos para um produto ter média de comparação. */
export const MIN_PRECOS_COMPARACAO = 2;

const centavos = (valor: number) => Math.round((valor + Number.EPSILON) * 100) / 100;

/**
 * Média aritmética simples dos preços válidos (> 0) de cada produto da cotação.
 * Só há média com pelo menos dois preços válidos. Com `participantes`, entram
 * apenas os preços dos fornecedores que participam da cotação.
 */
export function mediasPorProduto(precos: PrecoCotado[], participantes?: ReadonlySet<string>): Map<string, number> {
  const soma = new Map<string, { total: number; n: number }>();
  for (const p of precos) {
    const valor = Number(p.preco);
    if (p.preco === null || !Number.isFinite(valor) || valor <= 0) continue;
    if (participantes && !participantes.has(String(p.fornecedor_id))) continue;
    const atual = soma.get(p.cotacao_produto_id) ?? { total: 0, n: 0 };
    atual.total += valor;
    atual.n += 1;
    soma.set(p.cotacao_produto_id, atual);
  }
  const medias = new Map<string, number>();
  soma.forEach((v, cpId) => { if (v.n >= MIN_PRECOS_COMPARACAO) medias.set(cpId, v.total / v.n); });
  return medias;
}

/**
 * Cálculo único da economia vs. média: média cotada × quantidade × fator de embalagem
 * dos itens comparáveis, menos o valor pago por esses mesmos itens.
 * Indicador de apresentação; não interfere na otimização, nos pedidos nem no envio.
 */
export function calcularEconomia(linhas: LinhaComparavel[], medias: Map<string, number>): EconomiaVsMedia {
  let custoMedio = 0;
  let totalComparado = 0;
  let itensComparados = 0;
  let itensSemMedia = 0;
  for (const linha of linhas) {
    const media = linha.cpId ? medias.get(linha.cpId) : undefined;
    if (media === undefined) { itensSemMedia += 1; continue; }
    custoMedio += media * (Number(linha.quantidade) || 0) * (Number(linha.fator) || 1);
    totalComparado += Number(linha.total) || 0;
    itensComparados += 1;
  }
  const base = centavos(custoMedio);
  const economia = centavos(custoMedio - totalComparado);
  const temBase = itensComparados > 0 && base > 0;
  return {
    custoMedio: base,
    totalComparado: centavos(totalComparado),
    economia,
    percentual: temBase ? centavos((economia / base) * 100) : null,
    acimaDaMedia: temBase && economia < 0,
    situacao: !temBase ? "sem-base" : economia > 0 ? "economia" : economia < 0 ? "acima" : "neutro",
    itensComparados,
    itensSemMedia,
  };
}

/** Economia estimada de um cenário da Análise, na composição efetiva dele. */
export function calcularEconomiaVsMedia(scenario: Scenario, medias: Map<string, number>): EconomiaVsMedia {
  return calcularEconomia(
    scenario.fornecedores.flatMap((f) => f.items.map((item) => ({ cpId: item.cpId, quantidade: item.quantidade, fator: item.fator || 1, total: item.total }))),
    medias,
  );
}

const CLASSE_SITUACAO: Record<SituacaoEconomia, string> = {
  economia: "text-[hsl(var(--success))]",
  acima: "text-[hsl(var(--warning))]",
  neutro: "text-foreground",
  "sem-base": "text-muted-foreground",
};

/** Textos e cor padronizados do indicador, iguais na Análise, no Painel e na Compra finalizada. */
export function apresentarEconomia(e: EconomiaVsMedia) {
  const pct = e.percentual === null ? null
    : `${Math.abs(e.percentual).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
  return {
    situacao: e.situacao,
    classe: CLASSE_SITUACAO[e.situacao],
    /** Valor principal: sempre em módulo; "acima" recebe o sinal de mais. */
    valor: e.situacao === "sem-base" ? "Sem base de comparação"
      : e.situacao === "acima" ? `+ ${formatBRL(Math.abs(e.economia))}` : formatBRL(e.economia),
    percentual: e.situacao === "sem-base" || pct === null ? null
      : e.situacao === "acima" ? `${pct} acima da média` : e.situacao === "economia" ? `${pct} abaixo da média` : "Igual à média",
    cobertura: e.itensSemMedia === 0 ? null
      : e.situacao === "sem-base" ? "Nenhum item recebeu dois preços válidos."
      : `${e.itensSemMedia} ${e.itensSemMedia === 1 ? "item sem base de comparação, fora do cálculo" : "itens sem base de comparação, fora do cálculo"}`,
  };
}
