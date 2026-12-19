import { useState, useEffect, useMemo } from "react";
import { obterPrazoCotacao, lojaPronta } from "@/lib/prazoCotacao";
import { abrirLinkExterno } from "@/lib/abrirLinkExterno";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchPrecosByCpIds } from "@/lib/supabaseHelpers";
import { pedidoFoiEnviado, podeMostrarConclusao, calcularEconomiaEnviada } from "@/lib/conclusaoPedidos";
import { apresentarEconomia, type EconomiaVsMedia } from "@/lib/economiaVsMedia";
import { downloadCotacaoPdfById } from "@/lib/cotacaoPdfById";
import { useLojaAtiva } from "@/hooks/useLojaAtiva";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ClipboardList, FileSpreadsheet, Pencil, Send, Users, Eye, Trophy, RefreshCw, Smartphone, CheckCircle2, Clock, Target, Lightbulb, MessageCircle, X, UserPlus, Store, ArrowRight, ChevronDown, PlusCircle, Table2 } from "lucide-react";
import { estadoCotacaoReaberta } from "@/lib/cotacaoReaberta";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { format, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatBRL, buildWhatsAppUrl, prazoBloco, buildCotacaoMensagem, formatTimeRemaining } from "@/lib/format";
import { podeFecharComQuemRespondeu } from "@/lib/fecharComQuemRespondeu";
import type { Tables } from "@/integrations/supabase/types";


import DashboardProgress from "@/components/dashboard/DashboardProgress";
import DashboardHistorico from "@/components/dashboard/DashboardHistorico";

import SendQueueModal from "@/components/dashboard/SendQueueModal";
import { useFilaEnvio } from "@/hooks/useFilaEnvio";
import { faltamReceberLink } from "@/lib/filaEnvio";
import { contarRespostasAtivas } from "@/lib/respostasAtivas";
import ConclusaoScreen from "@/components/dashboard/ConclusaoScreen";
import ItensCarregadosBanner from "@/components/dashboard/ItensCarregadosBanner";
import { filtrarItensSemPreco, buildCarryInserts, registrarCarry } from "@/lib/itensSemPreco";
import ImportErpModal from "@/components/ImportErpModal";
import ModalFornecedores from "@/components/cotacao/ModalFornecedores";
import ModalFornecedorSugestao from "@/components/cotacao/ModalFornecedorSugestao";
import ModalNovaCotacao from "@/components/cotacao/ModalNovaCotacao";
import TrialBanner from "@/components/dashboard/TrialBanner";
import TrialUpsellCard from "@/components/dashboard/TrialUpsellCard";
import AppFuncionariosDiscoveryCard from "@/components/dashboard/AppFuncionariosDiscoveryCard";
import { ehPrimeiraCotacaoComFornecedores } from "@/lib/primeiroPasso";
import CidadeLojaBanner from "@/components/dashboard/CidadeLojaBanner";
import FornecedoresLojaBanner from "@/components/dashboard/FornecedoresLojaBanner";
import { useFeatureCheck } from "@/components/FeatureGate";
import { useSubscription } from "@/hooks/useSubscription";
import { useProfile } from "@/hooks/useProfile";
import PlanosModal from "@/components/PlanosModal";
import PrazoCountdownBadge from "@/components/dashboard/PrazoCountdownBadge";
import PrazoEditableBadge from "@/components/dashboard/PrazoEditableBadge";
import WhatsAppRequiredModal from "@/components/dashboard/WhatsAppRequiredModal";
import { Flame } from "lucide-react";
import { formatNomeLoja } from "@/lib/masks";
import CockpitCard, { type CockpitAcao } from "@/components/dashboard/CockpitCard";


type Fornecedor = Tables<"fornecedores">;

const DashboardPage = () => {
  const { lojaAtiva, lojas, setLojaAtivaId, loading: lojasLoading } = useLojaAtiva();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { checkPlan, showPlanos, setShowPlanos } = useFeatureCheck();
  const { isTrial } = useSubscription();
  const { primeiroNome } = useProfile();

  // ── Economia histórica acumulada (todas as cotações finalizadas) ──
  const { data: economiaHistorica = { totalProdutos: 0, economiaTotal: 0 } } = useQuery({
    queryKey: ["economia-historica", lojaAtiva?.id],
    queryFn: async () => {
      let q = supabase.from("cotacoes").select("id").eq("status", "finalizada");
      if (lojaAtiva?.id) q = q.eq("loja_id", lojaAtiva.id);
      const { data: cots } = await q;
      if (!cots?.length) return { totalProdutos: 0, economiaTotal: 0 };
      const cotIds = cots.map((c) => c.id);
      const { data: cps } = await supabase
        .from("cotacao_produtos")
        .select("id, produto_id, quantidade")
        .in("cotacao_id", cotIds);
      if (!cps?.length) return { totalProdutos: 0, economiaTotal: 0 };
      const cpIds = cps.map((c) => c.id);
      const precos = await fetchPrecosByCpIds<{ cotacao_produto_id: string; preco: number | null }>(cpIds, "cotacao_produto_id, preco", (q) => q.not("preco", "is", null));
      const precosByCp = new Map<string, number[]>();
      (precos || []).forEach((p) => {
        const v = Number(p.preco);
        if (!v || v <= 0) return;
        const arr = precosByCp.get(p.cotacao_produto_id) || [];
        arr.push(v);
        precosByCp.set(p.cotacao_produto_id, arr);
      });
      let economiaTotal = 0;
      const produtosUnicos = new Set<string>();
      for (const cp of cps) {
        if (cp.produto_id) produtosUnicos.add(cp.produto_id);
        const arr = precosByCp.get(cp.id);
        if (!arr || arr.length < 2) continue;
        const qty = Number(cp.quantidade) || 1;
        economiaTotal += (Math.max(...arr) - Math.min(...arr)) * qty;
      }
      return { totalProdutos: produtosUnicos.size, economiaTotal };
    },
  });

  // Sync subscription after Stripe checkout redirect
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") === "success") {
      // Remove query param
      window.history.replaceState({}, "", window.location.pathname);
      toast.success("Assinatura realizada com sucesso!");
      // Sync subscription from Stripe
      supabase.functions.invoke("check-subscription").then(() => {
        queryClient.invalidateQueries({ queryKey: ["user-plan"] });
      });
    }
  }, []);

  const [erpImportOpen, setErpImportOpen] = useState(false);
  const [sendQueueOpen, setSendQueueOpen] = useState(false);
  const [resendMode, setResendMode] = useState(false);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [selectedSuppliers, setSelectedSuppliers] = useState<Record<string, boolean>>({});
  const [fornSuggestOpen, setFornSuggestOpen] = useState(false);
  const [fornSuggestText, setFornSuggestText] = useState("");
  const [fornSuggestLoading, setFornSuggestLoading] = useState(false);
  const [fornSuggestHasHistory, setFornSuggestHasHistory] = useState(false);
  const [fornSuggestRecommendedIds, setFornSuggestRecommendedIds] = useState<string[]>([]);
  const [showConclusao, setShowConclusao] = useState(false);
  const [cotacaoRevisada, setCotacaoRevisada] = useState(false);
  const [sendCompleted, setSendCompleted] = useState(false);
  const [novaCotacaoOpen, setNovaCotacaoOpen] = useState(false);
  const [erpStarting, setErpStarting] = useState(false);
  const [novaCotacaoOpt, setNovaCotacaoOpt] = useState<"manter" | "manter_precos" | "zerar" | null>(null);
  const [novaCotacaoLoading, setNovaCotacaoLoading] = useState(false);
  const [removeSupplier, setRemoveSupplier] = useState<Fornecedor | null>(null);
  const [closeWithRespondedOpen, setCloseWithRespondedOpen] = useState(false);
  const [closeWithRespondedLoading, setCloseWithRespondedLoading] = useState(false);
  const [closePendingList, setClosePendingList] = useState<Fornecedor[]>([]);

  // Fecha a cotação removendo os fornecedores pendentes e segue para a análise
  const handleCloseWithResponded = async (pending: Fornecedor[]) => {
    if (!cotacaoAtiva?.id || pending.length === 0) return;
    setCloseWithRespondedLoading(true);
    try {
      const pendingIds = pending.map((f) => f.id);
      const { data: cps } = await supabase.from("cotacao_produtos").select("id").eq("cotacao_id", cotacaoAtiva.id);
      const cpIds = (cps || []).map((cp: any) => cp.id);
      if (cpIds.length) {
        await supabase.from("precos").delete().in("cotacao_produto_id", cpIds).in("fornecedor_id", pendingIds);
      }
      await supabase.from("cotacao_fornecedores").delete().eq("cotacao_id", cotacaoAtiva.id).in("fornecedor_id", pendingIds);
      await queryClient.invalidateQueries({ queryKey: ["cotacao-fornecedores"] });
      await queryClient.invalidateQueries({ queryKey: ["precos"] });
      toast.success(`${pendingIds.length} fornecedor(es) removido(s). Seguindo para a análise da cotação.`);
      setCloseWithRespondedOpen(false);
      navigate("/analise");
    } catch (e: any) {
      toast.error(e.message || "Erro ao remover fornecedores pendentes");
    } finally {
      setCloseWithRespondedLoading(false);
    }
  };
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const [lojaStepOpen, setLojaStepOpen] = useState(false);
  const [lojaConfirmed, setLojaConfirmed] = useState(false);

  const removeSupplierMutation = useMutation({
    mutationFn: async (fornecedorId: string) => {
      if (!cotacaoAtiva?.id) return;
      // Only remove from cotacao_fornecedores — prices are preserved for re-addition
      const { error } = await supabase
        .from("cotacao_fornecedores")
        .delete()
        .eq("cotacao_id", cotacaoAtiva.id)
        .eq("fornecedor_id", fornecedorId);
      if (error) throw error;
    },
    // Usa o id recebido pela mutação: o diálogo de confirmação fecha antes da resposta
    onSuccess: (_, fornecedorId) => {
      const f = allFornecedores.find(f => f.id === fornecedorId);
      toast.success(`${f?.nome || "Fornecedor"} removido da cotação`);
      setRemovedIds(prev => new Set(prev).add(fornecedorId));
      setSelectedSuppliers(prev => ({ ...prev, [fornecedorId]: false }));
      setRemoveSupplier(prev => (prev?.id === fornecedorId ? null : prev));
      queryClient.invalidateQueries({ queryKey: ["cotacao-fornecedores"] });
      queryClient.invalidateQueries({ queryKey: ["dash-respondidos"] });
      queryClient.invalidateQueries({ queryKey: ["dash-precos-count"] });
      queryClient.invalidateQueries({ queryKey: ["precos"] });
    },
    onError: () => {
      toast.error("Não foi possível remover o fornecedor. Tente novamente.");
      queryClient.invalidateQueries({ queryKey: ["cotacao-fornecedores"] });
    },
  });

  const reAddSupplierMutation = useMutation({
    mutationFn: async (fornecedorId: string) => {
      if (!cotacaoAtiva?.id) return;
      const { error } = await supabase.from("cotacao_fornecedores").insert({
        cotacao_id: cotacaoAtiva.id,
        fornecedor_id: fornecedorId,
      });
      if (error) throw error;
    },
    onSuccess: (_, fornecedorId) => {
      const f = allFornecedores.find(f => f.id === fornecedorId);
      toast.success(`${f?.nome || "Fornecedor"} re-adicionado à cotação`);
      setRemovedIds(prev => { const next = new Set(prev); next.delete(fornecedorId); return next; });
      setSelectedSuppliers(prev => ({ ...prev, [fornecedorId]: true }));
      queryClient.invalidateQueries({ queryKey: ["cotacao-fornecedores"] });
      queryClient.invalidateQueries({ queryKey: ["dash-respondidos"] });
      queryClient.invalidateQueries({ queryKey: ["dash-precos-count"] });
      queryClient.invalidateQueries({ queryKey: ["precos"] });
    },
    onError: () => {
      toast.error("Não foi possível re-adicionar o fornecedor. Tente novamente.");
      queryClient.invalidateQueries({ queryKey: ["cotacao-fornecedores"] });
    },
  });

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('dashboard-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'precos' }, () => {
        queryClient.invalidateQueries({ queryKey: ["resposta-count"] });
        queryClient.invalidateQueries({ queryKey: ["cotacao-fornecedores-count"] });
        queryClient.invalidateQueries({ queryKey: ["dash-respondidos"] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cotacao_produtos' }, () => {
        queryClient.invalidateQueries({ queryKey: ["cotacao-item-count"] });
      })
      // Prazo alterado em outra tela/aparelho aparece no selo sem recarregar
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'cotacoes' }, () => {
        queryClient.invalidateQueries({ queryKey: ["cotacao-ativa"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  // ── Core queries ──
  const { data: cotacaoAtiva } = useQuery({
    queryKey: ["cotacao-ativa", lojaAtiva?.id],
    enabled: lojaPronta(lojasLoading, lojas, lojaAtiva),
    queryFn: async () => {
      let query = supabase.from("cotacoes").select("*").eq("status", "ativa");
      if (lojaAtiva?.id) query = query.eq("loja_id", lojaAtiva.id);
      else query = query.is("loja_id", null);
      const { data } = await query.limit(1).maybeSingle();
      return data;
    },
  });

  // When there's an active cotação or only 1 store, auto-confirm
  useEffect(() => {
    if (cotacaoAtiva) {
      setLojaConfirmed(true);
      setLojaStepOpen(false);
    } else if (lojas.length === 1) {
      setLojaAtivaId(lojas[0].id);
      setLojaConfirmed(true);
      setLojaStepOpen(false);
    }
  }, [cotacaoAtiva, lojas.length]);

  const { data: itemCount = 0 } = useQuery({
    queryKey: ["cotacao-item-count", cotacaoAtiva?.id],
    enabled: !!cotacaoAtiva?.id,
    queryFn: async () => {
      const { count } = await supabase.from("cotacao_produtos").select("*", { count: "exact", head: true }).eq("cotacao_id", cotacaoAtiva!.id);
      return count || 0;
    },
  });

  const { data: fornecedorLojas = [] } = useQuery({
    queryKey: ["fornecedor-lojas"],
    queryFn: async () => { const { data } = await supabase.from("fornecedor_lojas").select("*"); return data || []; },
  });

  const { data: allFornecedores = [] } = useQuery({
    queryKey: ["fornecedores"],
    queryFn: async () => { const { data } = await supabase.from("fornecedores").select("*").order("nome"); return (data || []) as Fornecedor[]; },
  });

  const filteredFornecedores = useMemo(() => {
    if (!lojaAtiva?.id) return allFornecedores;
    const linkedToStore = new Set(fornecedorLojas.filter((fl: any) => fl.loja_id === lojaAtiva.id).map((fl: any) => fl.fornecedor_id));
    const allLinkedIds = new Set(fornecedorLojas.map((fl: any) => fl.fornecedor_id));
    return allFornecedores.filter((f) => linkedToStore.has(f.id) || !allLinkedIds.has(f.id));
  }, [allFornecedores, fornecedorLojas, lojaAtiva?.id]);

  const { data: cotacaoFornecedores = [] } = useQuery({
    queryKey: ["cotacao-fornecedores", cotacaoAtiva?.id],
    enabled: !!cotacaoAtiva?.id,
    queryFn: async () => { const { data } = await supabase.from("cotacao_fornecedores").select("fornecedor_id, created_at").eq("cotacao_id", cotacaoAtiva!.id); return data || []; },
  });

  // Price count per supplier for State 4 + detect all-zero (sem itens) suppliers
  const { data: supplierPriceInfo = { counts: new Map<string, number>(), semItens: new Set<string>() } } = useQuery({
    queryKey: ["dash-precos-count", cotacaoAtiva?.id],
    enabled: !!cotacaoAtiva?.id,
    queryFn: async () => {
      const { data: cps } = await supabase.from("cotacao_produtos").select("id").eq("cotacao_id", cotacaoAtiva!.id);
      if (!cps?.length) return { counts: new Map<string, number>(), semItens: new Set<string>() };
      const cpIds = cps.map(cp => cp.id);
      const totalProducts = cpIds.length;
      const data = await fetchPrecosByCpIds<{ fornecedor_id: string; preco: number | null }>(cpIds, "fornecedor_id, preco", (q) => q.not("preco", "is", null));
      const counts = new Map<string, number>();
      const zeroCounts = new Map<string, number>();
      const totalCounts = new Map<string, number>();
      (data || []).forEach(p => {
        counts.set(p.fornecedor_id, (counts.get(p.fornecedor_id) || 0) + 1);
        totalCounts.set(p.fornecedor_id, (totalCounts.get(p.fornecedor_id) || 0) + 1);
        if (Number(p.preco) === 0) zeroCounts.set(p.fornecedor_id, (zeroCounts.get(p.fornecedor_id) || 0) + 1);
      });
      // A supplier is "sem itens" if all their prices are 0
      const semItens = new Set<string>();
      totalCounts.forEach((total, fId) => {
        if (total > 0 && zeroCounts.get(fId) === total) semItens.add(fId);
      });
      return { counts, semItens };
    },
  });
  const precosCountMap = supplierPriceInfo.counts;
  const semItensSet = supplierPriceInfo.semItens;

  // Sync selected suppliers from DB
  useEffect(() => {
    if (!filteredFornecedores.length || !cotacaoAtiva?.id) return;
    if (cotacaoFornecedores.length > 0) {
      const sel: Record<string, boolean> = {};
      filteredFornecedores.forEach((f) => { sel[f.id] = false; });
      cotacaoFornecedores.forEach((cf: any) => { sel[cf.fornecedor_id] = true; });
      setSelectedSuppliers(sel);
    }
  }, [filteredFornecedores, cotacaoFornecedores, cotacaoAtiva?.id]);

  const selectedFornecedores = useMemo(
    () => filteredFornecedores.filter(f => selectedSuppliers[f.id]),
    [filteredFornecedores, selectedSuppliers]
  );
  const selectedSupplierCount = selectedFornecedores.length;

  // Respondidos — set of fornecedor_ids who responded
  const { data: respondidosSet = new Set<string>() } = useQuery({
    queryKey: ["dash-respondidos", cotacaoAtiva?.id],
    enabled: !!cotacaoAtiva?.id,
    queryFn: async () => {
      const { data: cps } = await supabase.from("cotacao_produtos").select("id").eq("cotacao_id", cotacaoAtiva!.id);
      if (!cps?.length) return new Set<string>();
      const cpIds = cps.map(cp => cp.id);
      const data = await fetchPrecosByCpIds<{ fornecedor_id: string }>(cpIds, "fornecedor_id", (q) => q.not("preco", "is", null));
      return new Set((data || []).map(p => p.fornecedor_id));
    },
  });
  // Só conta resposta de quem continua na cotação; preços de removidos ficam guardados
  const respostaCount = useMemo(
    () => contarRespostasAtivas(selectedFornecedores.map(f => f.id), respondidosSet),
    [selectedFornecedores, respondidosSet]
  );

  // Fila de envio do link, separada por cotação: mostra quem ainda não recebeu
  const { fila: filaEnvio, marcar: marcarEnvio } = useFilaEnvio(cotacaoAtiva?.id);
  const semLinkIds = useMemo(
    () => faltamReceberLink(selectedFornecedores.map(f => f.id), filaEnvio, respondidosSet),
    [selectedFornecedores, filaEnvio, respondidosSet]
  );
  const semLinkSet = useMemo(() => new Set(semLinkIds), [semLinkIds]);

  const { data: itensFaltantes = 0 } = useQuery({
    queryKey: ["itens-faltantes-count", lojaAtiva?.id],
    queryFn: async () => {
      let query = supabase.from("itens_faltantes").select("*", { count: "exact", head: true }).eq("importado", false);
      if (lojaAtiva?.id) query = query.eq("loja_id", lojaAtiva.id);
      const { count } = await query;
      return count || 0;
    },
  });


  // Last finalized quote (for state 1)
  const { data: lastCotacao } = useQuery({
    queryKey: ["last-cotacao", lojaAtiva?.id],
    enabled: lojaPronta(lojasLoading, lojas, lojaAtiva),
    queryFn: async () => {
      let q = supabase.from("cotacoes").select("*").eq("status", "finalizada").order("finalizada_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).order("id").limit(1);
      if (lojaAtiva?.id) q = q.eq("loja_id", lojaAtiva.id);
      else q = q.is("loja_id", null);
      const { data, error } = await q.maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  // A conclusão também precisa carregar após a Análise finalizar a cotação.
  const cotacaoConclusao = cotacaoAtiva || lastCotacao;
  const conclusaoId = cotacaoConclusao?.id;

  const reopenCotacao = async () => {
    if (!lastCotacao?.id) return;
    try {
      // Reopen: set status back to ativa and clear finalizada_at
      // Pedidos já enviados/recebidos são preservados (a loja continua vendo
      // na conferência). Marcamos o momento da reabertura NA COTAÇÃO para que
      // a finalização automática só aconteça após um novo envio, em qualquer aparelho.
      const reabertaEm = new Date().toISOString();
      const { error } = await supabase.from("cotacoes").update({ status: "ativa", finalizada_at: null, reaberta_em: reabertaEm } as any).eq("id", lastCotacao.id);
      if (error) throw error;
      try { localStorage.setItem(`reaberta-${lastCotacao.id}`, reabertaEm); } catch {}
      // Clear the "conclusion already seen" flag so the user doesn't see the
      // celebration overlay again on this reopened quote.
      try { localStorage.removeItem(`conclusao-vista-${lastCotacao.id}`); } catch {}
      setShowConclusao(false);
      queryClient.invalidateQueries();
      toast.success("Cotação reaberta com sucesso!");
    } catch (e: any) {
      toast.error(e.message || "Erro ao reabrir cotação");
    }
  };

  // Itens sem preço da cotação ativa (nenhum fornecedor respondeu preço > 0)
  const { data: itensSemPreco = [] } = useQuery({
    queryKey: ["itens-sem-preco", cotacaoConclusao?.id],
    enabled: !!cotacaoConclusao?.id,
    queryFn: async () => {
      const { data: cps } = await supabase
        .from("cotacao_produtos")
        .select("id, produto_id, catalogo_mestre_id, nome, ean, quantidade, tipo_embalagem, fator_embalagem")
        .eq("cotacao_id", cotacaoConclusao!.id);
      if (!cps?.length) return [];
      const precos = await fetchPrecosByCpIds<{ cotacao_produto_id: string; preco: number | null }>(cps.map((cp) => cp.id), "cotacao_produto_id, preco");
      return filtrarItensSemPreco(cps as any[], (precos || []) as any[]);
    },
  });

  // Pedidos for conclusion screen
  const { data: pedidosEnviados = [] } = useQuery({
    queryKey: ["pedidos-enviados-cotacao", cotacaoConclusao?.id],
    enabled: !!cotacaoConclusao?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pedidos")
        .select("fornecedor_id, total, itens, status, enviado_at, fornecedores(nome)")
        .eq("cotacao_id", cotacaoConclusao!.id);
      if (error) throw error;
      return (data || []) as any[];
    },
  });

  const { data: economyEstimate } = useQuery({
    queryKey: ["economy-estimate-conclusao", conclusaoId, pedidosEnviados],
    enabled: !!conclusaoId && pedidosEnviados.length > 0,
    queryFn: async () => {
      const { data: cps, error } = await supabase.from("cotacao_produtos")
        .select("id, nome, produtos(nome)").eq("cotacao_id", conclusaoId!);
      if (error) throw error;
      const precos = await fetchPrecosByCpIds<any>((cps || []).map(cp => cp.id), "cotacao_produto_id, preco");
      return calcularEconomiaEnviada(pedidosEnviados, cps || [], precos);
    },
  });

  // Check if all pedidos are sent → show conclusion
  const allPedidosSent = useMemo(() => cotacaoConclusao
    ? podeMostrarConclusao(cotacaoConclusao, pedidosEnviados) : false,
    [pedidosEnviados, cotacaoConclusao]);

  useEffect(() => { setShowConclusao(false); }, [conclusaoId]);

  const conclusionDismissKey = `conclusao-vista-${cotacaoConclusao?.id}`;
  useEffect(() => {
    if (allPedidosSent && cotacaoConclusao?.id) {
      // Após reabrir, só finaliza de novo quando algum pedido for reenviado.
      // A marca fica salva na cotação (nuvem), valendo em qualquer aparelho.
      let reabertaEm: string | null = (cotacaoConclusao as any).reaberta_em ?? null;
      if (!reabertaEm) {
        try { reabertaEm = localStorage.getItem(`reaberta-${cotacaoConclusao.id}`); } catch {}
      }
      if (reabertaEm && cotacaoConclusao.status === "ativa") {
        const desde = new Date(reabertaEm).getTime();
        const houveReenvio = pedidosEnviados.some((p: any) => p.enviado_at && new Date(p.enviado_at).getTime() > desde);
        if (!houveReenvio) return;
        try { localStorage.removeItem(`reaberta-${cotacaoConclusao.id}`); } catch {}
      }
      // Auto-finalize the cotação when all orders are sent
      if (cotacaoConclusao.status === "ativa") {
        const _now = new Date();
        supabase.from("cotacoes").update({ status: "finalizada", finalizada_at: _now.toISOString(), nome: `Cotação ${_now.toLocaleDateString("pt-BR")}` }).eq("id", cotacaoConclusao.id).then(() => {
          queryClient.invalidateQueries({ queryKey: ["cotacao-ativa"] });
          queryClient.invalidateQueries({ queryKey: ["last-cotacao"] });
        });
      }
      try {
        const dismissed = localStorage.getItem(conclusionDismissKey);
        if (!dismissed) setShowConclusao(true);
      } catch { setShowConclusao(true); }
    }
  }, [allPedidosSent, cotacaoConclusao?.id, conclusionDismissKey, pedidosEnviados]);

  const dismissConclusao = () => {
    setShowConclusao(false);
    try { localStorage.setItem(conclusionDismissKey, "true"); } catch {}
  };

  const pedidoResumos = useMemo(() => 
    pedidosEnviados.filter(pedidoFoiEnviado).map((p: any) => ({
      fornecedorNome: p.fornecedores?.nome || "Fornecedor",
      total: Number(p.total) || 0,
      quantidadeProdutos: Array.isArray(p.itens) ? p.itens.length : 0,
    })),
    [pedidosEnviados]
  );

  // Snapshot da conclusão: ao finalizar, a cotação deixa de ser "ativa" e as
  // consultas acima se esvaziam. Guardamos os valores para a tela de conclusão
  // continuar mostrando os pedidos, o total e a economia reais.
  const [conclusaoSnapshot, setConclusaoSnapshot] = useState<{
    cotacaoId: string;
    pedidos: typeof pedidoResumos;
    economia: EconomiaVsMedia | null;
    itensSemPreco: string[];
  } | null>(null);

  useEffect(() => {
    if (!showConclusao) return;
    const id = cotacaoConclusao?.id || lastCotacao?.id;
    if (!id) return;
    if (pedidoResumos.length === 0) return;
    setConclusaoSnapshot({
      cotacaoId: id,
      pedidos: pedidoResumos,
      economia: economyEstimate || null,
      itensSemPreco: (itensSemPreco as any[]).map((cp: any) => cp.nome || "Item sem nome"),
    });
  }, [showConclusao, cotacaoConclusao?.id, lastCotacao?.id, pedidoResumos, economyEstimate, itensSemPreco]);

  // Nova cotação handler
  const handleNovaCotacao = async (prazoIso: string | null) => {
    if (!cotacaoConclusao?.id || !novaCotacaoOpt) return;
    setNovaCotacaoLoading(true);
    try {
      // Finalize current
      const _nowFin = new Date();
      if (cotacaoConclusao.status === "ativa") await supabase.from("cotacoes").update({ status: "finalizada", finalizada_at: _nowFin.toISOString(), nome: `Cotação ${_nowFin.toLocaleDateString("pt-BR")}` }).eq("id", cotacaoConclusao.id);
      
      // Create new
      const nome = `Cotação ${format(new Date(), "dd/MM/yyyy HH:mm")}`;
      const { data: newCot } = await supabase.from("cotacoes").insert({ nome, loja_id: lojaAtiva?.id || null, created_by: (await supabase.auth.getUser()).data.user?.id, prazo_resposta: prazoIso } as any).select().single();
      
      if (newCot && novaCotacaoOpt === "zerar") {
        // Itens que ficaram sem preço seguem para a nova cotação (não se perdem)
        if (itensSemPreco.length > 0) {
          const inserts = buildCarryInserts(newCot.id, itensSemPreco as any[]);
          await supabase.from("cotacao_produtos").insert(inserts as any);
          registrarCarry(newCot.id, itensSemPreco.length);
          toast.info(`${itensSemPreco.length} item(ns) sem preço foram levados para a nova cotação.`);
        }
      } else if (newCot) {
        const { data: oldCps } = await supabase.from("cotacao_produtos").select("*").eq("cotacao_id", cotacaoConclusao.id);
        if (oldCps?.length) {
          const newCps = oldCps.map((cp: any) => ({ cotacao_id: newCot.id, produto_id: cp.produto_id, catalogo_mestre_id: cp.catalogo_mestre_id ?? null, nome: cp.nome ?? "", ean: cp.ean ?? null, quantidade: cp.quantidade, tipo_embalagem: cp.tipo_embalagem ?? undefined, fator_embalagem: cp.fator_embalagem ?? undefined }));
          const { data: insertedCps } = await supabase.from("cotacao_produtos").insert(newCps as any).select();
          
          if (novaCotacaoOpt === "manter_precos" && insertedCps?.length) {
            const oldIds = oldCps.map(cp => cp.id);
            const oldPrecos = await fetchPrecosByCpIds<any>(oldIds);
            if (oldPrecos?.length) {
              const cpMap = new Map(oldCps.map((old, i) => [old.id, insertedCps[i]?.id]));
              const newPrecos = oldPrecos.filter(p => cpMap.has(p.cotacao_produto_id)).map(p => ({
                cotacao_produto_id: cpMap.get(p.cotacao_produto_id)!,
                fornecedor_id: p.fornecedor_id,
                preco: p.preco,
              }));
              if (newPrecos.length) await supabase.from("precos").insert(newPrecos);
            }
          }
        }
      }
      
      queryClient.invalidateQueries();
      setNovaCotacaoOpen(false);
      setNovaCotacaoOpt(null);
      setShowConclusao(false);
      toast.success("Nova cotação criada!");
    } catch (e: any) {
      toast.error(e.message || "Erro ao criar cotação");
    }
    setNovaCotacaoLoading(false);
  };


  const saveSupplierSelection = async () => {
    if (!cotacaoAtiva?.id) return;
    const selected = filteredFornecedores.filter(f => selectedSuppliers[f.id]);
    await supabase.from("cotacao_fornecedores").delete().eq("cotacao_id", cotacaoAtiva.id);
    if (selected.length > 0) {
      await supabase.from("cotacao_fornecedores").insert(selected.map(f => ({ cotacao_id: cotacaoAtiva.id, fornecedor_id: f.id })));
    }
    queryClient.invalidateQueries({ queryKey: ["cotacao-fornecedores"] });
    setSupplierModalOpen(false);
    toast.success(`${selected.length} fornecedor(es) selecionado(s)`);
  };

  // Get link for a supplier
  const getLink = (f: Fornecedor) => {
    const publicOrigin = (import.meta.env.VITE_APP_PUBLIC_URL || "https://compra360app.com.br").replace(/\/$/, "");
    const base = `${publicOrigin}/fornecedor/${f.token}`;
    return lojaAtiva?.id ? `${base}?loja=${lojaAtiva.id}` : base;
  };

  const resendWhatsApp = async (f: Fornecedor) => {
    const link = getLink(f);
    const prazo = await obterPrazoCotacao((cotacaoAtiva as any)?.prazo_resposta, lojaAtiva?.id);
    const msg = buildCotacaoMensagem({ fornecedorNome: f.nome, lojaNome: lojaAtiva?.nome, link, prazoIso: prazo });
    abrirLinkExterno(buildWhatsAppUrl(f.telefone, msg));
    marcarEnvio(f.id, "sent");
  };

  const runFornSuggestion = async () => {
    if (!checkPlan("pro", "Sugestão de fornecedores por IA")) return;
    if (!cotacaoAtiva?.id) return;
    setFornSuggestLoading(true); setFornSuggestOpen(true); setFornSuggestText(""); setFornSuggestHasHistory(false); setFornSuggestRecommendedIds([]);
    try {
      const resp = await supabase.functions.invoke("ai-automacao", { body: { type: "suggest-fornecedores", cotacao_id: cotacaoAtiva.id, loja_id: lojaAtiva?.id || null } });
      if (resp.error) throw new Error(resp.error.message);
      setFornSuggestText(resp.data?.text || "");
      setFornSuggestHasHistory(resp.data?.has_history ?? false);
      setFornSuggestRecommendedIds(resp.data?.recommended_supplier_ids || []);
    } catch (e: any) { toast.error(e.message || "Erro ao sugerir fornecedores"); }
    setFornSuggestLoading(false);
  };

  const applyFornSuggestions = () => {
    if (!fornSuggestRecommendedIds.length) return;
    const updated: Record<string, boolean> = {};
    filteredFornecedores.forEach((f) => { updated[f.id] = fornSuggestRecommendedIds.includes(f.id); });
    setSelectedSuppliers(updated);
    setFornSuggestOpen(false);
    toast.success(`${fornSuggestRecommendedIds.length} fornecedores recomendados selecionados!`);
  };

  type DashState = 1 | 2 | 3 | 4 | 5;
  const state: DashState = !cotacaoAtiva
    ? 1
    : itemCount === 0
    ? 2
    : (respostaCount === 0 && !sendCompleted)
    ? 3
    : (respostaCount === 0 && sendCompleted) || (respostaCount > 0 && respostaCount < selectedSupplierCount)
    ? 4
    : respostaCount >= selectedSupplierCount && selectedSupplierCount > 0
    ? 5
    : 3;

  // Detect send completed and cotação review from localStorage
  useEffect(() => {
    if (cotacaoAtiva?.id) {
      const reviewKey = `cotacao_revisada_${cotacaoAtiva.id}`;
      setCotacaoRevisada(localStorage.getItem(reviewKey) === "true");
      const sendKey = `send_completed_${cotacaoAtiva.id}`;
      setSendCompleted(localStorage.getItem(sendKey) === "true");
    } else {
      setCotacaoRevisada(false);
      setSendCompleted(false);
    }
  }, [cotacaoAtiva?.id]);

  // Backlog alert from remanejamento
  useEffect(() => {
    if (state !== 1) return;
    try {
      const backlog = JSON.parse(localStorage.getItem("compra360_backlog") || "[]");
      if (backlog.length === 0) return;
      const fornecedoresNomes = [...new Set(backlog.map((i: any) => i.fornecedorNome))] as string[];
      toast.info(
        `📁 ${backlog.length} ite${backlog.length === 1 ? "m remanejado" : "ns remanejados"} de ${fornecedoresNomes.slice(0, 2).join(", ")}${fornecedoresNomes.length > 2 ? ` e mais ${fornecedoresNomes.length - 2}` : ""} aguardam esta cotação.`,
        {
          duration: 10000,
          action: {
            label: "Limpar",
            onClick: () => localStorage.removeItem("compra360_backlog"),
          },
        }
      );
    } catch { /* ignore */ }
  }, [state]);

  const handleRevisarCotacao = () => {
    if (cotacaoAtiva?.id) {
      localStorage.setItem(`cotacao_revisada_${cotacaoAtiva.id}`, "true");
    }
    navigate("/cotacao?review=1");
  };

  // Re-renderiza no instante em que o prazo vence (tela aberta sem novas respostas)
  const prazoRespostaIso: string | null = (cotacaoAtiva as any)?.prazo_resposta ?? null;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    setNowMs(Date.now());
    if (!prazoRespostaIso) return;
    const diff = new Date(prazoRespostaIso).getTime() - Date.now();
    if (!(diff > 0)) return;
    const t = setTimeout(() => setNowMs(Date.now()), Math.min(diff + 500, 2_147_000_000));
    return () => clearTimeout(t);
  }, [prazoRespostaIso]);

  // ── Cockpit: qual é a única coisa a fazer agora ──
  const cockpitAcao = useMemo<CockpitAcao | null>(() => {
    if (state === 1) {
      if (itensFaltantes > 0) {
        return {
          tom: "atencao",
          selo: "Reposição",
          titulo: `${itensFaltantes} item(ns) de falta esperando a próxima cotação`,
          descricao: "Sua equipe já registrou o que está faltando na loja.",
          botao: "Importar itens faltantes",
          onClick: () => navigate("/funcionarios"),
          secundario: { label: "Montar manualmente", onClick: () => navigate("/add-produtos") },
        };
      }
      if (ehPrimeiraCotacaoComFornecedores({ totalFornecedores: allFornecedores.length, temCotacaoAnterior: !!lastCotacao, itensFaltantes })) {
        return {
          tom: "neutro",
          selo: "Primeira cotação",
          titulo: "Fornecedores prontos! Agora adicione seus primeiros produtos",
          descricao: "Adicione 2 ou 3 itens manualmente ou suba sua lista do ERP para disparar sua primeira cotação.",
          botao: "Adicionar produtos",
          onClick: () => navigate("/add-produtos"),
        };
      }
      return {
        tom: "neutro",
        titulo: "Comece uma nova cotação",
        descricao: "Monte a lista de produtos para pedir preço aos fornecedores.",
        botao: "Adicionar produtos",
        onClick: () => navigate("/add-produtos"),
      };
    }
    if (state === 2) {
      return {
        tom: "atencao",
        selo: "Em andamento",
        titulo: "Sua cotação está sem produtos",
        descricao: "Adicione os itens que você quer cotar.",
        botao: "Adicionar produtos",
        onClick: () => navigate("/add-produtos"),
      };
    }
    if (state === 3) {
      if (selectedSupplierCount === 0) {
        return {
          tom: "atencao",
          selo: "Em andamento",
          titulo: `${itemCount} produtos prontos. Escolha os fornecedores`,
          descricao: "Selecione para quem você quer pedir preço.",
          botao: "Selecionar fornecedores",
          onClick: () => setSupplierModalOpen(true),
        };
      }
      return {
        tom: "atencao",
        selo: "Pronto para enviar",
        titulo: `Envie a cotação para ${selectedSupplierCount} fornecedor(es)`,
        descricao: `${itemCount} produtos na lista.`,
        botao: "Enviar para todos",
        onClick: () => setSendQueueOpen(true),
      };
    }
    if (state === 4) {
      const faltam = Math.max(selectedSupplierCount - respostaCount, 0);
      const pend = selectedFornecedores.filter((f) => !respondidosSet.has(f.id));
      if (podeFecharComQuemRespondeu(prazoRespostaIso, respostaCount, pend.length, nowMs)) {
        return {
          tom: "atencao",
          selo: "Prazo encerrado",
          titulo: `Prazo encerrado! ${respostaCount} de ${selectedSupplierCount} responderam`,
          descricao: "Você já pode fechar a compra com quem respondeu e ir direto para os melhores preços.",
          botao: "Fechar compra com quem respondeu",
          onClick: () => { setClosePendingList(pend); setCloseWithRespondedOpen(true); },
          secundario: { label: "Ver cotação parcial", onClick: () => navigate("/cotacao?from=dashboard") },
        };
      }
      // Envio parado no meio: respostas chegando não escondem quem ficou sem o link
      if (semLinkIds.length > 0) {
        const nomes = selectedFornecedores.filter((f) => semLinkSet.has(f.id)).map((f) => f.nome);
        return {
          tom: "atencao",
          selo: "Envio incompleto",
          titulo: `Falta${nomes.length === 1 ? "" : "m"} ${nomes.length} fornecedor(es) receber${nomes.length === 1 ? "" : "em"} o link`,
          descricao: `Ainda não enviado para: ${nomes.slice(0, 4).join(", ")}${nomes.length > 4 ? ` e mais ${nomes.length - 4}` : ""}.`,
          botao: "Continuar envio",
          onClick: () => { setResendMode(false); setSendQueueOpen(true); },
          secundario: { label: "Ver cotação parcial", onClick: () => navigate("/cotacao?from=dashboard") },
        };
      }
      return {
        tom: "neutro",
        selo: "Ao vivo",
        titulo:
          respostaCount === 0
            ? "Aguardando as primeiras respostas dos fornecedores"
            : `${respostaCount} de ${selectedSupplierCount} já responderam`,
        descricao:
          faltam > 0
            ? `Falta${faltam === 1 ? "" : "m"} ${faltam} fornecedor(es). Você pode cobrar pelo WhatsApp na lista abaixo.`
            : undefined,
        botao: "Ver cotação parcial",
        onClick: () => navigate("/cotacao?from=dashboard"),
      };
    }
    if (state === 5) {
      if (!cotacaoRevisada) {
        return {
          tom: "sucesso",
          selo: "Pronto",
          titulo: "Todos responderam. Revise os preços",
          descricao: "Confira a tabela completa antes de fechar a compra.",
          botao: "Revisar cotação",
          onClick: handleRevisarCotacao,
        };
      }
      return {
        tom: "sucesso",
        selo: "Pronto",
        titulo: "Feche a compra com os melhores preços",
        descricao: "Veja os pedidos por fornecedor e envie.",
        botao: "Ver pedidos",
        onClick: () => navigate("/analise"),
      };
    }
    return null;
  }, [state, itensFaltantes, itemCount, selectedSupplierCount, respostaCount, cotacaoRevisada, navigate, selectedFornecedores, respondidosSet, cotacaoAtiva, prazoRespostaIso, nowMs, allFornecedores.length, lastCotacao, semLinkIds, semLinkSet]);

  // ── Action buttons shared across states 1 & 2 ──

  const ActionButtons = () => (
    <div className="space-y-2">
      {itensFaltantes > 0 && (
        <Button variant="outline" className="w-full justify-start gap-3 h-auto min-h-16 py-3 px-3 whitespace-normal border-primary/30 bg-primary/5 hover:bg-primary/10" onClick={() => navigate("/funcionarios")}>
          <ClipboardList className="h-5 w-5 text-primary" />
          <div className="text-left flex-1 min-w-0"><div className="text-sm font-semibold">Importar itens faltantes</div><div className="text-xs font-medium text-primary">{itensFaltantes} {itensFaltantes === 1 ? "item pendente" : "itens pendentes"}</div><div className="text-xs text-muted-foreground mt-1">Produtos solicitados pela sua equipe.</div></div>
          <ArrowRight className="h-4 w-4 shrink-0 text-primary" />
        </Button>
      )}
      <Button variant="outline" className="w-full justify-start gap-3 h-auto min-h-16 py-3 px-3 whitespace-normal" disabled={erpStarting} onClick={async () => {
        if (!checkPlan("business", "Importação do ERP")) return;
        setErpStarting(true);
        try {
          const { startErpImport } = await import("@/lib/startErpImport");
          const res = await startErpImport({
            cotacaoAtivaId: cotacaoAtiva?.id ?? null,
            lojaAtivaId: lojaAtiva?.id ?? null,
            insertCotacao: async (payload) => {
              const { data: userData } = await supabase.auth.getUser();
              const uid = userData.user?.id;
              if (!uid) return null;
              const { data, error } = await supabase
                .from("cotacoes")
                .insert({ ...payload, created_by: uid } as any)
                .select("*")
                .single();
              if (error) throw error;
              if (data) queryClient.setQueryData(["cotacao-ativa", payload.loja_id], data);
              return data ? { id: data.id } : null;
            },
          });
          if (!res.ok) {
            const reason = (res as { ok: false; reason: string }).reason;
            if (reason === "no-loja") toast.info("Selecione uma loja antes de importar.");
            else toast.error("Não foi possível iniciar a cotação");
            return;
          }
          if (res.created) await queryClient.invalidateQueries({ queryKey: ["cotacao-ativa"] });
          setErpImportOpen(true);
        } catch (e: any) {
          toast.error(e?.message || "Não foi possível iniciar a cotação");
        } finally {
          setErpStarting(false);
        }
      }}>
        <FileSpreadsheet className="h-5 w-5 text-primary" />
        <div className="text-left flex-1 min-w-0"><div className="text-sm font-semibold">Importar do ERP</div><div className="text-xs text-muted-foreground">Planilha Excel ou CSV</div></div>
        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Button>
      <Button variant="outline" className="w-full justify-start gap-3 h-auto min-h-16 py-3 px-3 whitespace-normal" onClick={() => navigate("/add-produtos")}>
        <Pencil className="h-5 w-5 text-primary" />
        <div className="text-left flex-1 min-w-0"><div className="text-sm font-semibold">Montar manualmente</div><div className="text-xs text-muted-foreground">Adicionar produtos individualmente</div></div>
        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Button>
    </div>
  );

  return (
    <div className="p-fluid w-full max-w-2xl mx-auto">
      <WhatsAppRequiredModal />
      <TrialBanner />
      <TrialUpsellCard
        totalProdutos={economiaHistorica.totalProdutos}
        economiaTotal={economiaHistorica.economiaTotal}
      />
      <CidadeLojaBanner />
      <FornecedoresLojaBanner />
      <AppFuncionariosDiscoveryCard />
      <ItensCarregadosBanner cotacaoId={cotacaoAtiva?.id ?? null} />
      {!showConclusao && state !== 1 && state !== 2 && state !== 3 && state !== 4 && state !== 5 && <CockpitCard acao={cockpitAcao} />}
      <div className="animate-fade-in">


        {/* ── STATES 1 & 2: Guided product setup ── */}
        {(state === 1 || state === 2) && (
          <div className="space-y-4">
            <div>
              <h1 className="text-fluid-title font-bold text-foreground">{state === 1 ? "Nova cotação" : "Cotação atual"}</h1>
              <p className="text-sm text-muted-foreground mt-1">
                {state === 2
                  ? "Sua cotação está sem produtos. Adicione os itens que você quer cotar."
                  : lojas.length > 1
                    ? "Selecione a loja e monte sua lista de compras."
                    : "Monte sua lista de produtos para pedir preço aos fornecedores."}
              </p>
              {lojas.length === 1 && lojaAtiva && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground mt-2">
                  <Store className="h-3.5 w-3.5 shrink-0" /> {formatNomeLoja(lojaAtiva.nome)}
                </p>
              )}
            </div>

            {lojas.length > 1 && (
              <Card>
                <CardContent className="p-4 space-y-3">
                  <h2 className="text-sm font-semibold text-foreground">Loja da compra</h2>
                  <button
                    onClick={() => setLojaStepOpen(!lojaStepOpen)}
                    aria-expanded={lojaStepOpen}
                    aria-controls="lojas-da-compra"
                    className="flex items-center gap-3 w-full rounded-lg border border-border p-3 text-left"
                  >
                    <Store className="h-4 w-4 text-primary shrink-0" />
                    <span className="text-sm font-medium text-foreground flex-1 min-w-0 break-words">
                      {lojaAtiva ? formatNomeLoja(lojaAtiva.nome) : "Escolha a loja para esta cotação"}
                    </span>
                    <ChevronDown className={`h-4 w-4 text-muted-foreground shrink-0 transition-transform ${lojaStepOpen ? "rotate-180" : ""}`} />
                  </button>
                  {lojaStepOpen && (
                    <div id="lojas-da-compra" className="grid gap-2">
                      {lojas.map((loja) => (
                        <button
                          key={loja.id}
                          onClick={() => { setLojaAtivaId(loja.id); setLojaConfirmed(true); setLojaStepOpen(false); }}
                          aria-pressed={lojaAtiva?.id === loja.id}
                          className={`flex items-center gap-3 w-full rounded-lg border px-3 py-3 text-left text-sm transition-colors ${
                            lojaAtiva?.id === loja.id
                              ? "border-primary bg-primary/5 font-semibold text-foreground"
                              : "border-border hover:border-primary/40 text-muted-foreground"
                          }`}
                        >
                          <Store className="h-4 w-4 shrink-0" />
                          <span className="flex-1 min-w-0 break-words">{formatNomeLoja(loja.nome)}</span>
                          {lojaAtiva?.id === loja.id && <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardContent className="p-4 space-y-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Adicionar produtos</h2>
                  <p className="text-xs text-muted-foreground mt-1">
                    {state === 1 && ehPrimeiraCotacaoComFornecedores({ totalFornecedores: allFornecedores.length, temCotacaoAnterior: !!lastCotacao, itensFaltantes })
                      ? "Fornecedores prontos! Adicione 2 ou 3 itens manualmente ou importe sua lista do ERP para a primeira cotação."
                      : "Escolha como deseja montar sua lista de produtos."}
                  </p>
                </div>
                <ActionButtons />
              </CardContent>
            </Card>

            {state === 1 && lastCotacao && (
              <Card>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <Clock className="h-4 w-4 text-muted-foreground shrink-0" /> Última cotação
                    </h2>
                    {lastCotacao.finalizada_at && (
                      <span className="text-xs text-muted-foreground shrink-0">{format(new Date(lastCotacao.finalizada_at), "dd/MM/yyyy")}</span>
                    )}
                  </div>
                  {lastCotacao.status === "finalizada" && (
                    <Button variant="outline" className="w-full gap-2 h-auto min-h-11 py-3 whitespace-normal text-sm" onClick={reopenCotacao}>
                      <RefreshCw className="h-4 w-4 shrink-0 text-primary" /> Reabrir cotação para ajustes
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}
            {state === 2 && <DashboardProgress currentStep={1} />}
          </div>
        )}

        {/* ── STATE 3: Products added, awaiting send ── */}
        {state === 3 && (
          <div className="space-y-4">
            <Card>
              <CardContent className="p-4 space-y-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h1 className="text-fluid-title font-bold text-foreground">Cotação atual</h1>
                    <Badge variant="secondary" className="shrink-0 bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20">Aguardando envio</Badge>
                  </div>
                  {lojaAtiva && (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Store className="h-4 w-4 shrink-0" /> {formatNomeLoja(lojaAtiva.nome)}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 border-t border-border pt-4">
                  <div>
                    <p className="text-sm text-muted-foreground whitespace-nowrap">Produtos</p>
                    <p className="text-2xl font-bold text-foreground mt-1">{itemCount}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground whitespace-nowrap">Fornecedores</p>
                    <p className={`text-2xl font-bold mt-1 ${selectedSupplierCount > 0 ? "text-primary" : "text-foreground"}`}>{selectedSupplierCount}</p>
                  </div>
                </div>

                {selectedSupplierCount === 0 ? (
                  <>
                    <p className="text-sm text-muted-foreground">Selecione os fornecedores que receberão sua cotação.</p>
                    <div className="space-y-2">
                      <Button className="w-full h-12 gap-2 text-base" onClick={() => setSupplierModalOpen(true)}>
                        <Users className="h-5 w-5" /> Selecionar fornecedores
                      </Button>
                      <Button variant="outline" className="w-full h-12 gap-2 text-base" disabled onClick={() => setSendQueueOpen(true)}>
                        <Send className="h-5 w-5" /> Enviar cotação
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="flex items-center gap-2 text-sm font-medium text-primary">
                      <CheckCircle2 className="h-4 w-4 shrink-0" /> Fornecedores selecionados
                    </p>
                    <div className="space-y-2">
                      <Button className="w-full h-12 gap-2 text-base" onClick={() => setSendQueueOpen(true)}>
                        <Send className="h-5 w-5" /> Enviar cotação aos fornecedores
                      </Button>
                      <Button variant="outline" className="w-full h-12 gap-2 text-base" onClick={() => setSupplierModalOpen(true)}>
                        <Users className="h-5 w-5" /> Alterar fornecedores
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
            <DashboardProgress currentStep={2} />
            <Card>
              <CardContent className="p-0">
                <Button variant="ghost" className="w-full h-auto justify-start gap-3 p-4 text-left whitespace-normal" onClick={runFornSuggestion}>
                  <Lightbulb className="h-5 w-5 text-primary shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-foreground">Sugestões de fornecedores</span>
                    <span className="block text-xs font-normal text-muted-foreground mt-1">Recomendações com base no histórico de compras.</span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ── STATE 4: Receiving responses ── */}
        {state === 4 && (() => {
          const pct = selectedSupplierCount > 0 ? Math.round((respostaCount / selectedSupplierCount) * 100) : 0;
          const cfMap = new Map(cotacaoFornecedores.map((cf: any) => [cf.fornecedor_id, cf.created_at]));
          const selectedIds = new Set(cotacaoFornecedores.map((cf: any) => cf.fornecedor_id));
          const removedSuppliers = allFornecedores.filter(f => !selectedIds.has(f.id) && removedIds.has(f.id));
          const pendingOver2h = selectedFornecedores.filter(f => {
            if (respondidosSet.has(f.id)) return false;
            const sentAt = cfMap.get(f.id);
            if (!sentAt) return false;
            return Date.now() - new Date(sentAt).getTime() > 2 * 60 * 60 * 1000;
          });
          const pendingSuppliers = selectedFornecedores.filter(f => !respondidosSet.has(f.id));
          const prazoIsoState4 = (cotacaoAtiva as any)?.prazo_resposta ?? null;
          const showCloseWithResponded = podeFecharComQuemRespondeu(prazoIsoState4, respostaCount, pendingSuppliers.length, nowMs);

          return (
            <div className="space-y-3">
              <Card className="shadow-sm">
                <CardContent className="p-4 sm:p-5 space-y-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground">Cotação atual</h1>
                      <Badge variant="secondary" className="text-[11px] font-medium bg-primary/10 text-primary">
                        {showCloseWithResponded ? "Prazo encerrado" : semLinkIds.length > 0 ? "Envio incompleto" : "Aguardando respostas"}
                      </Badge>
                    </div>
                    {lojaAtiva && <p className="text-sm text-muted-foreground break-words">{formatNomeLoja(lojaAtiva.nome)}</p>}
                  </div>
                  <div className="border-t border-border pt-4 space-y-2" aria-live="polite">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-2xl font-semibold tabular-nums text-foreground">{respostaCount} de {selectedSupplierCount}</span>
                      <span className="text-xl font-semibold tabular-nums text-primary">{pct}%</span>
                    </div>
                    <p className="text-xs text-muted-foreground">Fornecedores responderam</p>
                    <Progress value={pct} aria-label="Progresso das respostas" className="h-1.5" />
                  </div>
                  <div className="border-t border-border pt-3">
                    <PrazoEditableBadge cotacaoId={cotacaoAtiva.id} prazoIso={prazoIsoState4} dataCompleta />
                  </div>
                  {cockpitAcao?.descricao && <p className="text-xs leading-relaxed text-muted-foreground">{cockpitAcao.descricao}</p>}
                  {cockpitAcao && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Button className="gap-2 min-h-11 h-auto py-2.5 whitespace-normal" onClick={cockpitAcao.onClick}>
                        {cockpitAcao.botao}
                      </Button>
                      {cockpitAcao.secundario && <Button variant="outline" className="min-h-11 h-auto py-2.5 whitespace-normal" onClick={cockpitAcao.secundario.onClick}>{cockpitAcao.secundario.label}</Button>}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <h2 className="text-sm font-semibold text-foreground">Fornecedores</h2>
                    <span className="text-xs text-muted-foreground">{pendingSuppliers.length} pendente{pendingSuppliers.length !== 1 ? "s" : ""}</span>
                  </div>
                  <div className="divide-y divide-border border-t border-border">
                    {selectedFornecedores.map(f => {
                      const responded = respondidosSet.has(f.id);
                      const sentAt = cfMap.get(f.id);
                      const priceCount = precosCountMap.get(f.id) || 0;
                      const timeAgo = sentAt ? formatDistanceToNow(new Date(sentAt), { addSuffix: true, locale: ptBR }) : null;

                      return (
                        <div
                          key={f.id}
                          className="flex items-start gap-2 px-4 py-3"
                        >
                          {responded
                            ? (semItensSet.has(f.id)
                              ? <X className="h-4 w-4 mt-0.5 text-destructive shrink-0" />
                              : <CheckCircle2 className="h-4 w-4 mt-0.5 text-primary shrink-0" />)
                            : semLinkSet.has(f.id)
                              ? <Send className="h-4 w-4 mt-0.5 text-destructive shrink-0" />
                              : <Clock className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />}
                          <div className="flex-1 min-w-0 space-y-1">
                            <p className="text-sm font-semibold text-foreground break-words">{f.nome}</p>
                            <p className={`text-xs break-words ${responded ? semItensSet.has(f.id) ? "text-destructive" : "text-primary" : semLinkSet.has(f.id) ? "text-destructive" : "text-muted-foreground"}`}>
                              {responded && semItensSet.has(f.id)
                                ? "Respondeu sem itens"
                                : !responded && semLinkSet.has(f.id)
                                  ? "Link não enviado"
                                  : responded
                                    ? `Respondeu · ${priceCount} preço${priceCount !== 1 ? "s" : ""}`
                                    : timeAgo ? `Pendente · Enviado ${timeAgo}` : "Aguardando resposta"}
                            </p>
                          </div>
                          <button
                            onClick={() => resendWhatsApp(f)}
                            className="shrink-0 p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                            title="Reenviar via WhatsApp"
                            aria-label={`Reenviar cotação para ${f.nome}`}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setRemoveSupplier(f)}
                            className="shrink-0 p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            title="Remover da cotação"
                            aria-label={`Remover ${f.nome} da cotação`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                </CardContent>
              </Card>

              {/* Hint cards for suppliers pending > 2h */}
              {pendingOver2h.length > 0 && (
                <div className="space-y-1.5">
                  {pendingOver2h.map(f => {
                    const sentAt = cfMap.get(f.id);
                    const timeAgo = sentAt ? formatDistanceToNow(new Date(sentAt), { addSuffix: true, locale: ptBR }) : "";
                    return (
                      <button
                        key={`hint-${f.id}`}
                        onClick={async () => {
                          const link = getLink(f);
                          const prazo = await obterPrazoCotacao((cotacaoAtiva as any)?.prazo_resposta, lojaAtiva?.id);
                          const msg = buildCotacaoMensagem({ fornecedorNome: f.nome, lojaNome: lojaAtiva?.nome, link, prazoIso: prazo, lembrete: true });
                          abrirLinkExterno(buildWhatsAppUrl(f.telefone, msg));
                        }}
                        className="w-full flex items-start gap-2 rounded-lg bg-muted/50 py-2 px-3 text-left hover:bg-accent transition-colors cursor-pointer"
                      >
                        <Lightbulb className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                        <p className="text-xs text-muted-foreground flex-1">
                          <span className="font-semibold text-foreground">{f.nome}</span> sem resposta ({timeAgo}). Que tal entrar em contato?
                        </p>
                        <MessageCircle className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Re-add removed suppliers */}
              {removedSuppliers.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs text-muted-foreground font-medium mt-2">Fornecedores removidos</p>
                  {removedSuppliers.map(f => (
                    <div
                      key={`removed-${f.id}`}
                      className="flex items-center gap-2.5 rounded-lg border border-dashed border-muted-foreground/30 py-2 px-3 opacity-60 hover:opacity-100 transition-all"
                    >
                      <UserPlus className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="text-sm text-foreground break-words min-w-0 flex-1">{f.nome}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-auto shrink-0 text-xs text-primary hover:bg-primary/10 h-7 px-2"
                        onClick={() => reAddSupplierMutation.mutate(f.id)}
                        disabled={reAddSupplierMutation.isPending}
                      >
                        Re-adicionar
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <DashboardProgress currentStep={3} />
            </div>
          );
        })()}

        {/* ── STATE 5: All responded — sub-states ── */}
        {state === 5 && (() => {
          const est = estadoCotacaoReaberta(cotacaoAtiva as any);
          return (
            <div className="space-y-3">
              <Card className={`shadow-sm ${est.reaberta ? "border-amber-500/30" : cotacaoRevisada ? "border-green-500/30" : ""}`}>
                <CardContent className="p-4 sm:p-5 space-y-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground">Cotação atual</h1>
                      <Badge variant="secondary" className={`text-[11px] font-medium ${est.reaberta ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300" : cotacaoRevisada ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300" : "bg-primary/10 text-primary"}`}>
                        {est.reaberta ? "Reaberta" : cotacaoRevisada ? "Pronta para decisão" : "Respostas recebidas"}
                      </Badge>
                    </div>
                    {lojaAtiva && <p className="text-sm text-muted-foreground break-words">{formatNomeLoja(lojaAtiva.nome)}</p>}
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {est.reaberta ? est.subtitulo : cotacaoRevisada ? "Confira os pedidos por fornecedor e siga para o envio." : "Confira os preços recebidos antes de decidir a compra."}
                    </p>
                  </div>

                  {economyEstimate && pedidoResumos.length > 0 && (() => {
                    const ap = apresentarEconomia(economyEstimate);
                    return (
                    <div className="border-t pt-3 space-y-1" data-testid="economia-painel">
                      <p className="text-xs text-muted-foreground">Economia dos pedidos enviados vs. média</p>
                      <p className={`tracking-tight tabular-nums ${ap.situacao === "sem-base" ? "text-sm font-medium" : "text-2xl font-semibold"} ${ap.classe}`}>{ap.valor}</p>
                      {ap.percentual && <p className="text-[11px] text-muted-foreground">{ap.percentual}</p>}
                      <p className="text-[11px] leading-relaxed text-muted-foreground">Com base nos pedidos já enviados e nos preços recebidos nesta cotação.</p>
                      {ap.cobertura && <p className="text-[11px] leading-relaxed text-muted-foreground">{ap.cobertura}</p>}
                      {isTrial && ap.situacao === "economia" && (
                        <Button size="sm" variant="outline" className="mt-2 w-full h-auto min-h-9 whitespace-normal text-xs" onClick={() => setShowPlanos(true)}>
                          {primeiroNome ? `${primeiroNome}, ative` : "Ative"} o Business e continue economizando
                        </Button>
                      )}
                    </div>
                    );
                  })()}

                  <div className="space-y-2">
                    {cotacaoRevisada && (
                      <p className="flex items-center gap-1.5 text-xs font-medium text-green-700 dark:text-green-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Cotação revisada
                      </p>
                    )}
                    <div className="flex flex-col gap-2">
                      {!cotacaoRevisada && (
                        <Button className="w-full h-11 gap-2" onClick={handleRevisarCotacao}>
                          <Eye className="h-4 w-4" /> Revisar cotação
                        </Button>
                      )}
                      <Button className="w-full h-11 gap-2" variant={cotacaoRevisada ? "default" : "outline"} onClick={() => navigate("/analise")}>
                        Ver pedidos <ArrowRight className="h-4 w-4" />
                      </Button>
                      {cotacaoRevisada && (
                        <Button variant="outline" className="w-full h-10 gap-2 text-xs" onClick={handleRevisarCotacao}>
                          <Eye className="h-4 w-4" /> Revisar cotação
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="shadow-sm">
                <CardContent className="p-4 sm:p-5">
                  <h2 className="text-sm font-semibold text-foreground mb-3">Ajustar cotação</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <Button variant="outline" className="h-auto min-h-16 py-3 px-2 flex-col gap-2 text-xs whitespace-normal" onClick={() => navigate("/add-produtos")}>
                      <PlusCircle className="h-4 w-4 text-primary" /> Adicionar produtos
                    </Button>
                    <Button variant="outline" className="h-auto min-h-16 py-3 px-2 flex-col gap-2 text-xs whitespace-normal" onClick={() => setSupplierModalOpen(true)}>
                      <Users className="h-4 w-4 text-primary" /> Fornecedores
                    </Button>
                    <Button variant="outline" className="h-auto min-h-16 py-3 px-2 flex-col gap-2 text-xs whitespace-normal" disabled={!selectedFornecedores.length} onClick={() => { setResendMode(true); setSendQueueOpen(true); }}>
                      <Smartphone className="h-4 w-4 text-primary" /> Reenviar link
                    </Button>
                    <Button variant="outline" className="h-auto min-h-16 py-3 px-2 flex-col gap-2 text-xs whitespace-normal" onClick={() => navigate("/cotacao?from=dashboard")}>
                      <Table2 className="h-4 w-4 text-primary" /> Tabela de preços
                    </Button>
                  </div>
                </CardContent>
              </Card>
              <DashboardProgress currentStep={4} />
            </div>
          );
        })()}

      </div>

      
      {state !== 4 && <DashboardHistorico />}

      {/* Conclusion Screen */}
      {showConclusao && (
        <ConclusaoScreen
          economyEstimate={
            pedidoResumos.length > 0 ? economyEstimate || null : conclusaoSnapshot?.economia ?? null
          }
          pedidos={pedidoResumos.length > 0 ? pedidoResumos : conclusaoSnapshot?.pedidos ?? []}
          lojaNome={lojaAtiva?.nome ? formatNomeLoja(lojaAtiva.nome) : undefined}
          itensSemPreco={
            pedidoResumos.length > 0
              ? itensSemPreco.map((cp: any) => cp.nome || "Item sem nome")
              : conclusaoSnapshot?.itensSemPreco ?? []
          }
          onDownloadPdf={async () => {
            const id = conclusaoId;
            if (!id) return;
            try {
              await downloadCotacaoPdfById(id);
            } catch (e: any) {
              toast.error("Erro ao gerar PDF: " + (e?.message || ""));
            }
          }}
          onNewCotacao={() => setNovaCotacaoOpen(true)}
          onDismiss={dismissConclusao}
          suspended={novaCotacaoOpen}
        />
      )}

      {/* Modals */}
      {cotacaoAtiva?.id && (
        <ImportErpModal open={erpImportOpen} onOpenChange={setErpImportOpen} cotacaoId={cotacaoAtiva.id} />
      )}
      <SendQueueModal
        open={sendQueueOpen}
        onOpenChange={(o) => { setSendQueueOpen(o); if (!o) setResendMode(false); }}
        resetOnOpen={resendMode}
        fornecedores={selectedFornecedores}
        fila={filaEnvio}
        onMarcar={marcarEnvio}
        prazoIso={(cotacaoAtiva as any)?.prazo_resposta ?? null}
        onConclude={() => {
          if (cotacaoAtiva?.id) {
            localStorage.setItem(`send_completed_${cotacaoAtiva.id}`, "true");
          }
          setSendCompleted(true);
          queryClient.invalidateQueries({ queryKey: ["dash-respondidos"] });
          queryClient.invalidateQueries({ queryKey: ["cotacao-fornecedores"] });
          toast.success("Cotação enviada! Aguardando respostas dos fornecedores.");
        }}
      />
      <ModalFornecedores
        open={supplierModalOpen}
        onOpenChange={setSupplierModalOpen}
        fornecedores={filteredFornecedores}
        selectedSuppliers={selectedSuppliers}
        onToggle={(id) => setSelectedSuppliers(prev => ({ ...prev, [id]: !prev[id] }))}
        onSelectAll={(val) => {
          const next: Record<string, boolean> = {};
          filteredFornecedores.forEach(f => { next[f.id] = val; });
          setSelectedSuppliers(next);
        }}
        onSave={saveSupplierSelection}
        prazoIso={(cotacaoAtiva as any)?.prazo_resposta ?? null}
        onPrazoChange={async (iso) => {
          if (!cotacaoAtiva?.id) return;
          const { error } = await supabase.from("cotacoes").update({ prazo_resposta: iso } as any).eq("id", cotacaoAtiva.id);
          if (error) { toast.error("Erro ao salvar prazo: " + error.message); return; }
          queryClient.invalidateQueries({ queryKey: ["cotacao-ativa"] });
        }}
      />
      <ModalFornecedorSugestao open={fornSuggestOpen} onOpenChange={setFornSuggestOpen} text={fornSuggestText} loading={fornSuggestLoading} hasHistory={fornSuggestHasHistory} recommendedIds={fornSuggestRecommendedIds} onApply={applyFornSuggestions} />
      <ModalNovaCotacao open={novaCotacaoOpen} onOpenChange={setNovaCotacaoOpen} novaCotacaoOpt={novaCotacaoOpt} setNovaCotacaoOpt={setNovaCotacaoOpt} onConfirm={handleNovaCotacao} loading={novaCotacaoLoading} lojaId={lojaAtiva?.id} semPrecoCount={itensSemPreco.length} />

      <AlertDialog open={closeWithRespondedOpen} onOpenChange={(open) => { if (!open && !closeWithRespondedLoading) setCloseWithRespondedOpen(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fechar compra com quem respondeu?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Os fornecedores abaixo serão <strong>removidos desta cotação</strong> e
                  você irá direto para os melhores preços. Eles continuarão disponíveis para
                  cotações futuras.
                </p>
                <ul className="max-h-48 overflow-y-auto space-y-1 rounded-lg border border-border bg-muted/30 p-2">
                  {closePendingList.map((f) => (
                    <li key={f.id} className="text-sm text-foreground flex items-center gap-2">
                      <span className="text-amber-600">•</span> {f.nome}
                    </li>
                  ))}
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closeWithRespondedLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleCloseWithResponded(closePendingList); }}
              disabled={closeWithRespondedLoading}
              className="bg-amber-600 text-white hover:bg-amber-700"
            >
              {closeWithRespondedLoading ? "Removendo..." : "Remover e fechar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!removeSupplier} onOpenChange={(open) => { if (!open) setRemoveSupplier(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deseja excluir o fornecedor da cotação?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-semibold">{removeSupplier?.nome}</span> será removido desta cotação. Os preços já enviados serão preservados e poderão ser recuperados ao re-adicioná-lo. O cadastro do fornecedor não será afetado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => removeSupplier && removeSupplierMutation.mutate(removeSupplier.id)}
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <PlanosModal open={showPlanos} onClose={() => setShowPlanos(false)} />
    </div>
  );
};

export default DashboardPage;
