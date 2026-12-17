import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/supabaseHelpers";
import { getCotacaoNome, getCotacaoEmbalagem, getCotacaoFator } from "@/lib/buscaProdutos";
import {
  exportCotacaoToPdf,
  type ExportCotacaoMeta,
  type ExportRow,
  type ExportPedidoForn,
} from "@/lib/historicoExports";

export interface CotacaoExportData {
  meta: ExportCotacaoMeta;
  rows: ExportRow[];
  pedidos: ExportPedidoForn[];
}

/** Monta as linhas do pedido (vencedor por produto) a partir de produtos + preços. */
export function buildRowsFromDetails(produtos: any[], precos: any[]): ExportRow[] {
  return produtos.map((cp: any) => {
    const cpPrecos = precos.filter(
      (p: any) => p.cotacao_produto_id === cp.id && p.preco != null && Number(p.preco) > 0
    );
    const sorted = [...cpPrecos].sort((a, b) => Number(a.preco) - Number(b.preco));
    const winner = sorted[0] || null;
    const qtd = Number(cp.quantidade || 1);
    const fator = getCotacaoFator(cp);
    const precoUnit = winner ? Number(winner.preco) : null;
    return {
      nome: getCotacaoNome(cp),
      embalagem: getCotacaoEmbalagem(cp),
      fator,
      qtd,
      fornecedor: winner?.fornecedores?.nome || "—",
      precoUnit,
      total: precoUnit != null ? precoUnit * qtd * fator : null,
      allPrecos: sorted,
    } as ExportRow;
  });
}

/** Agrupa as linhas por fornecedor vencedor. */
export function buildPedidosFromRows(rows: ExportRow[]): ExportPedidoForn[] {
  const byForn = new Map<string, ExportPedidoForn>();
  for (const r of rows) {
    if (!r.fornecedor || r.fornecedor === "—") continue;
    if (!byForn.has(r.fornecedor)) byForn.set(r.fornecedor, { fornecedor: r.fornecedor, itens: [], total: 0 });
    const g = byForn.get(r.fornecedor)!;
    g.itens.push(r);
    g.total += r.total || 0;
  }
  return Array.from(byForn.values()).sort((a, b) => b.total - a.total);
}

/** Nunca redistribui um fechamento: exporta somente o snapshot enviado. */
export function buildExportFromPedidos(pedidosSalvos: any[]): { rows: ExportRow[]; pedidos: ExportPedidoForn[]; total: number } {
  const enviados = pedidosSalvos.filter(p => ["enviado", "confirmado", "recebido"].includes(p.status));
  if (!enviados.length) throw new Error("Não há pedidos enviados nesta cotação.");
  const pedidos = enviados.map(p => {
    if (!Array.isArray(p.itens) || !p.itens.length) throw new Error("Pedido antigo sem itens gravados. Consulte o histórico; o PDF não será recalculado.");
    const rel = Array.isArray(p.fornecedores) ? p.fornecedores[0] : p.fornecedores;
    const fornecedor = rel?.nome || "Fornecedor";
    const itens: ExportRow[] = p.itens.map((it: any) => ({
      nome: it.produto, embalagem: it.embalagem, fator: Number(it.fator) || 1,
      qtd: Number(it.quantidade), fornecedor, precoUnit: Number(it.preco),
      total: Number(it.total), allPrecos: [],
    }));
    return { fornecedor, itens, total: Number(p.total) };
  }).sort((a, b) => b.total - a.total);
  return { rows: pedidos.flatMap(p => p.itens), pedidos, total: pedidos.reduce((s, p) => s + p.total, 0) };
}

/** Busca no banco tudo o que o PDF precisa a partir do id da cotação. */
export async function fetchCotacaoExportData(cotacaoId: string): Promise<CotacaoExportData | null> {
  const { data: cot, error } = await supabase
    .from("cotacoes")
    .select("id, nome, created_at, finalizada_at, status, lojas(nome)")
    .eq("id", cotacaoId)
    .maybeSingle();
  if (error) throw error;
  if (!cot) return null;

  const salvos = await fetchAllRows<any>("pedidos", "id, total, status, itens, fornecedores(nome)",
    q => q.eq("cotacao_id", cotacaoId).order("id"));
  const { rows, pedidos, total } = buildExportFromPedidos(salvos);

  const lojaRel: any = (cot as any).lojas;
  const lojaNome = Array.isArray(lojaRel) ? lojaRel[0]?.nome : lojaRel?.nome;

  return {
    meta: {
      nome: (cot as any).nome || "Cotação",
      created_at: (cot as any).created_at,
      finalizada_at: (cot as any).finalizada_at,
      status: (cot as any).status,
      loja_nome: lojaNome ?? null,
      total_pedido: total,
      produtos_count: rows.length,
      fornecedores_count: pedidos.length,
    },
    rows,
    pedidos,
  };
}

/** Gera e baixa o PDF da cotação informada. */
export async function downloadCotacaoPdfById(cotacaoId: string) {
  const data = await fetchCotacaoExportData(cotacaoId);
  if (!data) throw new Error("Cotação não encontrada");
  await exportCotacaoToPdf(data.meta, data.rows, data.pedidos);
}
