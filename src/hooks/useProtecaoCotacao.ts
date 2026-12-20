import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Revalida a compra ao receber mudanças ou voltar do segundo plano, inclusive no celular. */
export function useProtecaoCotacao(cotacaoId?: string, aoEncerrar?: () => void) {
  const qc = useQueryClient();
  const callback = useRef(aoEncerrar);
  callback.current = aoEncerrar;
  useEffect(() => {
    if (!cotacaoId) return;
    let desmontado = false;
    let avisou = false;
    const revalidar = async () => {
      const { data, error } = await supabase.from("cotacoes").select("id, status").eq("id", cotacaoId).maybeSingle();
      if (desmontado || error) return;
      if (data?.status !== "ativa" && !avisou) { avisou = true; callback.current?.(); }
      void qc.invalidateQueries({ queryKey: ["cotacao-ativa"] });
      void qc.invalidateQueries({ queryKey: ["pedidos"] });
    };
    const visivel = () => { if (document.visibilityState === "visible") void revalidar(); };
    const channel = supabase.channel(`protecao-${cotacaoId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cotacoes", filter: `id=eq.${cotacaoId}` }, () => void revalidar())
      .subscribe();
    window.addEventListener("focus", revalidar);
    document.addEventListener("visibilitychange", visivel);
    return () => {
      desmontado = true;
      window.removeEventListener("focus", revalidar);
      document.removeEventListener("visibilitychange", visivel);
      void supabase.removeChannel(channel);
    };
  }, [cotacaoId, qc]);
}