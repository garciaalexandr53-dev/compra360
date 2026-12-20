import { formatBRL } from "@/lib/format";
import type { ExportPedidoForn } from "@/lib/historicoExports";
import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

type PedidoFornecedorCardProps = {
  grupo: ExportPedidoForn & { numero?: number };
  referencia?: boolean;
  inicialmenteExpandido?: boolean;
};

function unidades(quantidade: number, fator: number) {
  const total = quantidade * fator;
  return `${total} ${total === 1 ? "unidade" : "unidades"}`;
}

export default function PedidoFornecedorCard({ grupo: g, referencia = false, inicialmenteExpandido = true }: PedidoFornecedorCardProps) {
  const cabecalho = (
    <>
      <div className="min-w-0 flex-1 text-left">
        <h4 className="break-words text-sm font-bold text-foreground">{g.fornecedor}</h4>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
          {!referencia && g.numero ? `Pedido #${g.numero} · ` : ""}
          {g.itensEstimados
            ? "Valor registrado no pedido; itens não registrados"
            : `${g.itens.length} ${g.itens.length === 1 ? "item" : "itens"}`}
        </p>
      </div>
      <div className={cn(
        "shrink-0 whitespace-nowrap font-mono text-sm font-bold",
        referencia ? "text-muted-foreground" : "text-primary",
      )}>
        {formatBRL(g.total)}
      </div>
      {!referencia && <ChevronDown aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />}
    </>
  );
  return (
    <Collapsible defaultOpen={referencia || inicialmenteExpandido} asChild>
    <article
      className={cn(
        "min-w-0 self-start rounded-lg border bg-background",
        referencia && "border-dashed",
      )}
      data-testid={referencia ? "referencia-fornecedor" : "pedido-fornecedor"}
    >
      {referencia ? (
        <div className="flex items-start justify-between gap-3 p-3">{cabecalho}</div>
      ) : (
        <CollapsibleTrigger asChild>
          <button type="button" className="group flex w-full items-start justify-between gap-2 rounded-lg p-3 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            {cabecalho}
          </button>
        </CollapsibleTrigger>
      )}
      <CollapsibleContent>
      <div className="px-3 pb-3">

      {g.itensEstimados && (
        <p className="mb-3 rounded-md bg-muted/50 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
          O total acima é o valor efetivamente registrado no pedido.
          {g.itens.length > 0
            ? " A lista abaixo é apenas estimada pelo menor preço; preços e subtotais por item não foram registrados."
            : " Não há lista de itens registrada."}
        </p>
      )}

      {g.itens.length > 0 && (
        <>
          <div className="hidden overflow-hidden rounded-md border md:block">
            <table className="w-full table-fixed text-xs">
              <colgroup>
                <col className="w-[40%]" />
                <col className="w-[22%]" />
                <col className="w-[17%]" />
                <col className="w-[21%]" />
              </colgroup>
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-2.5 py-2 text-left font-semibold">Produto</th>
                  <th className="px-2.5 py-2 text-left font-semibold">Quantidade</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Preço unitário</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {g.itens.map((it, index) => (
                  <tr key={it.id ?? index} className="align-top">
                    <td className="break-words px-2.5 py-2.5 font-medium text-foreground">{it.nome}</td>
                    <td className="px-2.5 py-2.5 text-muted-foreground">
                      <span className="block font-medium text-foreground">{it.qtd} × {it.embalagem}</span>
                      <span className="mt-0.5 block text-[10px] leading-relaxed">
                        Fator: {it.fator} · {unidades(it.qtd, it.fator)}
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono">
                      {g.itensEstimados || it.precoUnit == null ? "—" : formatBRL(it.precoUnit)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono font-semibold">
                      {g.itensEstimados || it.total == null ? "—" : formatBRL(it.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2 md:hidden">
            {g.itens.map((it, index) => (
              <section key={it.id ?? index} className="rounded-md border bg-muted/20 p-2.5">
                <h5 className="break-words text-xs font-semibold leading-relaxed text-foreground">{it.nome}</h5>
                <div className="mt-1.5 space-y-0.5 text-[11px] leading-relaxed text-muted-foreground">
                  <p><span className="font-medium text-foreground">Quantidade:</span> {it.qtd} × {it.embalagem}</p>
                  <p><span className="font-medium text-foreground">Fator da embalagem:</span> {it.fator} · {unidades(it.qtd, it.fator)}</p>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 border-t pt-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] text-muted-foreground">Preço unitário</span>
                    <span className="mt-0.5 block break-words font-mono text-xs">
                      {g.itensEstimados || it.precoUnit == null ? "—" : formatBRL(it.precoUnit)}
                    </span>
                  </div>
                  <div className="min-w-0 text-right">
                    <span className="block text-[10px] text-muted-foreground">Subtotal</span>
                    <span className="mt-0.5 block break-words font-mono text-xs font-semibold">
                      {g.itensEstimados || it.total == null ? "—" : formatBRL(it.total)}
                    </span>
                  </div>
                </div>
              </section>
            ))}
          </div>
        </>
      )}
      </div>
      </CollapsibleContent>
    </article>
    </Collapsible>
  );
}
