import { afterEach, describe, expect, it, vi } from "vitest";
import { salvarPedidoEnviado, snapshotItens } from "./pedidoItens";

const mocks = vi.hoisted(() => ({ existing: null as any, rpc: vi.fn(), saved: null as any }));
vi.mock("./protecaoCotacao", async (load) => ({ ...await load<typeof import("./protecaoCotacao")>(), exigirCotacaoAtiva: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => {
    const chain: any = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain, limit: () => chain,
      maybeSingle: async () => ({ data: mocks.existing }) };
    return chain;
  },
  rpc: async (name: string, p: any) => {
    mocks.rpc(name, p);
    if (p._preparar) return { data: { ...mocks.saved, gravado: false, preparado: true, status: "rascunho", enviado_at: null, versao: 1 }, error: null };
    return { data: { ...mocks.saved, gravado: true, atualizado: p._atualizado, versao: 1 + (p._atualizado ? 1 : 0) }, error: null };
  }
} }));

const items = [{ produto: "Arroz", embalagem: "UN", quantidade: 1, preco: 5, total: 5 }];
const original = "2026-12-16T13:00:00.000Z";
const reenvio = "2026-12-18T21:00:00.000Z";

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("emissão original do pedido", () => {
  it.each([false, true])("preserva a criação original ao reenviar, com alteração=%s", async (mudou) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(reenvio));
    mocks.existing = { id: "pedido", numero: 1072, status: "enviado", enviado_at: original,
      created_at: original, versao: 1, itens: snapshotItens(items) };
    mocks.saved = { id: "pedido", numero: 1072, created_at: original };
    const result = await salvarPedidoEnviado({ cotacaoId: "cotacao", fornecedorId: "fornecedor", abrirWhatsApp: () => true,
      items: mudou ? [{ ...items[0], quantidade: 2, total: 10 }] : items });
    expect(result?.createdAt).toBe(original);
    expect(result?.atualizado).toBe(mudou);
    expect(mocks.rpc).toHaveBeenCalledWith("enviar_pedido", expect.objectContaining({ _base_enviado_at: original, _atualizado: mudou }));
    expect(mocks.rpc.mock.calls[0][1]).not.toHaveProperty("created_at");
    expect(mocks.rpc.mock.calls[0][1]).not.toHaveProperty("enviado_at");
  });

  it("retorna a data de criação gravada para um pedido novo", async () => {
    mocks.existing = null;
    mocks.saved = { id: "pedido", numero: 1072, created_at: original };
    const result = await salvarPedidoEnviado({ cotacaoId: "cotacao", fornecedorId: "fornecedor", items, abrirWhatsApp: () => true });
    expect(result?.createdAt).toBe(original);
    expect(mocks.rpc).toHaveBeenCalledWith("enviar_pedido", expect.objectContaining({ _pedido_id: null }));
    expect(mocks.rpc.mock.calls[0][1]).not.toHaveProperty("created_at");
  });
});