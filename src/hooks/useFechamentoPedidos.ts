import { useCallback, useEffect, useState } from "react";
import { carregarFechamento, salvarFechamento, type FechamentoSalvo } from "@/lib/ajustesPedidos";

export function useFechamentoPedidos(cotacaoId?: string | null) {
  const [estado, setEstado] = useState(() => ({ id: cotacaoId, valor: carregarFechamento(cotacaoId) }));
  useEffect(() => { setEstado({ id: cotacaoId, valor: carregarFechamento(cotacaoId) }); }, [cotacaoId]);
  const valor = estado.id === cotacaoId ? estado.valor : carregarFechamento(cotacaoId);
  const definir = useCallback((novo: FechamentoSalvo) => {
    if (!cotacaoId) return;
    salvarFechamento(cotacaoId, novo);
    setEstado({ id: cotacaoId, valor: novo });
  }, [cotacaoId]);
  return { fechamento: valor, definir };
}