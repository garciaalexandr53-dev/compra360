import { supabase } from "@/integrations/supabase/client";
import { avisoPedidoAtualizado } from "./mensagemPedido";
import { CotacaoEncerradaError, exigirCotacaoAtiva } from "./protecaoCotacao";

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
  await exigirCotacaoAtiva(params.cotacaoId);

  const buscarPedido = () => supabase
    .from("pedidos")
    .select("id, numero, status, enviado_at, itens, versao, created_at, condicoes")
    .eq("cotacao_id", params.cotacaoId)
    .eq("fornecedor_id", params.fornecedorId);
  const { data: existing, error: erroBusca } = await buscarPedido()
    .in("status", ["enviado", "confirmado", "recebido"])
    .order("enviado_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("id")
    .limit(1)
    .maybeSingle();
  // Sem saber se o pedido já existe, não gravar: evitaria um pedido duplicado.
  if (erroBusca) throw erroBusca;
  let rascunho: any = null;
  if (!existing) {
    const { data, error } = await buscarPedido().eq("status", "rascunho")
      .order("enviado_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).order("id").limit(1).maybeSingle();
    if (error) throw error;
    rascunho = data;
  }

  // Recalcula a decisão se outro aparelho enviou/conferiu entre a leitura e a gravação.
  let ex = (existing ?? rascunho) as any;
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    let mudou = false;
    let atualizado = false;
    if (ex) {
      const jaEnviado = ex.status !== "rascunho" && !!ex.enviado_at;
      // A conferência da loja só é reaberta quando os itens mudam de fato.
      mudou = assinaturaItens(ex.itens) !== assinaturaItens(itens);
      if (ex.status === "recebido" && mudou) {
        const ok = window.confirm(
          `O pedido #${ex.numero} (${params.fornecedorNome || "fornecedor"}) já foi conferido na loja.\n\nEnviar uma versão corrigida vai reabrir a conferência desse pedido. Continuar?`,
        );
        if (!ok) return null;
      }
      atualizado = jaEnviado && !!ex.itens && (mudou || condicoesMudaram(ex.condicoes, condicoes));
    }
    const { data, error } = await supabase.rpc("enviar_pedido" as never, {
      _cotacao_id: params.cotacaoId, _fornecedor_id: params.fornecedorId,
      _total: total, _itens: itens, _condicoes: condicoes, _loja_id: params.lojaId ?? null,
      _pedido_id: ex?.id ?? null, _base_status: ex?.status ?? null, _base_enviado_at: ex?.enviado_at ?? null,
      _atualizado: atualizado, _itens_mudaram: mudou,
    } as never);
    if (error) {
      if (error.code === "PGRST202") throw new Error("A proteção de envio ainda não foi ativada. Nenhum pedido foi enviado.");
      throw error;
    }
    const r = data as any;
    if (r?.motivo === "cotacao_encerrada") throw new CotacaoEncerradaError();
    if (r?.motivo === "pedido_alterado") { ex = r.atual; continue; }
    if (r?.gravado === true && r.id && r.created_at) {
      return { id: r.id, numero: r.numero ?? null, atualizado: r.atualizado === true, versao: Number(r.versao) || 1, createdAt: r.created_at };
    }
    throw new Error("Não foi possível confirmar a gravação do pedido. Atualize a tela antes de enviar.");
  }
  throw new Error("Este pedido está sendo atualizado em outro aparelho. Atualize a tela antes de reenviar.");
}

/** Aviso das mensagens geradas pela IA; o número do pedido não é repetido no aviso. */
export const cabecalhoAtualizado = (_numero?: number | null) => `${avisoPedidoAtualizado()}\n`;
