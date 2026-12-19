import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import confetti from "canvas-confetti";
import ConclusaoScreen from "./ConclusaoScreen";

const navigateMock = vi.fn();

vi.mock("canvas-confetti", () => ({ default: vi.fn() }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigateMock };
});

const props = {
  economyEstimate: 47.04,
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
    expect(screen.getByText("2 produtos · 1 pedido enviado")).toBeVisible();
    expect(screen.queryByText("🎉")).not.toBeInTheDocument();
    expect(confetti).toHaveBeenCalledTimes(1);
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
});
