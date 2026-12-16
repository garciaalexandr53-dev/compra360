import { describe, it, expect, beforeEach } from "vitest";
import { sugerirRemanejo, aplicarRemanejos, type Scenario } from "./scenarios";
import { carregarRemanejos, salvarRemanejos, semRemanejosDaOrigem, destinosDosRemanejos } from "./remanejos";

const item = (cpId: string, fornecedorId: string, preco: number, quantidade = 10) => ({
  cpId, fornecedorId, preco, quantidade, fator: 1, produto: cpId, embalagem: "un", total: preco * quantidade,
});
const forn = (id: string, pedidoMinimo: number, items: ReturnType<typeof item>[]) => {
  const total = items.reduce((s, i) => s + i.total, 0);
  return { fornecedorId: id, fornecedorNome: id, items, total, pedidoMinimo, minimoOk: pedidoMinimo <= 0 || total >= pedidoMinimo };
};

// MUF abaixo do mínimo (58 de 300). ONIZ e ESM têm pedido; FORA cotou mas não tem pedido.
const base = (): Scenario => {
  const fornecedores = [
    forn("ONIZ", 100, [item("a", "ONIZ", 20)]),          // 200 — mínimo ok
    forn("ESM", 200, [item("b", "ESM", 15)]),            // 150 — abaixo do mínimo
    forn("MUF", 300, [item("c", "MUF", 5.8), item("d", "MUF", 3)]),
  ];
  return {
    id: "consolidado", nome: "Menos fornecedores", descricao: "", icon: "",
    fornecedores, totalGeral: fornecedores.reduce((s, f) => s + f.total, 0),
    diffVsBaseline: 0, semPreco: 0, numFornecedores: 3,
  };
};

const precos = [
  { cotacao_produto_id: "c", fornecedor_id: "MUF", preco: 5.8 },
  { cotacao_produto_id: "c", fornecedor_id: "FORA", preco: 5.9 }, // mais barato, mas sem pedido
  { cotacao_produto_id: "c", fornecedor_id: "ESM", preco: 6.0 },  // mais barato que ONIZ, mas abaixo do mínimo
  { cotacao_produto_id: "c", fornecedor_id: "ONIZ", preco: 6.5 },
  { cotacao_produto_id: "d", fornecedor_id: "MUF", preco: 3 },    // ninguém mais cotou
];

describe("remanejar para o 2º colocado", () => {
  it("passa o item para o menor preço entre quem já tem pedido e bateu o mínimo", () => {
    const s = sugerirRemanejo(base(), "MUF", precos);
    expect(s.movimentos).toHaveLength(1);
    expect(s.movimentos[0]).toMatchObject({ cpId: "c", destinoId: "ONIZ", precoNovo: 6.5 });
    expect(s.movimentos[0].custoExtra).toBeCloseTo(7); // (6,50 - 5,80) x 10
    expect(s.custoExtraTotal).toBeCloseTo(7);
  });

  it("nunca sugere fornecedor que não tem pedido no fechamento", () => {
    const s = sugerirRemanejo(base(), "MUF", precos);
    expect(s.movimentos.some((m) => m.destinoId === "FORA")).toBe(false);
  });

  it("usa fornecedor abaixo do mínimo só quando não há outro, e avisa", () => {
    const semOniz = precos.filter((p) => !(p.cotacao_produto_id === "c" && p.fornecedor_id === "ONIZ"));
    const s = sugerirRemanejo(base(), "MUF", semOniz);
    expect(s.movimentos[0].destinoId).toBe("ESM");
    expect(s.destinos[0]).toMatchObject({ fornecedorId: "ESM", totalAntes: 150, totalDepois: 210, abaixoMinimo: false });
  });

  it("item sem outro preço fica com o fornecedor original", () => {
    const s = sugerirRemanejo(base(), "MUF", precos);
    expect(s.semAlternativa).toEqual([{ cpId: "d", produto: "d" }]);
    const novo = aplicarRemanejos(base(), { c: "ONIZ" }, precos);
    expect(novo.fornecedores.find((f) => f.fornecedorId === "MUF")?.items.map((i) => i.cpId)).toEqual(["d"]);
  });

  it("recalcula totais e mínimos sem mudar quantidades", () => {
    const antes = base();
    const novo = aplicarRemanejos(antes, { c: "ONIZ" }, precos);
    const oniz = novo.fornecedores.find((f) => f.fornecedorId === "ONIZ")!;
    expect(oniz.total).toBeCloseTo(265); // 200 + 6,50 x 10
    expect(oniz.items.find((i) => i.cpId === "c")).toMatchObject({ quantidade: 10, preco: 6.5 });
    expect(novo.fornecedores.find((f) => f.fornecedorId === "MUF")!.total).toBeCloseTo(30);
    expect(novo.totalGeral).toBeCloseTo(antes.totalGeral + 7);
    expect(novo.diffVsBaseline).toBeCloseTo(7);
  });

  it("fornecedor que ficou sem itens sai do fechamento", () => {
    const todos = [...precos, { cotacao_produto_id: "d", fornecedor_id: "ONIZ", preco: 3.2 }];
    const novo = aplicarRemanejos(base(), { c: "ONIZ", d: "ONIZ" }, todos);
    expect(novo.fornecedores.map((f) => f.fornecedorId)).not.toContain("MUF");
    expect(novo.numFornecedores).toBe(2);
  });

  it("ignora remanejo para destino sem preço ou fora do fechamento", () => {
    const antes = base();
    expect(aplicarRemanejos(antes, { d: "ONIZ", c: "FORA" }, precos)).toBe(antes);
  });
});

describe("memória dos remanejos", () => {
  beforeEach(() => localStorage.clear());

  it("é separada por cotação", () => {
    salvarRemanejos("cot-1", { c: { origem: "MUF", destino: "ONIZ" } });
    expect(carregarRemanejos("cot-1")).toEqual({ c: { origem: "MUF", destino: "ONIZ" } });
    expect(carregarRemanejos("cot-2")).toEqual({});
  });

  it("desfazer remove só os itens daquele fornecedor", () => {
    const r = { c: { origem: "MUF", destino: "ONIZ" }, b: { origem: "ESM", destino: "ONIZ" } };
    expect(destinosDosRemanejos(semRemanejosDaOrigem(r, "MUF"))).toEqual({ b: "ONIZ" });
  });
});
