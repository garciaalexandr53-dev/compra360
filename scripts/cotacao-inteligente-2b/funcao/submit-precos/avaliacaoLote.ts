// Cotação Inteligente — avaliação confidencial dos preços, em lote, no envio.
// Mesmas regras da Etapa 2A (src/lib/avaliarPreco.ts); a paridade é conferida por
// src/lib/avaliacaoLote.test.ts. Sem importações: roda no servidor (Deno) e nos testes.
//
// Confidencialidade: o resultado NUNCA contém preço de referência, mediana, percentual,
// direção da divergência ou identificação de terceiros. Quando a referência é a mediana
// (confidencial), o alerta é sempre genérico ("conferir").

export const VERSAO_AVALIACAO = 1;
const LIMIAR = 0.2; // divergência genérica
const TOLERANCIA_EMBALAGEM = 0.25; // sobre a referência unitária
const FAIXA_MIN = 1;
const FAIXA_MAX = 999;

export type TipoAlerta = "embalagem" | "decimal" | "conferir";

export interface PrecoEnviado { cotacao_produto_id: string; preco: number }
export interface ReferenciaItem {
  cotacao_produto_id: string;
  fator_embalagem: number | null;
  /** Último preço do próprio fornecedor (unitário). */
  preco_proprio: number | null;
  /** Mediana de 90 dias com 3+ fornecedores (unitária, confidencial). */
  mediana: number | null;
}
export interface AlertaItem {
  cotacao_produto_id: string;
  tipo: TipoAlerta;
  /** Ajuste opcional = valor digitado ÷ fator, calculado no aparelho. Nunca automático. */
  ajuste_disponivel: boolean;
}

const positivo = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** Classificação da Etapa 2A contra uma referência unitária. A referência nunca é dividida. */
export function classificar(preco: number, referencia: number, fator: number): TipoAlerta | null {
  const diff = Math.abs(preco - referencia) / referencia;
  if (diff <= LIMIAR) return null;
  if (Number.isFinite(fator) && fator > 1 &&
      Math.abs(preco / fator - referencia) / referencia <= TOLERANCIA_EMBALAGEM + Number.EPSILON) {
    return "embalagem";
  }
  if ([10, 100, 0.1, 0.01].some((m) => Math.abs(preco / m - referencia) / referencia <= LIMIAR + Number.EPSILON)) {
    return "decimal";
  }
  return "conferir";
}

export function avaliarLote(precos: PrecoEnviado[], referencias: ReferenciaItem[]): AlertaItem[] {
  const porId = new Map(referencias.map((r) => [r.cotacao_produto_id, r]));
  const alertas: AlertaItem[] = [];
  for (const p of precos) {
    if (!positivo(p.preco)) continue; // zero = "sem item": nunca alerta
    const ref = porId.get(p.cotacao_produto_id);
    const fator = Number(ref?.fator_embalagem ?? 1);
    const proprio = ref?.preco_proprio == null ? null : Number(ref.preco_proprio);
    const mediana = ref?.mediana == null ? null : Number(ref.mediana);
    // Avalia ambas as referências: histórico próprio não oculta uma divergência na mediana.
    // Um aviso específico só pode resultar do histórico próprio, nunca da mediana.
    let tipo: TipoAlerta | null = positivo(proprio) ? classificar(p.preco, proprio, fator) : null;
    if (!tipo && positivo(mediana) && classificar(p.preco, mediana, fator)) tipo = "conferir";
    if (!positivo(proprio) && !positivo(mediana)) {
      tipo = p.preco < FAIXA_MIN || p.preco > FAIXA_MAX ? "conferir" : null;
    }
    if (tipo) alertas.push({ cotacao_produto_id: p.cotacao_produto_id, tipo, ajuste_disponivel: tipo === "embalagem" });
  }
  return alertas;
}
