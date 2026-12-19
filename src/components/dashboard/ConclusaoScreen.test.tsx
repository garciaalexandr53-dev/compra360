import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import confetti from "canvas-confetti";
import ConclusaoScreen from "./ConclusaoScreen";
import type { EconomiaVsMedia } from "@/lib/economiaVsMedia";

const navigateMock = vi.fn();

vi.mock("canvas-confetti", () => ({ default: vi.fn() }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigateMock };
});

const props = {
  economyEstimate: { custoMedio: 220.86, totalComparado: 173.82, economia: 47.04, percentual: 21.3, acimaDaMedia: false, situacao: "economia", itensComparados: 2, itensSemMedia: 0 } as EconomiaVsMedia | null,
  lojaNome: "Brand Varejão – Cianorte",
  pedidos: [{ fornecedorNome: "ADEGA BRASIL", total: 173.82, quantidadeProdutos: 2 }],
  itensSemPreco: [] as string[],
  onDownloadPdf: vi.fn(async () => {}),
  onNewCotacao: vi.fn(),
  onDismiss: vi.fn(),
};

function renderConclusao(overrides: Partial<typeof props> = {}) {
  return render(
    <MemoryRouter>
      <ConclusaoScreen {...props} {...overrides} />
    </MemoryRouter>,
  );
}

describe("ConclusaoScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resume loja, economia, totais e um pedido com uma única animação", () => {
    renderConclusao();

    expect(screen.getByRole("heading", { name: "Compra finalizada!" })).toBeVisible();
    expect(screen.getByText("Brand Varejão – Cianorte")).toBeVisible();
    expect(screen.getByText("Economia vs. média cotada")).toBeVisible();
    expect(screen.getAllByText("R$ 173,82")).toHaveLength(2);
    expect(screen.getByText("R$ 47,04")).toBeVisible();
    expect(screen.getByText("21,30% de economia")).toBeVisible();
    expect(screen.getByText("2 produtos · 1 pedido enviado")).toBeVisible();
    expect(screen.queryByText("🎉")).not.toBeInTheDocument();
    expect(confetti).toHaveBeenCalledTimes(1);
  });

  it("mostra acima da média em laranja, neutro sem destaque e ausência de base de forma explícita", () => {
    const base = props.economyEstimate!;
    const { unmount } = renderConclusao({ economyEstimate: { ...base, economia: -3, percentual: -1.36, acimaDaMedia: true, situacao: "acima", itensSemMedia: 1 } });
    expect(screen.getByText(/^\+ R\$\s3,00$/).className).toContain("--warning");
    expect(screen.getByText("1,36% acima da média")).toBeVisible();
    expect(screen.getByText("1 item sem base de comparação, fora do cálculo")).toBeVisible();
    unmount();
    const neutro = renderConclusao({ economyEstimate: { ...base, economia: 0, percentual: 0, situacao: "neutro" } });
    expect(screen.getByText(/^R\$\s0,00$/).className).toContain("text-foreground");
    neutro.unmount();
    renderConclusao({ economyEstimate: { ...base, custoMedio: 0, totalComparado: 0, economia: 0, percentual: null, situacao: "sem-base", itensComparados: 0, itensSemMedia: 2 } });
    expect(screen.getByText("Sem base de comparação")).toBeVisible();
    expect(screen.getByText("Economia vs. média cotada")).toBeVisible();
  });

  it("mantém plural, resumo por fornecedor e aviso de transferência dos itens sem preço", () => {
    renderConclusao({
      pedidos: [
        { fornecedorNome: "ADEGA BRASIL", total: 173.82, quantidadeProdutos: 2 },
        { fornecedorNome: "ARILU", total: 50, quantidadeProdutos: 1 },
      ],
      itensSemPreco: ["Produto sem oferta"],
    });

    expect(screen.getByText("3 produtos · 2 pedidos enviados")).toBeVisible();
    expect(screen.getByText("ARILU")).toBeVisible();
    expect(screen.getByText("1 item ficou sem preço")).toBeVisible();
    expect(screen.getByText(/será levado para a próxima cotação/)).toBeVisible();
  });

  it("registra a visualização antes de abrir o histórico e também ao fechar pelo X", () => {
    const onDismiss = vi.fn();
    renderConclusao({ onDismiss });

    fireEvent.click(screen.getByRole("button", { name: "Ver histórico" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(navigateMock).toHaveBeenCalledWith("/historico");
    expect(onDismiss.mock.invocationCallOrder[0]).toBeLessThan(navigateMock.mock.invocationCallOrder[0]);

    fireEvent.click(screen.getByRole("button", { name: "Fechar compra finalizada" }));
    expect(onDismiss).toHaveBeenCalledTimes(2);
    expect(confetti).toHaveBeenCalledTimes(1);
  });

  it("baixa o PDF e abre Nova cotação sem dispensar nem repetir a animação", async () => {
    const onDownloadPdf = vi.fn(async () => {});
    const onNewCotacao = vi.fn();
    const onDismiss = vi.fn();
    const { rerender } = renderConclusao({ onDownloadPdf, onNewCotacao, onDismiss });

    fireEvent.click(screen.getByRole("button", { name: "Baixar PDF" }));
    await waitFor(() => expect(onDownloadPdf).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Nova cotação" }));
    expect(onNewCotacao).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();

    rerender(
      <MemoryRouter>
        <ConclusaoScreen {...props} onDownloadPdf={onDownloadPdf} onNewCotacao={onNewCotacao} onDismiss={onDismiss} suspended />
      </MemoryRouter>,
    );
    rerender(
      <MemoryRouter>
        <ConclusaoScreen {...props} onDownloadPdf={onDownloadPdf} onNewCotacao={onNewCotacao} onDismiss={onDismiss} />
      </MemoryRouter>,
    );
    expect(confetti).toHaveBeenCalledTimes(1);
  });

  it("identifica o valor calculado na hora e não marca o valor congelado nem a cotação em andamento", () => {
    const base = props.economyEstimate!;
    const { unmount } = renderConclusao({ economyEstimate: { ...base, origem: "calculada" } as any });
    expect(screen.getByTestId("economia-origem").textContent).toBe("Valor calculado na hora.");
    unmount();
    const congelada = renderConclusao({ economyEstimate: { ...base, origem: "congelada" } as any });
    expect(screen.queryByTestId("economia-origem")).toBeNull();
    congelada.unmount();
    renderConclusao({ economyEstimate: { ...base, origem: "atual" } as any });
    expect(screen.queryByTestId("economia-origem")).toBeNull();
  });
});
