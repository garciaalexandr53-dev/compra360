import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle, Check, CheckCircle2, FileText, History, PlusCircle, Store, X } from "lucide-react";
import { formatBRL } from "@/lib/format";
import { apresentarEconomia, type EconomiaVsMedia } from "@/lib/economiaVsMedia";
import { useNavigate } from "react-router-dom";
import confetti from "canvas-confetti";

interface PedidoResumo {
  fornecedorNome: string;
  total: number;
  quantidadeProdutos: number;
}

interface Props {
  /** Economia dos pedidos enviados vs. média cotada; null enquanto não calculada. */
  economyEstimate: (EconomiaVsMedia & { origem?: "congelada" | "calculada" | "atual" }) | null;
  pedidos: PedidoResumo[];
  lojaNome?: string;
  /** Nomes dos itens que não receberam preço de nenhum fornecedor. */
  itensSemPreco?: string[];
  /** Baixa o PDF com o pedido exatamente como foi enviado. */
  onDownloadPdf?: () => Promise<void> | void;
  onNewCotacao: () => void;
  onDismiss: () => void;
  /** Mantém a tela montada atrás da Nova cotação, sem repetir a comemoração. */
  suspended?: boolean;
}

const ConclusaoScreen = ({ economyEstimate, pedidos, lojaNome, itensSemPreco = [], onDownloadPdf, onNewCotacao, onDismiss, suspended = false }: Props) => {
  const navigate = useNavigate();
  const economia = economyEstimate ? apresentarEconomia(economyEstimate) : null;
  const [pdfLoading, setPdfLoading] = useState(false);

  useEffect(() => {
    confetti({
      particleCount: 70,
      spread: 65,
      origin: { y: 0.55 },
      ticks: 180,
      disableForReducedMotion: true,
    });
  }, []);

  const handlePdf = async () => {
    if (!onDownloadPdf || pdfLoading) return;
    setPdfLoading(true);
    try {
      await onDownloadPdf();
    } finally {
      setPdfLoading(false);
    }
  };

  const handleHistorico = () => {
    onDismiss();
    navigate("/historico");
  };

  const totalGeral = pedidos.reduce((soma, pedido) => soma + pedido.total, 0);
  const totalProdutos = pedidos.reduce((soma, pedido) => soma + pedido.quantidadeProdutos, 0);
  const totalPedidos = pedidos.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conclusao-compra-titulo"
      aria-hidden={suspended || undefined}
      className={`fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-background/95 backdrop-blur-sm ${suspended ? "pointer-events-none invisible" : ""}`}
    >
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Fechar compra finalizada"
        title="Fechar"
        className="fixed right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:right-5 sm:top-5"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>

      <div className="flex min-h-full items-center justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-14 sm:p-6">
        <Card className="my-auto w-full max-w-lg shadow-lg">
          <CardContent className="space-y-4 p-4 sm:p-6">
            <header className="space-y-3 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[hsl(var(--success)/0.1)] text-[hsl(var(--success))]">
                <Check className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h1 id="conclusao-compra-titulo" className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  Compra finalizada!
                </h1>
                {lojaNome && (
                  <p className="flex items-center justify-center gap-1.5 break-words text-sm text-muted-foreground">
                    <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {lojaNome}
                  </p>
                )}
              </div>
            </header>

            <section aria-label="Resumo da compra" className="rounded-lg border border-border bg-muted/20 p-4">
              {economia && (
                <div className="pb-4 text-center" data-testid="economia-conclusao">
                  <p className={`text-sm font-medium ${economia.situacao === "economia" ? "text-[hsl(var(--success))]" : "text-muted-foreground"}`}>Economia vs. média cotada</p>
                  <p className={`mt-1 tracking-tight ${economia.situacao === "sem-base" ? "text-base font-medium" : "text-3xl font-bold"} ${economia.classe}`}>{economia.valor}</p>
                  {economia.percentual && <p className="mt-1 text-xs text-muted-foreground">{economia.percentual}</p>}
                  {economia.cobertura && <p className="mt-1 text-xs text-muted-foreground">{economia.cobertura}</p>}
                  {economyEstimate?.origem === "calculada" && <p className="mt-1 text-[11px] text-muted-foreground" data-testid="economia-origem">Valor calculado na hora.</p>}
                </div>
              )}

              <div className={`grid grid-cols-2 gap-4 ${economia ? "border-t border-border pt-4" : ""}`}>
                <div>
                  <p className="text-xs text-muted-foreground">Total da compra</p>
                  <p className="mt-1 text-xl font-bold tracking-tight text-foreground">{formatBRL(totalGeral)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Fornecedores</p>
                  <p className="mt-1 text-xl font-bold tracking-tight text-foreground">{totalPedidos}</p>
                </div>
              </div>

              <p className="mt-3 text-sm text-muted-foreground">
                {totalProdutos} {totalProdutos === 1 ? "produto" : "produtos"} · {totalPedidos} {totalPedidos === 1 ? "pedido enviado" : "pedidos enviados"}
              </p>
            </section>

            <section aria-labelledby="resumo-pedidos-titulo" className="overflow-hidden rounded-lg border border-border">
              <h2 id="resumo-pedidos-titulo" className="px-4 py-3 text-sm font-semibold text-foreground">
                Resumo dos pedidos
              </h2>
              <div className="divide-y divide-border border-t border-border">
                {pedidos.map((pedido, indice) => (
                  <div key={`${pedido.fornecedorNome}-${indice}`} className="flex items-start gap-2.5 px-4 py-3">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold text-foreground">{pedido.fornecedorNome}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {pedido.quantidadeProdutos} {pedido.quantidadeProdutos === 1 ? "produto" : "produtos"}
                      </p>
                    </div>
                    <p className="whitespace-nowrap text-sm font-semibold tabular-nums text-foreground">{formatBRL(pedido.total)}</p>
                  </div>
                ))}
              </div>
            </section>

            {itensSemPreco.length > 0 && (
              <section aria-label="Produtos sem preço" className="rounded-lg border border-warning/30 bg-warning/10 p-3">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground">
                      {itensSemPreco.length} {itensSemPreco.length === 1 ? "item ficou" : "itens ficaram"} sem preço
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Nenhum fornecedor respondeu. {itensSemPreco.length === 1 ? "Ele não foi comprado" : "Eles não foram comprados"} e {itensSemPreco.length === 1 ? "será levado" : "serão levados"} para a próxima cotação.
                    </p>
                    <ul className="mt-2 space-y-1">
                      {itensSemPreco.slice(0, 8).map((nome, indice) => (
                        <li key={`${nome}-${indice}`} className="break-words text-xs text-foreground">• {nome}</li>
                      ))}
                    </ul>
                    {itensSemPreco.length > 8 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        e mais {itensSemPreco.length - 8} {itensSemPreco.length - 8 === 1 ? "item" : "itens"}…
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            <div className="space-y-2">
              <Button className="h-11 w-full gap-2" onClick={onNewCotacao}>
                <PlusCircle className="h-4 w-4" aria-hidden="true" /> Nova cotação
              </Button>
              <div className={`grid gap-2 ${onDownloadPdf ? "grid-cols-2" : "grid-cols-1"}`}>
                {onDownloadPdf && (
                  <Button variant="outline" className="h-11 gap-2 px-3" onClick={handlePdf} disabled={pdfLoading}>
                    <FileText className="h-4 w-4" aria-hidden="true" /> {pdfLoading ? "Gerando…" : "Baixar PDF"}
                  </Button>
                )}
                <Button variant="outline" className="h-11 gap-2 px-3" onClick={handleHistorico}>
                  <History className="h-4 w-4" aria-hidden="true" /> Ver histórico
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ConclusaoScreen;
