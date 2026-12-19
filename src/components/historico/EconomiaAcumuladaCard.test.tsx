import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import EconomiaAcumuladaCard from "./EconomiaAcumuladaCard";
import type { EconomiaAcumulada } from "@/lib/economiaAcumulada";

const resumo = (extra: Partial<EconomiaAcumulada> = {}): EconomiaAcumulada => ({
  custoMedio: 199039.3, totalComparado: 178363.71, economia: 20675.59, percentual: 10.39, acimaDaMedia: false, situacao: "economia",
  itensComparados: 1085, itensSemMedia: 154, cotacoesConsideradas: 18, cotacoesCompletas: 16, cotacoesParciais: 2, cotacoesSemBase: 30, cotacoesCongeladas: 3, cotacoesCalculadasNaHora: 45, ...extra,
});
const mostrar = (r: EconomiaAcumulada | null) => render(<EconomiaAcumuladaCard resumo={r} lojaLabel="Todas as lojas" periodoLabel="Todo o período" />);
const texto = () => screen.getByTestId("economia-acumulada").textContent!.replace(/\u00a0/g, " ");

describe("EconomiaAcumuladaCard", () => {
  it("mostra economia positiva, valores comparados e cobertura", () => {
    mostrar(resumo());
    expect(texto()).toContain("R$ 20.675,59");
    expect(texto()).toContain("10,39% de economia");
    expect(texto()).toContain("R$ 178.363,71");
    expect(texto()).toContain("R$ 199.039,30");
    expect(texto()).toContain("18 cotações consideradas");
    expect(texto()).toContain("16 com comparação completa e 2 com comparação parcial.");
    expect(texto()).toContain("30 cotações sem dados suficientes para calcular a economia.");
    expect(screen.getByText("R$ 20.675,59", { normalizer: (t) => t.replace(/\u00a0/g, " ") }).className).toContain("--success");
  });

  it("mostra resultado acima da média em laranja e neutro sem destaque", () => {
    const { unmount } = mostrar(resumo({ economia: -50, percentual: -2.5, situacao: "acima", acimaDaMedia: true }));
    expect(texto()).toContain("+ R$ 50,00");
    expect(texto()).toContain("2,50% acima da média");
    expect(screen.getByText("2,50% acima da média").className).toContain("--warning");
    unmount();
    mostrar(resumo({ economia: 0, percentual: 0, situacao: "neutro" }));
    expect(texto()).toContain("Igual à média");
  });

  it("sem base de comparação não mostra R$ 0,00", () => {
    mostrar(resumo({ custoMedio: 0, totalComparado: 0, economia: 0, percentual: null, situacao: "sem-base", cotacoesConsideradas: 0, cotacoesCompletas: 0, cotacoesParciais: 0, cotacoesSemBase: 3 }));
    expect(texto()).toContain("Sem base de comparação");
    expect(texto()).toContain("3 cotações sem dados suficientes");
    expect(texto()).not.toContain("R$ 0,00");
    expect(texto()).not.toContain("Pedidos comparáveis");
  });

  it("sem compras enviadas no período informa a ausência sem valores", () => {
    mostrar(resumo({ custoMedio: 0, totalComparado: 0, economia: 0, percentual: null, situacao: "sem-base", cotacoesConsideradas: 0, cotacoesCompletas: 0, cotacoesParciais: 0, cotacoesSemBase: 0 }));
    expect(texto()).toContain("Nenhuma compra com pedidos enviados neste período.");
    expect(texto()).not.toContain("R$");
  });

  it("informa discretamente quantas cotações estão congeladas e quantas foram calculadas na hora", () => {
    mostrar(resumo());
    expect(screen.getByTestId("economia-origem").textContent).toBe("3 cotações com economia congelada na finalização · 45 calculadas na hora.");
  });
});
