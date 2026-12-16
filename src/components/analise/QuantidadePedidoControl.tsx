import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { quantidadePedido, proximaQuantidade } from "@/lib/ajustesPedidos";
import type { ScenarioItem } from "@/lib/scenarios";

export default function QuantidadePedidoControl({ item, disabled, onChange }: {
  item: ScenarioItem; disabled: boolean; onChange: (quantidade: number) => void;
}) {
  return <div className="flex flex-col items-center gap-1">
    <div className="inline-grid grid-cols-[36px_minmax(28px,auto)_36px] items-center">
      <Button size="icon" variant="outline" className="h-9 w-9" disabled={disabled}
        aria-label={`Diminuir quantidade de ${item.produto}`} title="Diminuir quantidade"
        onClick={() => onChange(proximaQuantidade(item.quantidade, -1))}><Minus className="h-4 w-4" /></Button>
      <span className="px-1 text-center text-xs font-semibold tabular-nums">{item.quantidade.toLocaleString("pt-BR")}</span>
      <Button size="icon" variant="outline" className="h-9 w-9" disabled={disabled}
        aria-label={`Aumentar quantidade de ${item.produto}`} title="Aumentar quantidade"
        onClick={() => onChange(proximaQuantidade(item.quantidade, 1))}><Plus className="h-4 w-4" /></Button>
    </div>
    <span className="text-[10px] text-muted-foreground text-center">{quantidadePedido(item)}</span>
  </div>;
}