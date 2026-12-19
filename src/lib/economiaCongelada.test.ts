import { beforeEach, describe, expect, it, vi } from "vitest";

const respostas: Record<string, { data: any; error: any }> = {};
const lidas: string[] = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (tabela: string) => {
      const q: any = {
        select: () => q, in: () => q, eq: () => q, gt: () => q, order: () => q, range: () => q,
        then: (ok: any, falha: any) => { lidas.push(tabela); return Promise.resolve(respostas[tabela] ?? { data: [], error: null }).then(ok, falha); },
      };
      return q;
    },
  },
}));

import { carregarEconomiaDaCotacao, carregarRegistrosEconomia, economiaDoRegistro, registroCompativel, type RegistroEconomia } from "./economiaCongelada";

const FIM = "2026-12-19T22:00:00.123456+00:00";
const cotacao = { id: "c1", status: "finalizada", finalizada_at: "2026-12-19T22:00:00.123Z" };
const registro = (extra: Partial<RegistroEconomia> = {}): RegistroEconomia => ({
  cotacao_id: "c1", finalizada_at: FIM, origem: "finalizacao", metodologia_versao: 1, situacao: "economia", cobertura: "completa",
  custo_medio: 220.86, total_comparado: 173.82, economia: 47.04, percentual: 21.3, total_enviado: 173.82,
  itens_comparados: 2, itens_sem_media: 0, pedidos_ids: ["p1"], vigente: true, ...extra,
});
const pedido = (extra: any = {}) => ({
  id: "p1", fornecedor_id: "a", status: "enviado", total: 173.82, enviado_at: "2026-12-19T21:00:00Z", created_at: "2026-12-19T20:00:00Z",
  itens: [{ produto: "Limpa Estofado 300 ml", quantidade: 1, fator: 12, total: 59.88 }, { produto: "Painel Led 24W", quantidade: 6, fator: 1, total: 113.94 }], ...extra,
});

beforeEach(() => { for (const k of Object.keys(respostas)) delete respostas[k]; lidas.length = 0; vi.spyOn(console, "warn").mockImplementation(() => {}); });

describe("validade do registro congelado", () => {
  it("vale quando é o vigente desta finalização e os pedidos são os mesmos", () => {
    expect(registroCompativel(registro(), cotacao, [pedido()])).toBe(true);
    // A conferência da loja (enviado → recebido) não muda o que foi comprado.
    expect(registroCompativel(registro(), cotacao, [pedido({ status: "recebido" })])).toBe(true);
    // Rascunho de estratégia não escolhida não entra na composição.
    expect(registroCompativel(registro(), cotacao, [pedido(), pedido({ id: "r", fornecedor_id: "b", status: "rascunho", total: 999 })])).toBe(true);
  });

  it("não vale sem registro, substituído, de outra cotação, reconstruído ou de outra metodologia", () => {
    expect(registroCompativel(undefined, cotacao, [pedido()])).toBe(false);
    expect(registroCompativel(registro({ vigente: false }), cotacao, [pedido()])).toBe(false);
    expect(registroCompativel(registro({ cotacao_id: "outra" }), cotacao, [pedido()])).toBe(false);
    expect(registroCompativel(registro({ origem: "reconstruido" }), cotacao, [pedido()])).toBe(false);
    expect(registroCompativel(registro({ metodologia_versao: 2 }), cotacao, [pedido()])).toBe(false);
  });

  it("não vale para cotação reaberta, nem para finalização diferente ou sem data", () => {
    expect(registroCompativel(registro(), { ...cotacao, status: "ativa", finalizada_at: null }, [pedido()])).toBe(false);
    expect(registroCompativel(registro(), { ...cotacao, finalizada_at: "2026-12-20T10:00:00Z" }, [pedido()])).toBe(false);
    expect(registroCompativel(registro(), { ...cotacao, finalizada_at: null }, [pedido()])).toBe(false);
  });

  it("não vale quando a composição dos pedidos mudou", () => {
    expect(registroCompativel(registro(), cotacao, [pedido(), pedido({ id: "p2", fornecedor_id: "b", total: 10 })])).toBe(false); // pedido a mais
    expect(registroCompativel(registro({ pedidos_ids: ["p1", "p2"] }), cotacao, [pedido()])).toBe(false); // pedido a menos
    expect(registroCompativel(registro(), cotacao, [pedido({ id: "p9" })])).toBe(false); // outro pedido
    expect(registroCompativel(registro(), cotacao, [pedido({ total: 180 })])).toBe(false); // valor alterado
    expect(registroCompativel(registro(), cotacao, [])).toBe(false);
  });
});

describe("valores do registro", () => {
  it("apresenta exatamente o que foi gravado, com valores numéricos em texto", () => {
    const r = registro({ custo_medio: "220.86" as any, total_comparado: "173.82" as any, economia: "47.04" as any, percentual: "21.30" as any });
    expect(economiaDoRegistro(r)).toEqual({ custoMedio: 220.86, totalComparado: 173.82, economia: 47.04, percentual: 21.3, acimaDaMedia: false, situacao: "economia", itensComparados: 2, itensSemMedia: 0 });
  });

  it("negativo, neutro e sem base preservam a situação; sem base nunca vira R$ 0,00 de economia", () => {
    expect(economiaDoRegistro(registro({ situacao: "acima", economia: -50, percentual: -33.33 }))).toMatchObject({ situacao: "acima", acimaDaMedia: true, economia: -50, percentual: -33.33 });
    expect(economiaDoRegistro(registro({ situacao: "neutro", economia: 0, percentual: 0 }))).toMatchObject({ situacao: "neutro", economia: 0, percentual: 0 });
    expect(economiaDoRegistro(registro({ situacao: "sem-base", cobertura: "sem-base", custo_medio: null, total_comparado: null, economia: null, percentual: null, itens_comparados: 0, itens_sem_media: 2 })))
      .toMatchObject({ situacao: "sem-base", percentual: null, itensSemMedia: 2 });
  });
});

describe("leitura", () => {
  it("falha na leitura dos registros não lança: volta vazio", async () => {
    respostas.cotacao_economias = { data: null, error: { message: "permission denied" } };
    expect(await carregarRegistrosEconomia(["c1"])).toEqual([]);
  });

  it("compra finalizada com registro válido usa o valor congelado e não lê os preços atuais", async () => {
    respostas.cotacao_economias = { data: [registro()], error: null };
    const e = await carregarEconomiaDaCotacao(cotacao, [pedido()]);
    expect(e).toMatchObject({ origem: "congelada", economia: 47.04, percentual: 21.3, custoMedio: 220.86, totalComparado: 173.82 });
    expect(lidas).toEqual(["cotacao_economias"]);
  });

  const produtos = [{ id: "r1", nome: "Limpa Estofado 300 ml" }, { id: "r2", nome: "Painel Led 24W" }];
  const precos = [["r1", 4.99], ["r1", 9.39], ["r1", 9.39], ["r2", 18.99], ["r2", 21.45], ["r2", 22.45]].map(([cotacao_produto_id, preco]) => ({ cotacao_produto_id, preco }));

  it("compra antiga, sem registro, é calculada na hora e identificada assim", async () => {
    respostas.cotacao_produtos = { data: produtos, error: null };
    respostas.precos = { data: precos, error: null };
    const e = await carregarEconomiaDaCotacao(cotacao, [pedido()]);
    expect(e).toMatchObject({ origem: "calculada", economia: 47.04, percentual: 21.3 });
  });

  it("falha na leitura do registro ou registro incompatível caem no cálculo na hora, nunca como congelado", async () => {
    respostas.cotacao_produtos = { data: produtos, error: null };
    respostas.precos = { data: precos, error: null };
    respostas.cotacao_economias = { data: null, error: { message: "timeout" } };
    expect((await carregarEconomiaDaCotacao(cotacao, [pedido()])).origem).toBe("calculada");
    respostas.cotacao_economias = { data: [registro({ economia: 999, pedidos_ids: ["outro"] })], error: null };
    expect(await carregarEconomiaDaCotacao(cotacao, [pedido()])).toMatchObject({ origem: "calculada", economia: 47.04 });
  });

  it("cotação reaberta usa o cálculo atual e nem consulta os registros", async () => {
    respostas.cotacao_economias = { data: [registro()], error: null };
    respostas.cotacao_produtos = { data: produtos, error: null };
    respostas.precos = { data: precos.map((p) => ({ ...p, preco: Number(p.preco) * 3 })), error: null };
    const e = await carregarEconomiaDaCotacao({ id: "c1", status: "ativa", finalizada_at: null }, [pedido()]);
    expect(e.origem).toBe("atual");
    expect(e.economia).toBe(488.76);
    expect(lidas).not.toContain("cotacao_economias");
  });
});
