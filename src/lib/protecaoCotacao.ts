import { supabase } from "@/integrations/supabase/client";

export const MENSAGEM_COTACAO_ENCERRADA = "Esta compra já foi finalizada. Reabra a cotação no Painel para alterar ou reenviar pedidos.";
export class CotacaoEncerradaError extends Error {
  readonly code = "C360F";
  constructor() { super(MENSAGEM_COTACAO_ENCERRADA); this.name = "CotacaoEncerradaError"; }
}
export const cotacaoFoiEncerrada = (e: unknown) => (e as { code?: string })?.code === "C360F";

/** Leitura nova, fora do cache. A trava transacional no banco é a autoridade final. */
export async function exigirCotacaoAtiva(cotacaoId: string) {
  const { data, error } = await supabase.from("cotacoes").select("id, status").eq("id", cotacaoId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Cotação não encontrada. Atualize a tela antes de continuar.");
  if (data.status !== "ativa") throw new CotacaoEncerradaError();
}