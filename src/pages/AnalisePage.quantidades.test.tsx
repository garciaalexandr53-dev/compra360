import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AnalisePage from "./AnalisePage";
import { salvarFechamento, carregarFechamento } from "@/lib/ajustesPedidos";

const mocks = vi.hoisted(() => ({ salvar: vi.fn(), update: vi.fn(), insert: vi.fn(), insertError: null as null | { message: string }, del: vi.fn(), dados: {} as Record<string, any[]> }));
vi.mock("@/hooks/useProtecaoCotacao", () => ({ useProtecaoCotacao: vi.fn() }));
vi.mock("@/lib/protecaoCotacao", async (load) => ({ ...await load<typeof import("@/lib/protecaoCotacao")>(), exigirCotacaoAtiva: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "user-test", email: "teste@example.com" } }) }));
vi.mock("@/hooks/useLojaAtiva", () => ({ useLojaAtiva: () => ({ lojaAtiva: { id: "loja-test", nome: "Loja Teste" } }) }));
vi.mock("@/components/FeatureGate", () => ({ useFeatureCheck: () => ({ checkPlan: () => true, showPlanos: false, setShowPlanos: vi.fn() }) }));
vi.mock("@/lib/pedidoItens", () => ({ salvarPedidoEnviado: mocks.salvar, cabecalhoAtualizado: () => "" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => {
  let inserting = false;
  const chain: any = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain, limit: () => chain,
    maybeSingle: async () => ({ data: null, error: null }),
    update: (p: any) => { mocks.update(table, p); return chain; },
    delete: () => { mocks.del(table); return chain; },
    insert: (p: any) => { inserting = true; mocks.insert(table, p); return chain; },
    then: (resolve: any) => Promise.resolve({ data: mocks.dados[table] || [], error: inserting ? mocks.insertError : null }).then(resolve) };
  return chain;
} } }));
vi.mock("@/components/dashboard/SendOrdersModal", () => ({ default: () => null }));
vi.mock("@/components/analise/NegociacaoModal", () => ({ default: () => null }));
vi.mock("@/components/PlanosModal", () => ({ default: () => null }));
vi.mock("@/components/analise/CelebracaoScreen", () => ({ default: () => null }));
vi.mock("@/components/analise/PainelMovimentacoes", () => ({ default: () => null }));

function abrir(status = "rascunho", opcoes: { reaberta?: boolean; aplicada?: boolean; abrirPedidos?: boolean; ajustes?: Record<string, { quantidade?: number; excluido?: boolean }> } = {}) {
  const fornecedores = [ { id: "A", nome: "Atacado A", pedido_minimo: 150 }, { id: "B", nome: "Atacado B", pedido_minimo: 0 } ];
  const produtos = [ { id: "arroz", nome: "Arroz", quantidade: 2, fator_embalagem: 12, tipo_embalagem: "cx" }, { id: "sal", nome: "Sal", quantidade: 2, fator_embalagem: 1, tipo_embalagem: "un" } ];
  const precos = [{ cotacao_produto_id: "arroz", fornecedor_id: "A", preco: 5 }, { cotacao_produto_id: "arroz", fornecedor_id: "B", preco: 6 }, { cotacao_produto_id: "sal", fornecedor_id: "B", preco: 3 }];
  const pedidos = [ { id: "pedido-a", fornecedor_id: "A", status }, { id: "pedido-b", fornecedor_id: "B", status: "rascunho" } ];
  mocks.dados.pedidos = pedidos;
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["cotacao-ativa", "loja-test"], { id: "cot-test", status: "ativa", reaberta_em: opcoes.reaberta ? "2026-12-18T10:00:00Z" : null });
  client.setQueryData(["fornecedores"], fornecedores);
  client.setQueryData(["cotacao-fornecedores", "cot-test"], fornecedores.map(f => ({ fornecedor_id: f.id })));
  client.setQueryData(["cotacao-produtos", "cot-test"], produtos);
  client.setQueryData(["precos", "cot-test"], precos);
  client.setQueryData(["pedidos", "status-fechamento", "cot-test"], pedidos);
  salvarFechamento("cot-test", { estrategiaId: "melhor-preco", aplicada: opcoes.aplicada ?? true, ajustes: opcoes.ajustes || {} });
  render(<MemoryRouter><QueryClientProvider client={client}><AnalisePage /></QueryClientProvider></MemoryRouter>);
  if (opcoes.abrirPedidos !== false) {
    fireEvent.click(screen.getByRole("button", { name: /Revisar pedidos/ }));
    fireEvent.click(screen.getByRole("button", { name: "Consultar produtos de Atacado A" }));
  }
  return client;
}

describe("ajuste na tela real de Pedidos Prontos", () => {
  beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); mocks.insertError = null; mocks.salvar.mockImplementation(async (p: any) => { const r = { numero: 1, atualizado: false }; await p.abrirWhatsApp(r); return r; }); vi.spyOn(window, "open").mockImplementation(() => null); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  it("aplicar preserva geração, seleção, invalidação e expansão sem despachar pedidos", async () => {
    const scroll = vi.fn();
    const originalScroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const client = abrir("rascunho", { aplicada: false, abrirPedidos: false });
    const invalidar = vi.spyOn(client, "invalidateQueries");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar automaticamente" }));
    await waitFor(() => expect(carregarFechamento("cot-test").aplicada).toBe(true));
    expect(carregarFechamento("cot-test").estrategiaId).toBe("melhor-preco");
    expect(mocks.insert).toHaveBeenCalledWith("pedidos", expect.objectContaining({ fornecedor_id: "A", total: 120, status: "rascunho" }));
    expect(mocks.insert).toHaveBeenCalledWith("pedidos", expect.objectContaining({ fornecedor_id: "B", total: 6, status: "rascunho" }));
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ["pedidos"] });
    expect(screen.getByRole("button", { name: /Revisar pedidos/ })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: /Revisar pedidos/ }));
    expect(screen.getByRole("button", { name: /Revisar pedidos/ })).toHaveAttribute("aria-expanded", "false");
    expect(mocks.salvar).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
    await waitFor(() => expect(scroll).toHaveBeenCalledWith({ behavior: "smooth" }));
    Element.prototype.scrollIntoView = originalScroll;
  });
  it("falha na criação mantém a estratégia não aplicada e a revisão recolhida, sem confirmação de sucesso", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.insertError = { message: "Falha simulada na criação" };
    abrir("rascunho", { aplicada: false, abrirPedidos: false });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar automaticamente" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Aplicar automaticamente" })).toBeEnabled());
    expect(mocks.insert).toHaveBeenCalledTimes(1);
    expect(carregarFechamento("cot-test").aplicada).toBe(false);
    expect(screen.getByRole("button", { name: /Revisar pedidos/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Estratégia aplicada")).not.toBeInTheDocument();
    expect(mocks.salvar).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
  });
  it("envia a atualização com a emissão original, não com a data atual", async () => {
    mocks.salvar.mockImplementation(async (p: any) => { const r = { numero: 1072, atualizado: true, createdAt: "2026-12-16T13:00:00.000Z" }; await p.abrirWhatsApp(r); return r; });
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido para Atacado A" }));
    await waitFor(() => expect(window.open).toHaveBeenCalled());
    const mensagem = decodeURIComponent(vi.mocked(window.open).mock.calls[0][0] as string);
    expect(mensagem).toContain("Emissão: 16/12/2026");
    expect(mensagem).toContain("PEDIDO ATUALIZADO");
  });
  it("economia do cabeçalho usa a média na quantidade efetiva e recalcula após o ajuste", async () => {
    abrir();
    const cabecalho = () => screen.getByTestId("economia-cabecalho").textContent!.replace(/\u00a0/g, " ");
    // Arroz: média (5+6)/2 = 5,50 × 2 cx × 12 = 132, comprado por 120. Sal: média 3 = preço pago.
    expect(cabecalho()).toContain("R$ 12,00");
    expect(cabecalho()).toContain("Economia estimada");
    // 12 sobre 132 pela média = 9,09%; o Sal, com um só preço, fica fora dos dois lados.
    expect(cabecalho()).toContain("9,09% de economia");
    expect(screen.getAllByText(/1 item sem base de comparação/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade de Arroz" }));
    // 3 cx: média 198 contra 180 comprados; a base antiga (132) daria resultado negativo.
    await waitFor(() => expect(cabecalho()).toContain("R$ 18,00"));
    expect(cabecalho()).not.toContain("Acima da média");
    expect(screen.getByTestId("economia-melhor-preco").textContent!.replace(/\u00a0/g, " ")).toContain("R$ 18,00");
  });
  it("aumenta a caixa e envia a quantidade final, fator e subtotal corretos", async () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade de Arroz" }));
    await waitFor(() => expect(carregarFechamento("cot-test").ajustes.arroz?.quantidade).toBe(3));
    expect(mocks.update).toHaveBeenCalledWith("pedidos", { total: 180 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Enviar pedido para Atacado A" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido para Atacado A" }));
    await waitFor(() => expect(mocks.salvar).toHaveBeenCalledWith(expect.objectContaining({ items: [expect.objectContaining({ cpId: "arroz", quantidade: 3, fator: 12, preco: 5, total: 180 })] })));
    expect(window.open).toHaveBeenCalledWith(expect.stringContaining("180"), "_blank");
    const url = vi.mocked(window.open).mock.calls[0][0] as string;
    const mensagem = decodeURIComponent(url).replace(/\u00a0/g, " ");
    expect(mensagem).toContain("3 CX c/12 (36 un.) × R$ 5,00/un.\nSubtotal: *R$ 180,00*");
    expect(mensagem).toContain("Favor confirmar o recebimento e a previsão de entrega.");
    expect(mensagem).not.toContain("Preço unit.:");
  });
  it("cancelar a retirada mantém a última embalagem e excluir tira o fornecedor vazio", async () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Diminuir quantidade de Arroz" }));
    await waitFor(() => expect(carregarFechamento("cot-test").ajustes.arroz?.quantidade).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Diminuir quantidade de Arroz" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Diminuir quantidade de Arroz" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(carregarFechamento("cot-test").ajustes.arroz?.quantidade).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Diminuir quantidade de Arroz" }));
    fireEvent.click(screen.getByRole("button", { name: "Excluir da compra desta cotação" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Enviar pedido para Atacado A" })).not.toBeInTheDocument());
    expect(mocks.del).toHaveBeenCalledWith("pedidos");
    expect(carregarFechamento("cot-test").ajustes.arroz).toEqual({ excluido: true });
  });
  it("não permite alterar um pedido já enviado", () => {
    abrir("enviado");
    expect(screen.getByRole("button", { name: "Aumentar quantidade de Arroz" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Diminuir quantidade de Arroz" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade de Arroz" }));
    expect(mocks.update).not.toHaveBeenCalled();
    expect(carregarFechamento("cot-test").ajustes).toEqual({});
  });
  it("desfaz o ajuste pelo bloco recolhível e restaura a quantidade original", async () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade de Arroz" }));
    await waitFor(() => expect(carregarFechamento("cot-test").ajustes.arroz?.quantidade).toBe(3));
    fireEvent.click(screen.getByRole("button", { name: /Ajustes de quantidade/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Desfazer" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(carregarFechamento("cot-test").ajustes.arroz).toBeUndefined());
    expect(mocks.update).toHaveBeenCalledWith("pedidos", { total: 120 });
    expect(screen.queryByRole("region", { name: "Ajustes de quantidade" })).not.toBeInTheDocument();
  });
  it("apresenta o resumo compacto e envio simples em uma cotação nova", async () => {
    abrir();
    const resumo = screen.getByTestId("resumo-envio");
    expect(resumo.textContent).toContain("Melhor Preço");
    expect(resumo.textContent).toContain("2 fornecedores");
    expect(resumo.textContent!.replace(/\u00a0/g, " ")).toContain("R$ 126,00");
    expect(resumo.textContent).toContain("1 pendência de pedido mínimo");
    expect(screen.getByTestId("botao-enviar-pedidos")).toHaveTextContent("Enviar pedidos");
    expect(screen.getByTestId("botao-enviar-pedidos")).not.toHaveTextContent("atualizados");
    await waitFor(() => expect(screen.getByText("Análise concluída")).toBeInTheDocument());
    expect(screen.queryByRole("progressbar", { name: "Processamento da análise" })).not.toBeInTheDocument();
    expect(screen.getByText("2 produtos · 2 fornecedores convidados · 2 com preços válidos")).toBeInTheDocument();
  });
  it("oculta ajuste sem mudança, preserva o registro e atualiza o botão só após alteração real", async () => {
    abrir("rascunho", { reaberta: true, ajustes: { arroz: { quantidade: 2 } } });
    expect(screen.queryByRole("region", { name: "Ajustes de quantidade" })).not.toBeInTheDocument();
    expect(carregarFechamento("cot-test").ajustes.arroz).toEqual({ quantidade: 2 });
    expect(screen.getByTestId("botao-enviar-pedidos")).toHaveTextContent("Enviar pedidos");
    expect(screen.getByTestId("botao-enviar-pedidos")).not.toHaveTextContent("atualizados");

    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade de Arroz" }));
    await waitFor(() => expect(screen.getByTestId("botao-enviar-pedidos")).toHaveTextContent("Enviar pedidos atualizados"));
    expect(screen.getByRole("region", { name: "Ajustes de quantidade" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ajustes de quantidade/ }));
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeInTheDocument();
  });
});