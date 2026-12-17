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

/** Economia das quantidades efetivamente enviadas, não do mínimo teórico. */
export function calcularEconomiaEnviada(pedidos: any[], produtos: any[], precos: any[]) {
  let economia = 0;
  for (const pedido of pedidos.filter(pedidoFoiEnviado)) {
    for (const item of Array.isArray(pedido.itens) ? pedido.itens : []) {
      const cp = produtos.find(cp => cp.id === item.cotacao_produto_id)
        || produtos.find(cp => (cp.nome || cp.produtos?.nome || "").trim().toLowerCase() === (item.produto || "").trim().toLowerCase());
      if (!cp) continue;
      const valores = precos.filter(p => p.cotacao_produto_id === cp.id && Number(p.preco) > 0).map(p => Number(p.preco));
      if (valores.length < 2) continue;
      const media = valores.reduce((a, b) => a + b, 0) / valores.length;
      economia += media * Number(item.quantidade) * (Number(item.fator) || 1) - Number(item.total);
    }
  }
  return economia > 0 ? economia : null;
}
