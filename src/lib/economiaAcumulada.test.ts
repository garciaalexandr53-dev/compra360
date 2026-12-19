import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { apresentarCobertura, calcularEconomiaAcumulada, dataReferenciaCotacao, pedidosEnviadosValidos } from "./economiaAcumulada";

const cot = (id: string, extra: any = {}) => ({ id, status: "finalizada", loja_id: "loja-1", created_at: "2026-10-01T10:00:00Z", finalizada_at: "2026-10-02T10:00:00Z", ...extra });
const cp = (id: string, cotacao_id: string, nome: string) => ({ id, cotacao_id, nome });
const preco = (cotacao_produto_id: string, fornecedor_id: string, valor: number) => ({ cotacao_produto_id, fornecedor_id, preco: valor });
const item = (produto: string, quantidade: number, fator: number, total: number) => ({ produto, quantidade, fator, total });
const pedido = (id: string, cotacao_id: string, fornecedor_id: string, itens: any, extra: any = {}) =>
  ({ id, cotacao_id, fornecedor_id, status: "enviado", itens, enviado_at: "2026-10-02T09:00:00Z", created_at: "2026-10-02T08:00:00Z", ...extra });

// Cotação de referência: R$ 173,82 pagos, R$ 220,86 pela média, R$ 47,04, 21,30%.
const refProdutos = [cp("r1", "ref", "Limpa Estofado 300 ml"), cp("r2", "ref", "Painel Led 24W")];
const refPrecos = [preco("r1", "a", 4.99), preco("r1", "b", 9.39), preco("r1", "c", 9.39), preco("r2", "a", 18.99), preco("r2", "b", 21.45), preco("r2", "c", 22.45)];
const refPedidos = [pedido("pr", "ref", "a", [item("Limpa Estofado 300 ml", 1, 12, 59.88), item("Painel Led 24W", 6, 1, 113.94)])];

describe("economia acumulada", () => {
  it("reproduz a cotação de referência", () => {
    const e = calcularEconomiaAcumulada([cot("ref")], refPedidos, refProdutos, refPrecos);
    expect(e).toMatchObject({ totalComparado: 173.82, custoMedio: 220.86, economia: 47.04, percentual: 21.3, situacao: "economia", cotacoesConsideradas: 1, cotacoesCompletas: 1, cotacoesParciais: 0, cotacoesSemBase: 0 });
  });

  it("soma resultados negativos e calcula o percentual sobre a soma das médias", () => {
    const produtos = [...refProdutos, cp("n1", "neg", "Arroz")];
    const precos = [...refPrecos, preco("n1", "a", 10), preco("n1", "b", 20)];
    // Comprou do mais caro: 10 × 20 = 200 contra 150 pela média → 50 acima.
    const pedidos = [...refPedidos, pedido("pn", "neg", "b", [item("Arroz", 10, 1, 200)])];
    const e = calcularEconomiaAcumulada([cot("ref"), cot("neg")], pedidos, produtos, precos);
    expect(e).toMatchObject({ custoMedio: 370.86, totalComparado: 373.82, economia: -2.96, percentual: -0.8, situacao: "acima", cotacoesConsideradas: 2 });
  });

  it("fica neutra quando o pago é igual à média", () => {
    const e = calcularEconomiaAcumulada([cot("n")], [pedido("p", "n", "a", [item("Arroz", 2, 1, 30)])], [cp("x", "n", "Arroz")], [preco("x", "a", 10), preco("x", "b", 20)]);
    expect(e).toMatchObject({ economia: 0, percentual: 0, situacao: "neutro", cotacoesConsideradas: 1 });
  });

  it("ignora canceladas, ativas, rascunhos e cotações sem pedido enviado", () => {
    const produtos = [cp("a1", "cancel", "Arroz"), cp("a2", "ativa", "Arroz"), cp("a3", "rasc", "Arroz"), cp("a4", "vazia", "Arroz")];
    const precos = produtos.flatMap((p) => [preco(p.id, "a", 10), preco(p.id, "b", 20)]);
    const pedidos = [
      pedido("p1", "cancel", "a", [item("Arroz", 1, 1, 10)]),
      pedido("p2", "ativa", "a", [item("Arroz", 1, 1, 10)]),
      pedido("p3", "rasc", "a", [item("Arroz", 1, 1, 10)], { status: "rascunho" }),
    ];
    const e = calcularEconomiaAcumulada([cot("cancel", { status: "cancelada" }), cot("ativa", { status: "ativa" }), cot("rasc"), cot("vazia")], pedidos, produtos, precos);
    expect(e).toMatchObject({ situacao: "sem-base", percentual: null, cotacoesConsideradas: 0, cotacoesSemBase: 0 });
  });

  it("conta compras antigas sem itens como sem base, sem estimar nem zerar", () => {
    const pedidos = [...refPedidos, pedido("antigo", "velha", "a", null, { total: 5000 }), pedido("um-preco", "unico", "a", [item("Feijão", 1, 1, 8)])];
    const produtos = [...refProdutos, cp("v1", "velha", "Arroz"), cp("u1", "unico", "Feijão")];
    const precos = [...refPrecos, preco("v1", "a", 10), preco("v1", "b", 20), preco("u1", "a", 8)];
    const e = calcularEconomiaAcumulada([cot("ref"), cot("velha"), cot("unico")], pedidos, produtos, precos);
    expect(e).toMatchObject({ economia: 47.04, totalComparado: 173.82, cotacoesConsideradas: 1, cotacoesSemBase: 2 });

    const soAntigas = calcularEconomiaAcumulada([cot("velha")], pedidos, produtos, precos);
    expect(soAntigas).toMatchObject({ situacao: "sem-base", percentual: null, cotacoesConsideradas: 0, cotacoesSemBase: 1 });
  });

  it("marca comparação parcial por item sem base ou pedido sem itens", () => {
    const produtos = [cp("x", "p1", "Arroz"), cp("y", "p1", "Feijão"), cp("z", "p2", "Arroz")];
    const precos = [preco("x", "a", 10), preco("x", "b", 20), preco("y", "a", 8), preco("z", "a", 10), preco("z", "b", 20)];
    const pedidos = [
      pedido("a", "p1", "a", [item("Arroz", 1, 1, 10), item("Feijão", 1, 1, 8)]),
      pedido("b", "p2", "a", [item("Arroz", 1, 1, 10)]),
      pedido("c", "p2", "b", []),
    ];
    const e = calcularEconomiaAcumulada([cot("p1"), cot("p2")], pedidos, produtos, precos);
    expect(e).toMatchObject({ totalComparado: 20, custoMedio: 30, economia: 10, cotacoesCompletas: 0, cotacoesParciais: 2, itensSemMedia: 1 });
    expect(apresentarCobertura(e)).toEqual({ consideradas: "2 cotações consideradas", detalhe: "2 com comparação parcial.", semBase: null, origem: "0 cotações com economia congelada na finalização · 2 calculadas na hora." });
  });

  it("com pedidos repetidos usa o enviado mais recente e nunca um rascunho posterior", () => {
    const pedidos = [
      pedido("v1", "ref", "a", [item("Painel Led 24W", 6, 1, 999)], { enviado_at: "2026-10-01T09:00:00Z" }),
      ...refPedidos,
      pedido("rasc", "ref", "a", [item("Painel Led 24W", 1, 1, 1)], { status: "rascunho", enviado_at: null, created_at: "2026-10-05T08:00:00Z" }),
    ];
    expect(pedidosEnviadosValidos(pedidos).map((p) => p.id)).toEqual(["pr"]);
    const e = calcularEconomiaAcumulada([cot("ref"), cot("ref")], pedidos, refProdutos, refPrecos);
    expect(e).toMatchObject({ economia: 47.04, cotacoesConsideradas: 1 });
  });

  it("cotação reaberta só conta depois de finalizada de novo, com os pedidos atuais", () => {
    const reaberta = cot("ref", { status: "ativa", finalizada_at: null, reaberta_em: "2026-10-03T10:00:00Z" });
    expect(calcularEconomiaAcumulada([reaberta], refPedidos, refProdutos, refPrecos).cotacoesConsideradas).toBe(0);
    const atualizado = [pedido("pr", "ref", "a", [item("Limpa Estofado 300 ml", 1, 12, 59.88), item("Painel Led 24W", 12, 1, 227.88)], { versao: 2 })];
    const e = calcularEconomiaAcumulada([cot("ref", { finalizada_at: "2026-10-04T10:00:00Z" })], atualizado, refProdutos, refPrecos);
    expect(e).toMatchObject({ totalComparado: 287.76, custoMedio: 346.64, economia: 58.88, cotacoesConsideradas: 1 });
  });

  it("isola lojas e períodos pelo conjunto de cotações filtrado, com a data de finalização", () => {
    const produtos = [...refProdutos, cp("o1", "outra", "Arroz")];
    const precos = [...refPrecos, preco("o1", "a", 10), preco("o1", "b", 20)];
    const pedidos = [...refPedidos, pedido("po", "outra", "a", [item("Arroz", 10, 1, 100)])];
    const todas = [cot("ref"), cot("outra", { loja_id: "loja-2", created_at: "2026-08-01T10:00:00Z", finalizada_at: "2026-11-15T10:00:00Z" })];
    expect(calcularEconomiaAcumulada(todas, pedidos, produtos, precos).economia).toBe(97.04);
    expect(calcularEconomiaAcumulada(todas.filter((c) => c.loja_id === "loja-1"), pedidos, produtos, precos).economia).toBe(47.04);
    const novembro = todas.filter((c) => dataReferenciaCotacao(c) >= new Date("2026-11-01T00:00:00Z").getTime());
    expect(novembro.map((c) => c.id)).toEqual(["outra"]);
    expect(dataReferenciaCotacao({ created_at: "2026-08-01T10:00:00Z", finalizada_at: null })).toBe(new Date("2026-08-01T10:00:00Z").getTime());
  });

  it("não exclui uma compra legítima só porque repete preços de outra cotação", () => {
    const produtos = [...refProdutos, cp("c1", "copia", "Limpa Estofado 300 ml"), cp("c2", "copia", "Painel Led 24W")];
    const precos = [...refPrecos, ...refPrecos.map((p) => ({ ...p, cotacao_produto_id: p.cotacao_produto_id === "r1" ? "c1" : "c2" }))];
    const semPedido = calcularEconomiaAcumulada([cot("ref"), cot("copia")], refPedidos, produtos, precos);
    expect(semPedido).toMatchObject({ economia: 47.04, cotacoesConsideradas: 1 });
    const comPedido = calcularEconomiaAcumulada([cot("ref"), cot("copia")], [...refPedidos, { ...refPedidos[0], id: "pc", cotacao_id: "copia" }], produtos, precos);
    expect(comPedido).toMatchObject({ economia: 94.08, percentual: 21.3, cotacoesConsideradas: 2 });
  });

  it("escreve a cobertura com singular e plural", () => {
    const base = calcularEconomiaAcumulada([cot("ref")], refPedidos, refProdutos, refPrecos);
    expect(apresentarCobertura({ ...base, cotacoesSemBase: 1 })).toMatchObject({
      consideradas: "1 cotação considerada", detalhe: "1 com comparação completa.", semBase: "1 cotação sem dados suficientes para calcular a economia.",
    });
    expect(apresentarCobertura({ ...base, cotacoesConsideradas: 18, cotacoesCompletas: 16, cotacoesParciais: 2, cotacoesSemBase: 30 })).toMatchObject({
      consideradas: "18 cotações consideradas", detalhe: "16 com comparação completa e 2 com comparação parcial.", semBase: "30 cotações sem dados suficientes para calcular a economia.",
    });
  });
});

describe("economia acumulada com registros congelados", () => {
  const FIM = "2026-10-02T10:00:00Z";
  const reg = (cotacao_id: string, extra: any = {}) => ({
    cotacao_id, finalizada_at: FIM, origem: "finalizacao", metodologia_versao: 1, situacao: "economia", cobertura: "completa",
    custo_medio: 220.86, total_comparado: 173.82, economia: 47.04, percentual: 21.3, total_enviado: 173.82,
    itens_comparados: 2, itens_sem_media: 0, pedidos_ids: ["pr"], vigente: true, ...extra,
  });
  const pedidosRef = refPedidos.map((p) => ({ ...p, total: 173.82 }));
  const precosTriplicados = refPrecos.map((p) => ({ ...p, preco: p.preco * 3 }));

  it("compras antigas, sem registro, seguem calculadas na hora", () => {
    const e = calcularEconomiaAcumulada([cot("ref")], pedidosRef, refProdutos, refPrecos, []);
    expect(e).toMatchObject({ economia: 47.04, cotacoesCongeladas: 0, cotacoesCalculadasNaHora: 1 });
  });

  it("valor congelado não muda com preços ou produtos alterados depois da conclusão", () => {
    const e = calcularEconomiaAcumulada([cot("ref")], pedidosRef, [], precosTriplicados, [reg("ref")]);
    expect(e).toMatchObject({ custoMedio: 220.86, totalComparado: 173.82, economia: 47.04, percentual: 21.3, cotacoesConsideradas: 1, cotacoesCompletas: 1, cotacoesCongeladas: 1, cotacoesCalculadasNaHora: 0 });
  });

  it("registro incompatível com os pedidos atuais não é usado: a compra é calculada na hora", () => {
    const e = calcularEconomiaAcumulada([cot("ref")], pedidosRef, refProdutos, refPrecos, [reg("ref", { economia: 999, pedidos_ids: ["outro"] })]);
    expect(e).toMatchObject({ economia: 47.04, cotacoesCongeladas: 0, cotacoesCalculadasNaHora: 1 });
  });

  it("mistura congeladas e calculadas sem duplicar, mesmo com cotação ou registro repetidos", () => {
    const produtos = [...refProdutos, cp("n1", "neg", "Arroz")];
    const precos = [...refPrecos, preco("n1", "a", 10), preco("n1", "b", 20)];
    const pedidos = [...pedidosRef, pedido("pn", "neg", "b", [item("Arroz", 10, 1, 200)])];
    const e = calcularEconomiaAcumulada([cot("ref"), cot("neg"), cot("ref")], pedidos, produtos, precos, [reg("ref"), reg("ref")]);
    expect(e).toMatchObject({ custoMedio: 370.86, totalComparado: 373.82, economia: -2.96, cotacoesConsideradas: 2, cotacoesCongeladas: 1, cotacoesCalculadasNaHora: 1 });
    expect(apresentarCobertura(e).origem).toBe("1 cotação com economia congelada na finalização · 1 calculada na hora.");
  });

  it("cotação reaberta sai do acumulado e o registro antigo não entra", () => {
    const e = calcularEconomiaAcumulada([cot("ref", { status: "ativa", finalizada_at: null })], pedidosRef, refProdutos, refPrecos, [reg("ref", { vigente: false })]);
    expect(e).toMatchObject({ situacao: "sem-base", cotacoesConsideradas: 0, cotacoesCongeladas: 0, cotacoesCalculadasNaHora: 0 });
    expect(apresentarCobertura(e).origem).toBeNull();
  });

  it("registro congelado parcial, negativo e sem base mantêm a cobertura gravada", () => {
    const parcial = calcularEconomiaAcumulada([cot("ref")], pedidosRef, [], [], [reg("ref", { cobertura: "parcial", itens_sem_media: 1 })]);
    expect(parcial).toMatchObject({ cotacoesParciais: 1, cotacoesCompletas: 0, itensSemMedia: 1 });
    const acima = calcularEconomiaAcumulada([cot("ref")], pedidosRef, [], [], [reg("ref", { situacao: "acima", custo_medio: 100, total_comparado: 110, economia: -10, percentual: -10 })]);
    expect(acima).toMatchObject({ situacao: "acima", economia: -10 });
    const semBase = calcularEconomiaAcumulada([cot("ref")], pedidosRef, [], [], [reg("ref", { situacao: "sem-base", cobertura: "sem-base", custo_medio: null, total_comparado: null, economia: null, percentual: null })]);
    expect(semBase).toMatchObject({ situacao: "sem-base", cotacoesSemBase: 1, cotacoesConsideradas: 0, cotacoesCongeladas: 1 });
  });
});
