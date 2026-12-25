import { describe, expect, it, vi } from "vitest";
import { avaliarLote, classificar } from "../../scripts/cotacao-inteligente-2b/funcao/submit-precos/avaliacaoLote";
import { tratarEnvio } from "../../scripts/cotacao-inteligente-2b/funcao/submit-precos/handler";
import { avaliarPreco } from "./avaliarPreco";
const A = "10000000-0000-4000-8000-000000000001";
const B = "20000000-0000-4000-8000-000000000002";
const C = "30000000-0000-4000-8000-000000000003";
const cors = { "Access-Control-Allow-Origin": "*" };
const ref = (id = A, proprio: number | null = 10, mediana: number | null = 10, fator = 12) =>
  ({ cotacao_produto_id: id, preco_proprio: proprio, mediana, fator_embalagem: fator });
const req = (body: unknown) => new Request("https://teste.invalid", { method: "POST", body: JSON.stringify(body) });

function cliente(op: { token?: boolean; refs?: unknown[]; refErro?: boolean; upsertErro?: string; cps?: unknown[]; links?: unknown[]; cap?: number } = {}) {
  const upsert = vi.fn().mockResolvedValue({ error: op.upsertErro ? { code: op.upsertErro, message: "sigilo 333.33" } : null });
  const consulta = (dados: unknown[], error: unknown = null) => {
    let inicio = 0, fim = 199;
    const q: any = { select: () => q, in: () => q, eq: () => q, order: () => q, upsert,
      range: (i: number, f: number) => { inicio = i; fim = Math.min(f, i + (op.cap ?? 200) - 1); return q; },
      then: (resolve: any) => Promise.resolve({ data: dados.slice(inicio, fim + 1), error, count: dados.length }).then(resolve) };
    return q;
  };
  const rpc = vi.fn((nome: string, _args?: unknown, _options?: unknown) => {
    if (nome === "get_supplier_id_from_token") return Promise.resolve({ data: op.token === false ? null : "fornecedor1", error: null });
    if (nome === "_ci_referencias") return consulta(op.refs ?? [ref()], op.refErro ? { code: "42883", message: "sigilo 333.33" } : null);
    return Promise.resolve({ data: null, error: null });
  });
  const from = vi.fn((table: string) => consulta(table === "cotacao_produtos"
    ? op.cps ?? [{ id: A, cotacao_id: "cotacao1", cotacoes: { prazo_resposta: null } }]
    : op.links ?? [{ cotacao_id: "cotacao1" }]));
  return { rpc, from, upsert };
}

describe("Etapa 2B — avaliação de lote confidencial", () => {
  it.each([90, 120, 150])("25%%: embalagem, preço digitado %s, sem divisão do histórico", (p) => {
    expect(avaliarLote([{ cotacao_produto_id: A, preco: p }], [ref()])).toEqual([
      { cotacao_produto_id: A, tipo: "embalagem", ajuste_disponivel: true },
    ]);
  });
  it.each([100, 1000, 1, 0.1])("decimal 10/100 para cima/baixo: %s", (p) => {
    expect(avaliarLote([{ cotacao_produto_id: A, preco: p }], [ref(A, 10, null, 1)])[0]?.tipo).toBe("decimal");
  });
  it.each([8, 12])("mantém o limite genérico de 20%%: %s não alerta", (p) => {
    expect(avaliarLote([{ cotacao_produto_id: A, preco: p }], [ref()])).toEqual([]);
  });
  it("fora dos 25%, não oferece ajuste de embalagem", () => {
    expect(avaliarLote([{ cotacao_produto_id: A, preco: 150.12 }], [ref()])[0]).toEqual({ cotacao_produto_id: A, tipo: "conferir", ajuste_disponivel: false });
  });
  it("mediana confidencial: mesmo embalagem/decimal viram só aviso genérico", () => {
    for (const p of [120, 1000, 0.1, 30]) {
      const a = avaliarLote([{ cotacao_produto_id: A, preco: p }], [ref(A, null, 10)]);
      expect(a).toEqual([{ cotacao_produto_id: A, tipo: "conferir", ajuste_disponivel: false }]);
      expect(JSON.stringify(a)).not.toMatch(/mediana|preco|percent|direc|referencia|333/);
    }
  });
  it("histórico próprio normal não esconde divergência da mediana", () => {
    expect(avaliarLote([{ cotacao_produto_id: A, preco: 10 }], [ref(A, 10, 100)]))
      .toEqual([{ cotacao_produto_id: A, tipo: "conferir", ajuste_disponivel: false }]);
  });
  it("sem referência, mantém as salvaguardas 1 a 999; zeros e negativos não alertam", () => {
    expect(avaliarLote([0, -1, 1, 999].map((preco) => ({ cotacao_produto_id: A, preco })), [])).toEqual([]);
    expect(avaliarLote([{ cotacao_produto_id: A, preco: .99 }, { cotacao_produto_id: B, preco: 1000 }], []).map((a) => a.tipo)).toEqual(["conferir", "conferir"]);
  });
  it("avalia em lote somente os itens enviados, sem alterar valores", () => {
    const precos = [{ cotacao_produto_id: A, preco: 120 }, { cotacao_produto_id: B, preco: 10 }, { cotacao_produto_id: C, preco: 0 }];
    expect(avaliarLote(precos, [ref(), ref(B), ref(C)])).toHaveLength(1);
    expect(precos.map((p) => p.preco)).toEqual([120, 10, 0]);
  });
  it("paridade com as regras locais aprovadas na Etapa 2A", () => {
    for (const fator of [1, 6, 10, 12, 100]) {
      for (const p of [0.1, 1, 7.99, 8, 10, 12, 12.01, 30, 90, 100, 120, 150, 150.12, 1000]) {
        const local = avaliarPreco(p, 10, "proprio", fator);
        expect(classificar(p, 10, fator)).toBe(local.alerta ? local.tipo ?? "conferir" : null);
      }
    }
  });
});

describe("Etapa 2B — envio simulado, compatibilidade e contrato 2C", () => {
  it("envio legado grava valor digitado e só acrescenta alertas seguros", async () => {
    const db = cliente();
    const r = await tratarEnvio(req({ token: "token", prices: [{ cotacao_produto_id: A, preco: 120 }] }), db, cors);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ success: true, count: 1, versao: 1, avaliacao_disponivel: true, alertas: [{ cotacao_produto_id: A, tipo: "embalagem", ajuste_disponivel: true }] });
    expect(db.upsert).toHaveBeenCalledWith([{ cotacao_produto_id: A, fornecedor_id: "fornecedor1", preco: 120 }], { onConflict: "cotacao_produto_id,fornecedor_id" });
    expect(db.rpc.mock.calls.filter(([n]) => n === "_ci_referencias")).toHaveLength(1);
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
  it("mediana e histórico não aparecem na resposta de envio", async () => {
    const db = cliente({ refs: [ref(A, null, 10)] });
    const r = await tratarEnvio(req({ token: "token", prices: [{ cotacao_produto_id: A, preco: 120 }] }), db, cors);
    expect(await r.json()).toEqual({ success: true, count: 1, versao: 1, avaliacao_disponivel: true, alertas: [{ cotacao_produto_id: A, tipo: "conferir", ajuste_disponivel: false }] });
  });
  it("modo validar prepara a Etapa 2C, sem gravar nem contar skip", async () => {
    const db = cliente();
    const r = await tratarEnvio(req({ token: "token", modo: "validar", skip_cnpj_pendente: true, prices: [{ cotacao_produto_id: A, preco: 120 }] }), db, cors);
    expect((await r.json()).validado).toBe(true);
    expect(db.upsert).not.toHaveBeenCalled();
    expect(db.rpc.mock.calls.some(([n]) => n === "registrar_skip_cnpj")).toBe(false);
  });
  it("sem itens: grava zero e não consulta referências", async () => {
    const db = cliente();
    const r = await tratarEnvio(req({ token: "token", prices: [{ cotacao_produto_id: A, preco: 0 }] }), db, cors);
    expect((await r.json()).alertas).toEqual([]);
    expect(db.upsert).toHaveBeenCalled();
    expect(db.rpc.mock.calls.some(([n]) => n === "_ci_referencias")).toBe(false);
  });
  it("falha das referências não bloqueia nem vaza informações", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const db = cliente({ refErro: true });
      const r = await tratarEnvio(req({ token: "token", prices: [{ cotacao_produto_id: A, preco: 120 }] }), db, cors);
      expect(await r.json()).toEqual({ success: true, count: 1, versao: 1, avaliacao_disponivel: false, alertas: [] });
      expect(db.upsert).toHaveBeenCalled();
    } finally { vi.restoreAllMocks(); }
  });
  it("token inválido é recusado antes das consultas e gravação", async () => {
    const db = cliente({ token: false });
    const r = await tratarEnvio(req({ token: "invalido", prices: [{ cotacao_produto_id: A, preco: 12 }] }), db, cors);
    expect(r.status).toBe(403); expect(db.from).not.toHaveBeenCalled();
  });
  it("prazo vencido não consulta referências nem grava", async () => {
    const db = cliente({ cps: [{ id: A, cotacao_id: "cotacao1", cotacoes: { prazo_resposta: "2000-01-01T00:00:00Z" } }] });
    const r = await tratarEnvio(req({ token: "token", prices: [{ cotacao_produto_id: A, preco: 12 }] }), db, cors);
    expect(r.status).toBe(403); expect(db.upsert).not.toHaveBeenCalled();
    expect(db.rpc.mock.calls.some(([n]) => n === "_ci_referencias")).toBe(false);
  });
  it("item de outra loja sem vínculo não é avaliado nem gravado", async () => {
    const db = cliente({ cps: [{ id: A, cotacao_id: "cotacao1", cotacoes: {} }, { id: B, cotacao_id: "outraLoja", cotacoes: {} }], refs: [ref(), ref(B)] });
    const r = await tratarEnvio(req({ token: "token", prices: [{ cotacao_produto_id: A, preco: 120 }, { cotacao_produto_id: B, preco: 120 }] }), db, cors);
    expect((await r.json()).count).toBe(1);
    expect(db.upsert.mock.calls[0][0]).toHaveLength(1);
    expect(db.rpc.mock.calls.find(([n]) => n === "_ci_referencias")?.[1]).toEqual({ _fornecedor_id: "fornecedor1", _cp_ids: [A] });
  });
  it("lote truncado pela API continua até buscar todos os itens e referências", async () => {
    const ids = [A, B, C];
    const db = cliente({ cap: 1, cps: ids.map((id) => ({ id, cotacao_id: "cotacao1", cotacoes: {} })), refs: ids.map((id) => ref(id)) });
    const r = await tratarEnvio(req({ token: "token", prices: ids.map((cotacao_produto_id) => ({ cotacao_produto_id, preco: 120 })) }), db, cors);
    const data = await r.json();
    expect(data.count).toBe(3); expect(data.alertas.map((a: any) => a.cotacao_produto_id)).toEqual(ids);
    expect(db.upsert.mock.calls[0][0]).toHaveLength(3);
    expect(db.rpc.mock.calls.filter(([n]) => n === "_ci_referencias")).toHaveLength(3);
  });
  it("C360F concorrente mantém o código e aviso, sem resposta de preços/medianas", async () => {
    const db = cliente({ upsertErro: "C360F" });
    const r = await tratarEnvio(req({ token: "token", prices: [{ cotacao_produto_id: A, preco: 120 }] }), db, cors);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "Esta cotação já foi finalizada e não está mais aceitando preços.", code: "C360F" });
  });
  it.each([null, { token: "token", prices: [] }, { token: "token", prices: [{ cotacao_produto_id: "nao-uuid", preco: 1 }] },
    { token: "token", prices: [{ cotacao_produto_id: A, preco: -1 }] }, { token: "token", modo: "x", prices: [{ cotacao_produto_id: A, preco: 1 }] },
    { token: "token", skip_cnpj_pendente: "true", prices: [{ cotacao_produto_id: A, preco: 1 }] },
    { token: "token", prices: [{ cotacao_produto_id: A, preco: 1 }, { cotacao_produto_id: A, preco: 2 }] },
  ])("entrada inválida é recusada sem consulta: %j", async (body) => {
    const db = cliente(); const r = await tratarEnvio(req(body), db, cors);
    expect(r.status).toBe(400); expect(db.rpc).not.toHaveBeenCalled(); expect(r.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
});
