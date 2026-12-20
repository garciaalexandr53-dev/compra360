import { beforeEach, describe, expect, it, vi } from "vitest";
import { assinaturaItens, salvarPedidoEnviado } from "./pedidoItens";

// Banco de teste em memória: guarda o pedido como o banco real guardaria.
const db = vi.hoisted(() => ({ pedido: null as any, erroBusca: null as any, gravacoes: 0 }));
vi.mock("./protecaoCotacao", async (load) => ({ ...await load<typeof import("./protecaoCotacao")>(), exigirCotacaoAtiva: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => {
    const chain: any = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain, limit: () => chain,
      maybeSingle: async () => ({ data: db.pedido, error: db.erroBusca }) };
    return chain;
  },
  rpc: async (_name: string, p: any) => {
    const anterior = db.pedido;
    if (p._preparar) {
      // Preparação: só reserva o número em rascunho; pedido já enviado não é tocado.
      if (!anterior || anterior.status === "rascunho") {
        db.pedido = { id: "p1", numero: 2001, created_at: "2026-12-16T13:00:00.000Z", versao: 1, ...anterior,
          itens: p._itens, condicoes: p._condicoes, total: p._total, status: "rascunho", enviado_at: null };
      }
      return { data: { ...db.pedido, gravado: false, preparado: true }, error: null };
    }
    db.pedido = { id: "p1", numero: 2001, created_at: "2026-12-16T13:00:00.000Z", ...anterior,
      itens: p._itens, condicoes: p._condicoes, total: p._total,
      versao: (anterior?.versao || 1) + (p._atualizado ? 1 : 0),
      enviado_at: new Date().toISOString(), status: anterior?.status === "recebido" && !p._itens_mudaram ? "recebido" : "enviado" };
    db.gravacoes++;
    return { data: { ...db.pedido, gravado: true, atualizado: p._atualizado }, error: null };
  }
} }));

const arroz = { produto: "Arroz Tio João 5kg", embalagem: "FD", fator: 6, quantidade: 2, preco: 24.9, total: 298.8 };
const feijao = { produto: "Feijão Carioca 1kg", embalagem: "FD", fator: 10, quantidade: 1, preco: 7.5, total: 75 };
const oleo = { produto: "Óleo de Soja 900ml", embalagem: "CX", fator: 20, quantidade: 1, preco: 6.2, total: 124 };
const enviar = (items: any[], pagamento: string | null = "21 dias") =>
  salvarPedidoEnviado({ cotacaoId: "c1", fornecedorId: "f1", items, pagamento, abrirWhatsApp: () => true });

/** Como o banco devolve o JSON: campos reordenados e, aqui, itens em outra ordem. */
const comoOBancoDevolve = (itens: any[]) =>
  [...itens].reverse().map((it) => ({ fator: it.fator, preco: it.preco, total: it.total, produto: it.produto, embalagem: it.embalagem, quantidade: it.quantidade }));

beforeEach(() => { db.pedido = null; db.erroBusca = null; db.gravacoes = 0; });

describe("comparação entre o pedido enviado e o reenvio", () => {
  it("1. primeiro envio: versão 1, sem aviso de atualização", async () => {
    const r = await enviar([arroz, feijao]);
    expect(r).toMatchObject({ atualizado: false, versao: 1, numero: 2001 });
    expect(db.pedido.condicoes).toEqual({ pagamento: "21 dias" });
  });

  it("2. reenvio sem alterações: mesma versão, sem aviso, e o reenvio acontece", async () => {
    await enviar([arroz, feijao]);
    const r = await enviar([arroz, feijao]);
    expect(r).toMatchObject({ atualizado: false, versao: 1, numero: 2001, createdAt: "2026-12-16T13:00:00.000Z" });
    expect(db.gravacoes).toBe(2);
  });

  it("3. alteração de quantidade gera atualização e nova versão", async () => {
    await enviar([arroz, feijao]);
    const r = await enviar([{ ...arroz, quantidade: 3, total: 448.2 }, feijao]);
    expect(r).toMatchObject({ atualizado: true, versao: 2, numero: 2001, createdAt: "2026-12-16T13:00:00.000Z" });
  });

  it("4. alteração de preço gera atualização", async () => {
    await enviar([arroz, feijao]);
    const r = await enviar([arroz, { ...feijao, preco: 7.6, total: 76 }]);
    expect(r).toMatchObject({ atualizado: true, versao: 2 });
  });

  it("5. inclusão e exclusão de produtos geram atualização", async () => {
    await enviar([arroz, feijao]);
    expect(await enviar([arroz, feijao, oleo])).toMatchObject({ atualizado: true, versao: 2 });
    expect(await enviar([arroz, oleo])).toMatchObject({ atualizado: true, versao: 3 });
  });

  it("5b. alteração de embalagem ou fator gera atualização", async () => {
    await enviar([arroz]);
    expect(await enviar([{ ...arroz, embalagem: "CX" }])).toMatchObject({ atualizado: true, versao: 2 });
    expect(await enviar([{ ...arroz, embalagem: "CX", fator: 12, total: 597.6 }])).toMatchObject({ atualizado: true, versao: 3 });
  });

  it("6. alteração da condição de pagamento gera atualização, mesmo com itens iguais", async () => {
    await enviar([arroz, feijao], "21 dias");
    const r = await enviar([arroz, feijao], "28 dias");
    expect(r).toMatchObject({ atualizado: true, versao: 2 });
    expect(db.pedido.condicoes).toEqual({ pagamento: "28 dias" });
    expect(await enviar([arroz, feijao], " 28  DIAS ")).toMatchObject({ atualizado: false, versao: 2 });
  });

  it("7. mudança só na ordem dos campos e dos itens não é alteração", async () => {
    await enviar([arroz, feijao, oleo]);
    db.pedido = { ...db.pedido, itens: comoOBancoDevolve(db.pedido.itens) };
    const r = await enviar([oleo, arroz, feijao]);
    expect(r).toMatchObject({ atualizado: false, versao: 1 });
    expect(assinaturaItens(comoOBancoDevolve([arroz, feijao]))).toBe(assinaturaItens([arroz, feijao]));
  });

  it("8. reenvios sucessivos sem alterações mantêm a versão", async () => {
    await enviar([arroz, feijao]);
    for (let i = 0; i < 5; i++) {
      db.pedido = { ...db.pedido, itens: comoOBancoDevolve(db.pedido.itens) };
      expect(await enviar([arroz, feijao])).toMatchObject({ atualizado: false, versao: 1 });
    }
    expect(db.gravacoes).toBe(6);
  });

  it("pedido antigo, sem condições gravadas, não vira atualização e mantém a versão registrada", async () => {
    db.pedido = { id: "p1", numero: 1072, status: "enviado", enviado_at: "2026-12-16T13:00:00.000Z", created_at: "2026-12-16T13:00:00.000Z",
      versao: 6, condicoes: null, itens: comoOBancoDevolve([arroz, feijao]) };
    expect(await enviar([arroz, feijao])).toMatchObject({ atualizado: false, versao: 6, numero: 1072 });
    expect(db.pedido.condicoes).toEqual({ pagamento: "21 dias" });
  });

  it("pedido já conferido e reenviado sem mudança continua conferido", async () => {
    await enviar([arroz]);
    db.pedido = { ...db.pedido, status: "recebido" };
    await enviar([arroz]);
    expect(db.pedido.status).toBe("recebido");
  });

  it("não grava nada quando a busca do pedido anterior falha", async () => {
    db.erroBusca = new Error("falha de rede");
    await expect(enviar([arroz])).rejects.toThrow("falha de rede");
    expect(db.gravacoes).toBe(0);
  });
});
