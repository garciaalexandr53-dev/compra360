import { useState, useEffect } from "react";
import { obterPrazoCotacao } from "@/lib/prazoCotacao";
import { abrirLinkExterno } from "@/lib/abrirLinkExterno";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2, Clock, SkipForward, MessageCircle } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { buildWhatsAppUrl, buildCotacaoMensagem } from "@/lib/format";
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

  const remainingCount = fornecedores.length - sentCount - skippedCount;
  const progress = fornecedores.length ? Math.round(((sentCount + skippedCount) / fornecedores.length) * 100) : 0;
  const position = nextPending ? fornecedores.findIndex(f => f.id === nextPending.id) + 1 : fornecedores.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] max-w-md flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 px-4 pb-3 pt-5 text-left sm:px-6">
          <DialogTitle>Enviar cotação</DialogTitle>
          <DialogDescription className="text-xs">
            Abra o WhatsApp e envie a mensagem. O status Enviado registra a abertura, não confirma a entrega.
          </DialogDescription>
        </DialogHeader>

        <div className="shrink-0 space-y-2 px-4 pb-3 sm:px-6">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-medium">{allDone ? "Fila concluída" : `Fornecedor ${position} de ${fornecedores.length}`}</span>
            <span className="text-xs text-muted-foreground">{progress}% concluído</span>
          </div>
          <Progress value={progress} aria-label="Progresso da fila" className="h-1.5" />
        </div>

        {allDone ? (
          <div className="min-h-0 overflow-y-auto px-4 py-5 text-center sm:px-6">
            <CheckCircle2 className="mx-auto mb-3 h-8 w-8 text-primary" aria-hidden="true" />
            <p className="mb-4 text-base font-semibold">Envio concluído!</p>
            <Button onClick={handleConclude} className="w-full">Concluir</Button>
          </div>
        ) : (
          <>
            {nextPending && (
              <section aria-label="Fornecedor atual" className="mx-4 mb-3 shrink-0 rounded-lg border border-primary/25 bg-primary/5 p-3 sm:mx-6">
                <p className="mb-1 text-xs font-medium text-primary">Fornecedor atual</p>
                <p className="break-words text-base font-semibold">{nextPending.nome}</p>
                {nextPending.telefone && <p className="mt-1 break-words text-sm text-muted-foreground">{nextPending.telefone}</p>}
                <div className="mt-3 flex gap-2">
                  <Button size="sm" className="min-w-0 flex-1 gap-2" onClick={() => openWhatsApp(nextPending)}>
                    <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> Abrir WhatsApp
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => skip(nextPending.id)}>Pular</Button>
                </div>
              </section>
            )}
            <div data-testid="lista-fila-envio" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6">
              <p className="pb-2 text-xs font-medium text-muted-foreground">Demais fornecedores</p>
              <div className="divide-y divide-border">
                {fornecedores.filter(f => f.id !== nextPending?.id).map(f => {
                  const status = statusDe(f.id);
                  return (
                    <div key={f.id} className="flex items-center gap-2 py-2.5">
                      {status === "sent" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        : status === "skipped" ? <SkipForward className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        : <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium">{f.nome}</p>
                        {f.telefone && <p className="break-words text-xs text-muted-foreground">{f.telefone}</p>}
                        <p className={`mt-0.5 text-xs ${status === "sent" ? "text-primary" : "text-muted-foreground"}`}>
                          {status === "sent" ? "Enviado" : status === "skipped" ? "Pulado" : "Na fila"}
                        </p>
                      </div>
                      {status === "pending" && <Button size="sm" variant="ghost" className="shrink-0 text-xs text-muted-foreground" onClick={() => skip(f.id)}>Pular</Button>}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        <div aria-label="Resumo da fila" className="grid shrink-0 grid-cols-3 gap-2 border-t border-border bg-background px-4 pt-3 text-center pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          <div><p className="text-lg font-semibold tabular-nums text-primary">{sentCount}</p><p className="text-xs text-muted-foreground">Enviados</p></div>
          <div><p className="text-lg font-semibold tabular-nums">{skippedCount}</p><p className="text-xs text-muted-foreground">Pulados</p></div>
          <div><p className="text-lg font-semibold tabular-nums">{remainingCount}</p><p className="text-xs text-muted-foreground">Restantes</p></div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SendQueueModal;
