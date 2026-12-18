import { afterEach, describe, expect, it, vi } from "vitest";
import { salvarPedidoEnviado, snapshotItens } from "./pedidoItens";

const mocks = vi.hoisted(() => ({ existing: null as any, update: vi.fn(), insert: vi.fn(), saved: null as any }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => {
  const chain: any = {
    select: () => chain, eq: () => chain, limit: () => chain,
    maybeSingle: async () => ({ data: mocks.existing }),
    update: (value: any) => { mocks.update(value); return chain; },
    insert: (value: any) => { mocks.insert(value); return chain; },
    single: async () => ({ data: mocks.saved, error: null }),
  };
  return chain;
} } }));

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
    const result = await salvarPedidoEnviado({ cotacaoId: "cotacao", fornecedorId: "fornecedor",
      items: mudou ? [{ ...items[0], quantidade: 2, total: 10 }] : items });
    expect(result?.createdAt).toBe(original);
    expect(result?.atualizado).toBe(mudou);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ enviado_at: reenvio }));
    expect(mocks.update.mock.calls[0][0]).not.toHaveProperty("created_at");
  });

  it("retorna a data de criação gravada para um pedido novo", async () => {
    mocks.existing = null;
    mocks.saved = { id: "pedido", numero: 1072, created_at: original };
    const result = await salvarPedidoEnviado({ cotacaoId: "cotacao", fornecedorId: "fornecedor", items });
    expect(result?.createdAt).toBe(original);
    expect(mocks.insert).toHaveBeenCalled();
    expect(mocks.insert.mock.calls[0][0]).not.toHaveProperty("created_at");
  });
});