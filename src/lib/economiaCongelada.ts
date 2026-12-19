import { supabase } from "@/integrations/supabase/client";
import { calcularEconomiaEnviada, pedidoFoiEnviado } from "./conclusaoPedidos";
import type { EconomiaVsMedia, SituacaoEconomia } from "./economiaVsMedia";
import { fetchPrecosByCpIds } from "./supabaseHelpers";

/** Metodologia que este aplicativo sabe apresentar; registro de outra versão é recalculado. */
export const METODOLOGIA_ECONOMIA = 1;

/**
 * congelada: registro gravado na finalização, válido para a compra como ela está hoje.
 * calculada: compra finalizada sem registro válido (antiga, alterada ou falha) — calculada na hora.
 * atual: cotação em andamento (inclusive reaberta) — cálculo atual, por natureza.
 */
export type OrigemEconomia = "congelada" | "calculada" | "atual";
export interface EconomiaComOrigem extends EconomiaVsMedia { origem: OrigemEconomia }

export interface RegistroEconomia {
  cotacao_id: string;
  finalizada_at: string;
  origem: string;
  metodologia_versao: number;
  situacao: string;
  cobertura: string;
  custo_medio: number | null;
  total_comparado: number | null;
  economia: number | null;
  percentual: number | null;
  total_enviado: number;
  itens_comparados: number;
  itens_sem_media: number;
  pedidos_ids: string[];
  vigente: boolean;
}

const COLUNAS = "cotacao_id, finalizada_at, origem, metodologia_versao, situacao, cobertura, custo_medio, total_comparado, economia, percentual, total_enviado, itens_comparados, itens_sem_media, pedidos_ids, vigente";
const SITUACOES = ["economia", "acima", "neutro", "sem-base"];
const instante = (v?: string | null) => (v ? new Date(v).getTime() : NaN);

interface CotacaoRef { id: string; status: string; finalizada_at?: string | null }
interface PedidoRef { id?: string; fornecedor_id: string; status: string; total?: number | string | null; enviado_at?: string | null; created_at?: string | null }

/** Um pedido por fornecedor, o enviado mais recente — a mesma escolha da conta da economia. */
function totalEnviado(pedidos: PedidoRef[]) {
  const porFornecedor = new Map<string, PedidoRef>();
  for (const p of pedidos) {
    const atual = porFornecedor.get(p.fornecedor_id);
    const ordem = (x: PedidoRef) => [instante(x.enviado_at) || 0, instante(x.created_at) || 0];
    if (!atual) { porFornecedor.set(p.fornecedor_id, p); continue; }
    const [a1, a2] = ordem(atual);
    const [b1, b2] = ordem(p);
    if (b1 > a1 || (b1 === a1 && b2 > a2)) porFornecedor.set(p.fornecedor_id, p);
  }
  let soma = 0;
  for (const p of porFornecedor.values()) soma += Number(p.total) || 0;
  return soma;
}

/**
 * O registro só vale como congelado quando é o vigente desta finalização e os pedidos
 * enviados são os mesmos de quando foi gravado. Na dúvida, não vale: calcula-se na hora.
 */
export function registroCompativel(registro: RegistroEconomia | null | undefined, cotacao: CotacaoRef, pedidosDaCotacao: PedidoRef[]): boolean {
  if (!registro || registro.vigente !== true || registro.cotacao_id !== cotacao.id) return false;
  if (registro.origem !== "finalizacao" || Number(registro.metodologia_versao) !== METODOLOGIA_ECONOMIA) return false;
  if (!SITUACOES.includes(registro.situacao)) return false;
  if (registro.situacao !== "sem-base" && (registro.economia === null || registro.custo_medio === null || registro.total_comparado === null)) return false;
  if (cotacao.status !== "finalizada") return false;
  const a = instante(cotacao.finalizada_at), b = instante(registro.finalizada_at);
  if (!Number.isFinite(a) || a !== b) return false;
  const enviados = pedidosDaCotacao.filter(pedidoFoiEnviado);
  const ids = Array.isArray(registro.pedidos_ids) ? registro.pedidos_ids : [];
  if (!enviados.length || enviados.length !== ids.length) return false;
  const gravados = new Set(ids);
  if (gravados.size !== ids.length || enviados.some((p) => !p.id || !gravados.has(p.id))) return false;
  return Math.abs(totalEnviado(enviados) - Number(registro.total_enviado)) < 0.005;
}

/** Valores gravados, no mesmo formato da conta compartilhada. Nada é recalculado. */
export function economiaDoRegistro(registro: RegistroEconomia): EconomiaVsMedia {
  const semBase = registro.situacao === "sem-base";
  return {
    custoMedio: semBase ? 0 : Number(registro.custo_medio),
    totalComparado: semBase ? 0 : Number(registro.total_comparado),
    economia: semBase ? 0 : Number(registro.economia),
    percentual: semBase || registro.percentual === null ? null : Number(registro.percentual),
    acimaDaMedia: registro.situacao === "acima",
    situacao: registro.situacao as SituacaoEconomia,
    itensComparados: Number(registro.itens_comparados) || 0,
    itensSemMedia: Number(registro.itens_sem_media) || 0,
  };
}

const CHUNK = 40;

/**
 * Registros vigentes das cotações informadas, pelas permissões de quem está logado.
 * Falha de leitura não interrompe a tela: volta sem registros e tudo é calculado na hora.
 */
export async function carregarRegistrosEconomia(cotacaoIds: string[]): Promise<RegistroEconomia[]> {
  const out: RegistroEconomia[] = [];
  try {
    for (let i = 0; i < cotacaoIds.length; i += CHUNK) {
      const { data, error } = await (supabase.from as any)("cotacao_economias")
        .select(COLUNAS).in("cotacao_id", cotacaoIds.slice(i, i + CHUNK)).eq("vigente", true);
      if (error) throw error;
      out.push(...((data ?? []) as RegistroEconomia[]));
    }
    return out;
  } catch (e: any) {
    console.warn("cotacao_economias: leitura indisponível, economia calculada na hora.", e?.message);
    return [];
  }
}

/**
 * Economia de uma cotação para o Painel e a Compra finalizada: o registro congelado quando
 * válido; senão a conta compartilhada sobre os pedidos enviados, identificada pela origem.
 */
export async function carregarEconomiaDaCotacao(cotacao: CotacaoRef, pedidos: PedidoRef[]): Promise<EconomiaComOrigem> {
  if (cotacao.status === "finalizada") {
    const [registro] = await carregarRegistrosEconomia([cotacao.id]);
    if (registroCompativel(registro, cotacao, pedidos)) return { ...economiaDoRegistro(registro), origem: "congelada" };
  }
  const { data: cps, error } = await supabase.from("cotacao_produtos").select("id, nome, produtos(nome)").eq("cotacao_id", cotacao.id);
  if (error) throw error;
  const precos = await fetchPrecosByCpIds<any>((cps || []).map((cp) => cp.id), "cotacao_produto_id, preco");
  return { ...calcularEconomiaEnviada(pedidos, cps || [], precos), origem: cotacao.status === "finalizada" ? "calculada" : "atual" };
}
