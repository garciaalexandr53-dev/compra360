import { describe, it, expect } from "vitest";
import { buildRankingCompras, calcularTotaisCompras, compraDaCotacao, comprasPorCotacao, type PedidoHistorico } from "./comprasHistorico";

const ped = (o: Partial<PedidoHistorico>): PedidoHistorico => ({
  cotacao_id: "c1", fornecedor_id: "f1", status: "enviado", total: 100,
  enviado_at: "2026-03-01T10:00:00Z", created_at: "2026-03-01T09:00:00Z", fornecedores: { nome: "Atacado A" }, ...o,
});
const fin = (id: string) => ({ id, status: "finalizada" });

describe("totais históricos das compras", () => {
  it("conta só pedidos enviados, confirmados e recebidos", () => {
    const compras = comprasPorCotacao([
      ped({ fornecedor_id: "f1", status: "enviado", total: 100 }),
      ped({ fornecedor_id: "f2", status: "confirmado", total: 50.5 }),
      ped({ fornecedor_id: "f3", status: "recebido", total: 20 }),
      ped({ fornecedor_id: "f4", status: "rascunho", total: 999 }),
    ]);
    expect(compras.get("c1")!.total).toBe(170.5);
    expect(compras.get("c1")!.pedidos).toHaveLength(3);
  });

  it("exclui rascunho mesmo com data de envio gravada", () => {
    const compras = comprasPorCotacao([ped({ status: "rascunho", total: 653.69, enviado_at: "2026-04-02T10:00:00Z" })]);
    expect(compraDaCotacao(fin("c1"), compras)).toBeNull();
    expect(calcularTotaisCompras([fin("c1")], compras)).toEqual({ totalComprado: 0, cotacoesComPedido: 0, cotacoesSemPedido: 1, ticketMedio: null });
  });

  it("com pedidos repetidos do fornecedor vale só o enviado mais recente", () => {
    const compras = comprasPorCotacao([
      ped({ id: "a", total: 693.22, enviado_at: "2026-06-17T10:00:00Z" }),
      ped({ id: "b", total: 46.52, enviado_at: "2026-06-17T15:00:00Z" }),
      ped({ id: "c", status: "rascunho", total: 800, enviado_at: "2026-06-18T10:00:00Z" }),
    ]);
    expect(compras.get("c1")!.total).toBe(46.52);
    expect(compras.get("c1")!.pedidos).toHaveLength(1);
  });

  it("mantém pedido antigo sem lista de itens pelo valor gravado", () => {
    const compras = comprasPorCotacao([{ ...ped({ total: "1234.56" }), itens: null } as any]);
    expect(compras.get("c1")!.total).toBe(1234.56);
  });

  it("ticket médio divide só pelas cotações finalizadas com pedido enviado", () => {
    const compras = comprasPorCotacao([
      ped({ cotacao_id: "c1", total: 300 }),
      ped({ cotacao_id: "c2", total: 100 }),
      ped({ cotacao_id: "c3", status: "rascunho", total: 500 }),
      ped({ cotacao_id: "c5", total: 900 }),
    ]);
    const totais = calcularTotaisCompras(
      [fin("c1"), fin("c2"), fin("c3"), fin("c4"), { id: "c5", status: "cancelada" }, fin("c1")], compras);
    expect(totais.totalComprado).toBe(400);
    expect(totais.cotacoesComPedido).toBe(2);
    expect(totais.cotacoesSemPedido).toBe(3);
    expect(totais.ticketMedio).toBe(200);
  });

  it("só soma as cotações do filtro (loja ou período)", () => {
    const compras = comprasPorCotacao([ped({ cotacao_id: "loja1", total: 300 }), ped({ cotacao_id: "loja2", total: 700 })]);
    expect(calcularTotaisCompras([fin("loja1")], compras).totalComprado).toBe(300);
    expect(calcularTotaisCompras([fin("loja2")], compras).totalComprado).toBe(700);
  });

  it("ranking ordena pelo valor comprado e mantém a competitividade em campos separados", () => {
    const compras = comprasPorCotacao([
      ped({ cotacao_id: "c1", fornecedor_id: "f1", total: 100, fornecedores: { nome: "A" } }),
      ped({ cotacao_id: "c2", fornecedor_id: "f1", total: 50, fornecedores: { nome: "A" } }),
      ped({ cotacao_id: "c1", fornecedor_id: "f2", total: 400, fornecedores: { nome: "B" } }),
      ped({ cotacao_id: "c1", fornecedor_id: "f3", status: "rascunho", total: 900, fornecedores: { nome: "C" } }),
    ]);
    const r = buildRankingCompras([fin("c1"), fin("c2")], compras, [
      { nome: "A", vitorias: 10, itensCotados: 20, taxa: 50 },
      { nome: "C", vitorias: 30, itensCotados: 30, taxa: 100 },
    ], new Map([["B", 12]]));
    expect(r.map((f) => f.nome)).toEqual(["B", "A", "C"]);
    expect(r[0]).toMatchObject({ totalComprado: 400, pedidosEnviados: 1, vitorias: 0, itensCotados: 12, taxa: 0 });
    expect(r[1]).toMatchObject({ totalComprado: 150, pedidosEnviados: 2, vitorias: 10, taxa: 50 });
    expect(r[2]).toMatchObject({ totalComprado: null, pedidosEnviados: 0, vitorias: 30 });
  });
});
