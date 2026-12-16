import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/format";
import { ArrowRight, Loader2 } from "lucide-react";
import type { SugestaoRemanejo } from "@/lib/scenarios";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fornecedorNome: string;
  sugestao: SugestaoRemanejo | null;
  /** O pedido deste fornecedor já foi enviado: os itens não podem mais sair dele. */
  origemEnviada: boolean;
  /** Fornecedores de destino cujo pedido já foi enviado (precisam de reenvio). */
  destinosEnviados: Set<string>;
  salvando: boolean;
  onConfirmar: () => void;
  onAdiar: () => void;
}

const RemanejarDialog = ({ open, onOpenChange, fornecedorNome, sugestao, origemEnviada, destinosEnviados, salvando, onConfirmar, onAdiar }: Props) => {
  const movimentos = sugestao?.movimentos ?? [];
  const semAlternativa = sugestao?.semAlternativa ?? [];
  const destinos = sugestao?.destinos ?? [];
  const custo = sugestao?.custoExtraTotal ?? 0;
  const podeMover = movimentos.length > 0 && !origemEnviada;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Remanejar itens de {fornecedorNome}</DialogTitle>
          <DialogDescription>
            Passe os itens para o próximo menor preço entre os fornecedores que já têm pedido neste fechamento.
          </DialogDescription>
        </DialogHeader>

        {origemEnviada && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            O pedido de {fornecedorNome} já foi enviado. Como o fornecedor já recebeu esse pedido, os itens não podem ser passados para outro.
          </div>
        )}

        {movimentos.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-bold text-foreground">
              {movimentos.length === 1 ? "1 item pode ser passado" : `${movimentos.length} itens podem ser passados`}
            </p>
            <ul className="space-y-2">
              {movimentos.map((m) => (
                <li key={m.cpId} className="rounded-lg border bg-card p-2.5">
                  <p className="text-xs font-semibold text-foreground">{m.produto}</p>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <ArrowRight className="h-3 w-3 shrink-0" />
                    <span className="font-semibold text-foreground truncate">{m.destinoNome}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">
                      {formatBRL(m.precoAtual)} → <span className="font-semibold text-foreground">{formatBRL(m.precoNovo)}</span>
                    </span>
                    <span className={m.custoExtra > 0 ? "font-semibold text-amber-700 dark:text-amber-400" : "font-semibold text-green-600 dark:text-green-400"}>
                      {m.custoExtra > 0 ? `+${formatBRL(m.custoExtra)}` : m.custoExtra < 0 ? `−${formatBRL(Math.abs(m.custoExtra))}` : "mesmo preço"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {semAlternativa.length > 0 && (
          <div className="rounded-lg bg-muted/60 px-3 py-2 space-y-1">
            <p className="text-xs font-bold text-foreground">
              Sem outra opção ({semAlternativa.length})
            </p>
            <p className="text-[11px] text-muted-foreground">
              Nenhum outro fornecedor com pedido cotou {semAlternativa.length === 1 ? "este item" : "estes itens"}. {semAlternativa.length === 1 ? "Ele continua" : "Eles continuam"} com {fornecedorNome}.
            </p>
            <ul className="text-[11px] text-foreground list-disc pl-4">
              {semAlternativa.map((i) => <li key={i.cpId}>{i.produto}</li>)}
            </ul>
          </div>
        )}

        {movimentos.length > 0 && (
          <div className="rounded-lg border px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Custo extra da troca</span>
              <span className="font-bold text-foreground">{custo > 0 ? `+${formatBRL(custo)}` : formatBRL(custo)}</span>
            </div>
            {destinos.map((d) => (
              <div key={d.fornecedorId} className="text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-foreground">Pedido de {d.fornecedorNome}</span>
                  <span className="shrink-0 text-muted-foreground">{formatBRL(d.totalAntes)} → <span className="font-semibold text-foreground">{formatBRL(d.totalDepois)}</span></span>
                </div>
                {d.abaixoMinimo && (
                  <p className="text-amber-700 dark:text-amber-400">Continua abaixo do mínimo de {formatBRL(d.pedidoMinimo)}.</p>
                )}
                {destinosEnviados.has(d.fornecedorId) && (
                  <p className="text-amber-700 dark:text-amber-400">Este pedido já foi enviado e precisará ser reenviado com os itens novos.</p>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2 pt-1">
          <Button className="w-full h-11" disabled={!podeMover || salvando} onClick={onConfirmar}>
            {salvando && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Passar para o 2º colocado
          </Button>
          <Button variant="outline" className="w-full h-11" disabled={salvando} onClick={onAdiar}>
            Deixar para a próxima cotação
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default RemanejarDialog;
