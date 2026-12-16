import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ArrowRightLeft, Trash2 } from "lucide-react";
import { formatBRL } from "@/lib/format";
import { quantidadePedido } from "@/lib/ajustesPedidos";
import type { ScenarioItem, MovimentoRemanejo } from "@/lib/scenarios";

export default function RetirarItemPedidoDialog({ item, destino, salvando, onClose, onExcluir, onMover }: {
  item: ScenarioItem | null; destino: MovimentoRemanejo | null; salvando: boolean;
  onClose: () => void; onExcluir: () => void; onMover: () => void;
}) {
  return <Dialog open={!!item} onOpenChange={v => { if (!v && !salvando) onClose(); }}>
    <DialogContent className="w-[calc(100%-2rem)] max-w-md max-h-[85vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Retirar item deste pedido?</DialogTitle>
        <DialogDescription>{item?.produto} · {item ? quantidadePedido(item) : ""}</DialogDescription></DialogHeader>
      {destino ? <div className="space-y-2 text-sm">
        <p>Passar para <strong>{destino.destinoNome}</strong></p>
        <p className="text-muted-foreground">Preço unitário: {formatBRL(destino.precoAtual)} → {formatBRL(destino.precoNovo)}</p>
        <p>Diferença no pedido: <strong>{formatBRL(destino.custoExtra)}</strong></p>
        <Button className="w-full h-auto min-h-11 whitespace-normal" disabled={salvando} onClick={onMover}>
          <ArrowRightLeft className="h-4 w-4 mr-2 shrink-0" /> Passar para outro fornecedor</Button>
      </div> : <p className="text-sm text-muted-foreground">Sem outro fornecedor com preço e pedido ainda não enviado neste fechamento.</p>}
      <p className="text-sm text-muted-foreground">Excluir retira o produto da compra desta cotação. Se for o último item do fornecedor, o pedido sai da lista.</p>
      <Button variant="destructive" className="h-auto min-h-11 whitespace-normal" disabled={salvando} onClick={onExcluir}>
        <Trash2 className="h-4 w-4 mr-2 shrink-0" /> Excluir da compra desta cotação</Button>
      <Button variant="outline" disabled={salvando} onClick={onClose}>Cancelar</Button>
    </DialogContent>
  </Dialog>;
}