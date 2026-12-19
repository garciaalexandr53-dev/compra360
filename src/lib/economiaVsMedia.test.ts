import { describe, expect, it } from "vitest";
import { apresentarEconomia, calcularEconomia, calcularEconomiaVsMedia, mediasPorProduto } from "./economiaVsMedia";
import type { Scenario, ScenarioItem } from "./scenarios";

const item = (cpId: string, quantidade: number, fator: number, preco: number, fornecedorId = "A"): ScenarioItem =>
  ({ produto: cpId, embalagem: "CX", quantidade, fator, preco, total: preco * quantidade * fator, cpId, fornecedorId });

const cenario = (items: ScenarioItem[]): Scenario => ({
  id: "teste", nome: "Teste", descricao: "", icon: "", diffVsBaseline: 0, semPreco: 0,
  totalGeral: items.reduce((s, i) => s + i.total, 0), numFornecedores: 1,
  fornecedores: [{ fornecedorId: "A", fornecedorNome: "A", items, total: 0, minimoOk: true, pedidoMinimo: 0 }],
});

const precos = [
  { cotacao_produto_id: "arroz", preco: 5 },
  { cotacao_produto_id: "arroz", preco: 7 },
  { cotacao_produto_id: "arroz", preco: null },
  { cotacao_produto_id: "arroz", preco: 0 },
  { cotacao_produto_id: "sal", preco: 3 },
  { cotacao_produto_id: "sal", preco: 5 },
];

describe("economia vs. média por estratégia", () => {
  it("usa a média simples dos preços válidos, ignorando vazios e zerados", () => {
    const medias = mediasPorProduto(precos);
    expect(medias.get("arroz")).toBe(6);
    expect(medias.get("sal")).toBe(4);
  });

  it("aplica a média à quantidade e ao fator de embalagem do cenário", () => {
    // 2 cx c/12 a R$ 5 = 120; média R$ 6 × 24 un = 144
    const r = calcularEconomiaVsMedia(cenario([item("arroz", 2, 12, 5)]), mediasPorProduto(precos));
    expect(r.custoMedio).toBe(144);
    expect(r.economia).toBe(24);
    expect(r.acimaDaMedia).toBe(false);
  });

  it("recalcula a base quando a quantidade do cenário é ajustada, em vez de usar a original", () => {
    const medias = mediasPorProduto(precos);
    const original = calcularEconomiaVsMedia(cenario([item("arroz", 2, 12, 5)]), medias);
    const ajustado = calcularEconomiaVsMedia(cenario([item("arroz", 5, 12, 5)]), medias);
    // 5 cx: compra 300, média 360. Com a base antiga (144) daria -156 e seria mascarado como zero.
    expect(ajustado.custoMedio).toBe(360);
    expect(ajustado.economia).toBe(60);
    expect(ajustado.economia).toBeGreaterThan(original.economia);
  });

  it("não mascara resultado negativo: sinaliza compra acima da média", () => {
    const r = calcularEconomiaVsMedia(cenario([item("arroz", 1, 1, 7), item("sal", 2, 1, 5)]), mediasPorProduto(precos));
    expect(r.economia).toBe(-3);
    expect(r.acimaDaMedia).toBe(true);
  });

  it("deixa fora da conta e sinaliza o item sem preço médio válido, sem inventar valor", () => {
    const r = calcularEconomiaVsMedia(cenario([item("arroz", 1, 1, 5), item("feijao", 3, 1, 8)]), mediasPorProduto(precos));
    expect(r.itensSemMedia).toBe(1);
    expect(r.custoMedio).toBe(6);
    expect(r.totalComparado).toBe(5);
    expect(r.economia).toBe(1);
  });

  it("exige dois preços válidos: produto com um só preço fica sem média e fora dos dois lados", () => {
    const medias = mediasPorProduto([...precos, { cotacao_produto_id: "oleo", preco: 9 }]);
    expect(medias.has("oleo")).toBe(false);
    const r = calcularEconomia([{ cpId: "arroz", quantidade: 1, fator: 1, total: 5 }, { cpId: "oleo", quantidade: 10, fator: 1, total: 90 }], medias);
    expect(r).toMatchObject({ custoMedio: 6, totalComparado: 5, economia: 1, itensComparados: 1, itensSemMedia: 1 });
  });

  it("na Análise, a média considera só os fornecedores participantes da cotação", () => {
    const linhas = [
      { cotacao_produto_id: "arroz", fornecedor_id: "A", preco: 5 },
      { cotacao_produto_id: "arroz", fornecedor_id: "B", preco: 7 },
      { cotacao_produto_id: "arroz", fornecedor_id: "REMOVIDO", preco: 30 },
    ];
    expect(mediasPorProduto(linhas).get("arroz")).toBe(14);
    expect(mediasPorProduto(linhas, new Set(["A", "B"])).get("arroz")).toBe(6);
    // Removido deixa só um preço participante: sem base, em vez de média inflada.
    expect(mediasPorProduto(linhas, new Set(["A"])).has("arroz")).toBe(false);
  });

  it("caso de referência: R$ 173,82 pagos, R$ 220,86 pela média, R$ 47,04 e 21,30%", () => {
    const medias = mediasPorProduto([
      { cotacao_produto_id: "limpa", preco: 4.99 }, { cotacao_produto_id: "limpa", preco: 5.89 }, { cotacao_produto_id: "limpa", preco: 12.89 },
      { cotacao_produto_id: "painel", preco: 18.99 }, { cotacao_produto_id: "painel", preco: 19.91 }, { cotacao_produto_id: "painel", preco: 23.99 },
    ]);
    const r = calcularEconomia([
      { cpId: "limpa", quantidade: 1, fator: 12, total: 59.88 },
      { cpId: "painel", quantidade: 6, fator: 1, total: 113.94 },
    ], medias);
    expect(r).toMatchObject({ totalComparado: 173.82, custoMedio: 220.86, economia: 47.04, percentual: 21.3, situacao: "economia" });
    const ap = apresentarEconomia(r);
    expect(ap.valor.replace(/\u00a0/g, " ")).toBe("R$ 47,04");
    expect(ap.percentual).toBe("21,30% abaixo da média");
    expect(ap.classe).toContain("--success");
    expect(ap.cobertura).toBeNull();
  });

  it("diferencia acima da média, neutro e ausência de base, sem zerar nem inventar valor", () => {
    const medias = mediasPorProduto(precos);
    const acima = apresentarEconomia(calcularEconomia([{ cpId: "arroz", quantidade: 1, fator: 1, total: 7.5 }], medias));
    expect(acima.situacao).toBe("acima");
    expect(acima.valor.replace(/\u00a0/g, " ")).toBe("+ R$ 1,50");
    expect(acima.percentual).toBe("25,00% acima da média");
    expect(acima.classe).toContain("--warning");

    const neutro = apresentarEconomia(calcularEconomia([{ cpId: "arroz", quantidade: 2, fator: 1, total: 12 }], medias));
    expect(neutro.situacao).toBe("neutro");
    expect(neutro.classe).toBe("text-foreground");

    const semBase = calcularEconomia([{ cpId: "feijao", quantidade: 3, fator: 1, total: 24 }], medias);
    expect(semBase).toMatchObject({ situacao: "sem-base", percentual: null, economia: 0, acimaDaMedia: false });
    expect(apresentarEconomia(semBase).valor).toBe("Sem base de comparação");
    expect(apresentarEconomia(calcularEconomia([], medias)).situacao).toBe("sem-base");
  });
});
