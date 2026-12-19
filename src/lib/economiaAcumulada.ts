import { calcularEconomiaEnviada, pedidoFoiEnviado } from "./conclusaoPedidos";
import type { EconomiaVsMedia, SituacaoEconomia } from "./economiaVsMedia";
import { fetchAllRows, fetchPrecosByCpIds } from "./supabaseHelpers";

export interface CotacaoAcumulada {
  id: string;
  status: string;
  loja_id?: string | null;
  created_at: string;
  finalizada_at?: string | null;
}

export interface EconomiaAcumulada extends EconomiaVsMedia {
  /** Cotações finalizadas com pedido enviado e base para comparar (completa + parcial). */
  cotacoesConsideradas: number;
  cotacoesCompletas: number;
  cotacoesParciais: number;
  /** Compras enviadas sem dados suficientes: sem itens gravados no pedido ou sem dois preços válidos. */
  cotacoesSemBase: number;
}

const centavos = (valor: number) => Math.round((valor + Number.EPSILON) * 100) / 100;
const temItens = (pedido: any) => Array.isArray(pedido?.itens) && pedido.itens.length > 0;
const instante = (valor?: string | null) => (valor ? new Date(valor).getTime() || 0 : 0);

/** Data usada nos filtros de período: a finalização; sem ela, a criação. */
export const dataReferenciaCotacao = (c: { finalizada_at?: string | null; created_at: string }) =>
  instante(c.finalizada_at || c.created_at);

/**
 * Pedidos que valem para a economia: só os enviados e um por fornecedor em cada cotação.
 * Havendo repetidos, fica o enviado mais recente; rascunho nunca substitui um enviado.
 */
export function pedidosEnviadosValidos<T extends { cotacao_id: string; fornecedor_id: string; status: string; enviado_at?: string | null; created_at?: string | null }>(pedidos: T[]): T[] {
  const porChave = new Map<string, T>();
  for (const pedido of pedidos) {
    if (!pedidoFoiEnviado(pedido)) continue;
    const chave = `${pedido.cotacao_id}:${pedido.fornecedor_id}`;
    const atual = porChave.get(chave);
    const ordem = (p: T) => [instante(p.enviado_at), instante(p.created_at)];
    if (!atual) { porChave.set(chave, pedido); continue; }
    const [a1, a2] = ordem(atual);
    const [b1, b2] = ordem(pedido);
    if (b1 > a1 || (b1 === a1 && b2 > a2)) porChave.set(chave, pedido);
  }
  return [...porChave.values()];
}

/**
 * Economia acumulada dos pedidos enviados de cotações finalizadas, pela mesma conta das demais telas.
 * Cada cotação entra uma única vez, com os pedidos atuais. Cotações sem pedido enviado ficam fora;
 * compras sem dados suficientes são contadas à parte e nunca viram economia zero.
 */
export function calcularEconomiaAcumulada(cotacoes: CotacaoAcumulada[], pedidos: any[], produtos: any[], precos: any[]): EconomiaAcumulada {
  const pedidosPorCotacao = new Map<string, any[]>();
  for (const p of pedidosEnviadosValidos(pedidos)) {
    if (!pedidosPorCotacao.has(p.cotacao_id)) pedidosPorCotacao.set(p.cotacao_id, []);
    pedidosPorCotacao.get(p.cotacao_id)!.push(p);
  }
  const produtosPorCotacao = new Map<string, any[]>();
  const cotacaoDoProduto = new Map<string, string>();
  for (const cp of produtos) {
    cotacaoDoProduto.set(cp.id, cp.cotacao_id);
    if (!produtosPorCotacao.has(cp.cotacao_id)) produtosPorCotacao.set(cp.cotacao_id, []);
    produtosPorCotacao.get(cp.cotacao_id)!.push(cp);
  }
  const precosPorCotacao = new Map<string, any[]>();
  for (const preco of precos) {
    const cotId = cotacaoDoProduto.get(preco.cotacao_produto_id);
    if (!cotId) continue;
    if (!precosPorCotacao.has(cotId)) precosPorCotacao.set(cotId, []);
    precosPorCotacao.get(cotId)!.push(preco);
  }

  let custoMedio = 0, totalComparado = 0, itensComparados = 0, itensSemMedia = 0;
  let completas = 0, parciais = 0, semBase = 0;
  const vistas = new Set<string>();
  for (const cot of cotacoes) {
    if (cot.status !== "finalizada" || vistas.has(cot.id)) continue;
    vistas.add(cot.id);
    const enviados = pedidosPorCotacao.get(cot.id);
    if (!enviados?.length) continue;
    const e = calcularEconomiaEnviada(enviados, produtosPorCotacao.get(cot.id) ?? [], precosPorCotacao.get(cot.id) ?? []);
    if (e.situacao === "sem-base") { semBase += 1; continue; }
    custoMedio += e.custoMedio;
    totalComparado += e.totalComparado;
    itensComparados += e.itensComparados;
    itensSemMedia += e.itensSemMedia;
    if (e.itensSemMedia === 0 && enviados.every(temItens)) completas += 1; else parciais += 1;
  }

  const base = centavos(custoMedio);
  const economia = centavos(custoMedio - totalComparado);
  const temBase = itensComparados > 0 && base > 0;
  const situacao: SituacaoEconomia = !temBase ? "sem-base" : economia > 0 ? "economia" : economia < 0 ? "acima" : "neutro";
  return {
    custoMedio: base,
    totalComparado: centavos(totalComparado),
    economia,
    percentual: temBase ? centavos((economia / base) * 100) : null,
    acimaDaMedia: temBase && economia < 0,
    situacao,
    itensComparados,
    itensSemMedia,
    cotacoesConsideradas: completas + parciais,
    cotacoesCompletas: completas,
    cotacoesParciais: parciais,
    cotacoesSemBase: semBase,
  };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Textos de cobertura do card, com singular e plural. */
export function apresentarCobertura(e: EconomiaAcumulada) {
  const partes: string[] = [];
  if (e.cotacoesCompletas) partes.push(`${e.cotacoesCompletas} com comparação completa`);
  if (e.cotacoesParciais) partes.push(`${e.cotacoesParciais} com comparação parcial`);
  return {
    consideradas: plural(e.cotacoesConsideradas, "cotação considerada", "cotações consideradas"),
    detalhe: partes.length ? `${partes.join(" e ")}.` : null,
    semBase: e.cotacoesSemBase
      ? `${plural(e.cotacoesSemBase, "cotação sem dados suficientes", "cotações sem dados suficientes")} para calcular a economia.`
      : null,
  };
}

const CHUNK = 40;

/** Pedidos enviados das cotações informadas, com paginação completa e ordem estável. */
export async function carregarPedidosEnviados(cotacaoIds: string[]) {
  const out: any[] = [];
  for (let i = 0; i < cotacaoIds.length; i += CHUNK) {
    const slice = cotacaoIds.slice(i, i + CHUNK);
    out.push(...await fetchAllRows<any>(
      "pedidos",
      "id, cotacao_id, fornecedor_id, status, total, itens, enviado_at, created_at",
      (q) => q.in("cotacao_id", slice).in("status", ["enviado", "confirmado", "recebido"]).order("id"),
      200,
    ));
  }
  return out;
}

/** Tudo o que a economia acumulada precisa, respeitando as permissões de quem está logado. */
export async function carregarEconomiaAcumulada(lojaId?: string | null) {
  const cotacoes = await fetchAllRows<CotacaoAcumulada>(
    "cotacoes",
    "id, status, loja_id, created_at, finalizada_at",
    (q) => { const f = q.eq("status", "finalizada").order("id"); return lojaId ? f.eq("loja_id", lojaId) : f; },
  );
  const ids = cotacoes.map((c) => c.id);
  if (!ids.length) return { cotacoes, pedidos: [], produtos: [], precos: [] };
  const pedidos = await carregarPedidosEnviados(ids);
  const produtos: any[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK);
    produtos.push(...await fetchAllRows<any>(
      "cotacao_produtos",
      "id, cotacao_id, produto_id, nome, produtos(nome)",
      (q) => q.in("cotacao_id", slice).order("id"),
    ));
  }
  const precos = await fetchPrecosByCpIds<any>(produtos.map((cp) => cp.id), "cotacao_produto_id, fornecedor_id, preco", (q) => q.gt("preco", 0).order("id"));
  return { cotacoes, pedidos, produtos, precos };
}
