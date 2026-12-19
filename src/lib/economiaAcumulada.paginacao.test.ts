import { describe, expect, it, vi } from "vitest";

const chamadas: { tabela: string; de: number; ate: number; filtros: any[] }[] = [];
const PEDIDOS = Array.from({ length: 450 }, (_, i) => ({ id: `p${i}`, cotacao_id: "c1", fornecedor_id: `f${i}`, status: "enviado", itens: [] }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (tabela: string) => {
      const estado = { tabela, de: 0, ate: 0, filtros: [] as any[] };
      const q: any = {
        select: () => q,
        range: (de: number, ate: number) => { estado.de = de; estado.ate = ate; return q; },
        in: (...a: any[]) => { estado.filtros.push(["in", ...a]); return q; },
        eq: (...a: any[]) => { estado.filtros.push(["eq", ...a]); return q; },
        gt: (...a: any[]) => { estado.filtros.push(["gt", ...a]); return q; },
        order: (...a: any[]) => { estado.filtros.push(["order", ...a]); return q; },
        then: (ok: any) => { chamadas.push(estado); return Promise.resolve({ data: tabela === "pedidos" ? PEDIDOS.slice(estado.de, estado.ate + 1) : [], error: null }).then(ok); },
      };
      return q;
    },
  },
}));

import { carregarEconomiaAcumulada, carregarPedidosEnviados } from "./economiaAcumulada";

describe("carga da economia acumulada", () => {
  it("lê todas as páginas de pedidos, só enviados e em ordem estável", async () => {
    chamadas.length = 0;
    const pedidos = await carregarPedidosEnviados(["c1"]);
    expect(pedidos).toHaveLength(450);
    expect(chamadas.map((c) => [c.de, c.ate])).toEqual([[0, 199], [200, 399], [400, 599]]);
    expect(chamadas[0].filtros).toEqual([["in", "cotacao_id", ["c1"]], ["in", "status", ["enviado", "confirmado", "recebido"]], ["order", "id"]]);
  });

  it("restringe as cotações à loja informada e às finalizadas", async () => {
    chamadas.length = 0;
    await carregarEconomiaAcumulada("loja-1");
    expect(chamadas[0].tabela).toBe("cotacoes");
    expect(chamadas[0].filtros).toEqual([["eq", "status", "finalizada"], ["order", "id"], ["eq", "loja_id", "loja-1"]]);
    chamadas.length = 0;
    await carregarEconomiaAcumulada(null);
    expect(chamadas[0].filtros).toEqual([["eq", "status", "finalizada"], ["order", "id"]]);
  });
});
