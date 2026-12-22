import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import FornecedorCotacaoPage from "./FornecedorCotacaoPage";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(), rpc: vi.fn(),
  status: "ativa", prazo: null as string | null,
  existing: [] as Array<{ cotacao_produto_id: string; preco: number }>,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc, functions: { invoke: mocks.invoke } } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useConsultaCNPJ", () => ({ useConsultaCNPJ: () => ({ bloqueia: false, status: "idle", dados: null }) }));
const produtos = [
  { id: "cp1", produto_nome: "Arroz", produto_embalagem: "CX", quantidade: 2, fator_embalagem: 12 },
  { id: "cp2", produto_nome: "Feijão", produto_embalagem: "UN", quantidade: 1, fator_embalagem: 1 },
];
const abrir = () => render(<MemoryRouter initialEntries={["/fornecedor/token?loja=loja1"]}><Routes><Route path="/fornecedor/:token" element={<FornecedorCotacaoPage />} /></Routes></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.status = "ativa"; mocks.prazo = null; mocks.existing = [];
  mocks.invoke.mockResolvedValue({ data: {}, error: null });
  mocks.rpc.mockImplementation(async (fn: string) => {
    if (fn === "get_supplier_info") return { data: [{ id: "f1", nome: "Fornecedor" }], error: null };
    if (fn === "get_cotacao_status_for_supplier") return { data: [{ cotacao_id: "c1", status: mocks.status, prazo_resposta: mocks.prazo, loja_nome: "Loja" }], error: null };
    if (fn === "get_supplier_cotacao_produtos") return { data: produtos, error: null };
    if (fn === "get_supplier_existing_prices") return { data: mocks.existing, error: null };
    if (fn === "get_supplier_onboarding_state") return { data: [{ pedir_cnpj: true, pedir_consentimento: true, pedir_cidades: false, permite_skip: true, participa_rede: false }], error: null };
    return { data: null, error: null };
  });
});

describe("Etapa 1 — fluxos preservados do fornecedor", () => {
  it("mantém máscara monetária e envio parcial, sem incluir produtos em branco", async () => {
    abrir();
    const input = await screen.findByRole("textbox", { name: "Arroz" });
    fireEvent.change(input, { target: { value: "123456" } });
    expect(input).toHaveValue("1.234,56");
    expect(screen.getByRole("button", { name: "Sem itens" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Enviar 1 Preços" }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("submit-precos", { body: { token: "token", prices: [{ cotacao_produto_id: "cp1", preco: 1234.56 }], skip_cnpj_pendente: false } }));
  });
  it("mantém Sem itens como resposta zero para todos os produtos", async () => {
    abrir(); await screen.findByRole("textbox", { name: "Arroz" });
    fireEvent.click(screen.getByRole("button", { name: "Sem itens" }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("submit-precos", { body: { token: "token", prices: produtos.map(p => ({ cotacao_produto_id: p.id, preco: 0 })) } }));
  });
  it("permite editar e reenviar preço já registrado", async () => {
    mocks.existing = [{ cotacao_produto_id: "cp1", preco: 12.34 }];
    abrir(); const input = await screen.findByRole("textbox", { name: "Arroz" });
    expect(input).toHaveValue("12,34");
    fireEvent.change(input, { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar 1 Preços" }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("submit-precos", { body: { token: "token", prices: [{ cotacao_produto_id: "cp1", preco: 15 }], skip_cnpj_pendente: false } }));
  });
  it.each(["prazo", "encerrada"])("revalida %s antes do envio sem gravar preços", async (caso) => {
    abrir(); const input = await screen.findByRole("textbox", { name: "Arroz" });
    fireEvent.change(input, { target: { value: "1000" } });
    if (caso === "prazo") mocks.prazo = new Date(Date.now() - 1000).toISOString(); else mocks.status = "finalizada";
    fireEvent.click(screen.getByRole("button", { name: "Enviar 1 Preços" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Arroz" })).not.toBeInTheDocument());
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
  it("recolher cadastro preserva consentimento e permite salvar", async () => {
    abrir(); await screen.findByRole("textbox", { name: "Arroz" });
    const toggle = await screen.findByRole("button", { name: /Complete o cadastro da sua empresa/ });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: /^Não$/ }));
    fireEvent.click(toggle); fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: /^Salvar$/ }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("salvar_dados_fornecedor", expect.objectContaining({ _token: "token", _consentimento: "nao" })));
  });
  it("preserva a opção de completar cadastro depois", async () => {
    abrir(); const input = await screen.findByRole("textbox", { name: "Arroz" });
    fireEvent.click(await screen.findByRole("button", { name: /Complete o cadastro da sua empresa/ }));
    fireEvent.click(screen.getByRole("button", { name: "Responder depois e ir para os preços" }));
    fireEvent.change(input, { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar 1 Preços" }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("submit-precos", expect.objectContaining({ body: expect.objectContaining({ skip_cnpj_pendente: true }) })));
  });
});
