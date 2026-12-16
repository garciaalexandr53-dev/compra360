import { useCallback, useEffect, useState } from "react";
import { carregarFila, salvarFila, removerFilaAntiga, type FilaEnvio, type StatusFila } from "@/lib/filaEnvio";

/** Memória da fila de envio do link, isolada por cotação. */
export function useFilaEnvio(cotacaoId?: string | null) {
  const [estado, setEstado] = useState<{ id: string | null; fila: FilaEnvio }>(() => ({
    id: cotacaoId ?? null,
    fila: carregarFila(cotacaoId),
  }));

  useEffect(() => { removerFilaAntiga(); }, []);

  useEffect(() => {
    setEstado({ id: cotacaoId ?? null, fila: carregarFila(cotacaoId) });
  }, [cotacaoId]);

  const marcar = useCallback((fornecedorId: string, status: StatusFila) => {
    if (!cotacaoId) return;
    // Relê o que está salvo para não perder marcações feitas em outra aba.
    const fila = { ...carregarFila(cotacaoId), [fornecedorId]: status };
    salvarFila(cotacaoId, fila);
    setEstado({ id: cotacaoId, fila });
  }, [cotacaoId]);

  // Enquanto a cotação troca, nunca devolve a fila da cotação anterior.
  const fila: FilaEnvio = estado.id === (cotacaoId ?? null) ? estado.fila : {};
  return { fila, marcar };
}
