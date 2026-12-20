import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: any[]) => rpc(...a) } }));

import { compraEncerrada, finalizarCotacao, MENSAGEM_FALHA_FINALIZACAO } from "./finalizarCotacao";

beforeEach(() => { rpc.mockReset(); vi.spyOn(console, "warn").mockImplementation(() => {}); });

describe("conclusão transacional da cotação", () => {
  it("finaliza sem marcar pedidos por padrão e informa o registro da economia", async () => {
    rpc.mockResolvedValue({ data: { finalizada: true, finalizada_at: "2026-12-19T22:00:00Z", pedidos_marcados: 0, economia_registrada: true }, error: null });
    const r = await finalizarCotacao("c1");
    expect(rpc).toHaveBeenCalledWith("finalizar_cotacao", { _cotacao_id: "c1", _nome: expect.stringMatching(/^Cotação \d{2}\/\d{2}\/\d{4}$/), _marcar_pedidos_enviados: false });
    expect(r).toEqual({ situacao: "finalizada", finalizadaAt: "2026-12-19T22:00:00Z", pedidosMarcados: 0, economiaRegistrada: true });
    expect(compraEncerrada(r)).toBe(true);
  });

  it("nunca pede a marcação de rascunhos como enviados, nem a pedido da tela", async () => {
    rpc.mockResolvedValue({ data: { finalizada: true, finalizada_at: "x", pedidos_marcados: 0, economia_registrada: true }, error: null });
    const r = await (finalizarCotacao as any)("c1", { marcarPedidosEnviados: true });
    expect(rpc.mock.calls[0][1]._marcar_pedidos_enviados).toBe(false);
    expect(r).toMatchObject({ situacao: "finalizada", pedidosMarcados: 0 });
  });

  it("compra finalizada sem registro de economia continua sendo sucesso", async () => {
    rpc.mockResolvedValue({ data: { finalizada: true, finalizada_at: "x", pedidos_marcados: 0, economia_registrada: false }, error: null });
    const r = await finalizarCotacao("c1");
    expect(r).toMatchObject({ situacao: "finalizada", economiaRegistrada: false });
    expect(compraEncerrada(r)).toBe(true);
  });

  it("tentativa repetida em compra já finalizada não é erro; cancelada não conta como encerrada", async () => {
    rpc.mockResolvedValue({ data: { finalizada: false, status: "finalizada" }, error: null });
    const repetida = await finalizarCotacao("c1");
    expect(repetida).toEqual({ situacao: "ja-encerrada", status: "finalizada" });
    expect(compraEncerrada(repetida)).toBe(true);
    rpc.mockResolvedValue({ data: { finalizada: false, status: "cancelada" }, error: null });
    expect(compraEncerrada(await finalizarCotacao("c1"))).toBe(false);
  });

  it("erro do banco, de permissão, de rede ou resposta inesperada viram falha, sem lançar", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Sessão não autenticada", code: "42501" } });
    expect(await finalizarCotacao("c1")).toEqual({ situacao: "falha", mensagem: MENSAGEM_FALHA_FINALIZACAO });
    rpc.mockRejectedValue(new Error("Failed to fetch"));
    expect(await finalizarCotacao("c1")).toEqual({ situacao: "falha", mensagem: MENSAGEM_FALHA_FINALIZACAO });
    rpc.mockResolvedValue({ data: null, error: null });
    const r = await finalizarCotacao("c1");
    expect(r.situacao).toBe("falha");
    expect(compraEncerrada(r)).toBe(false);
  });
});
