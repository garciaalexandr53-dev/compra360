import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SendOrdersModal from "./SendOrdersModal";
const registro = vi.hoisted(() => vi.fn().mockResolvedValue("h"));
vi.mock("@/lib/envioFornecedor", () => ({ registrarEnvio: registro, fetchStatusEnviosCotacao: async () => [] }));
vi.mock("@/components/dashboard/HistoricoEnvioSheet", () => ({ default: () => null }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const fornecedor = { id: "f", nome: "Fornecedor de teste" } as any;
function abrir(enviar: any) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><SendOrdersModal open onOpenChange={() => {}} cotacaoId="c" orders={[{ fornecedor, items: [{ produto: "Arroz", quantidade: 1, preco: 5, total: 5 }], total: 5 } as any]} onSendOrder={enviar} /></QueryClientProvider>);
}
describe("fila de pedidos só registra após a passagem ao WhatsApp", () => {
  it.each(["falha de gravação", "compra finalizada", "reenvio cancelado", "janela bloqueada"])("%s: não avança nem registra envio", async () => {
    const enviar = vi.fn().mockResolvedValue(false);
    abrir(enviar);
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    expect(registro).not.toHaveBeenCalled();
  });
  it("espera o resultado antes de registrar", async () => {
    let liberar: (v: boolean) => void;
    const enviar = vi.fn(() => new Promise<boolean>(r => { liberar = r; }));
    abrir(enviar);
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    expect(registro).not.toHaveBeenCalled();
    liberar!(true);
    await waitFor(() => expect(registro).toHaveBeenCalledWith(expect.objectContaining({ cotacaoId: "c", fornecedorId: "f" })));
  });
});
