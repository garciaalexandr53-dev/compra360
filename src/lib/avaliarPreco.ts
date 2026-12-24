/**
 * Avaliação do preço digitado pelo fornecedor no portal público.
 *
 * Compara com o histórico próprio unitário (vindo da RPC
 * `get_supplier_cotacao_produtos`). Divergência acima do limiar gera aviso.
 * Sem referência, usa a faixa fixa como último recurso.
 * Nunca bloqueia o envio — apenas avisa.
 */
import {
  LIMIAR_DIVERGENCIA_MERCADO,
  PRECO_FALLBACK_MIN,
  PRECO_FALLBACK_MAX,
} from "./precoReferencia";

/** "proprio" = histórico do próprio fornecedor (Etapa 2B); as demais são legadas e confidenciais. */
export type ReferenciaFonte = "proprio" | "global" | "comprador" | null;

export interface AvaliacaoPreco {
  alerta: boolean;
  mensagem: string | null;
  tipo?: "embalagem" | "decimal";
  precoAjustado?: number;
}

export function avaliarPreco(
  precoDigitado: number,
  precoReferencia: number | null,
  referenciaFonte: ReferenciaFonte,
  fatorEmbalagem = 1
): AvaliacaoPreco {
  if (!Number.isFinite(precoDigitado) || precoDigitado <= 0) {
    return { alerta: false, mensagem: null };
  }

  if (Number.isFinite(precoReferencia) && precoReferencia! > 0 && referenciaFonte) {
    const diffPct = Math.abs(precoDigitado - precoReferencia) / precoReferencia;
    // A referência já é unitária. Apenas o valor digitado pode ser dividido.
    // Priorizar embalagem quando ela também parece um deslocamento decimal (10/100).
    if (diffPct > LIMIAR_DIVERGENCIA_MERCADO && Number.isFinite(fatorEmbalagem) && fatorEmbalagem > 1) {
      const unitario = precoDigitado / fatorEmbalagem;
      if (Math.abs(unitario - precoReferencia) / precoReferencia <= 0.25 + Number.EPSILON) {
        return {
          alerta: true,
          tipo: "embalagem",
          mensagem: "Você informou o preço da embalagem? Confira o valor unitário.",
          precoAjustado: unitario,
        };
      }
    }
    if (diffPct > LIMIAR_DIVERGENCIA_MERCADO && [10, 100, 0.1, 0.01].some((multiplicador) =>
      Math.abs(precoDigitado / multiplicador - precoReferencia) / precoReferencia <= LIMIAR_DIVERGENCIA_MERCADO + Number.EPSILON
    )) {
      return { alerta: true, tipo: "decimal", mensagem: "Possível erro nas casas decimais (10 ou 100 vezes). Confira a vírgula e o preço por unidade." };
    }
    if (diffPct > LIMIAR_DIVERGENCIA_MERCADO) {
      return {
        alerta: true,
        mensagem: "Valor fora do padrão — confirme se está correto.",
      };
    }
    return { alerta: false, mensagem: null };
  }

  if (precoDigitado < PRECO_FALLBACK_MIN || precoDigitado > PRECO_FALLBACK_MAX) {
    return { alerta: true, mensagem: "Valor incomum — confirme se está correto" };
  }

  return { alerta: false, mensagem: null };
}
