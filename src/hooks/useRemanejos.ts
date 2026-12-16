import { useCallback, useEffect, useState } from "react";
import { carregarRemanejos, salvarRemanejos, type Remanejos } from "@/lib/remanejos";

/** Remanejos do fechamento, isolados por cotação. */
export function useRemanejos(cotacaoId?: string | null) {
  const [estado, setEstado] = useState<{ id: string | null; remanejos: Remanejos }>(() => ({
    id: cotacaoId ?? null,
    remanejos: carregarRemanejos(cotacaoId),
  }));

  useEffect(() => {
    setEstado({ id: cotacaoId ?? null, remanejos: carregarRemanejos(cotacaoId) });
  }, [cotacaoId]);

  const definir = useCallback((remanejos: Remanejos) => {
    if (!cotacaoId) return;
    salvarRemanejos(cotacaoId, remanejos);
    setEstado({ id: cotacaoId, remanejos });
  }, [cotacaoId]);

  // Enquanto a cotação troca, nunca devolve os remanejos da cotação anterior.
  const remanejos: Remanejos = estado.id === (cotacaoId ?? null) ? estado.remanejos : {};
  return { remanejos, definir };
}
