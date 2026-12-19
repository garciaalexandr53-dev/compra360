import { useRef, useState, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Trash2, Phone, Mail, ArrowDown, ArrowUp } from "lucide-react";
import { useLojaAtiva } from "@/hooks/useLojaAtiva";
import { useSubscription } from "@/hooks/useSubscription";
import { useHistoricoPrecos } from "@/hooks/useHistoricoPrecos";
import { chaveProduto, classificar, variacao, formatPct } from "@/lib/precoHistorico";
import PlanosModal from "@/components/PlanosModal";
import { formatBRL, formatNumber } from "@/lib/format";
import { getCotacaoNome } from "@/lib/buscaProdutos";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";

type Fornecedor = Tables<"fornecedores">;
type Produto = Tables<"produtos"> & { categorias?: { nome: string } | null };

interface CotacaoProduto {
  id: string;
  produto_id: string | null;
  catalogo_mestre_id?: string | null;
  cotacao_id: string;
  quantidade: number | null;
  fator_embalagem: number;
  tipo_embalagem: string | null;
  nome?: string | null;
  ean?: string | null;
  produto?: Produto;
  produtos?: Produto | null;
}

interface Preco {
  id: string;
  cotacao_produto_id: string;
  fornecedor_id: string;
  preco: number | null;
}

interface PriceAnalysis {
  min: string | null;
  second: string | null;
  minVal: number | null;
  tiedCount: number;
  allVals: number[];
}

interface TabelaCotacaoProps {
  filteredItems: CotacaoProduto[];
  fornecedores: Fornecedor[];
  precos: Preco[];
  localPrices: Record<string, Record<string, string>>;
  filterAnomalies: boolean;
  cotacaoProdutosCount: number;
  grandTotal: number;
  legendVisible: boolean;
  onLegendClose: () => void;
  analyzePrices: (cpId: string) => PriceAnalysis;
  getHistAlert: (produtoId: string, val: number) => "high" | "low" | null;
  getIntraAnomaly: (cpId: string, val: number) => "high" | null;
  historicalAvgMap: Record<string, { avg: number; count: number }>;
  onPriceChange: (cpId: string, fornecedorId: string, value: string) => void;
  onPriceBlur: (cpId: string, fornecedorId: string) => void;
  onFieldBlur: (cpId: string, field: string, value: string, original: string) => void;
  onDeleteItem: (cpId: string) => void;
  isReviewMode?: boolean;
  visualizacao?: "matriz" | "produto";
}

const TabelaCotacao = ({
  filteredItems,
  fornecedores,
  precos,
  localPrices,
  filterAnomalies,
  cotacaoProdutosCount,
  grandTotal,
  legendVisible,
  onLegendClose,
  analyzePrices,
  getHistAlert,
  getIntraAnomaly,
  historicalAvgMap,
  onPriceChange,
  onPriceBlur,
  onFieldBlur,
  onDeleteItem,
  isReviewMode = false,
  visualizacao = "matriz",
}: TabelaCotacaoProps) => {
  const porProduto = visualizacao === "produto";
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [embalagemDrafts, setEmbalagemDrafts] = useState<Record<string, string>>({});
  const toastedRef = useRef<Set<string>>(new Set());
  const { lojaAtiva } = useLojaAtiva();
  const { isPro } = useSubscription();
  const { data: historico } = useHistoricoPrecos(lojaAtiva?.id);
  const [showPlanos, setShowPlanos] = useState(false);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [fatorDrafts, setFatorDrafts] = useState<Record<string, string>>({});
  const [deleteConfirm, setDeleteConfirm] = useState<{ cpId: string; nome: string } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep field drafts during a view switch and while the existing save is pending.
  // Release them once the shared query reflects the saved value.
  useEffect(() => {
    const clearSaved = (drafts: Record<string, string>, field: "quantidade" | "fator" | "embalagem") => {
      const next = { ...drafts };
      filteredItems.forEach((cp) => {
        const saved = field === "quantidade" ? String(cp.quantidade || 1) : field === "fator" ? String(cp.fator_embalagem || 1) : cp.tipo_embalagem || cp.produto?.embalagem || "un";
        if (next[cp.id] === saved) delete next[cp.id];
      });
      return Object.keys(next).length === Object.keys(drafts).length ? drafts : next;
    };
    setQtyDrafts((prev) => clearSaved(prev, "quantidade"));
    setFatorDrafts((prev) => clearSaved(prev, "fator"));
    setEmbalagemDrafts((prev) => clearSaved(prev, "embalagem"));
  }, [filteredItems]);

  // "Respondeu" = qualquer preço registrado (inclusive 0 = marcou "Sem itens"),
  // alinhado ao critério do Dashboard/CotacaoPage.
  const supplierResponseState = (fId: string): "respondeu" | "sem_itens" | "pendente" => {
    const regs = precos.filter((p) => p.fornecedor_id === fId && p.preco !== null);
    if (regs.length === 0) return "pendente";
    return regs.every((p) => p.preco === 0) ? "sem_itens" : "respondeu";
  };

  const handleDeleteClick = (cpId: string, nome: string) => {
    setDeleteConfirm({ cpId, nome });
  };

  const handleLongPressStart = useCallback((cpId: string, nome: string) => {
    longPressTimerRef.current = setTimeout(() => {
      if (navigator.vibrate) navigator.vibrate(30);
      handleDeleteClick(cpId, nome);
    }, 600);
  }, []);

  const handleLongPressEnd = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  return (
    <>
      {/* Legend */}
      {legendVisible && (
        <div className="flex items-center gap-4 px-4 py-1.5 bg-muted/50 border-b text-[10px] flex-wrap">
          <span className="font-bold uppercase tracking-wider text-muted-foreground">Legenda:</span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="text-[hsl(var(--brand-light))] font-extrabold text-[10px]">R$0,00</span> Menor preço
          </span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="bg-gradient-to-r from-[hsl(var(--brand-light))] to-[hsl(var(--brand))] text-white text-[6.5px] font-extrabold px-1 rounded">EMP</span> Empate
          </span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="bg-amber-500 text-white text-[7px] font-extrabold px-1 rounded">2º</span> Segundo menor
          </span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="text-sm">⚠️</span> Abaixo do histórico
          </span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="text-sm">🔴</span> Acima do histórico
          </span>
          <button onClick={onLegendClose} className="ml-auto text-muted-foreground hover:text-foreground">✕ ocultar</button>
        </div>
      )}

      {/* Table */}
      <div className={`min-h-0 flex-1 overflow-auto overscroll-contain ${porProduto ? "pb-[max(1rem,env(safe-area-inset-bottom))] scroll-pb-4" : ""}`} data-testid="matriz-precos">
        <table className={porProduto ? "block w-full text-sm p-3" : "w-full text-sm border-collapse"}>
          <thead className={porProduto ? "hidden" : "sticky top-0 z-10"}>
            <tr className="bg-muted">
              <th className="px-2 py-2 text-left text-[11px] font-semibold text-muted-foreground border-b border-border whitespace-nowrap sticky left-0 bg-muted z-20">
                Produto
              </th>
              <th className="px-1 py-2 text-center text-[11px] font-semibold text-muted-foreground border-b border-border w-14">Emb.</th>
              <th className="px-1 py-2 text-center text-[11px] font-semibold text-muted-foreground border-b border-border w-10">Fator</th>
              <th className="px-1 py-2 text-center text-[11px] font-semibold text-muted-foreground border-b border-border w-16">Qtd.</th>
              {fornecedores.map((f) => {
                const respState = supplierResponseState(f.id);
                const dotCls =
                  respState === "respondeu"
                    ? "bg-green-500"
                    : respState === "sem_itens"
                    ? "bg-orange-500"
                    : "bg-muted-foreground/30";
                const respLabel =
                  respState === "respondeu"
                    ? "Respondeu"
                    : respState === "sem_itens"
                    ? "Sem itens"
                    : "Aguardando resposta";
                const respTextCls =
                  respState === "respondeu"
                    ? "text-green-600 dark:text-green-400"
                    : respState === "sem_itens"
                    ? "text-orange-600 dark:text-orange-400"
                    : "text-muted-foreground";
                return (
                  <th key={f.id} className="px-1 py-2 text-center text-[11px] font-semibold text-foreground border-b border-border min-w-[112px] max-w-[160px]">
                    {isReviewMode ? (
                      <Popover>
                        <PopoverTrigger asChild>
                          <button className="flex items-start justify-center gap-1.5 w-full hover:text-primary transition-colors">
                            <span className={`inline-block w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotCls}`} />
                            <span className="whitespace-normal break-words leading-snug">{f.nome}</span>
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="w-56 p-3" align="center">
                          <p className="font-semibold text-sm text-foreground">{f.nome}</p>
                          {f.telefone && (
                            <p className="flex items-center gap-2 text-xs text-muted-foreground mt-2">
                              <Phone className="h-3.5 w-3.5" /> {f.telefone}
                            </p>
                          )}
                          {f.email && (
                            <p className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
                              <Mail className="h-3.5 w-3.5" /> {f.email}
                            </p>
                          )}
                          <div className="mt-2 pt-2 border-t">
                            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${respTextCls}`}>
                              <span className={`w-2 h-2 rounded-full ${dotCls}`} />
                              {respLabel}
                            </span>
                          </div>
                        </PopoverContent>
                      </Popover>
                    ) : (
                      <div className="flex items-center justify-center gap-1">
                        <span className={`inline-block w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotCls}`} />
                        <span className="whitespace-normal break-words leading-snug">{f.nome}</span>
                      </div>
                    )}
                  </th>
                );
              })}
              <th className="px-2 py-2 text-right text-[11px] font-semibold text-primary border-b border-border">Menor</th>
              <th className="px-2 py-2 text-right text-[11px] font-semibold text-muted-foreground border-b border-border">Total</th>
            </tr>
          </thead>
          <tbody className={porProduto ? "grid gap-3 lg:grid-cols-2 xl:grid-cols-3" : undefined}>
            {filteredItems.length === 0 ? (
              <tr><td colSpan={fornecedores.length + 6} className="text-center py-10 text-muted-foreground">
                {filterAnomalies ? "Nenhum item com anomalia de preço detectada." : cotacaoProdutosCount === 0 ? (
                  isReviewMode ? (
                    <div className="py-16 flex flex-col items-center gap-3">
                      <div className="text-4xl">📦</div>
                      <p className="text-base font-semibold text-foreground">Nenhum item na cotação</p>
                      <p className="text-sm text-muted-foreground">Volte para adicionar produtos antes de revisar.</p>
                    </div>
                  ) : "Nenhum produto na cotação. Adicione produtos pelo Banco de Produtos."
                ) : "Nenhum produto encontrado."}
              </td></tr>
            ) : filteredItems.map((cp, rowIndex) => {
              const info = analyzePrices(cp.id);
              const fator = cp.fator_embalagem || 1;
              const embalagem = cp.tipo_embalagem || cp.produto?.embalagem || "un";
              const totalLine = info.minVal !== null ? info.minVal * (cp.quantidade || 1) * fator : null;
              const qtyValue = qtyDrafts[cp.id] ?? String(cp.quantidade || 1);
              // Presentation order only. Classification and totals still come from analyzePrices.
              const orderedSuppliers = porProduto ? [...fornecedores].sort((a, b) => {
                const value = (id: string) => {
                  const raw = localPrices[cp.id]?.[id]?.replace(",", ".").replace(/[^0-9.]/g, "");
                  const num = raw ? parseFloat(raw) : NaN;
                  return num > 0 ? num : Infinity;
                };
                return value(a.id) - value(b.id);
              }) : fornecedores;

              return (
                <tr
                  key={cp.id}
                  className={porProduto ? "grid grid-cols-3 gap-x-2 rounded-xl border bg-card p-3 self-start min-w-0 group" : "hover:bg-muted/30 transition-colors group"}
                  style={isReviewMode ? { animation: `fadeInUp 0.3s ease-out ${rowIndex * 0.04}s both` } : undefined}
                >
                  <td className={porProduto ? "col-span-3 block pb-2 font-semibold text-foreground" : "px-2 py-1.5 border-b border-border/50 font-medium text-foreground sticky left-0 bg-card z-10"}>
                    <div className={porProduto ? "flex items-start gap-1 min-w-0" : "flex items-center gap-1 min-w-[175px] sm:min-w-[200px]"}>
                      <button
                        className={`${porProduto ? "text-sm font-semibold min-w-0" : "text-xs font-medium px-2"} h-auto min-h-[32px] text-left flex-1 rounded hover:bg-muted/50 active:bg-muted/70 transition-colors cursor-default select-none whitespace-normal break-words leading-tight py-1`}
                        onTouchStart={() => handleLongPressStart(cp.id, getCotacaoNome(cp))}
                        onTouchEnd={handleLongPressEnd}
                        onTouchCancel={handleLongPressEnd}
                        onContextMenu={(e) => e.preventDefault()}
                      >
                        {getCotacaoNome(cp)}
                        {(() => {
                          const ref = historico?.get(chaveProduto({ ...cp, nome: getCotacaoNome(cp) }));
                          if (!ref) return null;
                          if (!isPro) {
                            return (
                              <span
                                role="button"
                                onClick={(e) => { e.stopPropagation(); setShowPlanos(true); }}
                                className="block mt-0.5 text-[10px] font-normal text-muted-foreground cursor-pointer"
                              >
                                ⭐ Inteligência de Preço · Pro
                              </span>
                            );
                          }
                          return (
                            <span className="block mt-0.5 text-[10px] font-normal text-muted-foreground">
                              Último: R$ {formatNumber(ref.ultimo_preco * fator)}
                              {ref.ultimo_fornecedor ? ` · ${ref.ultimo_fornecedor}` : ""}
                              {` · ${new Date(ref.ultima_data).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`}
                            </span>
                          );
                        })()}
                      </button>
                      <button
                        className={`${porProduto ? "flex" : "hidden md:flex opacity-0 group-hover:opacity-100"} transition-opacity items-center justify-center h-6 w-6 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive flex-shrink-0`}
                        onClick={() => handleDeleteClick(cp.id, getCotacaoNome(cp))}
                        title="Excluir item"
                        aria-label={`Excluir ${getCotacaoNome(cp)}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                  <td className={porProduto ? "block pb-3 text-center" : "px-1 py-1.5 border-b border-border/50 text-center"}>
                    {porProduto && <span className="block text-[10px] text-muted-foreground mb-1">Embalagem</span>}
                    <Input
                      className="h-8 text-[11px] text-center border-transparent hover:border-input focus:border-input bg-transparent w-14 mx-auto rounded-none shadow-none ring-0 focus-visible:ring-1 text-muted-foreground"
                      aria-label={`Embalagem de ${getCotacaoNome(cp)}`}
                      value={embalagemDrafts[cp.id] ?? embalagem}
                      onChange={(e) => setEmbalagemDrafts((prev) => ({ ...prev, [cp.id]: e.target.value }))}
                      onBlur={(e) => onFieldBlur(cp.id, "embalagem", e.target.value, embalagem)}
                    />
                  </td>
                  <td className={porProduto ? "block pb-3 text-center" : "px-1 py-1.5 border-b border-border/50 text-center"}>
                    {porProduto && <span className="block text-[10px] text-muted-foreground mb-1">Fator</span>}
                    <Input
                      className="h-8 text-[11px] text-center border-transparent hover:border-input focus:border-input bg-transparent w-12 mx-auto rounded-none shadow-none ring-0 focus-visible:ring-1 text-muted-foreground font-mono [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      type="number"
                      min={1}
                      inputMode="numeric"
                      value={fatorDrafts[cp.id] ?? String(fator)}
                      aria-label="Fator de embalagem"
                      onFocus={(e) => {
                        setFatorDrafts((s) => ({ ...s, [cp.id]: String(fator) }));
                        e.target.select();
                      }}
                      onChange={(e) =>
                        setFatorDrafts((s) => ({ ...s, [cp.id]: e.target.value.replace(/\D/g, "") }))
                      }
                      onBlur={(e) => {
                        const val = Math.max(1, parseInt(e.target.value) || fator || 1);
                        onFieldBlur(cp.id, "fator", String(val), String(fator));
                        setFatorDrafts((s) => ({ ...s, [cp.id]: String(val) }));
                      }}
                    />
                  </td>
                  <td className={porProduto ? "block pb-3 text-center" : "px-1 py-1.5 border-b border-border/50 text-center"}>
                    {porProduto && <span className="block text-[10px] text-muted-foreground mb-1">Quantidade</span>}
                    <Input
                      className={`${isReviewMode ? "h-10 text-sm font-semibold bg-muted/30 border-primary/20 focus:border-primary" : "h-8 text-[11px] border-transparent hover:border-input focus:border-input bg-transparent"} text-center w-16 mx-auto rounded-md shadow-none ring-0 focus-visible:ring-1 text-foreground [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
                      type="number"
                      min={1}
                      aria-label={`Quantidade de ${getCotacaoNome(cp)}`}
                      value={qtyValue}
                      onFocus={(e) => {
                        setQtyDrafts(s => ({ ...s, [cp.id]: "" }));
                        e.target.select();
                      }}
                      onChange={(e) => setQtyDrafts(s => ({ ...s, [cp.id]: e.target.value }))}
                      onBlur={(e) => {
                        const val = Math.max(1, Number(e.target.value) || cp.quantidade || 1);
                        onFieldBlur(cp.id, "quantidade", String(val), String(cp.quantidade || 1));
                        setQtyDrafts(s => ({ ...s, [cp.id]: String(val) }));
                      }}
                    />
                  </td>
                  {porProduto && <td className="col-span-3 block pb-2 text-[11px] text-muted-foreground">
                    Preços por unidade · {fator} {fator === 1 ? "unidade" : "unidades"} por {embalagem}
                  </td>}
                  {orderedSuppliers.map((f, supplierIndex) => {
                    const rawVal = localPrices[cp.id]?.[f.id]?.replace(",", ".").replace(/[^0-9.]/g, "");
                    const numVal = rawVal ? parseFloat(rawVal) : null;
                    const isMin = numVal !== null && info.minVal !== null && numVal === info.minVal;
                    const isTieMin = isMin && info.tiedCount > 1;
                    const isSecond = info.second === f.id;
                    const histAlert = numVal !== null ? getHistAlert(cp.produto_id, numVal) : null;
                    const intraAlert = numVal !== null ? getIntraAnomaly(cp.id, numVal) : null;

                    // Check if this price was manually edited (exists in DB vs what's shown)
                    const cellKey = `${cp.id}-${f.id}`;
                    if (histAlert === "low" && !toastedRef.current.has(cellKey)) {
                      toastedRef.current.add(cellKey);
                      setTimeout(() => {
                        toast.warning(`⚠️ Preço de ${getCotacaoNome(cp)} parece muito baixo — confirme com o fornecedor`, { duration: 6000 });
                      }, 100);
                    }

                    let inputClass = "w-20 text-right font-mono text-xs h-8 px-1 border-transparent bg-transparent rounded-none shadow-none ring-0 focus-visible:ring-1 focus-visible:ring-ring focus-visible:bg-muted/30";
                    if (isMin) inputClass += " price-best";
                    else if (isSecond && !isMin) inputClass += " price-second";
                    else if (numVal !== null) inputClass += " text-foreground";
                    else inputClass += " text-muted-foreground/40";

                    const hist = historicalAvgMap[cp.produto_id];
                    const histRef = historico?.get(chaveProduto({ ...cp, nome: getCotacaoNome(cp) }));

                    return (
                      <td key={f.id} hidden={porProduto && supplierIndex >= 3 && !expandedItems[cp.id]} className={porProduto ? `${supplierIndex >= 3 && !expandedItems[cp.id] ? "hidden" : "flex"} col-span-3 items-center justify-between gap-2 px-2 py-2 border-t border-border/50 ${isMin ? "bg-primary/5 rounded-md" : ""}` : "px-0.5 py-1 border-b border-border/50 text-center"}>
                        {porProduto && <div className="min-w-0 flex-1">
                          <span className="block text-xs font-medium break-words">{f.nome}</span>
                          <span className={`block text-[10px] ${isMin ? "text-primary" : "text-muted-foreground"}`}>
                            {isTieMin ? "Empate no menor preço" : isMin ? "Menor preço" : isSecond ? "Segundo menor preço" : numVal === null ? "Sem preço informado" : numVal === 0 ? "Sem itens" : "Preço informado"}
                          </span>
                        </div>}
                        <div className="relative inline-flex items-center">
                          {porProduto && <span className={`text-xs font-mono ${isMin ? "price-best" : isSecond ? "price-second" : "text-muted-foreground"}`}>R$</span>}
                          <Input
                            aria-label={`Preço de ${getCotacaoNome(cp)} — ${f.nome}`}
                            type="text"
                            placeholder="—"
                            value={localPrices[cp.id]?.[f.id] || ""}
                            onChange={(e) => onPriceChange(cp.id, f.id, e.target.value)}
                            onBlur={() => onPriceBlur(cp.id, f.id)}
                            onFocus={(e) => e.target.select()}
                            className={inputClass}
                            title={isReviewMode ? "Toque para corrigir o preço" : undefined}
                          />
                          {isTieMin && <span className="absolute -top-1.5 -right-1 bg-gradient-to-r from-[hsl(var(--brand-light))] to-[hsl(var(--brand))] text-white text-[6.5px] font-extrabold px-1 rounded">EMP</span>}
                          {isSecond && !porProduto && <span className="absolute -top-1.5 -right-1 bg-gradient-to-r from-amber-500 to-amber-600 text-white text-[6px] font-extrabold px-1 rounded">2º</span>}
                          {histAlert === "low" && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="absolute -bottom-1.5 -right-1 text-[11px] cursor-help leading-none">⚠️</span>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="max-w-xs text-xs">
                                <p className="font-bold">⚠️ Preço muito abaixo do histórico</p>
                                <p className="text-[11px] mt-1">
                                  Média histórica: R${formatNumber(hist?.avg || 0)} ({hist?.count || 0} cotações).
                                  Possível erro de digitação.
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          )}
                          {histAlert === "high" && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="absolute -bottom-1.5 -right-1 text-[11px] cursor-help leading-none">🔴</span>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="max-w-xs text-xs">
                                <p className="font-bold">🔴 Preço acima do histórico</p>
                                <p className="text-[11px] mt-1">
                                  Média histórica: R${formatNumber(hist?.avg || 0)} ({hist?.count || 0} cotações).
                                  Preço significativamente acima do habitual.
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          )}
                          {!histAlert && intraAlert === "high" && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="absolute -bottom-1.5 -right-1 text-[11px] cursor-help leading-none">🟠</span>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="max-w-xs text-xs">
                                <p className="font-bold">🟠 Preço muito acima dos outros fornecedores</p>
                                <p className="text-[11px] mt-1">
                                  Este preço está 80%+ acima da mediana dos demais. Possível erro de digitação.
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          )}
                          {isPro && histRef && numVal !== null && numVal > 0 && (() => {
                            const unit = numVal / fator;
                            const cls = classificar(unit, histRef.ultimo_preco);
                            if (!cls || cls === "neutro") return null;
                            return (
                              <Popover>
                                <PopoverTrigger asChild>
                                  <button
                                    type="button"
                                    aria-label="Comparar com o último preço pago"
                                    className={`absolute -top-1.5 -left-1 leading-none ${cls === "abaixo" ? "text-green-600 dark:text-emerald-400" : "text-destructive"}`}
                                  >
                                    {cls === "abaixo" ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />}
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent side="top" className="w-60 p-3 text-xs space-y-1">
                                  <p className="font-semibold">Histórico da loja</p>
                                  <p>Último pago: <b>R$ {formatNumber(histRef.ultimo_preco * fator)}</b>{histRef.ultimo_fornecedor ? ` · ${histRef.ultimo_fornecedor}` : ""} · {new Date(histRef.ultima_data).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</p>
                                  <p>Média ({histRef.amostras} cotações): <b>R$ {formatNumber(histRef.media * fator)}</b></p>
                                  <p>Este preço: {formatPct(variacao(unit, histRef.ultimo_preco))} vs último · {formatPct(variacao(unit, histRef.media))} vs média</p>
                                </PopoverContent>
                              </Popover>
                            );
                          })()}
                        </div>
                      </td>
                    );
                  })}
                  {porProduto && fornecedores.length > 3 && <td className="col-span-3 block pt-2">
                    <Button variant="ghost" size="sm" className="w-full text-xs" aria-expanded={!!expandedItems[cp.id]} onClick={() => setExpandedItems((prev) => ({ ...prev, [cp.id]: !prev[cp.id] }))}>
                      {expandedItems[cp.id] ? "Mostrar três melhores preços" : `Ver todos os fornecedores (${fornecedores.length})`}
                    </Button>
                  </td>}
                  <td className={porProduto ? "hidden" : "px-3 py-2 border-b text-right font-mono text-xs font-bold text-green-700 dark:text-emerald-400"}>
                    {info.minVal !== null ? `R$${formatNumber(info.minVal)}` : "-"}
                  </td>
                  <td className={porProduto ? "col-span-3 flex items-center justify-between gap-2 border-t pt-3 mt-2 text-sm font-semibold" : "px-3 py-2 border-b text-right font-mono text-xs font-bold text-amber-700 dark:text-amber-400"}>
                    {porProduto && <span className="text-xs font-normal text-muted-foreground">Total pelo menor preço</span>}
                    {totalLine !== null ? formatBRL(totalLine) : "-"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <PlanosModal open={showPlanos} onClose={() => setShowPlanos(false)} />

      {/* Total bar — hidden in review mode since ReviewFooter replaces it */}
      {!isReviewMode && (
        <div className="border-t bg-card px-5 py-3 flex items-center justify-end gap-4 shadow-[0_-4px_20px_rgba(15,20,34,.08)]">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total da Compra</span>
          <span className="text-xl font-extrabold text-blue-600 font-mono tracking-tight">{formatBRL(grandTotal)}</span>
        </div>
      )}

      {/* Delete confirmation dialog */}
      <AlertDialog open={!!deleteConfirm} onOpenChange={(open) => !open && setDeleteConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover produto?</AlertDialogTitle>
            <AlertDialogDescription>
              Deseja remover <strong>{deleteConfirm?.nome}</strong> da cotação? Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Não</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteConfirm) onDeleteItem(deleteConfirm.cpId);
                setDeleteConfirm(null);
              }}
            >
              Sim, remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default TabelaCotacao;
