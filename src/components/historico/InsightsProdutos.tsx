import { useState } from "react";
import { ChevronDown, ChevronUp, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatBRL } from "@/lib/format";
import type { ProdutoVariacao } from "@/lib/historicoInsights";

function ListaProdutos({ produtos }: { produtos: ProdutoVariacao[] }) {
  return <>
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-xs text-muted-foreground">
          <tr>{["Produto", "Amostras", "Mín", "Médio", "Máx", "Variação", "Último"].map((titulo, i) => <th key={titulo} className={`px-3 py-2 font-semibold ${i === 0 ? "text-left" : "text-right"}`}>{titulo}</th>)}</tr>
        </thead>
        <tbody>{produtos.map(p => <tr key={p.produto} className="border-t hover:bg-muted/20" data-testid="variacao-produto">
          <td className="px-3 py-2"><div className="font-medium">{p.produto}</div><div className="text-[11px] text-muted-foreground">{p.embalagem}</div></td>
          <td className="px-3 py-2 text-right text-muted-foreground">{p.amostras}</td>
          <td className="px-3 py-2 text-right tabular-nums text-success dark:text-foreground whitespace-nowrap">{formatBRL(p.precoMin)}</td>
          <td className="px-3 py-2 text-right tabular-nums text-muted-foreground whitespace-nowrap">{formatBRL(p.precoMedio)}</td>
          <td className="px-3 py-2 text-right tabular-nums text-destructive dark:text-foreground whitespace-nowrap">{formatBRL(p.precoMax)}</td>
          <td className={`px-3 py-2 text-right tabular-nums font-semibold ${(p.variacaoPct ?? 0) >= 30 ? "text-destructive dark:text-foreground" : "text-foreground"}`}>
            {p.amostras >= 2 && p.variacaoPct != null ? `${p.variacaoPct.toFixed(1)}%` : "—"}
          </td>
          <td className="px-3 py-2 text-right"><div className="text-xs tabular-nums whitespace-nowrap">{formatBRL(p.ultimoPreco)}</div><div className="text-[11px] text-muted-foreground">{p.ultimoFornecedor}</div></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="md:hidden divide-y">{produtos.map(p => <div key={p.produto} className="px-3 py-2.5" data-testid="variacao-produto">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1"><div className="font-semibold text-sm break-words">{p.produto}</div><div className="text-[11px] text-muted-foreground">{p.embalagem} · {p.amostras} {p.amostras === 1 ? "amostra" : "amostras"}</div></div>
        {p.amostras >= 2 && <div className={`text-sm tabular-nums font-bold shrink-0 ${(p.variacaoPct ?? 0) >= 30 ? "text-destructive dark:text-foreground" : "text-foreground"}`}>{p.variacaoPct != null ? `${p.variacaoPct.toFixed(0)}%` : "—"}</div>}
      </div>
      <div className="grid grid-cols-3 gap-1.5 mt-2 text-[11px]">
        {[["Mín", p.precoMin, "bg-success/10 text-success dark:text-foreground"], ["Médio", p.precoMedio, "bg-muted/40 text-foreground"], ["Máx", p.precoMax, "bg-destructive/10 text-destructive dark:text-foreground"]].map(([nome, preco, classe]) => <div key={nome} className={`rounded px-2 py-1 ${classe}`}><div className="tabular-nums font-semibold break-words">{formatBRL(Number(preco))}</div><div className="text-muted-foreground">{nome}</div></div>)}
      </div>
      <div className="text-[11px] text-muted-foreground mt-1.5 break-words">Último: {formatBRL(p.ultimoPreco)} · {p.ultimoFornecedor}</div>
    </div>)}</div>
  </>;
}

/** Apenas organiza a exibição da comparação já calculada, sem recalcular preços. */
export default function InsightsProdutos({ produtos }: { produtos: ProdutoVariacao[] }) {
  const [expandido, setExpandido] = useState(false);
  const [semComparativoAberto, setSemComparativoAberto] = useState(false);
  const comparaveis = produtos.filter(p => p.amostras >= 2);
  const semComparativo = produtos.filter(p => p.amostras < 2);
  return <section aria-labelledby="insights-variacao-titulo" className="bg-card border rounded-xl shadow-sm overflow-hidden">
    <div className="px-3 py-2.5 border-b bg-muted/30 flex flex-wrap items-center gap-2">
      <TrendingUp className="h-4 w-4 text-primary shrink-0" />
      <h2 id="insights-variacao-titulo" className="text-sm font-bold">Variação de preços por produto</h2>
      <span className="text-[11px] text-muted-foreground ml-auto">Maior variação primeiro</span>
    </div>
    <div id="insights-produtos-lista">
      {comparaveis.length > 0 ? <ListaProdutos produtos={expandido ? comparaveis : comparaveis.slice(0, 5)} /> : <p className="p-4 text-center text-xs text-muted-foreground">Sem dados suficientes para comparação.</p>}
    </div>
    {comparaveis.length > 5 && <div className="border-t p-2"><Button variant="ghost" className="w-full text-primary gap-2" aria-expanded={expandido} aria-controls="insights-produtos-lista" onClick={() => setExpandido(!expandido)}>
      {expandido ? "Recolher produtos" : `Ver mais produtos (${comparaveis.length - 5})`}
      {expandido ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
    </Button></div>}
    {semComparativo.length > 0 && <Collapsible open={semComparativoAberto} onOpenChange={setSemComparativoAberto} className="border-t">
      <CollapsibleTrigger asChild><Button variant="ghost" className="w-full h-auto min-h-11 justify-between gap-2 rounded-none px-3 py-3 text-left text-xs text-muted-foreground whitespace-normal">
        <span>Produtos sem comparativo de preços <span className="tabular-nums">({semComparativo.length})</span></span>
        {semComparativoAberto ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </Button></CollapsibleTrigger>
      <CollapsibleContent><p className="px-3 pb-2 text-[11px] text-muted-foreground">Apenas uma amostra por produto — sem variação disponível.</p><ListaProdutos produtos={semComparativo} /></CollapsibleContent>
    </Collapsible>}
  </section>;
}