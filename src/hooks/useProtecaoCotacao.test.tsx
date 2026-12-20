import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useProtecaoCotacao } from "./useProtecaoCotacao";
const db = vi.hoisted(() => ({ status: "ativa", callback: null as any, filter: null as any, remove: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => { const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { id: "c", status: db.status }, error: null }) }; return q; },
  channel: () => { const c = { on: (_: any, f: any, fn: any) => { db.callback = fn; db.filter = f; return c; }, subscribe: () => c }; return c; },
  removeChannel: db.remove,
} }));
beforeEach(() => { db.status = "ativa"; vi.clearAllMocks(); });
afterEach(cleanup);
function abrir() {
  const qc = new QueryClient();
  const invalidar = vi.spyOn(qc, "invalidateQueries");
  const aviso = vi.fn();
  const hook = renderHook(() => useProtecaoCotacao("c", aviso), { wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
  return { ...hook, aviso, invalidar };
}
describe("mudança de cotação em outro aparelho", () => {
  it("assinatura restrita à cotação revalida e avisa quando finalizada", async () => {
    const { aviso, invalidar } = abrir();
    expect(db.filter).toEqual({ event: "UPDATE", schema: "public", table: "cotacoes", filter: "id=eq.c" });
    db.status = "finalizada"; db.callback();
    await waitFor(() => expect(aviso).toHaveBeenCalledTimes(1));
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ["cotacao-ativa"] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ["pedidos"] });
    db.callback();
    await waitFor(() => expect(invalidar).toHaveBeenCalledTimes(4));
    expect(aviso).toHaveBeenCalledTimes(1);
  });
  it("voltar ao foco confere a situação atual, sem depender de aviso em tempo real", async () => {
    const { aviso } = abrir();
    db.status = "finalizada";
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(aviso).toHaveBeenCalledTimes(1));
  });
  it("cotação ativa não avisa; desmontagem cancela a assinatura", async () => {
    const { aviso, invalidar, unmount } = abrir();
    db.callback();
    await waitFor(() => expect(invalidar).toHaveBeenCalledTimes(2));
    expect(aviso).not.toHaveBeenCalled();
    unmount();
    expect(db.remove).toHaveBeenCalledTimes(1);
  });
});
