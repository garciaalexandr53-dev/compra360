import { describe, it, expect } from "vitest";
import { scenarioConsolidado, contarFornecedoresComPrecoValido } from "./scenarios";

type Preco = [cp: string, fornecedor: string, preco: number];

const cp = (id: string, quantidade = 10, fator = 1) => ({ id, produtoNome: `Produto ${id}`, embalagem: "UN", quantidade, fator });

function rodar(
  produtos: ReturnType<typeof cp>[],
  precos: Preco[],
  minimos: Record<string, number>
) {
  const priceMap: Record<string, { cpId: string; fornecedorId: string; preco: number }[]> = {};
  for (const [cpId, fornecedorId, preco] of precos) (priceMap[cpId] ||= []).push({ cpId, fornecedorId, preco });
  for (const lista of Object.values(priceMap)) lista.sort((a, b) => a.preco - b.preco);
  const fornecedorMap: Record<string, { id: string; nome: string; pedido_minimo: number }> = {};
  for (const [, f] of precos) fornecedorMap[f] = { id: f, nome: `Fornecedor ${f}`, pedido_minimo: minimos[f] || 0 };
  const baseline = produtos.reduce((s, p) => s + (priceMap[p.id]?.[0]?.preco || 0) * p.quantidade * p.fator, 0);
  const scenario = scenarioConsolidado(produtos, priceMap, fornecedorMap, baseline)!;
  expect(scenario).not.toBeNull();
  return scenario;
}

const nomes = (s: ReturnType<typeof rodar>) => s.fornecedores.map((f) => f.fornecedorNome).sort();
const eliminados = (s: ReturnType<typeof rodar>) => s.cascadeResult!.discardDetails.map((d) => d.fornecedorNome).sort();
const itensDe = (s: ReturnType<typeof rodar>) =>
  s.fornecedores.flatMap((f) => f.items.map((i) => ({ fornecedor: f.fornecedorNome, ...i })));

/**
 * Base comum: C tem 1 item com preço próximo do de A, então a primeira etapa
 * elimina C (c1 vai para A). Isso habilita a etapa de pedido mínimo.
 * A fica com a1, a2, a3 e c1 — grande o suficiente para não ser consolidado.
 */
const baseProdutos = [cp("a1"), cp("a2"), cp("a3"), cp("c1")];
const basePrecos: Preco[] = [
  ["a1", "A", 10], ["a2", "A", 10], ["a3", "A", 10],
  ["c1", "C", 10], ["c1", "A", 10.2],
];

describe("Menos Fornecedores — etapa de pedido mínimo", () => {
  it("fornecedor sem alternativa de realocação segue ativo, com pendência e sem descarte falso", () => {
    // M tem 3 itens exclusivos (ninguém mais cotou) e não atinge o mínimo.
    const s = rodar(
      [...baseProdutos, cp("m1"), cp("m2"), cp("m3")],
      [...basePrecos, ["m1", "M", 5], ["m2", "M", 5], ["m3", "M", 5]],
      { M: 500 }
    );
    expect(nomes(s)).toEqual(["Fornecedor A", "Fornecedor M"]);
    expect(eliminados(s)).toEqual(["Fornecedor C"]);
    expect(s.cascadeResult!.fornecedoresDescartados).toBe(1);
    expect(s.cascadeResult!.pullDetails).toHaveLength(1);
    const m = s.fornecedores.find((f) => f.fornecedorNome === "Fornecedor M")!;
    expect(m.minimoOk).toBe(false);
    expect(m.items).toHaveLength(3);
  });

  it("fornecedor com realocação completa é eliminado uma vez e fica sem produtos", () => {
    const s = rodar(
      [...baseProdutos, cp("m1"), cp("m2"), cp("m3")],
      [...basePrecos, ["m1", "M", 5], ["m2", "M", 5], ["m3", "M", 5], ["m1", "A", 9], ["m2", "A", 9], ["m3", "A", 9]],
      { M: 500 }
    );
    expect(nomes(s)).toEqual(["Fornecedor A"]);
    expect(eliminados(s)).toEqual(["Fornecedor C", "Fornecedor M"]);
    const m = s.cascadeResult!.discardDetails.find((d) => d.fornecedorNome === "Fornecedor M")!;
    expect(m.itensRealocados).toBe(3);
    expect(m.motivo).toContain("pedido mínimo");
    expect(s.cascadeResult!.pullDetails).toHaveLength(4);
    expect(s.cascadeResult!.fornecedoresFinais).toBe(1);
  });

  it("realocação apenas parcial não é aplicada: nenhum item sai do fornecedor", () => {
    // m1 e m2 têm alternativa em A; m3 é exclusivo de M.
    const s = rodar(
      [...baseProdutos, cp("m1"), cp("m2"), cp("m3")],
      [...basePrecos, ["m1", "M", 5], ["m2", "M", 5], ["m3", "M", 5], ["m1", "A", 9], ["m2", "A", 9]],
      { M: 500 }
    );
    const m = s.fornecedores.find((f) => f.fornecedorNome === "Fornecedor M")!;
    expect(m.items.map((i) => i.cpId).sort()).toEqual(["m1", "m2", "m3"]);
    expect(m.items.every((i) => i.preco === 5)).toBe(true);
    expect(m.minimoOk).toBe(false);
    expect(eliminados(s)).toEqual(["Fornecedor C"]);
    expect(s.cascadeResult!.pullDetails.some((p) => p.fornecedorOrigem === "Fornecedor M")).toBe(false);
    expect(s.cascadeResult!.custoExtraTotal).toBeCloseTo(s.diffVsBaseline, 2);
  });

  it("não duplica descartes e os identifica pelo id do fornecedor", () => {
    const s = rodar(
      [...baseProdutos, cp("m1"), cp("m2"), cp("m3")],
      [...basePrecos, ["m1", "M", 5], ["m2", "M", 5], ["m3", "M", 5]],
      { M: 500 }
    );
    const ids = s.cascadeResult!.discardDetails.map((d) => d.fornecedorId);
    expect(ids).toEqual(["C"]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(s.cascadeResult!.fornecedoresDescartados).toBe(ids.length);
    // Quem foi eliminado não aparece mais entre os pedidos.
    expect(s.fornecedores.some((f) => ids.includes(f.fornecedorId))).toBe(false);
  });

  it("fornecedor ativo sem realocação continua podendo receber itens de outro", () => {
    // M (preso, abaixo do mínimo) é a única alternativa para o item de N.
    // N também está abaixo do mínimo e deve ser eliminado, com o item indo para M.
    const s = rodar(
      [...baseProdutos, cp("m1"), cp("m2"), cp("m3"), cp("n1"), cp("n2"), cp("n3")],
      [
        ...basePrecos,
        ["m1", "M", 5], ["m2", "M", 5], ["m3", "M", 5],
        ["n1", "N", 4], ["n2", "N", 4], ["n3", "N", 4],
        ["n1", "M", 6], ["n2", "M", 6], ["n3", "M", 6],
      ],
      { M: 100000, N: 500 }
    );
    expect(eliminados(s)).toEqual(["Fornecedor C", "Fornecedor N"]);
    expect(nomes(s)).toEqual(["Fornecedor A", "Fornecedor M"]);
    const m = s.fornecedores.find((f) => f.fornecedorNome === "Fornecedor M")!;
    expect(m.items).toHaveLength(6);
    expect(m.minimoOk).toBe(false);
  });

  it("encerra as rodadas assim que nada mais muda", () => {
    const preso = rodar(
      [...baseProdutos, cp("m1"), cp("m2"), cp("m3")],
      [...basePrecos, ["m1", "M", 5], ["m2", "M", 5], ["m3", "M", 5]],
      { M: 500 }
    );
    // Uma rodada: constata que não há o que mover e para.
    expect(preso.cascadeResult!.iteracoesPedidoMinimo).toBe(1);

    const resolvido = rodar(
      [...baseProdutos, cp("m1"), cp("m2"), cp("m3")],
      [...basePrecos, ["m1", "M", 5], ["m2", "M", 5], ["m3", "M", 5], ["m1", "A", 9], ["m2", "A", 9], ["m3", "A", 9]],
      { M: 500 }
    );
    // Uma rodada elimina M, a seguinte confirma que não há mais pendências.
    expect(resolvido.cascadeResult!.iteracoesPedidoMinimo).toBe(2);
  });

  it("preserva quantidades e a integridade dos pedidos", () => {
    const produtos = [cp("a1", 3, 12), cp("a2", 7), cp("a3", 2, 6), cp("c1", 5, 24), cp("m1", 4, 12), cp("m2", 9), cp("m3", 1, 6)];
    const s = rodar(
      produtos,
      [...basePrecos, ["m1", "M", 5], ["m2", "M", 5], ["m3", "M", 5], ["m1", "A", 9], ["m2", "A", 9]],
      { M: 5000 }
    );
    const itens = itensDe(s);
    // Cada produto aparece exatamente uma vez, com a quantidade e o fator pedidos.
    expect(itens.map((i) => i.cpId).sort()).toEqual(produtos.map((p) => p.id).sort());
    for (const p of produtos) {
      const item = itens.find((i) => i.cpId === p.id)!;
      expect(item.quantidade).toBe(p.quantidade);
      expect(item.fator).toBe(p.fator);
      expect(item.total).toBeCloseTo(item.preco * p.quantidade * p.fator, 6);
    }
    for (const f of s.fornecedores) {
      expect(f.total).toBeCloseTo(f.items.reduce((t, i) => t + i.total, 0), 6);
    }
    expect(s.totalGeral).toBeCloseTo(s.fornecedores.reduce((t, f) => t + f.total, 0), 6);
    expect(s.numFornecedores).toBe(s.fornecedores.length);
  });
});

describe("fornecedores com preços válidos", () => {
  it("conta só convidados com preço maior que zero em produto da cotação", () => {
    const total = contarFornecedoresComPrecoValido(
      [{ id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }],
      [{ id: "p1" }, { id: "p2" }],
      [
        { cotacao_produto_id: "p1", fornecedor_id: "A", preco: 10 },
        { cotacao_produto_id: "p2", fornecedor_id: "A", preco: 12 },
        { cotacao_produto_id: "p1", fornecedor_id: "B", preco: 0 },
        { cotacao_produto_id: "p1", fornecedor_id: "C", preco: null },
        { cotacao_produto_id: "outro", fornecedor_id: "D", preco: 9 },
        { cotacao_produto_id: "p1", fornecedor_id: "X", preco: 9 },
      ]
    );
    expect(total).toBe(1);
  });
});
