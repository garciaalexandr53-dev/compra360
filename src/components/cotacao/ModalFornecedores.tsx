import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ChevronDown, Clock, Search } from "lucide-react";
import { formatBRL } from "@/lib/format";
import type { Tables } from "@/integrations/supabase/types";
import { formatNomeEmpresa, formatNomePessoa } from "@/lib/masks";

type Fornecedor = Tables<"fornecedores">;

interface ModalFornecedoresProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fornecedores: Fornecedor[];
  selectedSuppliers: Record<string, boolean>;
  onToggle: (id: string) => void;
  onSelectAll: (val: boolean) => void;
  onSave: () => void;
  /** Optional: enable inline prazo selector. When provided, modal manages prazo before save. */
  prazoIso?: string | null;
  onPrazoChange?: (iso: string | null) => Promise<void> | void;
}

/** Convert ISO -> "YYYY-MM-DDTHH:mm" for <input type="datetime-local"> in local tz */
function isoToDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function datetimeLocalToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

function addHoursIsoFromNow(hours: number): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() + hours * 60, 0, 0);
  return d.toISOString();
}

const ModalFornecedores = ({
  open, onOpenChange, fornecedores, selectedSuppliers, onToggle, onSelectAll, onSave,
  prazoIso, onPrazoChange,
}: ModalFornecedoresProps) => {
  const enablePrazo = typeof onPrazoChange === "function";
  const [prazoLocal, setPrazoLocal] = useState<string>(isoToDatetimeLocal(prazoIso));
  const [semPrazo, setSemPrazo] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);
  const [busca, setBusca] = useState("");
  const [prazoExpandido, setPrazoExpandido] = useState(false);

  useEffect(() => { if (!open) setBusca(""); }, [open]);

  useEffect(() => {
    if (open) {
      setPrazoLocal(isoToDatetimeLocal(prazoIso));
      setSemPrazo(false);
      setPrazoExpandido(false);
    }
  }, [open, prazoIso]);


  const handleQuick = (hours: number) => {
    setSemPrazo(false);
    setPrazoLocal(isoToDatetimeLocal(addHoursIsoFromNow(hours)));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (enablePrazo) {
        const iso = semPrazo ? null : datetimeLocalToIso(prazoLocal);
        await onPrazoChange!(iso);
      }
      onSave();
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = fornecedores.filter(f => selectedSuppliers[f.id] === true).length;

  const normalizar = (valor: string) => valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  const termo = normalizar(busca.trim());
  const fornecedoresVisiveis = fornecedores.filter(f =>
    !termo || normalizar(f.nome || "").includes(termo) || normalizar(f.representante || "").includes(termo)
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg flex flex-col gap-0 overflow-hidden p-0 sm:p-0">
        <div className="shrink-0 space-y-3 px-4 pt-5 pb-3 sm:px-6">
          <DialogHeader className="text-left pr-6">
            <DialogTitle>Selecionar fornecedores</DialogTitle>
            <DialogDescription>Escolha quem participará desta cotação. Somente os selecionados entram na matriz de preços e nos cálculos.</DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input aria-label="Buscar fornecedor ou representante" placeholder="Buscar fornecedor ou representante" value={busca} onChange={e => setBusca(e.target.value)} className="pl-9" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-primary" role="status">{selectedCount} {selectedCount === 1 ? "selecionado" : "selecionados"}</span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" className="px-2 text-xs sm:text-sm text-primary" onClick={() => onSelectAll(true)}>Selecionar todos</Button>
              <Button variant="ghost" size="sm" className="px-2 text-xs sm:text-sm" onClick={() => onSelectAll(false)}>Limpar seleção</Button>
            </div>
          </div>
          {termo && <p className="text-xs text-muted-foreground">{fornecedoresVisiveis.length} de {fornecedores.length} fornecedores exibidos. Selecionar todos e limpar seleção afetam a lista completa, mesmo os ocultos pela busca.</p>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6" data-testid="conteudo-selecao-fornecedores">
          <div className="divide-y divide-border border-t border-border">
            {fornecedoresVisiveis.map(f => (
              <div key={f.id} className={`flex items-start gap-3 py-2 rounded-sm transition-colors ${selectedSuppliers[f.id] === true ? "bg-primary/5" : "hover:bg-muted/50"}`}>
                <Checkbox id={`selecionar-fornecedor-${f.id}`} className="mt-1 ml-1 shrink-0" checked={selectedSuppliers[f.id] === true} onCheckedChange={() => onToggle(f.id)} />
                <label htmlFor={`selecionar-fornecedor-${f.id}`} className="flex-1 min-w-0 cursor-pointer pr-1 space-y-0.5">
                  <span className="block text-sm font-semibold break-words">{formatNomeEmpresa(f.nome)}</span>
                  <span className="block text-xs text-muted-foreground break-words">
                    {f.representante && formatNomePessoa(f.representante)}
                    {f.representante && f.telefone && " · "}
                    {f.telefone}
                  </span>
                  {f.pedido_minimo && f.pedido_minimo > 0 ? <span className="block text-xs text-muted-foreground break-words">Pedido mínimo {formatBRL(f.pedido_minimo)}</span> : null}
                </label>
              </div>
            ))}
            {fornecedoresVisiveis.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{termo ? "Nenhum fornecedor encontrado." : "Nenhum fornecedor disponível."}</p>}
          </div>
        </div>
        {enablePrazo && (
          <div className="shrink-0 border-t border-border bg-background px-4 py-2 sm:px-6">
            <button type="button" className="flex w-full items-center gap-2 py-1 text-left" aria-expanded={prazoExpandido} aria-controls="controles-prazo-fornecedores" onClick={() => setPrazoExpandido(prev => !prev)}>
              <Clock className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Prazo para resposta</span>
                <span className="block text-xs text-muted-foreground break-words">
                  {semPrazo || !prazoLocal ? "Sem prazo definido" : new Date(prazoLocal).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", " às")}
                </span>
              </span>
              <span className="text-xs font-medium text-primary">{prazoExpandido ? "Recolher" : "Alterar"}</span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-primary transition-transform ${prazoExpandido ? "rotate-180" : ""}`} />
            </button>
            <div id="controles-prazo-fornecedores" hidden={!prazoExpandido} className="max-h-[25dvh] overflow-y-auto overscroll-contain space-y-3 pt-2 pb-1">
            <div className="grid grid-cols-4 gap-2">
              {[4, 8, 24, 48].map((h) => (
                <Button
                  key={h}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-2 text-sm"
                  onClick={() => handleQuick(h)}
                >
                  +{h}h
                </Button>
              ))}
            </div>
            <input
              type="datetime-local"
              value={prazoLocal}
              disabled={semPrazo}
              onChange={(e) => setPrazoLocal(e.target.value)}
              className="w-full min-w-0 h-10 px-3 rounded-md border border-input bg-background text-base sm:text-sm disabled:opacity-50"
              aria-label="Data e hora limite para resposta"
            />
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={semPrazo}
                onChange={(e) => setSemPrazo(e.target.checked)}
                className="accent-primary"
              />
              Sem prazo definido
            </label>
            </div>
          </div>
        )}
        <DialogFooter className="shrink-0 flex-row gap-2 border-t border-border bg-background px-4 py-3 sm:px-6 sm:space-x-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={saving || selectedCount === 0} className="flex-1 sm:flex-none">
            Salvar seleção{selectedCount > 0 ? ` (${selectedCount})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ModalFornecedores;
