import { useState, useEffect } from "react";
import { obterPrazoCotacao, lojaPronta } from "@/lib/prazoCotacao";
import { abrirLinkExterno } from "@/lib/abrirLinkExterno";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CheckCircle2, Clock, SkipForward, Smartphone } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { buildWhatsAppUrl, prazoBloco, buildCotacaoMensagem } from "@/lib/format";
import { useLojaAtiva } from "@/hooks/useLojaAtiva";
import { useQueryClient } from "@tanstack/react-query";
import { statusNaFila, type FilaEnvio, type StatusFila } from "@/lib/filaEnvio";

type Fornecedor = Tables<"fornecedores">;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fornecedores: Fornecedor[];
  prazoIso?: string | null;
  /** Fila desta cotação (quem já recebeu o link), guardada por cotação. */
  fila: FilaEnvio;
  onMarcar: (fornecedorId: string, status: StatusFila) => void;
  onConclude?: () => void;
  /** Reenvio: todos voltam a aparecer para envio, sem apagar o registro de quem já recebeu. */
  resetOnOpen?: boolean;
}

const SendQueueModal = ({ open, onOpenChange, fornecedores, onConclude, prazoIso, resetOnOpen, fila, onMarcar }: Props) => {
  const { lojaAtiva } = useLojaAtiva();
  const qc = useQueryClient();
  // Garante prazo atualizado ao abrir a fila (evita cache antigo sem horário)
  useEffect(() => { if (open) qc.invalidateQueries({ queryKey: ["cotacao-ativa"] }); }, [open, qc]);

  // Reenvio: controle só desta abertura; o registro real de envio não é apagado.
  const [reenvio, setReenvio] = useState<FilaEnvio>({});
  useEffect(() => { if (open && resetOnOpen) setReenvio({}); }, [open, resetOnOpen]);

  const statusDe = (id: string): StatusFila =>
    resetOnOpen ? (reenvio[id] ?? "pending") : statusNaFila(fila, id);

  const getLink = (f: Fornecedor) => {
    const publicOrigin = (import.meta.env.VITE_APP_PUBLIC_URL || "https://compra360app.com.br").replace(/\/$/, "");
    const base = `${publicOrigin}/fornecedor/${f.token}`;
    return lojaAtiva?.id ? `${base}?loja=${lojaAtiva.id}` : base;
  };

  const openWhatsApp = async (f: Fornecedor) => {
    const link = getLink(f);
    const prazo = await obterPrazoCotacao(prazoIso, lojaAtiva?.id);
    const msg = buildCotacaoMensagem({ fornecedorNome: f.nome, lojaNome: lojaAtiva?.nome, link, prazoIso: prazo });
    abrirLinkExterno(buildWhatsAppUrl(f.telefone, msg));
    if (resetOnOpen) setReenvio(prev => ({ ...prev, [f.id]: "sent" }));
    onMarcar(f.id, "sent");
  };

  const skip = (id: string) => {
    if (resetOnOpen) setReenvio(prev => ({ ...prev, [id]: "skipped" }));
    else onMarcar(id, "skipped");
  };

  // Conta apenas os fornecedores desta cotação
  const sentCount = fornecedores.filter(f => statusDe(f.id) === "sent").length;
  const skippedCount = fornecedores.filter(f => statusDe(f.id) === "skipped").length;
  const allDone = fornecedores.length > 0 && fornecedores.every(f => statusDe(f.id) !== "pending");

  // Find next pending
  const nextPending = fornecedores.find(f => statusDe(f.id) === "pending");

  const handleConclude = () => {
    onOpenChange(false);
    onConclude?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>📤 Enviando cotação para fornecedores</DialogTitle>
        </DialogHeader>

        {allDone ? (
          <div className="text-center py-6 animate-fade-in">
            <div className="text-4xl mb-3">✅</div>
            <p className="text-lg font-bold text-foreground mb-1">Envio concluído!</p>
            <p className="text-sm text-muted-foreground mb-4">
              {sentCount} enviado(s) · {skippedCount} pulado(s)
            </p>
            <Button onClick={handleConclude} className="w-full">Concluir</Button>
          </div>
        ) : (
          <ScrollArea className="max-h-[400px]">
            <div className="space-y-2 pr-2">
              {fornecedores.map(f => {
                const status = statusDe(f.id);
                const isNext = f.id === nextPending?.id;
                return (
                  <div key={f.id} className={`flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-3 p-3 rounded-lg border transition-all ${
                    status === "sent" ? "bg-green-50 dark:bg-green-950/20 border-green-200 dark:border-green-800" 
                    : status === "skipped" ? "bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800 opacity-60" 
                    : isNext ? "bg-primary/5 border-primary/30 shadow-sm" 
                    : "border-border"
                  }`}>
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="shrink-0">
                        {status === "sent" && <CheckCircle2 className="h-5 w-5 text-green-600" />}
                        {status === "skipped" && <SkipForward className="h-5 w-5 text-amber-500" />}
                        {status === "pending" && <Clock className="h-5 w-5 text-muted-foreground" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{f.nome}</p>
                        {f.telefone && <p className="text-xs text-muted-foreground truncate">{f.telefone}</p>}
                      </div>
                    </div>
                    {status === "pending" && (
                      <div className="flex flex-wrap gap-1.5 w-full sm:w-auto sm:shrink-0">
                        {isNext && (
                          <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white text-xs flex-1 sm:flex-none" onClick={() => openWhatsApp(f)}>
                            <Smartphone className="h-3 w-3 mr-1" /> WhatsApp
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" className="text-xs text-muted-foreground flex-1 sm:flex-none" onClick={() => skip(f.id)}>
                          Pular
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        )}

        {!allDone && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground pt-2 border-t">
            <span>✅ {sentCount} enviado(s)</span>
            <span>⏭️ {skippedCount} pulado(s)</span>
            <span>⏳ {fornecedores.length - sentCount - skippedCount} restante(s)</span>
          </div>
        )}

      </DialogContent>
    </Dialog>
  );
};

export default SendQueueModal;
