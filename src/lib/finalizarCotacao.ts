import { supabase } from "@/integrations/supabase/client";

export type ResultadoFinalizacao =
  /** A cotação foi finalizada agora. */
  | { situacao: "finalizada"; finalizadaAt: string; pedidosMarcados: number; economiaRegistrada: boolean }
  /** Tentativa repetida: a cotação já não estava ativa; nada foi alterado. */
  | { situacao: "ja-encerrada"; status: string }
  | { situacao: "falha"; mensagem: string };

export const MENSAGEM_FALHA_FINALIZACAO = "Não foi possível finalizar a compra. Tente novamente.";

export const nomeCotacaoFinalizada = (data = new Date()) => `Cotação ${data.toLocaleDateString("pt-BR")}`;

/** A compra está encerrada: finalizada agora ou já finalizada por uma tentativa anterior. */
export const compraEncerrada = (r: ResultadoFinalizacao) =>
  r.situacao === "finalizada" || (r.situacao === "ja-encerrada" && r.status === "finalizada");

/**
 * Conclusão transacional da cotação: finaliza no banco e o registro da economia nasce nessa
 * mesma operação. Nenhum rascunho é marcado como enviado aqui: um pedido só fica enviado pelo
 * envio concluído (salvarPedidoEnviado), então tentativa em que o WhatsApp não abriu nunca entra
 * na compra, mesmo que o fornecedor tenha um envio anterior registrado.
 * Nunca lança: falha de rede, de permissão ou do banco volta como "falha", sem nada alterado.
 * Sem registro de economia (economiaRegistrada = false) a compra segue finalizada e o valor
 * é apresentado como calculado na hora.
 */
export async function finalizarCotacao(cotacaoId: string): Promise<ResultadoFinalizacao> {
  try {
    const { data, error } = await supabase.rpc("finalizar_cotacao", {
      _cotacao_id: cotacaoId,
      _nome: nomeCotacaoFinalizada(),
      _marcar_pedidos_enviados: false,
    });
    if (error) {
      console.warn("finalizar_cotacao:", error.message);
      return { situacao: "falha", mensagem: MENSAGEM_FALHA_FINALIZACAO };
    }
    const r = data as any;
    if (r?.finalizada === true) {
      return {
        situacao: "finalizada",
        finalizadaAt: String(r.finalizada_at ?? ""),
        pedidosMarcados: Number(r.pedidos_marcados) || 0,
        economiaRegistrada: r.economia_registrada === true,
      };
    }
    if (r?.finalizada === false && typeof r.status === "string") return { situacao: "ja-encerrada", status: r.status };
    return { situacao: "falha", mensagem: MENSAGEM_FALHA_FINALIZACAO };
  } catch (e: any) {
    console.warn("finalizar_cotacao:", e?.message);
    return { situacao: "falha", mensagem: MENSAGEM_FALHA_FINALIZACAO };
  }
}
