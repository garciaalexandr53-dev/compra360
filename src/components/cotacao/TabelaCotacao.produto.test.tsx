import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import TabelaCotacao from "./TabelaCotacao";

vi.mock("@/hooks/useLojaAtiva", () => ({ useLojaAtiva: () => ({ lojaAtiva: null }) }));
vi.mock("@/hooks/useSubscription", () => ({ useSubscription: () => ({ isPro: true }) }));
vi.mock("@/hooks/useHistoricoPrecos", () => ({ useHistoricoPrecos: () => ({ data: undefined }) }));
vi.mock("@/components/PlanosModal", () => ({ default: () => null }));

const cp = { id: "cp", produto_id: "p", cotacao_id: "c", nome: "Arroz 5kg", quantidade: 2, fator_embalagem: 12, tipo_embalagem: "CX" };
const fornecedores = ["Sem resposta", "Mais caro", "Segundo", "Menor", "Empatado"].map((nome, i) => ({ id: `f${i}`, nome }) as any);
const makeProps = () => ({
  filteredItems: [cp], fornecedores, precos: [],
  localPrices: { cp: { f0: "", f1: "20,00", f2: "5,89", f3: "4,99", f4: "4,99" } },
  filterAnomalies: false, cotacaoProdutosCount: 1, grandTotal: 119.76, legendVisible: false,
  onLegendClose: vi.fn(), analyzePrices: vi.fn(() => ({ min: "f3", second: "f2", minVal: 4.99, tiedCount: 2, allVals: [4.99, 4.99, 5.89, 20] })),
  getHistAlert: () => null, getIntraAnomaly: () => null, historicalAvgMap: {},
  onPriceChange: vi.fn(), onPriceBlur: vi.fn(), onFieldBlur: vi.fn(), onDeleteItem: vi.fn(), isReviewMode: true,
});
const view = (props: ReturnType<typeof makeProps>, visualizacao: "matriz" | "produto") => <TooltipProvider><TabelaCotacao {...props} visualizacao={visualizacao} /></TooltipProvider>;

describe("Por produto reutiliza a matriz", () => {
  it("mostra os três melhores preços e expande todos, incluindo sem resposta", () => {
    render(view(makeProps(), "produto"));
    const card = within(screen.getByRole("button", { name: /^Arroz 5kg$/ }).closest("tr")!);
    expect(screen.getByLabelText("Preço de Arroz 5kg — Menor")).toBeVisible();
    expect(card.getByText("Empatado", { exact: true })).toBeVisible();
    expect(card.getByText("Segundo", { exact: true })).toBeVisible();
    expect(card.getByText("Mais caro", { exact: true })).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Ver todos os fornecedores (5)" }));
    expect(card.getByText("Sem preço informado")).toBeVisible();
    expect(card.getByText("Mais caro", { exact: true })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar três melhores preços" }));
    expect(card.getByText("Mais caro", { exact: true })).not.toBeVisible();
  });
  it("reutiliza classificação de empate/segundo e o total com quantidade e fator", () => {
    const props = makeProps();
    render(view(props, "produto"));
    expect(screen.getAllByText("Empate no menor preço")).toHaveLength(2);
    expect(screen.getByLabelText("Preço de Arroz 5kg — Menor")).toHaveClass("price-best");
    expect(screen.getByLabelText("Preço de Arroz 5kg — Segundo")).toHaveClass("price-second");
    expect(screen.getByText(/119,76/)).toBeVisible();
    expect(props.analyzePrices).toHaveBeenCalledWith("cp");
  });
  it("preserva drafts de embalagem, quantidade e fator ao alternar e durante salvamento", () => {
    const props = makeProps();
    const { rerender } = render(view(props, "matriz"));
    fireEvent.change(screen.getByLabelText("Quantidade de Arroz 5kg"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Fator de embalagem"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Embalagem de Arroz 5kg"), { target: { value: "FD" } });
    fireEvent.blur(screen.getByLabelText("Quantidade de Arroz 5kg"));
    rerender(view(props, "produto"));
    expect(screen.getByLabelText("Quantidade de Arroz 5kg")).toHaveValue(7);
    expect(screen.getByLabelText("Fator de embalagem")).toHaveValue(6);
    expect(screen.getByLabelText("Embalagem de Arroz 5kg")).toHaveValue("FD");
    rerender(view(props, "matriz"));
    expect(screen.getByLabelText("Quantidade de Arroz 5kg")).toHaveValue(7);
    expect(props.onFieldBlur).toHaveBeenCalledWith("cp", "quantidade", "7", "2");
  });
  it("compartilha preços editados e os mesmos callbacks entre as duas visualizações", () => {
    const props = makeProps();
    const { rerender } = render(view(props, "produto"));
    const price = screen.getByLabelText("Preço de Arroz 5kg — Menor");
    fireEvent.change(price, { target: { value: "3,50" } });
    fireEvent.blur(price);
    expect(props.onPriceChange).toHaveBeenCalledWith("cp", "f3", "3,50");
    expect(props.onPriceBlur).toHaveBeenCalledWith("cp", "f3");
    props.localPrices.cp.f3 = "3,50";
    rerender(view(props, "matriz"));
    expect(screen.getByLabelText("Preço de Arroz 5kg — Menor")).toHaveValue("3,50");
    rerender(view(props, "produto"));
    expect(screen.getByLabelText("Preço de Arroz 5kg — Menor")).toHaveValue("3,50");
  });
  it("produto sem preços não ganha total e fornecedores poucos não precisam expandir", () => {
    const props = { ...makeProps(), fornecedores: fornecedores.slice(0, 2), localPrices: {}, analyzePrices: () => ({ min: null, second: null, minVal: null, tiedCount: 0, allVals: [] }) };
    render(<TooltipProvider><TabelaCotacao {...props} visualizacao="produto" /></TooltipProvider>);
    expect(screen.getAllByText("Sem preço informado")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Ver todos os fornecedores/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/119,76/)).not.toBeInTheDocument();
    expect(screen.getByText("Total pelo menor preço").parentElement).toHaveTextContent("-");
  });
  it("mantém a validação de quantidade e fator, e a confirmação para exclusão", () => {
    const props = makeProps();
    render(view(props, "produto"));
    const qty = screen.getByLabelText("Quantidade de Arroz 5kg");
    fireEvent.change(qty, { target: { value: "-2" } }); fireEvent.blur(qty);
    expect(props.onFieldBlur).toHaveBeenCalledWith("cp", "quantidade", "1", "2");
    fireEvent.click(screen.getByRole("button", { name: "Excluir Arroz 5kg" }));
    expect(props.onDeleteItem).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sim, remover" }));
    expect(props.onDeleteItem).toHaveBeenCalledWith("cp");
  });
});
