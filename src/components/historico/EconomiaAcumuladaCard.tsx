import { ClipboardCheck, Info, TrendingUp } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBRL } from "@/lib/format";
import { apresentarEconomia } from "@/lib/economiaVsMedia";
import { apresentarCobertura, type EconomiaAcumulada } from "@/lib/economiaAcumulada";

interface Props {
  resumo: EconomiaAcumulada | null;
  lojaLabel: string;
  periodoLabel: string;
  carregando?: boolean;
  erro?: boolean;
}

/** Economia dos pedidos enviados de cotações finalizadas, no período e na loja dos filtros. */
export default function EconomiaAcumuladaCard({ resumo, lojaLabel, periodoLabel, carregando, erro }: Props) {
  const economia = resumo ? apresentarEconomia(resumo) : null;
  const cobertura = resumo ? apresentarCobertura(resumo) : null;
  const positiva = economia?.situacao === "economia";
  const semCompras = !!resumo && resumo.cotacoesConsideradas === 0 && resumo.cotacoesSemBase === 0;

  return (
    <section aria-labelledby="economia-acumulada-titulo" data-testid="economia-acumulada" className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="economia-acumulada-titulo" className="flex items-center gap-2 text-sm font-bold">
          <TrendingUp className="h-4 w-4 text-primary" aria-hidden />
          Economia acumulada
        </h2>
        <span className="text-xs text-muted-foreground">{periodoLabel}</span>
      </div>
      <p className="mt-0.5 break-words text-xs text-muted-foreground">{lojaLabel}</p>

      {erro ? (
        <p className="mt-3 text-sm text-destructive">Não foi possível calcular a economia. Tente novamente.</p>
      ) : carregando || !resumo || !economia || !cobertura ? (
        <Skeleton className="mt-3 h-24 rounded-lg" />
      ) : semCompras ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhuma compra com pedidos enviados neste período.</p>
      ) : (
        <>
          <div role="status" className={`mt-3 rounded-lg px-4 py-3 ${positiva ? "bg-[hsl(var(--success)/0.1)]" : "bg-muted/50"}`}>
            <p className={`text-xs font-medium ${positiva ? "text-[hsl(var(--success))]" : "text-muted-foreground"}`}>Economia vs. média cotada</p>
            <p className={`mt-0.5 break-words tracking-tight ${economia.situacao === "sem-base" ? "text-base font-medium" : "text-2xl font-bold"} ${economia.classe}`}>{economia.valor}</p>
            {economia.percentual && <p className={`text-sm font-medium ${economia.classe}`}>{economia.percentual}</p>}
          </div>

          {economia.situacao !== "sem-base" && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-muted-foreground">Pedidos comparáveis</p>
                <p className="mt-0.5 break-words text-sm font-bold text-foreground">{formatBRL(resumo.totalComparado)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Valor pela média cotada</p>
                <p className="mt-0.5 break-words text-sm font-bold text-foreground">{formatBRL(resumo.custoMedio)}</p>
              </div>
            </div>
          )}

          <div className="mt-3 border-t pt-3">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ClipboardCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              {cobertura.consideradas}
            </p>
            {cobertura.detalhe && <p className="mt-1 text-xs text-muted-foreground">{cobertura.detalhe}</p>}
            {cobertura.semBase && (
              <p className="mt-2 flex items-start gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                {cobertura.semBase}
              </p>
            )}
            {cobertura.origem && <p className="mt-2 text-[11px] text-muted-foreground" data-testid="economia-origem">{cobertura.origem}</p>}
            <p className="mt-1 text-[11px] text-muted-foreground">Calculada sobre os pedidos enviados de cotações finalizadas, comparados à média dos preços recebidos.</p>
          </div>
        </>
      )}
    </section>
  );
}
