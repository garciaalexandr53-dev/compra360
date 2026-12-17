import { describe, expect, it } from "vitest";
import { podeMostrarConclusao, calcularEconomiaEnviada } from "./conclusaoPedidos";
const enviado = { status: "enviado", enviado_at: "2026-12-17T12:00:00Z" };
describe("conclusão do fechamento", () => {
  it("mostra a finalização explícita da Análise mesmo com rascunhos de outras estratégias", () => {
    expect(podeMostrarConclusao({ status: "finalizada" }, [enviado, { status: "rascunho" }])).toBe(true);
  });
  it("mostra o envio completo sem depender da quantidade de fornecedores convidados", () => {
    expect(podeMostrarConclusao({ status: "ativa" }, [enviado])).toBe(true);
  });
  it("não finaliza automaticamente com pedido ainda pendente", () => {
    expect(podeMostrarConclusao({ status: "ativa" }, [enviado, { status: "rascunho" }])).toBe(false);
  });
  it("não comemora cotação sem envio", () => {
    expect(podeMostrarConclusao({ status: "finalizada" }, [{ status: "rascunho" }])).toBe(false);
    expect(podeMostrarConclusao({ status: "ativa" }, [])).toBe(false);
  });
  it("reabertura exige reenvio posterior, mas a finalização explícita permite conclusão", () => {
    const cot = { status: "ativa", reaberta_em: "2026-12-17T13:00:00Z" };
    expect(podeMostrarConclusao(cot, [enviado])).toBe(false);
    expect(podeMostrarConclusao(cot, [{ ...enviado, enviado_at: "2026-12-17T14:00:00Z" }])).toBe(true);
    expect(podeMostrarConclusao({ ...cot, status: "finalizada" }, [enviado])).toBe(true);
  });
});

describe("economia real da compra", () => {
  const produtos = [{ id: "arroz", nome: "Arroz" }];
  const precos = [{ cotacao_produto_id: "arroz", preco: 5 }, { cotacao_produto_id: "arroz", preco: 9 }];
  it("compara a média com o custo enviado nas três caixas ajustadas", () => {
    const pedidos = [{ status: "enviado", itens: [{ produto: "Arroz", quantidade: 3, fator: 12, total: 180 }] }];
    expect(calcularEconomiaEnviada(pedidos, produtos, precos)).toBe(72);
  });
  it("não contabiliza rascunhos ou inventa economia sem comparativo", () => {
    const p = { status: "rascunho", itens: [{ produto: "Arroz", quantidade: 3, fator: 12, total: 180 }] };
    expect(calcularEconomiaEnviada([p], produtos, precos)).toBeNull();
    expect(calcularEconomiaEnviada([{ ...p, status: "enviado" }], produtos, precos.slice(0, 1))).toBeNull();
  });
});
