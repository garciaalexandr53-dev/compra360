import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2, RefreshCw, SkipForward, Smartphone, History } from "lucide-react";
import { toast } from "sonner";
import { formatBRL } from "@/lib/format";
import type { Tables } from "@/integrations/supabase/types";
import {
  acaoParaEnvio,
  ENVIO_STATUS,
  type EnvioStatus,
} from "@/lib/envioStatus";
import {
  fetchStatusEnviosCotacao,
  registrarEnvio,
} from "@/lib/envioFornecedor";
import StatusEnvioBadge from "@/components/cotacao/StatusEnvioBadge";
import HistoricoEnviosSheet from "@/components/cotacao/HistoricoEnviosSheet";

type Fornecedor = Tables<"fornecedores">;

interface OrderItem {
  produto: string;
  embalagem: string;
  quantidade: number;
  fator: number;
  preco: number;
  total: number;
}

interface SupplierOrder {
  fornecedor: Fornecedor;
  items: OrderItem[];
  total: number;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orders: SupplierOrder[];
  cotacaoId: string | null;
  onSendOrder: (fornecedor: Fornecedor) => Promise<boolean>;
  onConclude?: () => void;
}

const skipKey = (cotacaoId: string | null) =>
  cotacaoId ? `send-orders-skipped-${cotacaoId}` : null;

/**
 * Sequential WhatsApp queue with persistent per-supplier status.
 * - Status reflects cotacao_fornecedores.status_envio (DB single source of truth).
 * - "Reenviar" is always available, even after a supplier is marked enviado.
 * - "Pular" is local-only (no permanent status); it just hides from the active queue.
 * - Tap on status badge opens the histórico sheet for that supplier.
 */
const SendOrdersModal = ({
  open,
  onOpenChange,
  orders,
  cotacaoId,
  onSendOrder,
  onConclude,
}: Props) => {
  const qc = useQueryClient();

  const { data: statusRows } = useQuery({
    queryKey: ["cotacao-fornecedores-status", cotacaoId],
    enabled: !!cotacaoId && open,
    queryFn: () => fetchStatusEnviosCotacao(cotacaoId!),
    refetchOnWindowFocus: true,
  });

  const statusMap: Record<string, EnvioStatus> = {};
  (statusRows ?? []).forEach((r) => {
    statusMap[r.fornecedor_id] = r.status_envio;
  });

  const [skipped, setSkipped] = useState<Record<string, true>>(() => {
    try {
      const k = skipKey(cotacaoId);
      if (!k) return {};
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      const k = skipKey(cotacaoId);
      if (!k) return;
      localStorage.setItem(k, JSON.stringify(skipped));
    } catch {}
  }, [skipped, cotacaoId]);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFornecedor, setHistoryFornecedor] = useState<Fornecedor | null>(null);

  const total = orders.length;
  const enviadoCount = orders.filter(
    (o) => statusMap[o.fornecedor.id] === ENVIO_STATUS.ENVIADO
      || statusMap[o.fornecedor.id] === ENVIO_STATUS.ENTREGUE,
  ).length;
  const pendingOrders = orders.filter(
    (o) => (statusMap[o.fornecedor.id] ?? ENVIO_STATUS.PENDENTE) === ENVIO_STATUS.PENDENTE
      && !skipped[o.fornecedor.id],
  );
  const nextPending = pendingOrders[0];
  const allHandled = total > 0 && pendingOrders.length === 0;
  const progress = total > 0 ? Math.round((enviadoCount / total) * 100) : 0;
  const totalPedidos = orders.reduce((sum, order) => sum + order.total, 0);
  const skippedCount = orders.filter((o) => skipped[o.fornecedor.id]).length;

  const [enviando, setEnviando] = useState(false);
  const handleSend = async (o: SupplierOrder) => {
    if (!cotacaoId || enviando) return;
    setEnviando(true);
    const acao = acaoParaEnvio(statusMap[o.fornecedor.id]);
    try {
      // Só avança a fila se o pedido foi gravado e o WhatsApp realmente abriu.
      if (!await onSendOrder(o.fornecedor)) return;
      await registrarEnvio({
        cotacaoId,
        fornecedorId: o.fornecedor.id,
        acao,
        status: ENVIO_STATUS.ENVIADO,
        metadata: { total: o.total, itens: o.items.length },
      });
      await qc.invalidateQueries({ queryKey: ["cotacao-fornecedores-status", cotacaoId] });
      await qc.invalidateQueries({ queryKey: ["historico-envios", cotacaoId, o.fornecedor.id] });
    } catch (e: any) {
      toast.error("Não foi possível registrar o envio: " + (e?.message ?? "erro"));
    } finally { setEnviando(false); }
  };

  const skip = (id: string) => setSkipped((p) => ({ ...p, [id]: true }));
  const unskip = (id: string) =>
    setSkipped((p) => {
      const n = { ...p };
      delete n[id];
      return n;
    });

  const handleConclude = () => {
    try {
      const k = skipKey(cotacaoId);
      if (k) localStorage.removeItem(k);
    } catch {}
    setSkipped({});
    onOpenChange(false);
    onConclude?.();
  };


  const openHistory = (f: Fornecedor) => {
    setHistoryFornecedor(f);
    setHistoryOpen(true);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[90dvh] max-w-lg flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 px-4 pb-3 pt-5 text-left sm:px-6">
            <DialogTitle className="pr-6 text-lg">Enviar pedidos</DialogTitle>
            <DialogDescription className="text-xs">
              Abra o WhatsApp e envie cada mensagem. Enviado registra a abertura, não confirma a entrega.
            </DialogDescription>
          </DialogHeader>

          <div className="shrink-0 space-y-3 border-b px-4 pb-4 sm:px-6">
            <div>
              <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                <span className="font-medium">
                  {enviadoCount} de {total} {total === 1 ? "pedido enviado" : "pedidos enviados"}
                </span>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">{progress}%</span>
              </div>
              <Progress value={progress} aria-label="Progresso dos pedidos" aria-valuetext={`${progress}%`} className="h-1.5" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">Valor total dos pedidos</span>
              <strong className="shrink-0 text-base tabular-nums">{formatBRL(totalPedidos)}</strong>
            </div>
          </div>

          <div data-testid="lista-envio-pedidos" aria-label="Pedidos por fornecedor" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6">
            <div className="space-y-2">
              {orders.map((o) => {
                const status = (statusMap[o.fornecedor.id] ?? ENVIO_STATUS.PENDENTE) as EnvioStatus;
                const isEnviado = status !== ENVIO_STATUS.PENDENTE;
                const isSkipped = !!skipped[o.fornecedor.id];
                const isNext = !isSkipped && !isEnviado && o.fornecedor.id === nextPending?.fornecedor.id;
                return (
                  <article
                    key={o.fornecedor.id}
                    aria-label={`Pedido de ${o.fornecedor.nome}`}
                    className={`rounded-lg border p-3 transition-colors ${
                      isSkipped
                        ? "border-[hsl(var(--warning)/0.3)] bg-[hsl(var(--warning)/0.06)]"
                        : status === ENVIO_STATUS.FALHOU
                        ? "border-destructive/30 bg-destructive/5"
                        : isEnviado
                        ? "border-[hsl(var(--success)/0.25)] bg-[hsl(var(--success)/0.06)]"
                        : isNext
                        ? "border-primary/30 bg-primary/5"
                        : "bg-card"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-foreground">{o.fornecedor.nome}</p>
                        {isNext && <p className="mt-0.5 text-[11px] font-medium text-primary">Próximo envio</p>}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                        <StatusEnvioBadge status={status} onClick={() => openHistory(o.fornecedor)} />
                        {isSkipped && (
                          <span className="rounded-full border border-[hsl(var(--warning)/0.3)] bg-[hsl(var(--warning)/0.1)] px-2 py-0.5 text-[11px] font-medium text-[hsl(var(--warning))]">
                            Pulado
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex items-end justify-between gap-3">
                      <p className="text-xs text-muted-foreground">
                        {o.items.length} {o.items.length === 1 ? "produto" : "produtos"}
                      </p>
                      <p className="shrink-0 text-sm font-bold tabular-nums">{formatBRL(o.total)}</p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 min-w-0 flex-1 gap-1.5 px-2 text-xs"
                        aria-label={`Histórico de ${o.fornecedor.nome}`}
                        onClick={() => openHistory(o.fornecedor)}
                      >
                        <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Histórico
                      </Button>
                      {!isEnviado && !isSkipped && (
                        <Button
                          size="sm"
                          className="h-9 min-w-0 flex-1 gap-1.5 bg-[hsl(var(--success))] px-3 text-xs text-[hsl(var(--success-foreground))] hover:bg-[hsl(var(--success)/0.9)]"
                          disabled={enviando} onClick={() => handleSend(o)}
                        >
                          <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Enviar
                        </Button>
                      )}
                      {(isEnviado || isSkipped) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-9 min-w-0 flex-1 gap-1.5 px-3 text-xs"
                          disabled={enviando}
                          onClick={() => {
                            if (isSkipped) unskip(o.fornecedor.id);
                            handleSend(o);
                          }}
                        >
                          <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {isEnviado ? "Reenviar" : "Enviar"}
                        </Button>
                      )}
                      {!isEnviado && !isSkipped && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-9 gap-1 px-2 text-xs text-muted-foreground"
                          onClick={() => skip(o.fornecedor.id)}
                        >
                          <SkipForward className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Pular
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          <div className="shrink-0 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
            {allHandled ? (
              <>
                {enviadoCount === total && total > 0 && (
                  <p className="mb-3 flex items-center justify-center gap-1.5 text-xs font-medium text-[hsl(var(--success))]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {total === 1 ? "Pedido enviado" : "Todos os pedidos enviados"}
                  </p>
                )}
                <Button onClick={handleConclude} className="h-10 w-full">Concluir compra</Button>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div aria-label="Resumo dos envios" className="flex items-center gap-3 text-center">
                  <div><p className="text-sm font-semibold tabular-nums text-primary">{enviadoCount}</p><p className="text-[11px] text-muted-foreground">Enviados</p></div>
                  <div><p className="text-sm font-semibold tabular-nums">{pendingOrders.length}</p><p className="text-[11px] text-muted-foreground">Pendentes</p></div>
                  <div><p className="text-sm font-semibold tabular-nums">{skippedCount}</p><p className="text-[11px] text-muted-foreground">Pulados</p></div>
                </div>
                <Button size="sm" variant="ghost" className="shrink-0 px-2 text-xs" onClick={handleConclude}>
                  Encerrar
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <HistoricoEnviosSheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        cotacaoId={cotacaoId}
        fornecedorId={historyFornecedor?.id ?? null}
        fornecedorNome={historyFornecedor?.nome}
      />
    </>
  );
};

export default SendOrdersModal;
