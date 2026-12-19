import { useState } from "react";
import { fireEvent, render, screen, cleanup, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ModalFornecedores from "./ModalFornecedores";

const fornecedores = [
  { id: "a", nome: "Adega Brasil", representante: "João Silva", telefone: "44999990001", pedido_minimo: 100 },
  { id: "b", nome: "Arilu", representante: "Leandro", telefone: "44999990002", pedido_minimo: 200 },
  { id: "c", nome: "Distribuição São José", representante: "Maria", telefone: "44999990003", pedido_minimo: 0 },
] as any;
function Harness({ onSave = vi.fn(), onPrazoChange }: { onSave?: () => void; onPrazoChange?: (iso: string | null) => void }) {
  const [selected, setSelected] = useState<Record<string, boolean>>({ a: true });
  return <ModalFornecedores open onOpenChange={() => {}} fornecedores={fornecedores} selectedSuppliers={selected}
    onToggle={id => setSelected(prev => ({ ...prev, [id]: !prev[id] }))}
    onSelectAll={value => setSelected(Object.fromEntries(fornecedores.map(f => [f.id, value])))}
    onSave={onSave} onPrazoChange={onPrazoChange} prazoIso="2026-12-20T18:00:00Z" />;
}
afterEach(cleanup);
const buscar = (value: string) => fireEvent.change(screen.getByRole("textbox", { name: "Buscar fornecedor ou representante" }), { target: { value } });
describe("busca local no modal de fornecedores", () => {
  it("filtra nome sem distinguir acentos e maiúsculas", () => {
    render(<Harness />);
    buscar("  SAO JOSE  ");
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: /DISTRIBUIÇÃO SÃO JOSÉ/ })).not.toBeChecked();
  });
  it("busca representante e preserva a seleção oculta", () => {
    render(<Harness />);
    buscar("leandro");
    fireEvent.click(screen.getByRole("checkbox", { name: /ARILU/ }));
    expect(screen.getByRole("status")).toHaveTextContent("2 selecionados");
    buscar("");
    expect(screen.getByRole("checkbox", { name: /ADEGA BRASIL/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /ARILU/ })).toBeChecked();
  });
  it("selecionar todos durante busca inclui os fornecedores ocultos", () => {
    render(<Harness />);
    buscar("Maria");
    fireEvent.click(screen.getByRole("button", { name: "Selecionar todos" }));
    expect(screen.getByRole("status")).toHaveTextContent("3 selecionados");
    buscar("");
    screen.getAllByRole("checkbox").forEach(box => expect(box).toBeChecked());
  });
  it("limpar seleção durante busca limpa também os ocultos e desabilita salvar", () => {
    render(<Harness />);
    buscar("Maria");
    fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    buscar("");
    screen.getAllByRole("checkbox").forEach(box => expect(box).not.toBeChecked());
    expect(screen.getByRole("button", { name: "Salvar seleção" })).toBeDisabled();
  });
  it("busca sem resultado não apaga seleções nem impede salvar", () => {
    render(<Harness />);
    buscar("inexistente");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Salvar seleção (1)" })).toBeEnabled();
    buscar("");
    expect(screen.getByRole("checkbox", { name: /ADEGA BRASIL/ })).toBeChecked();
  });
  it("clicar no nome alterna uma única vez o fornecedor", () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("ARILU", { exact: true }));
    expect(screen.getByRole("checkbox", { name: /ARILU/ })).toBeChecked();
    fireEvent.click(screen.getByText("ARILU", { exact: true }));
    expect(screen.getByRole("checkbox", { name: /ARILU/ })).not.toBeChecked();
  });
  it("preserva prazo manual e seleção ao recolher e filtrar", async () => {
    const onPrazoChange = vi.fn();
    const onSave = vi.fn();
    render(<Harness onPrazoChange={onPrazoChange} onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: /Prazo para resposta.*Alterar/ }));
    fireEvent.change(screen.getByLabelText("Data e hora limite para resposta"), { target: { value: "2026-12-21T09:30" } });
    fireEvent.click(screen.getByRole("button", { name: /Prazo para resposta.*Recolher/ }));
    buscar("Maria");
    fireEvent.click(screen.getByRole("button", { name: /Prazo para resposta.*Alterar/ }));
    expect(screen.getByLabelText("Data e hora limite para resposta")).toHaveValue("2026-12-21T09:30");
    fireEvent.click(screen.getByRole("button", { name: "Salvar seleção (1)" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onPrazoChange).toHaveBeenCalledWith(new Date("2026-12-21T09:30").toISOString());
  });
  it("preserva sem prazo definido ao recolher e salvar", async () => {
    const onPrazoChange = vi.fn();
    render(<Harness onPrazoChange={onPrazoChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Prazo para resposta.*Alterar/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Sem prazo definido" }));
    fireEvent.click(screen.getByRole("button", { name: /Prazo para resposta.*Recolher/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar seleção (1)" }));
    await waitFor(() => expect(onPrazoChange).toHaveBeenCalledWith(null));
  });
});
