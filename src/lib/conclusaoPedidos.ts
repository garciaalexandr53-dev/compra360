import { calcularEconomia, mediasPorProduto, type EconomiaVsMedia, type LinhaComparavel } from "./economiaVsMedia";
export const pedidoFoiEnviado = (pedido: { status: string }) =>
  ["enviado", "confirmado", "recebido"].includes(pedido.status);

/** Finalização explícita descarta rascunhos de estratégias não escolhidas. */
export function podeMostrarConclusao(cotacao: { status: string; reaberta_em?: string | null }, pedidos: any[]) {
  const enviados = pedidos.filter(pedidoFoiEnviado);
  if (!enviados.length) return false;
  if (cotacao.status === "finalizada") return true;
  if (!pedidos.every(pedidoFoiEnviado)) return false;
  if (cotacao.reaberta_em) {
    return enviados.some(p => p.enviado_at && new Date(p.enviado_at).getTime() > new Date(cotacao.reaberta_em!).getTime());
  }
  return true;
}

const nomeChave = (valor: unknown) => String(valor ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Economia dos pedidos efetivamente enviados (quantidades, fatores e totais gravados no pedido)
 * contra a média de todos os preços válidos recebidos na cotação. O pedido gravado não guarda o
 * identificador do produto: a ligação é pelo nome. Item cujo produto não é encontrado, ou cujo
 * nome corresponde a mais de um produto da cotação, fica fora da conta e aparece na cobertura.
 */
export function calcularEconomiaEnviada(pedidos: any[], produtos: any[], precos: any[]): EconomiaVsMedia {
  const medias = mediasPorProduto(precos);
  const porId = new Set(produtos.map(cp => cp.id));
  const porNome = new Map<string, Set<string>>();
  for (const cp of produtos) {
    for (const nome of [cp.nome, cp.produtos?.nome]) {
      const chave = nomeChave(nome);
      if (!chave) continue;
      if (!porNome.has(chave)) porNome.set(chave, new Set());
      porNome.get(chave)!.add(cp.id);
    }
  }
  const linhas: LinhaComparavel[] = [];
  for (const pedido of pedidos.filter(pedidoFoiEnviado)) {
    for (const item of Array.isArray(pedido.itens) ? pedido.itens : []) {
      const candidatos = porNome.get(nomeChave(item.produto));
      const cpId = item.cotacao_produto_id && porId.has(item.cotacao_produto_id) ? item.cotacao_produto_id
        : candidatos?.size === 1 ? [...candidatos][0] : null;
      linhas.push({ cpId, quantidade: Number(item.quantidade) || 0, fator: Number(item.fator) || 1, total: Number(item.total) || 0 });
    }
  }
  return calcularEconomia(linhas, medias);
}
