import { pedidosEnviadosValidos } from "./economiaAcumulada";
import { fetchAllRows } from "./supabaseHelpers";

/**
 * Totais históricos das compras: fonte única para a lista do Histórico, os detalhes da cotação,
 * os Insights e as exportações.
 *
 * Regra: só contam pedidos enviados, confirmados e recebidos de cotações finalizadas; rascunhos
 * ficam fora mesmo com data de envio gravada. Em cada cotação vale um pedido por fornecedor, o
 * enviado mais recente. O valor é o total gravado no pedido, mesmo quando ele não tem lista de itens.
 * Nada é alterado nos registros: a seleção acontece só na leitura.
 */

export interface PedidoHistorico {
  id?: string;
  cotacao_id: string;
  fornecedor_id: string;
  status: string;
  total?: number | string | null;
  enviado_at?: string | null;
  created_at?: string | null;
  fornecedores?: { nome?: string | null } | null;
}

export interface PedidoComprado {
  fornecedor_id: string;
  fornecedor: string;
  total: number;
}

export interface CompraCotacao {
  /** Soma dos pedidos enviados válidos. */
  total: number;
  pedidos: PedidoComprado[];
}

export interface TotaisCompras {
  totalComprado: number;
  /** Cotações finalizadas com pelo menos um pedido enviado: o divisor do ticket médio. */
  cotacoesComPedido: number;
  /** Cotações do filtro que não geraram compra (sem pedido enviado ou não finalizadas). */
  cotacoesSemPedido: number;
  /** null quando nenhuma cotação do filtro tem pedido enviado. */
  ticketMedio: number | null;
}

export interface RankingCompras {
  nome: string;
  /** Valor dos pedidos enviados; null quando o fornecedor só aparece pelos preços cotados. */
  totalComprado: number | null;
  pedidosEnviados: number;
  /** Competitividade de preço (não é compra): itens em que teve o menor preço cotado. */
  vitorias: number;
  itensCotados: number;
  taxa: number | null;
}

export const SEM_PEDIDO_ENVIADO = "Sem pedido enviado";

const centavos = (valor: number) => Math.round((valor + Number.EPSILON) * 100) / 100;
const valorDoPedido = (p: { total?: number | string | null }) => {
  const n = Number(p.total);
  return Number.isFinite(n) ? n : 0;
};

/** Pedidos enviados válidos agrupados por cotação, com o total gravado de cada um. */
export function comprasPorCotacao(pedidos: PedidoHistorico[]): Map<string, CompraCotacao> {
  const out = new Map<string, CompraCotacao>();
  for (const p of pedidosEnviadosValidos(pedidos)) {
    if (!out.has(p.cotacao_id)) out.set(p.cotacao_id, { total: 0, pedidos: [] });
    const compra = out.get(p.cotacao_id)!;
    compra.pedidos.push({
      fornecedor_id: p.fornecedor_id,
      fornecedor: p.fornecedores?.nome?.trim() || "Fornecedor",
      total: centavos(valorDoPedido(p)),
    });
  }
  for (const compra of out.values()) {
    compra.total = centavos(compra.pedidos.reduce((s, p) => s + p.total, 0));
    compra.pedidos.sort((a, b) => b.total - a.total || a.fornecedor.localeCompare(b.fornecedor));
  }
  return out;
}

/** Compra de uma cotação: só existe quando ela está finalizada e tem pedido enviado. */
export function compraDaCotacao(cotacao: { id: string; status: string }, compras: Map<string, CompraCotacao>): CompraCotacao | null {
  if (cotacao.status !== "finalizada") return null;
  const compra = compras.get(cotacao.id);
  return compra && compra.pedidos.length > 0 ? compra : null;
}

/** Total no período e ticket médio, dividindo só pelas cotações que geraram compra. */
export function calcularTotaisCompras(cotacoes: { id: string; status: string }[], compras: Map<string, CompraCotacao>): TotaisCompras {
  let total = 0, comPedido = 0, semPedido = 0;
  const vistas = new Set<string>();
  for (const cot of cotacoes) {
    if (vistas.has(cot.id)) continue;
    vistas.add(cot.id);
    const compra = compraDaCotacao(cot, compras);
    if (!compra) { semPedido += 1; continue; }
    comPedido += 1;
    total += compra.total;
  }
  return {
    totalComprado: centavos(total),
    cotacoesComPedido: comPedido,
    cotacoesSemPedido: semPedido,
    ticketMedio: comPedido > 0 ? centavos(total / comPedido) : null,
  };
}

/**
 * Ranking pelo valor dos pedidos enviados. Os indicadores de preço (menor preço, itens cotados e
 * taxa) vêm prontos da cotação e ficam em campos separados: não entram no valor comprado.
 */
export function buildRankingCompras(
  cotacoes: { id: string; status: string }[],
  compras: Map<string, CompraCotacao>,
  competitividade: { nome: string; vitorias: number; itensCotados: number; taxa: number | null }[] = [],
  itensCotadosPorFornecedor?: Map<string, number>,
): RankingCompras[] {
  const porNome = new Map<string, RankingCompras>();
  const linha = (nome: string) => {
    if (!porNome.has(nome)) porNome.set(nome, { nome, totalComprado: null, pedidosEnviados: 0, vitorias: 0, itensCotados: 0, taxa: null });
    return porNome.get(nome)!;
  };
  const vistas = new Set<string>();
  for (const cot of cotacoes) {
    if (vistas.has(cot.id)) continue;
    vistas.add(cot.id);
    const compra = compraDaCotacao(cot, compras);
    if (!compra) continue;
    for (const p of compra.pedidos) {
      const l = linha(p.fornecedor);
      l.totalComprado = centavos((l.totalComprado ?? 0) + p.total);
      l.pedidosEnviados += 1;
    }
  }
  for (const c of competitividade) {
    if (!c.nome || c.nome === "—") continue;
    const l = linha(c.nome);
    l.vitorias = c.vitorias;
    l.itensCotados = c.itensCotados;
    l.taxa = c.taxa;
  }
  // Fornecedor com pedido enviado que cotou mas não teve o menor preço em nenhum item.
  for (const l of porNome.values()) {
    if (l.vitorias > 0 || l.itensCotados > 0) continue;
    l.itensCotados = itensCotadosPorFornecedor?.get(l.nome) ?? 0;
    l.taxa = l.itensCotados > 0 ? 0 : null;
  }
  return [...porNome.values()].sort((a, b) =>
    (b.totalComprado ?? -1) - (a.totalComprado ?? -1) || b.vitorias - a.vitorias || a.nome.localeCompare(b.nome));
}

const CHUNK = 40;

/** Pedidos enviados (sem a lista de itens) das cotações informadas, com paginação completa. */
export async function carregarPedidosDoHistorico(cotacaoIds: string[]): Promise<PedidoHistorico[]> {
  const out: PedidoHistorico[] = [];
  for (let i = 0; i < cotacaoIds.length; i += CHUNK) {
    const slice = cotacaoIds.slice(i, i + CHUNK);
    out.push(...await fetchAllRows<PedidoHistorico>(
      "pedidos",
      "id, cotacao_id, fornecedor_id, status, total, enviado_at, created_at, fornecedores(nome)",
      (q) => q.in("cotacao_id", slice).in("status", ["enviado", "confirmado", "recebido"]).order("id"),
    ));
  }
  return out;
}
