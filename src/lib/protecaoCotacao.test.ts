import { beforeEach, describe, expect, it, vi } from "vitest";
import { exigirCotacaoAtiva, MENSAGEM_COTACAO_ENCERRADA } from "./protecaoCotacao";
import { salvarPedidoEnviado, snapshotItens } from "./pedidoItens";

const db = vi.hoisted(() => ({ cotacao: { id: "c", status: "ativa" } as any, pedido: null as any, rpc: vi.fn(), gravacoes: 0 }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: (table: string) => {
    const q: any = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
      maybeSingle: async () => ({ data: table === "cotacoes" ? db.cotacao : db.pedido, error: null }) };
    return q;
  },
  rpc: (...args: any[]) => db.rpc(...args),
} }));
const itens = [{ produto: "Arroz", embalagem: "UNI", fator: 1, quantidade: 1, preco: 5, total: 5 }];
const params = { cotacaoId: "c", fornecedorId: "f", items: itens, abrirWhatsApp: () => true };
const atual = { id: "p", numero: 42, created_at: "2026-01-01T10:00:00Z", enviado_at: "2026-12-20T01:00:00Z", status: "enviado", itens: snapshotItens(itens), versao: 1 };
beforeEach(() => { vi.restoreAllMocks(); db.cotacao = { id: "c", status: "ativa" }; db.pedido = null; db.rpc.mockReset(); db.gravacoes = 0; });

describe("proteção do envio", () => {
  it("recusa compra já finalizada antes de qualquer tentativa de gravar", async () => {
    db.cotacao.status = "finalizada";
    await expect(salvarPedidoEnviado(params)).rejects.toThrow(MENSAGEM_COTACAO_ENCERRADA);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("cotação inexistente ou de outro cliente não permite continuar", async () => {
    db.cotacao = null;
    await expect(exigirCotacaoAtiva("c")).rejects.toThrow("Cotação não encontrada");
  });
  it("finalização entre a leitura e a gravação é recusada pela operação única", async () => {
    db.rpc.mockResolvedValue({ data: { gravado: false, motivo: "cotacao_encerrada", status: "finalizada" } });
    await expect(salvarPedidoEnviado(params)).rejects.toThrow(MENSAGEM_COTACAO_ENCERRADA);
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it("sem a operação do banco instalada não usa gravação direta como alternativa", async () => {
    db.rpc.mockResolvedValue({ error: { code: "PGRST202" } });
    await expect(salvarPedidoEnviado(params)).rejects.toThrow("ainda não foi ativada");
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it("outro aparelho enviou primeiro: usa o pedido devolvido, não cria outro nem muda a versão", async () => {
    db.rpc.mockResolvedValueOnce({ data: { gravado: false, motivo: "pedido_alterado", atual } })
      .mockResolvedValueOnce({ data: { ...atual, gravado: true, atualizado: false } });
    const r = await salvarPedidoEnviado(params);
    expect(r).toMatchObject({ id: "p", numero: 42, versao: 1, atualizado: false });
    expect(db.rpc.mock.calls[1][1]).toMatchObject({ _pedido_id: "p", _base_status: "enviado", _base_enviado_at: atual.enviado_at, _atualizado: false });
  });
  it("itens diferentes com mesmo total geram atualização após reabertura", async () => {
    db.pedido = atual;
    db.rpc.mockResolvedValue({ data: { ...atual, gravado: true, atualizado: true, versao: 2 } });
    const r = await salvarPedidoEnviado({ ...params, items: [{ ...itens[0], produto: "Feijão" }] });
    expect(r).toMatchObject({ atualizado: true, versao: 2 });
    expect(db.rpc.mock.calls[0][1]).toMatchObject({ _total: 5, _atualizado: true, _itens_mudaram: true });
  });
  it("conferência ocorreu enquanto o WhatsApp abria: o pedido conferido não é sobrescrito", async () => {
    db.pedido = atual;
    db.rpc.mockResolvedValueOnce({ data: { gravado: false, motivo: "pedido_alterado", atual: { ...atual, status: "recebido" } } });
    await expect(salvarPedidoEnviado({ ...params, items: [{ ...itens[0], quantidade: 2, total: 10 }] })).rejects.toThrow("alterado em outro aparelho");
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it("mudança de pedido conferido cancelada antes da gravação", async () => {
    db.pedido = { ...atual, status: "recebido" };
    vi.spyOn(window, "confirm").mockReturnValue(false);
    expect(await salvarPedidoEnviado({ ...params, items: [{ ...itens[0], total: 10 }] })).toBeNull();
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("concorrência persistente para com aviso, sem tentativas ilimitadas", async () => {
    db.rpc.mockResolvedValue({ data: { gravado: false, motivo: "pedido_alterado", atual: { ...atual, status: "rascunho", enviado_at: null } } });
    const abrirWhatsApp = vi.fn(() => true);
    await expect(salvarPedidoEnviado({ ...params, abrirWhatsApp })).rejects.toThrow("outro aparelho");
    expect(db.rpc).toHaveBeenCalledTimes(3);
    expect(abrirWhatsApp).not.toHaveBeenCalled();
  });
});
