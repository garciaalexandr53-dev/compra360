import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertTriangle, Clock, Info } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import PrazoRespostaSelector, { isoToDatetimeLocal, datetimeLocalToIso } from "./PrazoRespostaSelector";

interface ModalNovaCotacaoProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  novaCotacaoOpt: "manter" | "manter_precos" | "zerar" | null;
  setNovaCotacaoOpt: (opt: "manter" | "manter_precos" | "zerar" | null) => void;
  onConfirm: (prazoIso: string | null) => void;
  loading?: boolean;
  lojaId?: string | null;
  /** Itens da cotação atual que não receberam preço de nenhum fornecedor. */
  semPrecoCount?: number;
}

const opcoes = [
  {
    value: "manter_precos",
    title: "Manter produtos e preços",
    description: "Reutilizar os produtos e preços da cotação anterior.",
  },
  {
    value: "manter",
    title: "Manter apenas os produtos",
    description: "Reutilizar a lista e solicitar novos preços.",
  },
  {
    value: "zerar",
    title: "Começar com lista nova",
    description: "Iniciar uma cotação sem produtos ou preços.",
  },
] as const;

const ModalNovaCotacao = ({ open, onOpenChange, novaCotacaoOpt, setNovaCotacaoOpt, onConfirm, loading, lojaId, semPrecoCount = 0 }: ModalNovaCotacaoProps) => {
  const [prazoLocal, setPrazoLocal] = useState(() => {
    const hoje = new Date(); hoje.setHours(18, 0, 0, 0);
    return isoToDatetimeLocal(hoje.toISOString());
  });
  const [prazoError, setPrazoError] = useState("");
  const [confirmPast, setConfirmPast] = useState(false);
  const [semPrazo, setSemPrazo] = useState(false);

  const computePrazoIso = (): string | null => {
    if (semPrazo) return null;
    return datetimeLocalToIso(prazoLocal);
  };
  const [importedCount, setImportedCount] = useState(0);
  const [recentCount, setRecentCount] = useState(0);
  const [showWarning, setShowWarning] = useState(false);
  const [checkingImports, setCheckingImports] = useState(false);

  useEffect(() => {
    if (!open) {
      setShowWarning(false);
      setCheckingImports(false);
      return;
    }
    setCheckingImports(true);
    // Check for imported items linked to this store
    const check = async () => {
      try {
        let query = supabase
          .from("itens_faltantes")
          .select("id, created_at", { count: "exact" })
          .eq("importado", true);
        if (lojaId) query = query.eq("loja_id", lojaId);

        const { count } = await query;
        setImportedCount(count || 0);

        // Recent items (< 7 days)
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        let recentQuery = supabase
          .from("itens_faltantes")
          .select("id", { count: "exact" })
          .eq("importado", true)
          .gte("created_at", sevenDaysAgo.toISOString());
        if (lojaId) recentQuery = recentQuery.eq("loja_id", lojaId);

        const { count: rc } = await recentQuery;
        setRecentCount(rc || 0);
      } finally {
        setCheckingImports(false);
      }
    };
    check();
  }, [open, lojaId]);

  const handleConfirm = (allowPast = false) => {
    if (checkingImports) return;
    const iso = computePrazoIso();
    if (!semPrazo && (!iso || isoToDatetimeLocal(iso) !== prazoLocal)) {
      setPrazoError("Selecione uma data e horário válidos ou Sem prazo definido.");
      return;
    }
    if (iso && new Date(iso).getTime() <= Date.now() && !allowPast) {
      setConfirmPast(true);
      return;
    }
    setConfirmPast(false);
    setPrazoError("");
    // Show warning if there are imported items and user hasn't acknowledged yet
    const needsWarning = novaCotacaoOpt === "zerar"
      ? recentCount > 0
      : importedCount > 0;

    if (needsWarning && !showWarning) {
      setShowWarning(true);
      return;
    }
    onConfirm(computePrazoIso());
  };

  const isZerar = novaCotacaoOpt === "zerar";
  const warningItems = isZerar ? recentCount : importedCount;


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-h-[90dvh] sm:rounded-xl sm:p-0">
        <div className="shrink-0 border-b border-border px-4 py-4 pr-12 sm:px-5">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="text-xl">Nova cotação</DialogTitle>
            <DialogDescription>A compra concluída permanece no histórico.</DialogDescription>
          </DialogHeader>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {!showWarning ? (
            <>
              <fieldset>
                <legend className="mb-3 text-sm font-semibold leading-snug text-foreground">
                  Como deseja iniciar sua próxima cotação?
                </legend>
                <div className="space-y-2">
                  {opcoes.map((opcao) => {
                    const selected = novaCotacaoOpt === opcao.value;
                    return (
                      <label
                        key={opcao.value}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${selected ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground/30"}`}
                        onClick={() => setNovaCotacaoOpt(opcao.value)}
                      >
                        <input
                          type="radio"
                          name="nova-cotacao-opcao"
                          checked={selected}
                          readOnly
                          className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold leading-snug text-foreground">{opcao.title}</span>
                          <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{opcao.description}</span>
                          {opcao.value === "zerar" && semPrecoCount > 0 && (
                            <span className="mt-2 flex items-start gap-1.5 text-[11px] font-medium leading-relaxed text-warning">
                              <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {semPrecoCount} ite{semPrecoCount === 1 ? "m ficou" : "ns ficaram"} sem preço e{" "}
                                {semPrecoCount === 1 ? "será levado" : "serão levados"} automaticamente para a nova cotação.
                              </span>
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <section aria-labelledby="prazo-nova-cotacao" className="mt-4 border-t border-border pt-4">
                <div className="mb-2 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                  <h2 id="prazo-nova-cotacao" className="text-sm font-semibold text-foreground">Prazo para resposta</h2>
                </div>
                <PrazoRespostaSelector value={prazoLocal} semPrazo={semPrazo} onChange={value => { setPrazoLocal(value); setConfirmPast(false); setPrazoError(""); }} onSemPrazoChange={value => { setSemPrazo(value); setConfirmPast(false); setPrazoError(""); }} />
                {!semPrazo && prazoLocal && <p className="mt-2 text-xs text-muted-foreground">{new Date(prazoLocal).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", " às")}</p>}
              </section>
            </>
          ) : (
            <Alert className="border-warning/30 bg-warning/10">
              <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
              <AlertTitle className="text-foreground">
                {isZerar ? "Iniciar uma lista nova?" : "Atenção"}
              </AlertTitle>
              <AlertDescription className="mt-2 text-sm leading-relaxed text-foreground">
                {isZerar ? (
                  <div className="space-y-3">
                    <p className="rounded-md border border-warning/20 bg-warning/10 p-3">Esta loja importou {recentCount} {recentCount === 1 ? "item de falta" : "itens de falta"} nos últimos 7 dias.</p>
                    <p>A nova cotação começará sem produtos ou preços da cotação anterior.</p>
                    <p>Seu histórico, cadastro de produtos e itens de falta serão preservados.</p>
                  </div>
                ) : (
                  <p>
                    {warningItems} ite{warningItems === 1 ? "m de falta foi importado" : "ns de falta foram importados"} nesta loja.
                    <br />A cotação atual permanecerá no histórico.
                  </p>
                )}
              </AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter className="shrink-0 flex-col gap-2 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-col sm:space-x-0">
          {prazoError && <p role="alert" className="text-sm text-destructive">{prazoError}</p>}
          {confirmPast && <div role="alert" className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm">
            <p className="font-semibold">Prazo já vencido</p>
            <p>A data e o horário selecionados já passaram. Os fornecedores não poderão enviar preços até você alterar o prazo. A data não será avançada automaticamente.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setConfirmPast(false)}>Voltar e ajustar</Button>
              <Button onClick={() => handleConfirm(true)}>Confirmar prazo vencido</Button>
            </div>
          </div>}
          {showWarning ? (
            <>
              <Button onClick={() => handleConfirm()} disabled={loading || checkingImports} className="h-11 w-full">
                {isZerar ? "Iniciar lista nova" : "Entendi, continuar"}
              </Button>
              <Button variant="outline" onClick={() => setShowWarning(false)} className="h-10 w-full">Cancelar</Button>
            </>
          ) : (
            <>
              <Button onClick={() => handleConfirm()} disabled={!novaCotacaoOpt || loading || checkingImports} className="h-11 w-full">
                {checkingImports ? "Verificando itens..." : "Iniciar nova cotação"}
              </Button>
              <Button variant="ghost" onClick={() => onOpenChange(false)} className="h-10 w-full">Cancelar</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ModalNovaCotacao;
