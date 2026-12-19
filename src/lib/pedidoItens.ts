import { supabase } from "@/integrations/supabase/client";
import { avisoPedidoAtualizado } from "./mensagemPedido";

export interface PedidoItemSnapshot {
  produto: string;
  embalagem: string;
  fator: number;
  quantidade: number;
  preco: number;
  total: number;
}

type ItemLike = { produto: string; embalagem?: string; fator?: number; quantidade: number; preco: number; total: number };

/** Foto exata dos itens enviados ao fornecedor (o que a loja vai conferir). */
export const snapshotItens = (items: ItemLike[]): PedidoItemSnapshot[] =>
  [...items]
    .sort((a, b) => a.produto.localeCompare(b.produto))
    .map((it) => ({
      produto: it.produto,
      embalagem: it.embalagem || "UNI",
      fator: Number(it.fator) || 1,
      quantidade: Number(it.quantidade) || 0,
      preco: Number(it.preco) || 0,
      total: Number(it.total) || 0,
    }));

/** Condições comerciais que acompanham o pedido enviado. */
export interface CondicoesPedido { pagamento: string }

const texto = (valor: unknown) => String(valor ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const numero = (valor: unknown, casas: number) => (Number(valor) || 0).toFixed(casas);

/**
 * Assinatura comercial dos itens: produto, embalagem, fator, quantidade, preço e total.
 * Não depende da ordem dos campos (o banco reorganiza o JSON) nem da ordem dos itens.
 */
export function assinaturaItens(itens: unknown): string {
  if (!Array.isArray(itens)) return "";
  return itens
    .map((it: any) => [
      texto(it?.produto), texto(it?.embalagem || "UNI"), numero(it?.fator || 1, 3),
      numero(it?.quantidade, 3), numero(it?.preco, 4), numero(it?.total, 2),
    ].join("|"))
    .sort()
    .join("\n");
}

export const condicoesPedido = (pagamento?: string | null): CondicoesPedido => ({
  pagamento: String(pagamento ?? "").normalize("NFC").replace(/\s+/g, " ").trim(),
});

/** Pedido antigo, sem condições gravadas, não conta como alteração: não há com o que comparar. */
export function condicoesMudaram(anteriores: unknown, novas: CondicoesPedido): boolean {
  if (!anteriores || typeof anteriores !== "object" || Array.isArray(anteriores)) return false;
  return texto((anteriores as any).pagamento) !== texto(novas.pagamento);
}

export interface PedidoSalvo {
  id: string;
  numero: number | null;
  /** Data original de criação, nunca a data do reenvio. */
  createdAt: string;
  /** true quando substitui um pedido já enviado com itens ou condições comerciais diferentes */
  atualizado: boolean;
  versao: number;
}

/**
 * Grava/atualiza o pedido como enviado junto com a lista exata de itens.
 * Retorna null se o usuário cancelar a alteração de um pedido já conferido.
 */
export async function salvarPedidoEnviado(params: {
  cotacaoId: string;
  fornecedorId: string;
  fornecedorNome?: string;
  items: ItemLike[];
  /** Condição de pagamento informada ao fornecedor neste envio. */
  pagamento?: string | null;
  userId?: string | null;
  lojaId?: string | null;
}): Promise<PedidoSalvo | null> {
  const itens = snapshotItens(params.items);
  const total = itens.reduce((s, it) => s + it.total, 0);
  const condicoes = condicoesPedido(params.pagamento);
  const agora = new Date().toISOString();

  const { data: existing, error: erroBusca } = await supabase
    .from("pedidos")
    .select("id, numero, status, enviado_at, itens, versao, created_at, condicoes")
    .eq("cotacao_id", params.cotacaoId)
    .eq("fornecedor_id", params.fornecedorId)
    .limit(1)
    .maybeSingle();
  // Sem saber se o pedido já existe, não gravar: evitaria um pedido duplicado.
  if (erroBusca) throw erroBusca;

  if (existing) {
    const ex = existing as any;
    const jaEnviado = ex.status !== "rascunho" && !!ex.enviado_at;
    // A conferência da loja só é reaberta quando os itens mudam de fato.
    const mudou = assinaturaItens(ex.itens) !== assinaturaItens(itens);
    if (ex.status === "recebido" && mudou) {
      const ok = window.confirm(
        `O pedido #${ex.numero} (${params.fornecedorNome || "fornecedor"}) já foi conferido na loja.\n\nEnviar uma versão corrigida vai reabrir a conferência desse pedido. Continuar?`,
      );
      if (!ok) return null;
    }
    const atualizado = jaEnviado && !!ex.itens && (mudou || condicoesMudaram(ex.condicoes, condicoes));
    const versao = atualizado ? (Number(ex.versao) || 1) + 1 : Number(ex.versao) || 1;
    const { data, error } = await supabase
      .from("pedidos")
      .update({ total, itens: itens as any, condicoes: condicoes as any, versao, status: (ex.status === "recebido" && !mudou ? "recebido" : "enviado") as any, enviado_at: agora } as any)
      .eq("id", ex.id)
      .select("id, numero, created_at")
      .single();
    if (error) throw error;
    return { id: data.id, numero: (data as any).numero ?? null, atualizado, versao, createdAt: ex.created_at };
  }

  const { data, error } = await supabase
    .from("pedidos")
    .insert({
      cotacao_id: params.cotacaoId,
      fornecedor_id: params.fornecedorId,
      status: "enviado" as any,
      total,
      itens: itens as any,
      condicoes: condicoes as any,
      enviado_at: agora,
      created_by: params.userId ?? null,
      loja_id: params.lojaId ?? null,
    } as any)
    .select("id, numero, created_at")
    .single();
  if (error) throw error;
  return { id: data.id, numero: (data as any).numero ?? null, atualizado: false, versao: 1, createdAt: data.created_at };
}

/** Aviso das mensagens geradas pela IA; o número do pedido não é repetido no aviso. */
export const cabecalhoAtualizado = (_numero?: number | null) => `${avisoPedidoAtualizado()}\n`;
