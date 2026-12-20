import { useMemo, useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchPrecosByCpIds } from "@/lib/supabaseHelpers";
import { formatBRL, formatNumber, buildWhatsAppUrl } from "@/lib/format";
import type { Tables } from "@/integrations/supabase/types";
import { useLojaAtiva } from "@/hooks/useLojaAtiva";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { toast } from "sonner";
import { compraEncerrada, finalizarCotacao, MENSAGEM_FALHA_FINALIZACAO } from "@/lib/finalizarCotacao";
import { Loader2, CheckCircle2, Printer, FileText, MessageSquare, ChevronDown, Smartphone, ArrowLeft, Zap, SlidersHorizontal, TrendingUp, Sparkles, RefreshCw, AlertTriangle, Check, ArrowRightLeft, Send } from "lucide-react";
import ReactMarkdown from "react-markdown";
import NegociacaoModal from "@/components/analise/NegociacaoModal";
import SendOrdersModal from "@/components/dashboard/SendOrdersModal";
import { generateScenarios, analyzeGaps, aplicarRemanejos, sugerirRemanejo, contarFornecedoresComPrecoValido, type Scenario, type ScenarioItem, type GapAnalysis } from "@/lib/scenarios";
import { destinosDosRemanejos, semRemanejosDaOrigem, type Remanejos } from "@/lib/remanejos";
import { useRemanejos } from "@/hooks/useRemanejos";
import RemanejarDialog from "@/components/analise/RemanejarDialog";
import QuantidadePedidoControl from "@/components/analise/QuantidadePedidoControl";
import RetirarItemPedidoDialog from "@/components/analise/RetirarItemPedidoDialog";
import { useFechamentoPedidos } from "@/hooks/useFechamentoPedidos";
import { apresentarEconomia, calcularEconomiaVsMedia, mediasPorProduto } from "@/lib/economiaVsMedia";
import { comporFechamento, alterarAjuste, sugerirDestinoItem, embalagemPedido, quantidadePedido, type AjustesPedidos } from "@/lib/ajustesPedidos";
import { useFeatureCheck } from "@/components/FeatureGate";
import PlanosModal from "@/components/PlanosModal";
import { Skeleton } from "@/components/ui/skeleton";
import { compararEstrategia, textoComparacaoEstrategia } from "@/lib/comparacaoEstrategias";
import PainelMovimentacoes from "@/components/analise/PainelMovimentacoes";
import { formatNomeLoja } from "@/lib/masks";
import { salvarPedidoEnviado, cabecalhoAtualizado } from "@/lib/pedidoItens";
import { buildMensagemPedido } from "@/lib/mensagemPedido";
import { textoBotaoEnvioCotacao } from "@/lib/cotacaoReaberta";
import { exigirCotacaoAtiva, cotacaoFoiEncerrada, MENSAGEM_COTACAO_ENCERRADA } from "@/lib/protecaoCotacao";
import { useProtecaoCotacao } from "@/hooks/useProtecaoCotacao";

type Fornecedor = Tables<"fornecedores">;

interface OrderItem {
  cpId: string;
  fornecedorId: string;
  produto: string;
  embalagem: string;
  quantidade: number;
  fator: number;
  preco: number;
  total: number;
}

const AnalisePage = () => {
  const [progressValue, setProgressValue] = useState(0);
  const navigate = useNavigate();
  const { lojaAtiva } = useLojaAtiva();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { checkPlan, showPlanos, setShowPlanos } = useFeatureCheck();
  const [retirarItem, setRetirarItem] = useState<ScenarioItem | null>(null);
  const [salvandoQuantidade, setSalvandoQuantidade] = useState(false);
  const [applyingScenario, setApplyingScenario] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [sendQueueOpen, setSendQueueOpen] = useState(false);
  const [mode, setMode] = useState<"auto" | "manual">("auto");

  // Receipt dialog
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptFornecedor, setReceiptFornecedor] = useState<Fornecedor | null>(null);
  const [receiptItems, setReceiptItems] = useState<OrderItem[]>([]);
  const [receiptNumero, setReceiptNumero] = useState<number | null>(null);
  const [whatsappAiLoading, setWhatsappAiLoading] = useState<string | null>(null);
  const [negociacaoOpen, setNegociacaoOpen] = useState(false);
  const [aiAnalysisText, setAiAnalysisText] = useState("");
  const [aiAnalysisLoading, setAiAnalysisLoading] = useState(false);
  const [aiAnalysisOpen, setAiAnalysisOpen] = useState(false);
  const [gapResolutions, setGapResolutions] = useState<Record<string, string>>({});
  const [applyingGap, setApplyingGap] = useState<string | null>(null);
  const [remanejarGap, setRemanejarGap] = useState<GapAnalysis | null>(null);
  const [salvandoRemanejo, setSalvandoRemanejo] = useState(false);

  const [estrategiaAplicada, setEstrategiaAplicada] = useState<{ cotacaoId: string; estrategiaId: string; nome: string } | null>(null);

  // AI explanation per scenario
  const [expandedExplanation, setExpandedExplanation] = useState<string | null>(null);
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({});
  const [aiExplanationLoading, setAiExplanationLoading] = useState<string | null>(null);

  // ---- Data fetching ----
  const { data: cotacaoAtiva } = useQuery({
    queryKey: ["cotacao-ativa", lojaAtiva?.id],
    queryFn: async () => {
      let query = supabase.from("cotacoes").select("*").eq("status", "ativa");
      if (lojaAtiva?.id) query = query.eq("loja_id", lojaAtiva.id);
      else query = query.is("loja_id", null);
      const { data, error } = await query.limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const avisarEncerramento = () => {
    setSendQueueOpen(false);
    toast.info(MENSAGEM_COTACAO_ENCERRADA);
    void queryClient.invalidateQueries({ queryKey: ["cotacao-ativa"] });
    void queryClient.invalidateQueries({ queryKey: ["pedidos"] });
  };
  useProtecaoCotacao(cotacaoAtiva?.id, avisarEncerramento);
  const erroAoEnviar = (e: any) => {
    if (cotacaoFoiEncerrada(e)) avisarEncerramento();
    else toast.error(e?.message || "Não foi possível salvar o pedido. Tente novamente antes de enviar.");
  };

  const { data: allFornecedores = [] } = useQuery({
    queryKey: ["fornecedores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("fornecedores").select("*").order("nome");
      if (error) throw error;
      return data as Fornecedor[];
    },
  });

  const { data: cotacaoFornecedores = [] } = useQuery({
    queryKey: ["cotacao-fornecedores", cotacaoAtiva?.id],
    enabled: !!cotacaoAtiva?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("cotacao_fornecedores").select("fornecedor_id").eq("cotacao_id", cotacaoAtiva!.id);
      if (error) throw error;
      return data || [];
    },
  });

  const fornecedores = useMemo(() => {
    if (!cotacaoFornecedores.length) return allFornecedores;
    const selectedIds = new Set(cotacaoFornecedores.map((cf: any) => cf.fornecedor_id));
    return allFornecedores.filter((f) => selectedIds.has(f.id));
  }, [allFornecedores, cotacaoFornecedores]);

  const { data: cotacaoProdutos = [] } = useQuery({
    queryKey: ["cotacao-produtos", cotacaoAtiva?.id],
    enabled: !!cotacaoAtiva?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("cotacao_produtos").select("*, produtos(*, categorias(nome))").eq("cotacao_id", cotacaoAtiva!.id);
      if (error) throw error;
      return data || [];
    },
  });

  const { data: precos = [] } = useQuery({
    queryKey: ["precos", cotacaoAtiva?.id],
    enabled: !!cotacaoAtiva?.id && cotacaoProdutos.length > 0,
    queryFn: async () => {
      const cpIds = cotacaoProdutos.map((cp: any) => cp.id);
      if (!cpIds.length) return [];
      return await fetchPrecosByCpIds<{ id: string; cotacao_produto_id: string; fornecedor_id: string; preco: number | null }>(cpIds);
    },
  });

  // ---- Compute totals ----
  const { grandTotal, avgTotal, economiaDisponivel } = useMemo(() => {
    let best = 0;
    let avg = 0;
    cotacaoProdutos.forEach((cp: any) => {
      const cpPrecos = precos.filter((p: any) => p.cotacao_produto_id === cp.id && p.preco !== null && p.preco > 0);
      if (!cpPrecos.length) return;
      const prices = cpPrecos.map((p: any) => Number(p.preco));
      const qty = cp.quantidade || 1;
      const fator = cp.fator_embalagem || 1;
      best += Math.min(...prices) * qty * fator;
      const mean = prices.reduce((s: number, v: number) => s + v, 0) / prices.length;
      avg += mean * qty * fator;
    });
    return { grandTotal: best, avgTotal: avg, economiaDisponivel: Math.max(0, avg - best) };
  }, [cotacaoProdutos, precos]);

  // ---- Orders by supplier (best price wins) ----
  const orders = useMemo(() => {
    const result: Record<string, OrderItem[]> = {};
    fornecedores.forEach((f) => { result[f.id] = []; });

    const winCount: Record<string, number> = {};
    fornecedores.forEach((f) => { winCount[f.id] = 0; });
    cotacaoProdutos.forEach((cp: any) => {
      const cpPrecos = precos.filter((p: any) => p.cotacao_produto_id === cp.id && p.preco !== null && p.preco > 0);
      if (!cpPrecos.length) return;
      const minPrice = Math.min(...cpPrecos.map((p: any) => p.preco));
      const winners = cpPrecos.filter((p: any) => p.preco === minPrice);
      if (winners.length === 1) winCount[winners[0].fornecedor_id] = (winCount[winners[0].fornecedor_id] || 0) + 1;
    });

    cotacaoProdutos.forEach((cp: any) => {
      const cpPrecos = precos.filter((p: any) => p.cotacao_produto_id === cp.id && p.preco !== null && p.preco > 0);
      if (!cpPrecos.length) return;
      const minPrice = Math.min(...cpPrecos.map((p: any) => p.preco));
      const winners = cpPrecos.filter((p: any) => p.preco === minPrice);
      let best = winners[0];
      if (winners.length > 1) {
        winners.sort((a: any, b: any) => (winCount[b.fornecedor_id] || 0) - (winCount[a.fornecedor_id] || 0));
        best = winners[0];
      }
      const qt = cp.quantidade || 1;
      const fator = cp.fator_embalagem || 1;
      result[best.fornecedor_id]?.push({
        cpId: cp.id,
        fornecedorId: best.fornecedor_id,
        produto: cp.nome || cp.produtos?.nome || "?",
        embalagem: cp.tipo_embalagem || cp.produtos?.embalagem || "un",
        quantidade: qt,
        fator,
        preco: best.preco ?? 0,
        total: (best.preco ?? 0) * qt * fator,
      });
    });
    return result;
  }, [cotacaoProdutos, precos, fornecedores]);

  // ---- Auto-generate scenarios when data is ready ----
  const hasPrecos = precos.some((p: any) => p.preco !== null && p.preco > 0);

  const scenarios = useMemo(() => {
    if (!hasPrecos || !cotacaoProdutos.length || !fornecedores.length) return null;
    try { return generateScenarios(cotacaoProdutos, precos, fornecedores); }
    catch (e) { console.error("Error generating scenarios:", e); return null; }
  }, [hasPrecos, cotacaoProdutos, precos, fornecedores]);
  const { fechamento, definir: definirFechamento } = useFechamentoPedidos(cotacaoAtiva?.id);
  const selectedScenarioBase = scenarios?.find(s => s.id === fechamento.estrategiaId) ?? null;
  const appliedScenarioId = fechamento.aplicada ? selectedScenarioBase?.id ?? null : null;
  const setSelectedScenario = (scenario: Scenario) => {
    try { definirFechamento({ ...fechamento, estrategiaId: scenario.id, aplicada: false }); }
    catch { toast.error("Não foi possível guardar a estratégia neste aparelho."); }
  };
  useEffect(() => {
    setRetirarItem(null);
    setRemanejarGap(null);
    setGapResolutions({});
    setOrdersOpen(false);
    setSendQueueOpen(false);
    setProgressValue(0);
  }, [cotacaoAtiva?.id]);

  // Animate progress bar on load
  useEffect(() => {
    if (hasPrecos && scenarios) {
      const t = setTimeout(() => setProgressValue(100), 100);
      return () => clearTimeout(t);
    }
  }, [hasPrecos, scenarios]);

  // Convidados que realmente cotaram algum produto desta cotação (somente apresentação).
  const fornecedoresComPreco = useMemo(
    () => contarFornecedoresComPrecoValido(fornecedores, cotacaoProdutos as any[], precos as any[]),
    [fornecedores, cotacaoProdutos, precos]
  );

  // ---- AUTO MODE: pick best scenario ----
  const scenarioEconomia = scenarios?.find(s => s.id === "sem-minimo-abaixo") || scenarios?.find(s => s.id === "melhor-preco");
  const scenarioMelhorPreco = scenarios?.find(s => s.id === "melhor-preco");
  const scenarioConsolidado = scenarios?.find(s => s.id === "consolidado");
  const melhorPrecoMinIssues = scenarioMelhorPreco?.fornecedores.filter(s => !s.minimoOk).length || 0;

  const autoDecision = useMemo(() => {
    if (!scenarioEconomia && !scenarioMelhorPreco) return { scenario: null, warning: null, label: "" };

    let chosen = scenarioEconomia || scenarioMelhorPreco!;
    let warning: string | null = null;

    if (scenarioConsolidado && scenarioEconomia) {
      const aumento = (scenarioConsolidado.totalGeral - scenarioEconomia.totalGeral) / scenarioEconomia.totalGeral;
      const consolidadoAbaixo = scenarioConsolidado.fornecedores.filter(f => !f.minimoOk).length;
      const economiaAbaixo = scenarioEconomia.fornecedores.filter(f => !f.minimoOk).length;
      if (
        scenarioConsolidado.numFornecedores < scenarioEconomia.numFornecedores &&
        aumento <= 0.05 &&
        consolidadoAbaixo <= economiaAbaixo
      ) {
        chosen = scenarioConsolidado;
      }
    }

    const aindaAbaixo = chosen.fornecedores.filter(f => !f.minimoOk);
    if (aindaAbaixo.length > 0) {
      warning = `⚠️ ${aindaAbaixo.length} fornecedor(es) ainda abaixo do pedido mínimo — esses itens não têm alternativa de preço.`;
    } else if (scenarioMelhorPreco && scenarioEconomia && scenarioMelhorPreco.id !== scenarioEconomia.id) {
      const diff = (scenarioEconomia.totalGeral - scenarioMelhorPreco.totalGeral) / scenarioEconomia.totalGeral;
      if (diff > 0.10) {
        warning = "💰 Existe uma opção mais barata, mas alguns pedidos podem não atingir o mínimo.";
      }
    }

    return { scenario: chosen, warning, label: chosen.nome };
  }, [scenarioEconomia, scenarioMelhorPreco, scenarioConsolidado]);

  // ---- Remanejos (itens passados para o 2º colocado), por cotação ----
  const { remanejos, definir: definirRemanejos } = useRemanejos(cotacaoAtiva?.id);
  const mapaDestinos = useMemo(() => destinosDosRemanejos(remanejos), [remanejos]);
  const selectedScenario = useMemo(
    () => (selectedScenarioBase ? comporFechamento(selectedScenarioBase, mapaDestinos, precos, fechamento.ajustes) : null),
    [selectedScenarioBase, mapaDestinos, precos, fechamento.ajustes],
  );
  const autoScenario = useMemo(
    () => (autoDecision.scenario ? comporFechamento(autoDecision.scenario, mapaDestinos, precos, fechamento.ajustes) : null),
    [autoDecision.scenario, mapaDestinos, precos, fechamento.ajustes],
  );
  const scenarioBase = selectedScenarioBase ?? autoDecision.scenario;

  // Situação dos pedidos desta cotação (para não mexer em pedido já enviado)
  const { data: pedidosStatus = [], isPending: carregandoPedidos, isFetching: atualizandoPedidos } = useQuery({
    queryKey: ["pedidos", "status-fechamento", cotacaoAtiva?.id],
    enabled: !!cotacaoAtiva?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("pedidos").select("id, fornecedor_id, status").eq("cotacao_id", cotacaoAtiva!.id);
      if (error) throw error;
      return data || [];
    },
  });
  const fornecedoresComPedidoEnviado = useMemo(
    () => new Set(pedidosStatus.filter((p: any) => p.status && p.status !== "rascunho").map((p: any) => p.fornecedor_id as string)),
    [pedidosStatus],
  );

  // ---- Gap analysis ----
  const scenarioAtivo = selectedScenario ?? autoScenario;
  // Economia estimada: média dos preços válidos dos fornecedores participantes, na composição efetiva de cada cenário.
  const mediasCotadas = useMemo(() => mediasPorProduto(precos as any[], new Set(fornecedores.map(f => f.id))), [precos, fornecedores]);
  const economiaAtiva = useMemo(
    () => (scenarioAtivo ? calcularEconomiaVsMedia(scenarioAtivo, mediasCotadas) : null),
    [scenarioAtivo, mediasCotadas],
  );
  const gapAnalyses = useMemo(() => {
    if (!scenarioAtivo) return [];
    return analyzeGaps(scenarioAtivo, cotacaoProdutos, precos, fornecedores);
  }, [scenarioAtivo, cotacaoProdutos, precos, fornecedores]);

  // ---- Apply selected scenario (create pedidos) ----
  const applyScenario = async (base: Scenario) => {
    if (!cotacaoAtiva?.id || !user?.id) return;
    // Os pedidos são criados já com os itens remanejados; a seleção guarda o
    // cenário original para o "Desfazer" continuar funcionando.
    const scenario = comporFechamento(base, mapaDestinos, precos, fechamento.ajustes);

    const abaixo = scenario.fornecedores.filter(s => !s.minimoOk);
    if (abaixo.length > 0) {
      const nomes = abaixo.map(s => `${s.fornecedorNome} (${formatBRL(s.total)} de ${formatBRL(s.pedidoMinimo)})`).join(", ");
      const continuar = confirm(
        `⚠️ Atenção: ${abaixo.length} fornecedor(es) abaixo do pedido mínimo:\n\n${nomes}\n\nDeseja aplicar mesmo assim?`
      );
      if (!continuar) return;
    }

    setApplyingScenario(true);
    try {
      await exigirCotacaoAtiva(cotacaoAtiva.id);
      for (const sf of scenario.fornecedores) {
        const fId = sf.fornecedorId;
        const { data: existing } = await supabase.from("pedidos").select("id, status").eq("cotacao_id", cotacaoAtiva.id).eq("fornecedor_id", fId).limit(1).maybeSingle();
        if (existing) {
          // Nunca rebaixar um pedido que já foi enviado/confirmado/recebido:
          // isso o removeria da tela de conferência da loja.
          // O total/itens de um pedido despachado só mudam quando ele é reenviado,
          // para a conferência continuar igual ao WhatsApp que o fornecedor recebeu.
          const jaDespachado = existing.status && existing.status !== "rascunho";
          if (jaDespachado) continue;
          const patch: Record<string, any> = { total: sf.total, status: "rascunho" };
          const { error } = await supabase.from("pedidos").update(patch).eq("id", existing.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("pedidos").insert({ cotacao_id: cotacaoAtiva.id, fornecedor_id: fId, total: sf.total, created_by: user.id, loja_id: lojaAtiva?.id || null, status: "rascunho" as any });
        if (error) throw error;
        }
      }
      queryClient.invalidateQueries({ queryKey: ["pedidos"] });
      definirFechamento({ ...fechamento, estrategiaId: base.id, aplicada: true });
      
      setEstrategiaAplicada({
        cotacaoId: cotacaoAtiva.id,
        estrategiaId: base.id,
        nome: allScenarioCards.find(c => c.scenario.id === scenario.id)?.displayName || scenario.nome,
      });
      setOrdersOpen(true);
      // Preserva a expansão e o acesso antes executados ao fechar a comemoração.
      setTimeout(() => {
        document.getElementById("pedidos-section")?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    } catch (e: any) {
      if (cotacaoFoiEncerrada(e)) avisarEncerramento();
      else toast.error(e.message || "Erro ao aplicar cenário");
    } finally {
      setApplyingScenario(false);
    }
  };

  // Helper: get items for a supplier from selected scenario or default orders
  const getSupplierItems = (fId: string): OrderItem[] => {
    if (scenarioAtivo) {
      const sf = scenarioAtivo.fornecedores.find(s => s.fornecedorId === fId);
      return sf?.items || [];
    }
    return orders[fId] || [];
  };

  // ---- WhatsApp send ----
  const salvarPedido = async (f: Fornecedor, items: OrderItem[]) => {
    if (!cotacaoAtiva) throw new Error("Sem cotação ativa");
    const r = await salvarPedidoEnviado({
      cotacaoId: cotacaoAtiva.id, fornecedorId: f.id, fornecedorNome: f.nome,
      items, pagamento: f.prazo_pagamento, userId: user?.id, lojaId: lojaAtiva?.id || null,
    });
    queryClient.invalidateQueries({ queryKey: ["pedidos"] });
    return r;
  };

  const sendWhatsApp = async (f: Fornecedor) => {
    const items = getSupplierItems(f.id);
    if (!items.length) { toast.error("Nenhum item para " + f.nome); return false; }
    let pedidoNumero: number | null = null;
    let emissao: Date | undefined;
    let atualizado = false;
    try {
      const pedido = await salvarPedido(f, items);
      if (!pedido) return false;
      emissao = pedido.createdAt ? new Date(pedido.createdAt) : undefined;
      pedidoNumero = pedido.numero;
      atualizado = pedido.atualizado;
    } catch (e) { erroAoEnviar(e); return false; }
    const msg = buildMensagemPedido({ fornecedor: f, loja: lojaAtiva, items, pedidoNumero, atualizado, emissao });
    const abriu = !!window.open(buildWhatsAppUrl(f.telefone, msg), "_blank");
    if (!abriu) toast.error("Não foi possível abrir o WhatsApp. Permita a abertura de novas janelas e tente novamente.");
    return abriu;
  };

  const sendWhatsAppAi = async (f: Fornecedor) => {
    const items = getSupplierItems(f.id);
    if (!items.length) { toast.error("Nenhum item para " + f.nome); return; }
    let atualizado = false;
    let pedidoNumero: number | null = null;
    setWhatsappAiLoading(f.id);
    try {
      const pedido = await salvarPedido(f, items);
      if (!pedido) { setWhatsappAiLoading(null); return; }
      atualizado = pedido.atualizado;
      pedidoNumero = pedido.numero;
    } catch (e) { setWhatsappAiLoading(null); erroAoEnviar(e); return; }
    try {
      const resp = await supabase.functions.invoke("ai-automacao", {
        body: { type: "whatsapp-message", fornecedor_id: f.id, cotacao_id: cotacaoAtiva?.id, loja_id: lojaAtiva?.id, items: items.map((it) => ({ ...it, preco: formatNumber(it.preco), total: it.total.toFixed(2) })) },
      });
      if (resp.error) throw new Error(resp.error.message);
      await exigirCotacaoAtiva(cotacaoAtiva!.id);
      const msg = (atualizado ? cabecalhoAtualizado(pedidoNumero) + "\n" : "") + (resp.data?.message || "");
      window.open(buildWhatsAppUrl(f.telefone, msg), "_blank");
    } catch (e: any) { erroAoEnviar(e); }
    setWhatsappAiLoading(null);
  };

  const openReceipt = async (f: Fornecedor) => {
    const items = getSupplierItems(f.id);
    if (!items.length) { toast.error("Nenhum item para " + f.nome); return; }
    let numero: number | null = null;
    if (cotacaoAtiva) {
      const { data } = await supabase.from("pedidos").select("numero").eq("cotacao_id", cotacaoAtiva.id).eq("fornecedor_id", f.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      numero = (data as any)?.numero || null;
    }
    setReceiptFornecedor(f);
    setReceiptItems(items);
    setReceiptNumero(numero);
    setReceiptOpen(true);
  };

  // ---- Active orders (from scenario or default) ----
  const activeOrders = useMemo(() => {
    if (scenarioAtivo) {
      return scenarioAtivo.fornecedores.map(sf => ({
        fornecedor: fornecedores.find(f => f.id === sf.fornecedorId) || { id: sf.fornecedorId, nome: sf.fornecedorNome } as Fornecedor,
        items: sf.items as OrderItem[],
        total: sf.total,
        minimoOk: sf.minimoOk,
      }));
    }
    return fornecedores.map(f => {
      const items = orders[f.id] || [];
      const total = items.reduce((s, it) => s + it.total, 0);
      return { fornecedor: f, items, total, minimoOk: !f.pedido_minimo || f.pedido_minimo <= 0 || total >= f.pedido_minimo };
    });
  }, [scenarioAtivo, orders, fornecedores]);

  const fornecedoresComPedido = activeOrders.filter(o => o.items.length > 0);
  const totalGeral = fornecedoresComPedido.reduce((s, o) => s + o.total, 0);
  const pendenciasPedidoMinimo = fornecedoresComPedido.filter(o => !o.minimoOk).length;

  // ---- Gap handlers ----
  const applyGapAjuste = async (gap: GapAnalysis) => {
    if (!gap.ajuste?.viavel || !cotacaoAtiva?.id) return;
    if (fornecedoresComPedidoEnviado.has(gap.fornecedorId)) return;
    setApplyingGap(gap.fornecedorId);
    try {
      await exigirCotacaoAtiva(cotacaoAtiva.id);
      for (const item of gap.ajuste.itens) {
        if (item.qtdExtra <= 0) continue;
        const { error } = await supabase
          .from("cotacao_produtos")
          .update({ quantidade: item.qtdSugerida })
          .eq("id", item.cpId);
        if (error) throw error;
      }
      queryClient.invalidateQueries({ queryKey: ["cotacao-produtos"] });
      queryClient.invalidateQueries({ queryKey: ["precos"] });
      setGapResolutions(prev => ({ ...prev, [gap.fornecedorId]: "done" }));
      toast.success(`✅ Quantidades ajustadas! ${gap.fornecedorNome} agora atinge o pedido mínimo.`);
    } catch (e: any) {
      toast.error(e.message || "Erro ao ajustar quantidades");
    }
    setApplyingGap(null);
  };

  const openGapNegociacao = (gap: GapAnalysis, f: Fornecedor) => {
    const comprador = lojaAtiva?.nome || "Compra360";
    const vendedor = f.representante || f.nome;
    const msg = `Olá ${vendedor}! Aqui é o comprador da ${comprador}.\n\nEstou fechando um pedido com vocês no Compra360. O valor total ficou em *${formatBRL(gap.valorAtual)}*, um pouco abaixo do mínimo de *${formatBRL(gap.pedidoMinimo)}* (faltam apenas ${formatBRL(gap.gap)}).\n\nConsegue liberar o faturamento dessa vez para fecharmos agora? Se preferir, podemos ajustar algum item. No aguardo! 🙏`;
    window.open(buildWhatsAppUrl(f.telefone, msg), "_blank");
    setGapResolutions(prev => ({ ...prev, [gap.fornecedorId]: "negociar" }));
  };

  // ---- Remanejar para o 2º colocado ----
  const sugestaoRemanejo = useMemo(
    () => (remanejarGap && scenarioAtivo ? sugerirRemanejo(scenarioAtivo, remanejarGap.fornecedorId, precos) : null),
    [remanejarGap, scenarioAtivo, precos],
  );

  // Mantém os pedidos em rascunho iguais ao fechamento depois de uma troca.
  // Pedido já enviado nunca é alterado aqui: só muda quando for reenviado.
  const sincronizarRascunhos = async (novo: Scenario, fornecedorIds: string[], exigirRascunho = false) => {
    if (!cotacaoAtiva?.id || !user?.id) return;
    await exigirCotacaoAtiva(cotacaoAtiva.id);
    const { data: existentes, error } = await supabase.from("pedidos").select("id, fornecedor_id, status").eq("cotacao_id", cotacaoAtiva.id);
    if (error) throw error;
    if (!existentes?.length) return; // estratégia ainda não aplicada: nada a ajustar
    for (const fId of new Set(fornecedorIds)) {
      const sf = novo.fornecedores.find(s => s.fornecedorId === fId);
      const ex = existentes.find((p: any) => p.fornecedor_id === fId);
      if (ex) {
        if (ex.status && ex.status !== "rascunho") {
          if (exigirRascunho) throw new Error("O pedido já foi enviado. Atualize a tela antes de ajustar.");
          continue;
        }
        if (sf) {
          const { error } = await supabase.from("pedidos").update({ total: sf.total }).eq("id", ex.id).eq("status", "rascunho" as any);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("pedidos").delete().eq("id", ex.id).eq("status", "rascunho" as any);
          if (error) throw error;
        }
      } else if (sf) {
        const { error } = await supabase.from("pedidos").insert({ cotacao_id: cotacaoAtiva.id, fornecedor_id: fId, total: sf.total, created_by: user.id, loja_id: lojaAtiva?.id || null, status: "rascunho" as any });
        if (error) throw error;
      }
    }
    queryClient.invalidateQueries({ queryKey: ["pedidos"] });
  };

  const gravarRemanejos = async (novos: Remanejos, afetados: string[]) => {
    if (!scenarioBase) return;
    await sincronizarRascunhos(comporFechamento(scenarioBase, destinosDosRemanejos(novos), precos, fechamento.ajustes), afetados);
    definirRemanejos(novos);
  };

  const confirmarRemanejo = async () => {
    const gap = remanejarGap;
    if (!gap || !sugestaoRemanejo?.movimentos.length) return;
    if (fornecedoresComPedidoEnviado.has(gap.fornecedorId)) return;
    setSalvandoRemanejo(true);
    try {
      const novos: Remanejos = { ...remanejos };
      for (const m of sugestaoRemanejo.movimentos) {
        // Item que já tinha vindo de outro fornecedor mantém a origem inicial.
        novos[m.cpId] = { origem: remanejos[m.cpId]?.origem ?? gap.fornecedorId, destino: m.destinoId };
      }
      await gravarRemanejos(novos, [gap.fornecedorId, ...sugestaoRemanejo.movimentos.map(m => m.destinoId)]);
      const n = sugestaoRemanejo.movimentos.length;
      const nomes = [...new Set(sugestaoRemanejo.movimentos.map(m => m.destinoNome))].join(", ");
      toast.success(`${n} ite${n === 1 ? "m passado" : "ns passados"} para ${nomes}.`);
      setRemanejarGap(null);
    } catch (e: any) {
      toast.error(e.message || "Não foi possível remanejar os itens");
    }
    setSalvandoRemanejo(false);
  };

  const desfazerRemanejo = async (origemId: string) => {
    if (fornecedoresComPedidoEnviado.has(origemId) || Object.values(remanejos).some(r => r.origem === origemId && fornecedoresComPedidoEnviado.has(r.destino))) return;
    setSalvandoRemanejo(true);
    try {
      const afetados = [origemId, ...Object.values(remanejos).filter(r => r.origem === origemId).map(r => r.destino)];
      await gravarRemanejos(semRemanejosDaOrigem(remanejos, origemId), afetados);
      toast.success("Troca desfeita. Os itens voltaram para o fornecedor original.");
    } catch (e: any) {
      toast.error(e.message || "Não foi possível desfazer a troca");
    }
    setSalvandoRemanejo(false);
  };

  // Trocas em vigor, agrupadas pelo fornecedor de onde os itens saíram
  const remanejosResumo = useMemo(() => {
    if (!scenarioAtivo) return [];
    const onde = new Map<string, string>();
    scenarioAtivo.fornecedores.forEach(sf => sf.items.forEach(i => onde.set(i.cpId, sf.fornecedorId)));
    const nomeDe = (id: string) => allFornecedores.find(f => f.id === id)?.nome || "?";
    const grupos = new Map<string, { origemId: string; origemNome: string; itens: number; destinos: Set<string> }>();
    for (const [cpId, r] of Object.entries(remanejos)) {
      if (onde.get(cpId) !== r.destino) continue;
      const g = grupos.get(r.origem) ?? { origemId: r.origem, origemNome: nomeDe(r.origem), itens: 0, destinos: new Set<string>() };
      g.itens++;
      g.destinos.add(nomeDe(r.destino));
      grupos.set(r.origem, g);
    }
    return [...grupos.values()];
  }, [remanejos, scenarioAtivo, allFornecedores]);

  const adiarParaProxima = (gap: GapAnalysis) => {
    const backlog = JSON.parse(localStorage.getItem("compra360_backlog") || "[]");
    const scenarioForn = scenarioAtivo?.fornecedores.find(
      sf => sf.fornecedorId === gap.fornecedorId
    );
    const fonte = gap.ajuste?.itens || scenarioForn?.items.map(i => ({
      cpId: i.cpId,
      produto: i.produto,
    })) || [];
    const novos = fonte.map((i: any) => ({
      cpId: i.cpId,
      produto: i.produto,
      fornecedorNome: gap.fornecedorNome,
      valorAtual: gap.valorAtual,
      pedidoMinimo: gap.pedidoMinimo,
      savedAt: new Date().toISOString(),
    }));
    if (novos.length > 0) {
      localStorage.setItem("compra360_backlog", JSON.stringify([...backlog, ...novos]));
    }
    setGapResolutions(prev => ({ ...prev, [gap.fornecedorId]: "remanejar" }));
    toast.success(`📁 ${novos.length} ite${novos.length === 1 ? "m salvo" : "ns salvos"} para a próxima cotação.`);
  };

  const alteracaoBloqueada = salvandoQuantidade || salvandoRemanejo || applyingScenario || !!applyingGap || carregandoPedidos || atualizandoPedidos;
  const destinoRetirada = retirarItem && scenarioAtivo
    ? sugerirDestinoItem(scenarioAtivo, retirarItem, precos, fornecedoresComPedidoEnviado) : null;

  const guardarAjustes = async (ajustes: AjustesPedidos, afetados: string[]) => {
    if (!scenarioBase) throw new Error("Escolha uma estratégia antes de ajustar o pedido.");
    const novo = comporFechamento(scenarioBase, mapaDestinos, precos, ajustes);
    await sincronizarRascunhos(novo, afetados, true);
    definirFechamento({ ...fechamento, estrategiaId: scenarioBase.id, ajustes });
    setGapResolutions({});
  };

  const mudarQuantidade = async (item: ScenarioItem, quantidade: number) => {
    if (alteracaoBloqueada || fornecedoresComPedidoEnviado.has(item.fornecedorId)) return;
    if (quantidade <= 0) { setRetirarItem(item); return; }
    setSalvandoQuantidade(true);
    try {
      await guardarAjustes(alterarAjuste(fechamento.ajustes, item, { quantidade }, fornecedoresComPedidoEnviado), [item.fornecedorId]);
    } catch (e: any) { toast.error(e.message || "Não foi possível ajustar a quantidade."); }
    finally { setSalvandoQuantidade(false); }
  };

  const excluirItem = async () => {
    if (!retirarItem || alteracaoBloqueada) return;
    setSalvandoQuantidade(true);
    try {
      await guardarAjustes(alterarAjuste(fechamento.ajustes, retirarItem, { excluido: true }, fornecedoresComPedidoEnviado), [retirarItem.fornecedorId]);
      setRetirarItem(null);
      toast.success("Item retirado da compra desta cotação.");
    } catch (e: any) { toast.error(e.message || "Não foi possível retirar o item."); }
    finally { setSalvandoQuantidade(false); }
  };

  const moverItemRetirado = async () => {
    if (!retirarItem || !destinoRetirada || !scenarioBase || alteracaoBloqueada) return;
    setSalvandoQuantidade(true);
    try {
      if (fornecedoresComPedidoEnviado.has(retirarItem.fornecedorId) || fornecedoresComPedidoEnviado.has(destinoRetirada.destinoId)) throw new Error("Este pedido já foi enviado.");
      const novos = { ...remanejos, [retirarItem.cpId]: {
        origem: remanejos[retirarItem.cpId]?.origem ?? retirarItem.fornecedorId, destino: destinoRetirada.destinoId,
      } };
      const ajustes = alterarAjuste(fechamento.ajustes, retirarItem, { quantidade: retirarItem.quantidade }, fornecedoresComPedidoEnviado);
      await sincronizarRascunhos(comporFechamento(scenarioBase, destinosDosRemanejos(novos), precos, ajustes), [retirarItem.fornecedorId, destinoRetirada.destinoId], true);
      definirFechamento({ ...fechamento, estrategiaId: scenarioBase.id, ajustes });
      definirRemanejos(novos);
      setGapResolutions({});
      setRetirarItem(null);
      toast.success(`Item passado para ${destinoRetirada.destinoNome}.`);
    } catch (e: any) { toast.error(e.message || "Não foi possível passar o item."); }
    finally { setSalvandoQuantidade(false); }
  };

  const itensAntesDosAjustes = scenarioBase ? aplicarRemanejos(scenarioBase, mapaDestinos, precos).fornecedores.flatMap(f => f.items) : [];
  const ajustesVisiveis = itensAntesDosAjustes.filter(i => {
    const ajuste = fechamento.ajustes[i.cpId];
    if (!ajuste) return false;
    if (ajuste.excluido) return true;
    return ajuste.quantidade !== undefined && Math.abs(ajuste.quantidade - i.quantidade) > 0.000001;
  });
  const textoBotaoEnvio = textoBotaoEnvioCotacao(
    cotacaoAtiva,
    ajustesVisiveis.length > 0 || Object.keys(remanejos).length > 0 || (fechamento.estrategiaId !== null && !fechamento.aplicada),
  );
  const desfazerAjuste = async (item: ScenarioItem) => {
    if (alteracaoBloqueada) return;
    setSalvandoQuantidade(true);
    try {
      await guardarAjustes(alterarAjuste(fechamento.ajustes, item, null, fornecedoresComPedidoEnviado), [item.fornecedorId]);
      toast.success("Ajuste de quantidade desfeito.");
    } catch (e: any) { toast.error(e.message || "Não foi possível desfazer."); }
    finally { setSalvandoQuantidade(false); }
  };

  const runAiDistribution = async () => {
    if (!cotacaoAtiva?.id) return;
    if (!checkPlan("business", "Análise inteligente por IA")) return;
    setAiAnalysisText("");
    setAiAnalysisLoading(true);
    setAiAnalysisOpen(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/suggest-distribuicao`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ cotacao_id: cotacaoAtiva.id, loja_id: lojaAtiva?.id }),
        }
      );
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: "Erro desconhecido" }));
        toast.error(err.error || "Erro na análise de distribuição");
        setAiAnalysisLoading(false);
        return;
      }
      const reader = resp.body?.getReader();
      if (!reader) throw new Error("No reader");
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newlineIdx: number;
        while ((newlineIdx = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, newlineIdx);
          buffer = buffer.slice(newlineIdx + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") break;
          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) { fullText += content; setAiAnalysisText(fullText); }
          } catch { /* partial */ }
        }
      }
      if (buffer.trim()) {
        for (let raw of buffer.split("\n")) {
          if (!raw || !raw.startsWith("data: ")) continue;
          const jsonStr = raw.slice(6).trim();
          if (jsonStr === "[DONE]") continue;
          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) { fullText += content; setAiAnalysisText(fullText); }
          } catch { /* ignore */ }
        }
      }
    } catch (e: any) {
      toast.error(e.message || "Erro na análise");
    } finally {
      setAiAnalysisLoading(false);
    }
  };

  // ---- AI Explanation for a scenario ----
  const fetchAiExplanation = async (scenario: Scenario) => {
    if (aiExplanations[scenario.id]) return; // already loaded
    if (!checkPlan("business", "Explicação IA")) return;
    setAiExplanationLoading(scenario.id);
    try {
      const otherScenarios = (scenarios || []).filter(s => s.id !== scenario.id);
      const comparisons = otherScenarios.map(s => `${s.nome}: ${formatBRL(s.totalGeral)} com ${s.numFornecedores} fornecedores`).join("; ");
      const minIssues = scenario.fornecedores.filter(f => !f.minimoOk);
      const minAlert = minIssues.length > 0 ? `${minIssues.length} fornecedor(es) abaixo do pedido mínimo` : "Todos os fornecedores atingem o pedido mínimo";
      const cr = scenario.cascadeResult;
      const removidosDetalhe = (cr?.discardDetails || [])
        .map((d) => `${d.fornecedorNome}: ${d.motivo || "sem alternativa viável"}${d.itensRealocados ? ` (${d.itensRealocados} item(ns) realocado(s))` : ""}`)
        .join("; ") || "nenhum";
      const realocadosDetalhe = (cr?.pullDetails || [])
        .slice(0, 10)
        .map((p) => `${p.produto}: ${p.fornecedorOrigem} → ${p.fornecedorDestino}`)
        .join("; ") || "nenhum";
      const custoExtraDetalhe = cr?.custoExtraTotal && cr.custoExtraTotal > 0
        ? formatBRL(cr.custoExtraTotal)
        : "R$ 0,00";

      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chat-cotacao`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
          messages: [{
            role: "user",
            content: `Explique em português o que o sistema fez ao aplicar a estratégia "${scenario.nome}" nesta compra.\n\nDados do cenário:\n- Total: ${formatBRL(scenario.totalGeral)}\n- Fornecedores: ${scenario.numFornecedores}\n- Produtos: ${cotacaoProdutos.length}\n- Comparação com outras opções: ${comparisons || "Única opção disponível"}\n- Status pedidos mínimos: ${minAlert}\n\nO que o sistema realmente fez (cascade):\n- Fornecedores com quantidade ajustada (boost): ${scenario.cascadeResult?.fornecedoresBoostados ?? 0}\n- Itens redistribuídos (pull): ${scenario.cascadeResult?.itensPuxados ?? 0}\n- Fornecedores removidos (discard): ${scenario.cascadeResult?.fornecedoresDescartados ?? 0}\n- Fornecedores antes: ${scenario.cascadeResult?.fornecedoresIniciais ?? scenario.numFornecedores}\n- Fornecedores depois: ${scenario.cascadeResult?.fornecedoresFinais ?? scenario.numFornecedores}\n- Fornecedores eliminados pela consolidação (todos os itens realocados) e motivo: ${removidosDetalhe}\n- Itens realocados (origem → destino): ${realocadosDetalhe}\n- Custo extra total da realocação: ${custoExtraDetalhe}\n\nREGRAS ABSOLUTAS:\n- Descreva APENAS o que realmente aconteceu com base nos dados do cascade acima\n- Se fornecedoresDescartados for 0, NUNCA mencione eliminação de fornecedores\n- Se houver fornecedores eliminados pela consolidação, cite os nomes e o motivo exatamente como informado acima\n- Se fornecedoresBoostados > 0, explique que o sistema ajustou quantidades para atingir pedido mínimo\n- Nunca invente números ou ações que não ocorreram\n- Linguagem simples e direta para comprador de supermercado\n- Evite: "burocrático", "ínfima", "conformidade", "operacional", "otimização"\n- Máximo 3 linhas no parágrafo explicativo\n- Depois do parágrafo, pule uma linha e escreva exatamente 3 bullet points, cada um começando com ✅ ou ⚠️\n- Não use markdown headers (#)`
          }],
          }),
        }
      );
      if (!resp.ok) throw new Error("Erro ao buscar explicação");
      const reader = resp.body?.getReader();
      if (!reader) throw new Error("No reader");
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newlineIdx: number;
        while ((newlineIdx = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, newlineIdx);
          buffer = buffer.slice(newlineIdx + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") break;
          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) {
              fullText += content;
              setAiExplanations(prev => ({ ...prev, [scenario.id]: fullText }));
            }
          } catch { /* partial */ }
        }
      }
    } catch (e: any) {
      setAiExplanations(prev => ({ ...prev, [scenario.id]: "Não foi possível gerar a explicação. Tente novamente." }));
    } finally {
      setAiExplanationLoading(null);
    }
  };

  const toggleExplanation = (scenarioId: string, scenario: Scenario) => {
    if (expandedExplanation === scenarioId) {
      setExpandedExplanation(null);
    } else {
      setExpandedExplanation(scenarioId);
      fetchAiExplanation(scenario);
    }
  };

  // ---- Determine which scenario is "selected" for display ----
  const activeScenarioId = selectedScenario?.id ?? (mode === "auto" ? autoDecision.scenario?.id : null);

  // ---- Empty states ----
  if (!cotacaoAtiva) {
    return (
      <div className="p-5 py-16 text-center space-y-4">
        <TrendingUp className="h-12 w-12 mx-auto text-muted-foreground/40" />
        <p className="text-muted-foreground">Nenhuma cotação ativa para analisar.</p>
        <p className="text-xs text-muted-foreground/70">Crie uma cotação no Painel e aguarde os fornecedores responderem.</p>
        <Button variant="default" size="sm" onClick={() => navigate("/dashboard")}>Ir para o Painel</Button>
      </div>
    );
  }

  if (!hasPrecos) return (
    <div className="p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" className="gap-1 text-xs h-8" onClick={() => navigate("/dashboard")}><ArrowLeft className="h-4 w-4" /> Dashboard</Button>
      </div>
      <div className="text-center py-10 text-muted-foreground text-sm">Nenhum preço recebido ainda. Aguarde os fornecedores responderem.</div>
    </div>
  );

  // ---- Build scenario list for cards ----
  const scenarioEconInteligente = scenarios?.find(s => s.id === "sem-minimo-abaixo");
  const recommendedId = scenarioEconomia?.id;
  
  const allScenarioCards: { scenario: Scenario; displayName: string }[] = [];
  if (scenarioMelhorPreco) allScenarioCards.push({ scenario: scenarioMelhorPreco, displayName: "Melhor Preço" });
  if (scenarioEconInteligente) allScenarioCards.push({ scenario: scenarioEconInteligente, displayName: "Economia Inteligente" });
  if (scenarioConsolidado) allScenarioCards.push({ scenario: scenarioConsolidado, displayName: "Menos Fornecedores" });
  const menorCusto = allScenarioCards
    .map(({ scenario }) => selectedScenario?.id === scenario.id ? selectedScenario : scenario)
    .reduce<Scenario | undefined>((menor, scenario) => !menor || scenario.totalGeral < menor.totalGeral ? scenario : menor, undefined);

  // Sort: recommended first
  allScenarioCards.sort((a, b) => {
    if (a.scenario.id === recommendedId) return -1;
    if (b.scenario.id === recommendedId) return 1;
    return 0;
  });
  // Auto-select first if none selected
  const effectiveSelectedId = activeScenarioId || allScenarioCards[0]?.scenario.id;
  const nomeEstrategiaSelecionada = allScenarioCards.find(c => c.scenario.id === effectiveSelectedId)?.displayName || selectedScenario?.nome || "Estratégia selecionada";
  const mostrarResumoEnvio = !!selectedScenario && fornecedoresComPedido.length > 0;
  const mostrarConfirmacaoEstrategia = estrategiaAplicada?.cotacaoId === cotacaoAtiva?.id && estrategiaAplicada?.estrategiaId === appliedScenarioId;

  // ---- RENDER ----
  return (
    <div className={mostrarResumoEnvio ? "pb-[calc(env(safe-area-inset-bottom,0px)+230px)]" : "pb-[calc(env(safe-area-inset-bottom,0px)+140px)]"}>
      {/* 1. HEADER (sticky) */}
      <div className="sticky top-0 z-40 bg-background/95 backdrop-blur-md border-b px-4 py-3">
        <div className="flex items-center">
          <Button variant="ghost" size="sm" className="gap-1 text-xs h-8 -ml-2" onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="h-4 w-4" /> Dashboard
          </Button>
          <span className="flex-1 text-center text-sm font-bold text-foreground">Análise de pedidos</span>
          <div className="w-20" /> {/* spacer */}
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* 2. TOGGLE */}
        {!selectedScenario && scenarios && scenarios.length > 0 && (
          <div className="flex items-center justify-center">
            <div className="inline-flex rounded-full bg-muted p-1 gap-1">
              <button
                onClick={() => setMode("auto")}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold transition-all ${
                  mode === "auto"
                    ? "bg-green-600 text-white shadow-md"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Zap className="h-4 w-4" /> Automático
              </button>
              <button
                onClick={() => setMode("manual")}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold transition-all ${
                  mode === "manual"
                    ? "bg-muted-foreground/20 text-foreground shadow-md"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" /> Manual
              </button>
            </div>
          </div>
        )}

        {/* 3. RESUMO DA ANÁLISE */}
        <section aria-label="Resumo da análise" className="rounded-xl border bg-card p-3 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b pb-2.5">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Loja</p>
              <p className="truncate text-sm font-semibold text-foreground">{lojaAtiva ? formatNomeLoja(lojaAtiva.nome) : "Loja ativa"}</p>
            </div>
            {progressValue >= 100 ? (
              <span role="status" className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[hsl(var(--success)/0.1)] px-2.5 py-1 text-[11px] font-medium text-[hsl(var(--success))]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Análise concluída
              </span>
            ) : (
              <span role="status" className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Processando análise
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Total da compra</p>
              <p className="mt-1 break-words text-xl font-extrabold tabular-nums tracking-tight text-foreground sm:text-2xl">
                {formatBRL(selectedScenario ? selectedScenario.totalGeral : (autoScenario ? autoScenario.totalGeral : grandTotal))}
              </p>
            </div>
            <div className="min-w-0 text-right" data-testid="economia-cabecalho">
              {(() => {
                const ap = economiaAtiva ? apresentarEconomia(economiaAtiva) : null;
                const acima = ap?.situacao === "acima";
                return (
                  <>
                    <p className={`text-[10px] font-semibold uppercase tracking-wider ${acima ? "text-[hsl(var(--warning))]" : "text-muted-foreground"}`}>{acima ? "Acima da média" : "Economia estimada"}</p>
                    <p className={`mt-1 tabular-nums tracking-tight ${ap?.situacao === "sem-base" ? "text-sm font-medium" : "text-xl font-extrabold"} ${ap ? ap.classe : "text-muted-foreground"}`}>
                      {ap ? ap.valor : "Sem base de comparação"}
                    </p>
                    {ap?.percentual && <p className="text-[10px] text-muted-foreground">{ap.percentual}</p>}
                  </>
                );
              })()}
            </div>
          </div>

          {economiaAtiva && apresentarEconomia(economiaAtiva).cobertura && (
            <p className="mt-1 text-right text-[10px] text-muted-foreground">{apresentarEconomia(economiaAtiva).cobertura}</p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            {cotacaoProdutos.length} {cotacaoProdutos.length === 1 ? "produto" : "produtos"} · {fornecedores.length} {fornecedores.length === 1 ? "fornecedor convidado" : "fornecedores convidados"} · {fornecedoresComPreco} {fornecedoresComPreco === 1 ? "com preço válido" : "com preços válidos"}
          </p>

          {progressValue < 100 && (
            <div role="progressbar" aria-label="Processamento da análise" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressValue} className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all duration-[1200ms] ease-out" style={{ width: `${progressValue}%` }} />
            </div>
          )}
        </section>

        {/* 6. TÍTULO DA SEÇÃO */}
        <div>
          <h2 className="text-base font-bold text-foreground">Escolha sua estratégia de compra:</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Toque em cada opção para entender antes de decidir</p>
        </div>

        {/* 7. CARDS DE ESTRATÉGIA */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-3 items-start">
          {allScenarioCards.map(({ scenario: scenarioOriginal, displayName }) => {
            const scenario = selectedScenario?.id === scenarioOriginal.id ? selectedScenario : scenarioOriginal;
            const isSelected = effectiveSelectedId === scenario.id;
            const isApplied = appliedScenarioId === scenario.id;
            const isExpanded = expandedExplanation === scenario.id;
            const minIssues = scenario.fornecedores.filter(f => !f.minimoOk);
            const economiaMedia = calcularEconomiaVsMedia(scenario, mediasCotadas);
            const economiaTexto = apresentarEconomia(economiaMedia);
            const comparacao = menorCusto ? compararEstrategia(scenario, menorCusto) : null;

            return (
              <div
                key={scenario.id}
                data-testid={`estrategia-${scenario.id}`}
                className={`bg-card border rounded-xl shadow-sm overflow-hidden transition-all duration-200 ${
                  isSelected
                    ? "border-[hsl(var(--success))] ring-1 ring-[hsl(var(--success)/0.2)]"
                    : "hover:shadow-md"
                }`}
              >
                {/* CAMADA A — Cabeçalho clicável */}
                <button
                  className="w-full text-left p-3 transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--success))]"
                  aria-label={`Selecionar ${displayName}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedScenario(scenarioOriginal);
                    if (mode === "auto") {
                      setMode("manual");
                    }
                  }}
                >
                  <div className="flex flex-wrap items-center gap-2 mb-1.5 min-h-5">
                    {recommendedId === scenario.id && (
                      <span className="text-[11px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-md">
                        Recomendado pelo sistema
                      </span>
                    )}
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[hsl(var(--success))] ml-auto">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" /> Selecionado
                      </span>
                    )}
                  </div>
                  <div className="text-lg font-bold text-foreground leading-tight">{displayName}</div>
                  <div className="text-xs font-medium text-muted-foreground mt-1">
                    {scenario.id === "melhor-preco" ? "Menor preço por produto" : scenario.id === "consolidado" ? "Compra concentrada em menos fornecedores" : "Equilíbrio entre preços e pedidos mínimos"}
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums tracking-tight text-foreground mt-1">{formatBRL(scenario.totalGeral)}</div>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <div>
                      <div className="text-[11px] text-muted-foreground">Fornecedores</div>
                      <div className="text-sm font-semibold text-foreground">{scenario.numFornecedores}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-muted-foreground">{economiaMedia.acimaDaMedia ? "Acima da média" : "Economia estimada"}</div>
                      <div data-testid={`economia-${scenario.id}`} className={`tabular-nums ${economiaTexto.situacao === "sem-base" ? "text-xs font-medium" : "text-sm font-semibold"} ${economiaMedia.acimaDaMedia ? "inline-flex items-center gap-1" : ""} ${economiaTexto.classe}`}>
                        {economiaMedia.acimaDaMedia && <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        {economiaTexto.valor}
                      </div>
                      {economiaTexto.percentual && <div className="text-[10px] text-muted-foreground">{economiaTexto.percentual}</div>}
                      {economiaMedia.itensSemMedia > 0 && economiaTexto.situacao !== "sem-base" && (
                        <div className="text-[10px] text-muted-foreground">{economiaMedia.itensSemMedia} {economiaMedia.itensSemMedia === 1 ? "item sem base de comparação" : "itens sem base de comparação"}</div>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 text-xs">
                    {minIssues.length > 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-[hsl(var(--warning))]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {minIssues.length} {minIssues.length === 1 ? "fornecedor abaixo do pedido mínimo" : "fornecedores abaixo do pedido mínimo"}
                      </span>
                    ) : <span className="text-muted-foreground">Sem pendências de pedido mínimo</span>}
                  </div>
                  {comparacao && (
                    <div className={`mt-2 text-xs leading-relaxed ${scenario.id === "consolidado" && comparacao.equivalente && menorCusto.numFornecedores > scenario.numFornecedores ? "rounded-md bg-muted px-2.5 py-2 font-medium text-foreground" : "text-muted-foreground"}`}>
                      {textoComparacaoEstrategia(scenario, menorCusto)}
                    </div>
                  )}
                </button>

                {(scenario.id === "sem-minimo-abaixo" || scenario.id === "consolidado") && scenario.cascadeResult && (
                  <div className="px-3 pb-2">
                    <PainelMovimentacoes
                      cascadeResult={scenario.cascadeResult}
                      defaultExpanded={false}
                    />
                  </div>
                )}

                {/* CAMADA B — "Por que essa estratégia?" */}
                <div className="border-t bg-muted/20">
                  <button
                    className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExplanation(scenario.id, scenario)}
                  >
                    <span>Por que essa estratégia?</span>
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} />
                  </button>
                  {isExpanded && (
                    <div className="px-3 pb-3 animate-in slide-in-from-top-1 duration-200">
                      <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 rounded-lg p-3">
                        {aiExplanationLoading === scenario.id && !aiExplanations[scenario.id] ? (
                          <div className="space-y-2">
                            <Skeleton className="h-3 w-full" />
                            <Skeleton className="h-3 w-4/5" />
                            <Skeleton className="h-3 w-3/5" />
                          </div>
                        ) : (
                          <div className="prose prose-sm max-w-none dark:prose-invert text-xs text-green-900 dark:text-green-200 [&_p]:mb-3 [&_ul]:mt-2 [&_ul]:mb-1 [&_ul]:space-y-1.5 [&_li]:my-0 [&_li]:leading-relaxed whitespace-pre-line">
                            <ReactMarkdown>{aiExplanations[scenario.id] || ""}</ReactMarkdown>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* CAMADA C — Botão de ação (apenas no selecionado) */}
                {isSelected && !isApplied && (
                  <div className="px-3 pb-3 pt-1">
                      <Button
                        onClick={() => applyScenario(scenarioOriginal)}
                        disabled={applyingScenario}
                        className="w-full h-10 text-sm font-semibold bg-[hsl(var(--success))] hover:bg-[hsl(var(--success)/0.9)] text-[hsl(var(--success-foreground))]"
                      >
                        {applyingScenario ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
                        {mode === "auto" ? "Aplicar automaticamente" : "Usar esta estratégia"}
                      </Button>
                  </div>
                )}
              </div>
            );
          })}

          </div>

          {/* Disabled consolidated card if not available */}
          {!scenarioConsolidado && (
            <div className="bg-card border rounded-xl p-4 shadow-sm opacity-50">
              <span className="text-[10px] font-bold uppercase tracking-wider bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                Indisponível
              </span>
              <div className="text-base font-bold text-foreground mt-2">Menos Fornecedores</div>
              <p className="text-xs text-muted-foreground mt-2">
                Já atingimos o menor número possível de fornecedores nesta compra
              </p>
            </div>
          )}
        </div>

        {/* ── ITENS REMANEJADOS ── */}
        {remanejosResumo.length > 0 && (
          <div className="space-y-2 bg-card border rounded-xl p-4 shadow-sm">
            <h3 className="text-sm font-bold text-foreground">Itens remanejados</h3>
            {remanejosResumo.map((g) => (
              <div key={g.origemId} className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground min-w-0">
                  <span className="font-semibold text-foreground">{g.origemNome}</span>: {g.itens} ite{g.itens === 1 ? "m passado" : "ns passados"} para{" "}
                  <span className="font-semibold text-foreground">{[...g.destinos].join(", ")}</span>
                </p>
                <Button variant="outline" size="sm" className="h-9 shrink-0" disabled={alteracaoBloqueada || fornecedoresComPedidoEnviado.has(g.origemId) || Object.values(remanejos).some(r => r.origem === g.origemId && fornecedoresComPedidoEnviado.has(r.destino))} onClick={() => desfazerRemanejo(g.origemId)}>
                  Desfazer
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* ── CONCIERGE E OPORTUNIDADES ── */}
        <section aria-labelledby="concierge-titulo" className="space-y-3 rounded-xl bg-muted/30 p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 id="concierge-titulo" className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Sparkles className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                Concierge Compra360
              </h3>
              {gapAnalyses.length > 0 && <p className="mt-1 text-xs text-muted-foreground">
                Pendências de pedido mínimo · {scenarioAtivo?.nome || "Cenário ativo"}
              </p>}
            </div>
            <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
              {gapAnalyses.length} {gapAnalyses.length === 1 ? "oportunidade" : "oportunidades"}
            </span>
          </div>

          {gapAnalyses.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhuma oportunidade de pedido mínimo neste cenário.</p>
          ) : <div className="grid gap-3 lg:grid-cols-2">
            {gapAnalyses.map((gap) => {
              const resolution = gapResolutions[gap.fornecedorId];
              const isDone = resolution === "done";

              return (
                <article key={gap.fornecedorId} aria-label={`Oportunidade: ${gap.fornecedorNome}`} className="min-w-0 rounded-lg bg-card p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="break-words text-sm font-semibold text-foreground">{gap.fornecedorNome}</h4>
                      <p className={`mt-0.5 flex items-center gap-1 text-xs ${isDone ? "text-[hsl(var(--success))]" : "text-[hsl(var(--warning))]"}`}>
                        {isDone ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        {isDone ? "Pedido mínimo atingido" : "Abaixo do pedido mínimo"}
                      </p>
                    </div>
                    {!isDone && <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground">
                      {gap.percentual >= 85 ? "Próximo do mínimo" : gap.percentual >= 60 ? "Negociação sugerida" : "Remanejamento sugerido"}
                    </span>}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Pedido atual</p>
                      <p className="text-sm font-bold tabular-nums text-foreground">{formatBRL(gap.valorAtual)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-muted-foreground">Mínimo exigido</p>
                      <p className="text-sm font-semibold tabular-nums text-foreground">{formatBRL(gap.pedidoMinimo)}</p>
                    </div>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    <div role="progressbar" aria-label={`Pedido mínimo de ${gap.fornecedorNome}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={isDone ? 100 : Math.min(gap.percentual, 100)} aria-valuetext={isDone ? "Mínimo atingido" : `${gap.percentual}% atingido`} className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className={`h-full rounded-full transition-all duration-500 ${isDone ? "bg-[hsl(var(--success))]" : "bg-[hsl(var(--warning))]"}`}
                        style={{ width: isDone ? "100%" : `${Math.min(gap.percentual, 100)}%` }} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="text-muted-foreground">{gap.percentual}% atingido</span>
                      <span className={`font-semibold tabular-nums ${isDone ? "text-[hsl(var(--success))]" : "text-[hsl(var(--warning))]"}`}>
                        {isDone ? "Pronto para enviar" : `Faltam ${formatBRL(gap.gap)}`}
                      </span>
                    </div>
                  </div>

                  {gap.estrategia === "ajuste" && gap.ajuste?.viavel && !isDone && (
                    <div className="mt-3 space-y-1.5 rounded-md bg-muted/40 p-2.5">
                      <p className="text-xs font-medium text-foreground">Sugestão de ajuste</p>
                      {gap.ajuste.itens.filter(i => i.qtdExtra > 0).slice(0, 3).map(item => (
                        <div key={item.cpId} className="flex items-center justify-between gap-2 text-xs">
                          <span className="min-w-0 break-words text-muted-foreground">{item.produto}</span>
                          <span className="shrink-0 font-semibold text-[hsl(var(--success))]">+{item.qtdExtra}un</span>
                        </div>
                      ))}
                      {gap.ajuste.economiaVsAlternativa > 0 && (
                        <p className="pt-1 text-xs font-medium text-[hsl(var(--success))]">
                          Economia vs alternativa: {formatBRL(gap.ajuste.economiaVsAlternativa)}
                        </p>
                      )}
                    </div>
                  )}

                  {!isDone && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button size="sm"
                        onClick={() => applyGapAjuste(gap)}
                        disabled={gap.estrategia !== "ajuste" || !gap.ajuste?.viavel || alteracaoBloqueada || fornecedoresComPedidoEnviado.has(gap.fornecedorId)}
                        className="h-10 gap-1.5 text-xs">
                        {applyingGap === gap.fornecedorId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
                        Ajuste
                      </Button>
                      <Button size="sm" variant="secondary"
                        onClick={() => setRemanejarGap(gap)}
                        disabled={!!applyingGap}
                        className="h-10 gap-1.5 text-xs">
                        <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        Remanejar
                      </Button>
                    </div>
                  )}
                  {resolution === "negociar" && (
                    <p className="mt-2 text-xs font-medium text-[hsl(var(--warning))]">WhatsApp aberto — aguardando resposta do fornecedor</p>
                  )}
                  {resolution === "remanejar" && (
                    <p className="mt-2 text-xs text-muted-foreground">Itens salvos para a próxima cotação</p>
                  )}
                </article>
              );
            })}
          </div>}
        </section>

        {ajustesVisiveis.length > 0 && (
          <section aria-label="Ajustes de quantidade" className="rounded-xl border bg-card">
            <Collapsible>
              <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 p-3 text-left">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Ajustes de quantidade
                  <span className="text-xs font-normal text-muted-foreground">({ajustesVisiveis.length})</span>
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
              </CollapsibleTrigger>
              <CollapsibleContent className="divide-y border-t px-3">
                {ajustesVisiveis.map(item => {
                  const ajuste = fechamento.ajustes[item.cpId];
                  const itemAtual = scenarioAtivo?.fornecedores.flatMap(f => f.items).find(i => i.cpId === item.cpId);
                  const impacto = ajuste.excluido ? -item.total : itemAtual ? itemAtual.total - item.total : null;
                  return <div key={item.cpId} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0 space-y-1">
                      <p className="break-words text-sm font-medium">{item.produto}</p>
                      <p className="text-xs text-muted-foreground">{fornecedores.find(f => f.id === item.fornecedorId)?.nome || scenarioBase?.fornecedores.find(f => f.fornecedorId === item.fornecedorId)?.fornecedorNome}</p>
                      <p className="text-xs text-muted-foreground">
                        Anterior: {quantidadePedido(item)}
                        <span className="block font-medium text-foreground">{ajuste.excluido ? "Retirado desta compra" : `Ajustada: ${quantidadePedido({ ...item, quantidade: ajuste.quantidade ?? item.quantidade })}`}</span>
                      </p>
                      {impacto !== null && <p className={`text-xs font-medium tabular-nums ${impacto < 0 ? "text-[hsl(var(--success))]" : "text-muted-foreground"}`}>
                        Impacto no pedido: {impacto > 0 ? "+" : impacto < 0 ? "−" : ""}{formatBRL(Math.abs(impacto))}
                      </p>}
                    </div>
                    <Button variant="outline" size="sm" className="h-9 shrink-0 text-xs" disabled={alteracaoBloqueada || fornecedoresComPedidoEnviado.has(item.fornecedorId)} onClick={() => desfazerAjuste(item)}>Desfazer</Button>
                  </div>;
                })}
              </CollapsibleContent>
            </Collapsible>
          </section>
        )}

        {/* 8. REVISÃO DOS PEDIDOS */}
        {mostrarConfirmacaoEstrategia && (
          <div id="pedidos-section" role="status" className="scroll-mt-20 flex items-center gap-3 rounded-xl border border-[hsl(var(--success)/0.3)] bg-[hsl(var(--success)/0.08)] p-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[hsl(var(--success))]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">Estratégia aplicada</p>
              <p className="mt-0.5 break-words text-xs text-muted-foreground">
                {estrategiaAplicada.nome} · {fornecedoresComPedido.length} {fornecedoresComPedido.length === 1 ? "pedido pronto" : "pedidos prontos"} para envio
              </p>
            </div>
          </div>
        )}
        {fornecedoresComPedido.length > 0 && (
          <section id={mostrarConfirmacaoEstrategia ? undefined : "pedidos-section"} aria-label="Revisão dos pedidos" className="scroll-mt-20 rounded-xl border bg-card">
            <Collapsible open={ordersOpen} onOpenChange={setOrdersOpen}>
              <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 p-3 text-left hover:bg-muted/30 transition-colors">
                <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-foreground">
                  Revisar pedidos
                  <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{fornecedoresComPedido.length} {fornecedoresComPedido.length === 1 ? "fornecedor" : "fornecedores"}</span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${ordersOpen ? "rotate-180" : ""}`} />
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-3 border-t p-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">Valor total da compra</span>
                    <span className="text-lg font-bold tabular-nums text-foreground">{formatBRL(totalGeral)}</span>
                  </div>
                  {fornecedoresComPedido.some(o => !o.minimoOk) && <p className="flex items-center gap-1.5 text-xs text-[hsl(var(--warning))]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {fornecedoresComPedido.filter(o => !o.minimoOk).length} {fornecedoresComPedido.filter(o => !o.minimoOk).length === 1 ? "pendência" : "pendências"} de pedido mínimo
                  </p>}
                </div>
                {fornecedoresComPedido.map(({ fornecedor: f, items, total, minimoOk }) => (
                  <article key={f.id} aria-label={`Pedido de ${f.nome}`} className="rounded-lg border bg-card overflow-hidden">
                    <Collapsible>
                      <div className="flex items-center gap-1 px-3 pt-3">
                        <CollapsibleTrigger aria-label={`Consultar produtos de ${f.nome}`} className="group flex min-w-0 flex-1 items-start justify-between gap-2 text-left">
                          <span className="min-w-0">
                            <span className="block break-words text-sm font-bold text-foreground">{f.nome}</span>
                            <span className="mt-1 block text-xs text-muted-foreground">{items.length} {items.length === 1 ? "produto" : "produtos"}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <span className="text-sm font-bold tabular-nums text-foreground">{formatBRL(total)}</span>
                            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
                          </span>
                        </CollapsibleTrigger>
                        <Button size="sm" variant="ghost" className="h-9 w-9 shrink-0 p-0" aria-label={`Enviar pedido para ${f.nome}`} disabled={alteracaoBloqueada} onClick={() => sendWhatsApp(f)}>
                          <Smartphone className="h-4 w-4 text-[hsl(var(--success))]" />
                        </Button>
                      </div>
                      <div className="space-y-1 px-3 pb-3 pt-2">
                        {f.prazo_pagamento?.trim() && <p className="text-xs text-muted-foreground">Pagamento: {f.prazo_pagamento}</p>}
                        {!minimoOk && <p className="flex items-start gap-1.5 text-xs text-[hsl(var(--warning))]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Abaixo do mínimo: {formatBRL(total)} de {formatBRL(f.pedido_minimo || 0)} · faltam {formatBRL((f.pedido_minimo || 0) - total)}</span>
                        </p>}
                        {fornecedoresComPedidoEnviado.has(f.id) && <p className="text-xs text-muted-foreground">Pedido já enviado · quantidade bloqueada</p>}
                      </div>
                      <CollapsibleContent className="border-t">
                        <div className="divide-y px-3">
                          {items.map(it => (
                            <div key={it.cpId} className="space-y-2 py-3">
                              <p className="break-words text-sm font-medium text-foreground">{it.produto}</p>
                              <p className="text-xs text-muted-foreground">{embalagemPedido(it)} · Preço unitário: {formatBRL(it.preco)}</p>
                              <div className="flex items-center justify-between gap-2">
                                <QuantidadePedidoControl item={it as ScenarioItem}
                                  disabled={alteracaoBloqueada || fornecedoresComPedidoEnviado.has(f.id)}
                                  onChange={q => mudarQuantidade(it as ScenarioItem, q)} />
                                <div className="text-right">
                                  <p className="text-[11px] text-muted-foreground">Subtotal</p>
                                  <p className="text-sm font-bold tabular-nums text-foreground">{formatBRL(it.total)}</p>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CollapsibleContent>
                      <div className="flex flex-wrap items-center justify-end gap-2 border-t px-3 py-2">
                        <Button size="sm" variant="outline" className="h-9 gap-1.5 text-xs" disabled={alteracaoBloqueada} onClick={() => openReceipt(f)}><FileText className="h-3.5 w-3.5" /> Conferência</Button>
                        <Button size="sm" variant="outline" className="h-9 gap-1.5 text-xs" onClick={() => sendWhatsAppAi(f)} disabled={alteracaoBloqueada || whatsappAiLoading === f.id}>
                          {whatsappAiLoading === f.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageSquare className="h-3.5 w-3.5" />} IA
                        </Button>
                      </div>
                    </Collapsible>
                  </article>
                ))}
              </CollapsibleContent>
            </Collapsible>
          </section>
        )}
      </div>

      {/* RESUMO FIXO DE ENVIO */}
      {mostrarResumoEnvio && (
        <aside aria-label="Resumo para envio" data-testid="resumo-envio" className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+64px)] left-0 right-0 z-50 border-t bg-background/95 px-3 py-2.5 backdrop-blur-md">
          <div className="mx-auto w-full max-w-3xl">
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-muted-foreground">{nomeEstrategiaSelecionada}</p>
                <p className="mt-0.5 text-lg font-extrabold tabular-nums tracking-tight text-foreground">{formatBRL(totalGeral)}</p>
              </div>
              <p className="shrink-0 pb-0.5 text-xs font-medium text-muted-foreground">
                {fornecedoresComPedido.length} {fornecedoresComPedido.length === 1 ? "fornecedor" : "fornecedores"}
              </p>
            </div>
            {pendenciasPedidoMinimo > 0 && (
              <p className="mb-2 mt-1 flex items-center gap-1.5 text-[11px] font-medium text-[hsl(var(--warning))]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {pendenciasPedidoMinimo} {pendenciasPedidoMinimo === 1 ? "pendência" : "pendências"} de pedido mínimo
              </p>
            )}
            <Button
              data-testid="botao-enviar-pedidos"
              onClick={() => setSendQueueOpen(true)}
              disabled={alteracaoBloqueada}
              size="lg"
              className="mt-2 h-11 w-full gap-2 bg-[hsl(var(--success))] text-sm font-bold text-[hsl(var(--success-foreground))] hover:bg-[hsl(var(--success)/0.9)]"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {textoBotaoEnvio}
            </Button>
          </div>
        </aside>
      )}

      <SendOrdersModal open={sendQueueOpen} onOpenChange={setSendQueueOpen} cotacaoId={cotacaoAtiva?.id ?? null} orders={fornecedoresComPedido.map(o => ({ fornecedor: o.fornecedor, items: o.items, total: o.total }))} onSendOrder={(f) => sendWhatsApp(f)} onConclude={async () => {
        if (cotacaoAtiva?.id) {
          // Conclusão transacional: os pedidos de fornecedores com envio registrado são
          // marcados e a cotação é finalizada na mesma operação (ou nada acontece).
          const resultado = await finalizarCotacao(cotacaoAtiva.id, { marcarPedidosEnviados: true });
          if (!compraEncerrada(resultado)) {
            toast.error(resultado.situacao === "falha" ? resultado.mensagem : MENSAGEM_FALHA_FINALIZACAO);
            queryClient.invalidateQueries({ queryKey: ["cotacao-ativa"] });
            return;
          }
          queryClient.invalidateQueries({ queryKey: ["cotacao-ativa"] });
          queryClient.invalidateQueries({ queryKey: ["pedidos"] });
          queryClient.invalidateQueries({ queryKey: ["last-cotacao"] });
          queryClient.invalidateQueries({ queryKey: ["pedidos-enviados-cotacao"] });
          queryClient.invalidateQueries({ queryKey: ["economy-estimate-conclusao"] });
        }
        navigate("/dashboard");
      }} />

      {/* Receipt Dialog */}
      <Dialog open={receiptOpen} onOpenChange={setReceiptOpen}>
        <DialogContent className="max-w-lg print:max-w-full print:shadow-none print:border-none">
          <DialogHeader className="print:hidden"><DialogTitle>📋 Ficha de Conferência</DialogTitle></DialogHeader>
          {receiptFornecedor && (
            <div className="space-y-4" id="receipt-content">
              <div className="border-b pb-3">
                <div className="flex items-center justify-between">
                  <div><h2 className="text-lg font-bold">FICHA DE CONFERÊNCIA</h2><p className="text-sm text-muted-foreground">Compra360</p></div>
                  {receiptNumero && <div className="text-right"><span className="text-xs text-muted-foreground">Pedido Nº</span><div className="text-2xl font-extrabold font-mono text-primary">#{receiptNumero}</div></div>}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div><span className="text-muted-foreground">Fornecedor:</span> <strong>{receiptFornecedor.nome}</strong></div>
                  <div><span className="text-muted-foreground">Data:</span> <strong>{new Date().toLocaleDateString("pt-BR")}</strong></div>
                </div>
                {lojaAtiva && (
                  <div className="mt-3 pt-3 border-t text-sm">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Dados para Faturamento</div>
                    <div className="grid grid-cols-2 gap-1 text-xs">
                      <div><span className="text-muted-foreground">Loja:</span> {formatNomeLoja(lojaAtiva.nome)}</div>
                      {(lojaAtiva as any).cnpj && <div><span className="text-muted-foreground">CNPJ:</span> {(lojaAtiva as any).cnpj}</div>}
                      {(lojaAtiva as any).razao_social && <div><span className="text-muted-foreground">Razão Social:</span> {(lojaAtiva as any).razao_social}</div>}
                      {(lojaAtiva as any).inscricao_estadual && <div><span className="text-muted-foreground">IE:</span> {(lojaAtiva as any).inscricao_estadual}</div>}
                      {lojaAtiva.endereco && <div className="col-span-2"><span className="text-muted-foreground">Endereço:</span> {lojaAtiva.endereco}</div>}
                      {((lojaAtiva as any).cidade || (lojaAtiva as any).uf) && <div><span className="text-muted-foreground">Cidade:</span> {[(lojaAtiva as any).cidade, (lojaAtiva as any).uf].filter(Boolean).join(" - ")}</div>}
                      {(lojaAtiva as any).cep && <div><span className="text-muted-foreground">CEP:</span> {(lojaAtiva as any).cep}</div>}
                    </div>
                  </div>
                )}
              </div>
              <table className="w-full text-sm">
                <thead><tr className="border-b-2 border-foreground/20">
                  <th className="py-1.5 text-left text-[10px] font-bold uppercase w-8">✓</th>
                  <th className="py-1.5 text-left text-[10px] font-bold uppercase">Produto</th>
                  <th className="py-1.5 text-center text-[10px] font-bold uppercase w-10">Qt</th>
                  <th className="py-1.5 text-right text-[10px] font-bold uppercase w-20">Preço</th>
                  <th className="py-1.5 text-right text-[10px] font-bold uppercase w-20">Subtotal</th>
                </tr></thead>
                <tbody>{receiptItems.map((it, i) => (
                  <tr key={i} className="border-b border-dashed">
                    <td className="py-2"><div className="w-4 h-4 border-2 border-foreground/40 rounded-sm" /></td>
                    <td className="py-2 font-medium text-xs">{it.produto}<span className="block text-muted-foreground">{embalagemPedido(it)}</span></td>
                    <td className="py-2 text-center text-xs font-bold">{quantidadePedido(it)}</td>
                    <td className="py-2 text-right text-xs font-mono">R${formatNumber(it.preco)}</td>
                    <td className="py-2 text-right text-xs font-mono font-bold">{formatBRL(it.total)}</td>
                  </tr>
                ))}</tbody>
                <tfoot><tr className="border-t-2 border-foreground/30">
                  <td colSpan={4} className="py-2 text-right font-bold">TOTAL:</td>
                  <td className="py-2 text-right font-mono font-extrabold text-lg">{formatBRL(receiptItems.reduce((s, it) => s + it.total, 0))}</td>
                </tr></tfoot>
              </table>
              <div className="border-t pt-4 mt-4 grid grid-cols-2 gap-8">
                <div className="text-center"><div className="border-b border-foreground/30 mb-1 h-8" /><span className="text-xs text-muted-foreground">Conferido por</span></div>
                <div className="text-center"><div className="border-b border-foreground/30 mb-1 h-8" /><span className="text-xs text-muted-foreground">Data de recebimento</span></div>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 print:hidden mt-2">
            <Button variant="outline" onClick={() => setReceiptOpen(false)}>Fechar</Button>
            <Button onClick={() => window.print()} className="bg-primary"><Printer className="h-4 w-4 mr-1" /> Imprimir</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* AI Distribution Analysis Dialog */}
      <Dialog open={aiAnalysisOpen} onOpenChange={setAiAnalysisOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] flex flex-col p-0">
          <DialogHeader className="px-5 pt-5 pb-0 shrink-0">
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              Análise Inteligente
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-5 py-3 min-h-0">
            {aiAnalysisLoading && !aiAnalysisText && (
              <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin" />
                <span className="text-sm">Analisando distribuição com IA...</span>
              </div>
            )}
            {aiAnalysisText && (
              <div className="prose prose-sm max-w-none dark:prose-invert [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0.5 [&_table]:text-xs">
                <ReactMarkdown>{aiAnalysisText}</ReactMarkdown>
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 px-5 py-3 border-t shrink-0">
            <Button variant="outline" size="sm" onClick={() => setAiAnalysisOpen(false)}>Fechar</Button>
            <div className="flex gap-2">
              {autoDecision.scenario && !aiAnalysisLoading && aiAnalysisText && (
                <Button
                  size="sm"
                  className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
                  onClick={() => {
                    setAiAnalysisOpen(false);
                    if (autoDecision.scenario) applyScenario(autoDecision.scenario);
                  }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Aplicar distribuição
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={runAiDistribution} disabled={aiAnalysisLoading} className="gap-1.5">
                {aiAnalysisLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Reanalisar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <RetirarItemPedidoDialog item={retirarItem} destino={destinoRetirada} salvando={salvandoQuantidade}
        onClose={() => setRetirarItem(null)} onExcluir={excluirItem} onMover={moverItemRetirado} />
      <NegociacaoModal
        open={negociacaoOpen}
        onOpenChange={setNegociacaoOpen}
        cotacaoId={cotacaoAtiva?.id || null}
        fornecedores={fornecedores}
      />
      <RemanejarDialog
        open={!!remanejarGap}
        onOpenChange={(v) => { if (!v) setRemanejarGap(null); }}
        fornecedorNome={remanejarGap?.fornecedorNome || ""}
        sugestao={sugestaoRemanejo}
        origemEnviada={!!remanejarGap && fornecedoresComPedidoEnviado.has(remanejarGap.fornecedorId)}
        destinosEnviados={fornecedoresComPedidoEnviado}
        salvando={salvandoRemanejo}
        onConfirmar={confirmarRemanejo}
        onAdiar={() => { if (remanejarGap) adiarParaProxima(remanejarGap); setRemanejarGap(null); }}
      />
      <PlanosModal open={showPlanos} onClose={() => setShowPlanos(false)} />

    </div>
  );
};

export default AnalisePage;
