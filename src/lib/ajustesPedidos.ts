import { aplicarRemanejos, sugerirRemanejo, type Scenario, type ScenarioItem } from "./scenarios";

export interface AjustePedido { quantidade?: number; excluido?: boolean }
export type AjustesPedidos = Record<string, AjustePedido>;
export interface FechamentoSalvo {
  estrategiaId: string | null;
  aplicada: boolean;
  ajustes: AjustesPedidos;
}
export const fechamentoVazio = (): FechamentoSalvo => ({ estrategiaId: null, aplicada: false, ajustes: {} });
export const chaveFechamento = (cotacaoId: string) => `fechamento-pedidos-${cotacaoId}`;

export function carregarFechamento(cotacaoId?: string | null): FechamentoSalvo {
  if (!cotacaoId) return fechamentoVazio();
  try {
    const dados = JSON.parse(localStorage.getItem(chaveFechamento(cotacaoId)) || "null");
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) return fechamentoVazio();
    const ajustes: AjustesPedidos = {};
    for (const [id, valor] of Object.entries(dados.ajustes || {})) {
      if (!valor || typeof valor !== "object") continue;
      const a = valor as AjustePedido;
      if (a.excluido === true) ajustes[id] = { excluido: true };
      else if (typeof a.quantidade === "number" && Number.isFinite(a.quantidade) && a.quantidade > 0) ajustes[id] = { quantidade: a.quantidade };
    }
    return { estrategiaId: typeof dados.estrategiaId === "string" ? dados.estrategiaId : null, aplicada: dados.aplicada === true, ajustes };
  } catch { return fechamentoVazio(); }
}

export function salvarFechamento(cotacaoId: string, estado: FechamentoSalvo) {
  // Falha de armazenamento deve ser apresentada ao comprador, nunca fingir que salvou.
  localStorage.setItem(chaveFechamento(cotacaoId), JSON.stringify(estado));
}

/** Ajustes finais não recalculam a distribuição da estratégia. */
export function aplicarAjustesPedidos(scenario: Scenario, ajustes: AjustesPedidos): Scenario {
  const fornecedores = scenario.fornecedores.map(f => {
    const items = f.items.filter(i => !ajustes[i.cpId]?.excluido).map(i => {
      const quantidade = ajustes[i.cpId]?.quantidade ?? i.quantidade;
      if (!Number.isFinite(quantidade) || quantidade <= 0) return i;
      return { ...i, quantidade, total: quantidade * i.fator * i.preco };
    });
    const total = items.reduce((s, i) => s + i.total, 0);
    return { ...f, items, total, minimoOk: f.pedidoMinimo <= 0 || total >= f.pedidoMinimo };
  }).filter(f => f.items.length > 0);
  const totalGeral = fornecedores.reduce((s, f) => s + f.total, 0);
  return { ...scenario, fornecedores, totalGeral, numFornecedores: fornecedores.length,
    diffVsBaseline: scenario.diffVsBaseline + totalGeral - scenario.totalGeral };
}

export function comporFechamento(base: Scenario, destinos: Record<string, string>, precos: Parameters<typeof aplicarRemanejos>[2], ajustes: AjustesPedidos) {
  return aplicarAjustesPedidos(aplicarRemanejos(base, destinos, precos), ajustes);
}

export function alterarAjuste(ajustes: AjustesPedidos, item: ScenarioItem, ajuste: AjustePedido | null, bloqueados: ReadonlySet<string>): AjustesPedidos {
  if (bloqueados.has(item.fornecedorId)) throw new Error("Este pedido já foi enviado. A quantidade não pode ser alterada aqui.");
  if (ajuste?.quantidade !== undefined && (!Number.isFinite(ajuste.quantidade) || ajuste.quantidade <= 0)) throw new Error("Informe uma quantidade maior que zero.");
  const novos = { ...ajustes };
  if (ajuste) novos[item.cpId] = ajuste;
  else delete novos[item.cpId];
  return novos;
}

export const proximaQuantidade = (quantidade: number, passo: -1 | 1) => Math.max(0, Number((quantidade + passo).toFixed(6)));

export function sugerirDestinoItem(scenario: Scenario, item: ScenarioItem, precos: Parameters<typeof sugerirRemanejo>[2], bloqueados: ReadonlySet<string>) {
  if (bloqueados.has(item.fornecedorId)) return null;
  const elegivel = { ...scenario, fornecedores: scenario.fornecedores.filter(f => !bloqueados.has(f.fornecedorId)).map(f =>
    f.fornecedorId === item.fornecedorId ? { ...f, items: [item] } : f) };
  return sugerirRemanejo(elegivel, item.fornecedorId, precos).movimentos[0] ?? null;
}

export function embalagemPedido(item: Pick<ScenarioItem, "embalagem" | "fator">) {
  const embalagem = item.embalagem || "UN";
  return item.fator > 1 ? `${embalagem.toUpperCase()} c/${item.fator.toLocaleString("pt-BR")} un` : embalagem.toUpperCase();
}
export function quantidadePedido(item: Pick<ScenarioItem, "quantidade" | "embalagem" | "fator">) {
  const qt = item.quantidade.toLocaleString("pt-BR");
  const embalagem = (item.embalagem || "un").toLowerCase();
  return `${qt} ${embalagem}${item.fator > 1 ? ` · ${(item.quantidade * item.fator).toLocaleString("pt-BR")} un` : ""}`;
}