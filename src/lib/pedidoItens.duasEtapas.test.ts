import { beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAGEM_COTACAO_ENCERRADA } from "./protecaoCotacao";
import {
  MENSAGEM_ENVIO_NAO_CONFIRMADO, MENSAGEM_WHATSAPP_NAO_ABRIU, salvarPedidoEnviado, snapshotItens, WhatsAppNaoAbriuError,
} from "./pedidoItens";

// Banco em memória com as regras de enviar_pedido (scripts/trava-finalizada/migracao.sql):
// confere a cotação e o pedido lido; _preparar nunca grava "enviado".
const db = vi.hoisted(() => ({
  cotacao: { id: "c", status: "ativa" } as any, pedidos: [] as any[], chamadas: [] as any[],
  falhas: 0, antesDoRegistro: null as null | (() => void), gravarEPerderResposta: false,
}));
const alvo = () => [...db.pedidos].sort((a, b) => Number(b.status !== "rascunho") - Number(a.status !== "rascunho"))[0] ?? null;
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: (tabela: string) => {
    let status: string[] | null = null;
    const q: any = { select: () => q, eq: (c: string, v: string) => { if (c === "status") status = [v]; return q; },
      in: (_c: string, v: string[]) => { status = v; return q; }, order: () => q, limit: () => q,
      maybeSingle: async () => {
        const achado = tabela === "cotacoes" ? db.cotacao : db.pedidos.find((p) => !status || status.includes(p.status));
        return { data: achado ? { ...achado } : null, error: null };
      } };
    return q;
  },
  rpc: async (_nome: string, p: any) => {
    db.chamadas.push(p);
    if (!p._preparar) {
      db.antesDoRegistro?.();
      if (db.falhas > 0) { db.falhas--; return { data: null, error: { message: "TypeError: Failed to fetch" } }; }
    }
    if (db.cotacao.status !== "ativa") return { data: { gravado: false, motivo: "cotacao_encerrada", status: db.cotacao.status }, error: null };
    const ex = alvo();
    if (!ex) {
      if (p._pedido_id) return { data: { gravado: false, motivo: "pedido_alterado", atual: null }, error: null };
      const novo = { id: "p1", numero: 3001, created_at: "2026-12-20T10:00:00.000Z", versao: 1, total: p._total, itens: p._itens,
        condicoes: p._condicoes, status: p._preparar ? "rascunho" : "enviado", enviado_at: p._preparar ? null : "2026-12-20T10:00:05.000Z" };
      db.pedidos.push(novo);
      return { data: { ...novo, gravado: !p._preparar, preparado: !!p._preparar, atualizado: false }, error: null };
    }
    if (ex.id !== p._pedido_id || ex.status !== p._base_status || (ex.enviado_at ?? null) !== (p._base_enviado_at ?? null)) {
      return { data: { gravado: false, motivo: "pedido_alterado", atual: { ...ex } }, error: null };
    }
    if (p._preparar) {
      if (ex.status === "rascunho") Object.assign(ex, { total: p._total, itens: p._itens, condicoes: p._condicoes });
      return { data: { ...ex, gravado: false, preparado: true }, error: null };
    }
    Object.assign(ex, { total: p._total, itens: p._itens, condicoes: p._condicoes, versao: ex.versao + (p._atualizado ? 1 : 0),
      status: "enviado", enviado_at: "2026-12-20T11:00:00.000Z" });
    if (db.gravarEPerderResposta) { db.gravarEPerderResposta = false; return { data: null, error: { message: "TypeError: Failed to fetch" } }; }
    return { data: { ...ex, gravado: true, atualizado: !!p._atualizado }, error: null };
  },
} }));

const arroz = { produto: "Arroz", embalagem: "FD", fator: 6, quantidade: 2, preco: 20, total: 240 };
const enviado = () => ({ id: "p9", numero: 1072, created_at: "2026-12-16T13:00:00.000Z", versao: 2, total: 240,
  itens: snapshotItens([arroz]), condicoes: { pagamento: "21 dias" }, status: "enviado", enviado_at: "2026-12-16T13:05:00.000Z" });
const enviar = (abrirWhatsApp: any, items: any[] = [arroz]) =>
  salvarPedidoEnviado({ cotacaoId: "c", fornecedorId: "f", items, pagamento: "21 dias", abrirWhatsApp, esperasConfirmacao: [0, 0] });

beforeEach(() => {
  db.cotacao = { id: "c", status: "ativa" }; db.pedidos = []; db.chamadas = [];
  db.falhas = 0; db.antesDoRegistro = null; db.gravarEPerderResposta = false;
});

describe("envio do pedido em duas etapas", () => {
  it("primeiro envio com o WhatsApp bloqueado: fica rascunho, com número, e nada é registrado como enviado", async () => {
    await expect(enviar(() => false)).rejects.toThrow(MENSAGEM_WHATSAPP_NAO_ABRIU);
    await expect(enviar(() => false)).rejects.toBeInstanceOf(WhatsAppNaoAbriuError);
    expect(db.pedidos).toHaveLength(1);
    expect(db.pedidos[0]).toMatchObject({ status: "rascunho", enviado_at: null, numero: 3001 });
    expect(db.chamadas.every((c) => c._preparar === true)).toBe(true);
  });

  it("reenvio com o WhatsApp bloqueado: o pedido anterior fica idêntico e nada é gravado", async () => {
    db.pedidos = [enviado()];
    const antes = JSON.stringify(db.pedidos);
    await expect(enviar(() => false, [{ ...arroz, quantidade: 5, total: 600 }])).rejects.toThrow(MENSAGEM_WHATSAPP_NAO_ABRIU);
    expect(JSON.stringify(db.pedidos)).toBe(antes);
    expect(db.chamadas).toHaveLength(0);
  });

  it("a mensagem recebe número, emissão e aviso antes de qualquer registro de envio", async () => {
    db.pedidos = [enviado()];
    const abrir = vi.fn((p: any) => { expect(db.pedidos[0].status).toBe("enviado"); expect(db.pedidos[0].total).toBe(240); return !!p; });
    const r = await enviar(abrir, [{ ...arroz, quantidade: 5, total: 600 }]);
    expect(abrir).toHaveBeenCalledWith(expect.objectContaining({ numero: 1072, createdAt: "2026-12-16T13:00:00.000Z", atualizado: true, versao: 3 }));
    expect(r).toMatchObject({ id: "p9", numero: 1072, atualizado: true, versao: 3 });
    expect(db.pedidos[0]).toMatchObject({ total: 600, versao: 3, status: "enviado" });
  });

  it("WhatsApp aberto no primeiro envio: o rascunho é confirmado no mesmo pedido", async () => {
    const abrir = vi.fn(() => { expect(db.pedidos[0].status).toBe("rascunho"); return true; });
    const r = await enviar(abrir);
    expect(abrir).toHaveBeenCalledWith(expect.objectContaining({ numero: 3001, atualizado: false, versao: 1 }));
    expect(r).toMatchObject({ id: "p1", numero: 3001, versao: 1, atualizado: false });
    expect(db.pedidos).toHaveLength(1);
    expect(db.pedidos[0].status).toBe("enviado");
    expect(db.chamadas.map((c) => c._preparar)).toEqual([true, false]);
  });

  it("nova tentativa depois da falha usa o mesmo rascunho: um pedido só, mesmo número", async () => {
    await expect(enviar(() => false)).rejects.toThrow(MENSAGEM_WHATSAPP_NAO_ABRIU);
    const r = await enviar(() => true, [{ ...arroz, quantidade: 3, total: 360 }]);
    expect(r).toMatchObject({ id: "p1", numero: 3001, atualizado: false, versao: 1 });
    expect(db.pedidos).toHaveLength(1);
    expect(db.pedidos[0]).toMatchObject({ status: "enviado", total: 360 });
  });

  it("finalizada em outro aparelho antes do registro: interrompe, avisa e não registra", async () => {
    db.antesDoRegistro = () => { db.cotacao.status = "finalizada"; };
    await expect(enviar(() => true)).rejects.toThrow(MENSAGEM_COTACAO_ENCERRADA);
    expect(db.pedidos[0]).toMatchObject({ status: "rascunho", enviado_at: null });
  });

  it("falha de conexão ao voltar do WhatsApp: tenta de novo e registra uma única vez", async () => {
    db.falhas = 2;
    const r = await enviar(() => true);
    expect(r).toMatchObject({ id: "p1", numero: 3001 });
    expect(db.pedidos).toHaveLength(1);
    expect(db.pedidos[0].status).toBe("enviado");
  });

  it("sem conexão em todas as tentativas: avisa que o envio não ficou registrado e mantém o rascunho", async () => {
    db.falhas = 9;
    await expect(enviar(() => true)).rejects.toThrow(MENSAGEM_ENVIO_NAO_CONFIRMADO);
    expect(db.pedidos[0].status).toBe("rascunho");
    expect(db.chamadas.filter((c) => !c._preparar)).toHaveLength(3);
  });

  it("registro gravado com resposta perdida: a nova tentativa reconhece o envio, sem duplicar nem subir a versão de novo", async () => {
    db.pedidos = [enviado()];
    db.gravarEPerderResposta = true;
    const r = await enviar(() => true, [{ ...arroz, quantidade: 5, total: 600 }]);
    expect(r).toMatchObject({ id: "p9", numero: 1072, atualizado: true, versao: 3 });
    expect(db.pedidos).toHaveLength(1);
    expect(db.pedidos[0]).toMatchObject({ total: 600, versao: 3 });
  });

  it("falha ao montar a mensagem não registra envio", async () => {
    await expect(enviar(async () => { throw new Error("IA indisponível"); })).rejects.toThrow("IA indisponível");
    expect(db.pedidos[0].status).toBe("rascunho");
  });
});
