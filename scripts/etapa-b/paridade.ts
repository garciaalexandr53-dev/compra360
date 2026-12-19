import { readFileSync } from "fs";
import { calcularEconomiaEnviada } from "/dev-server/src/lib/conclusaoPedidos";
import { pedidosEnviadosValidos } from "/dev-server/src/lib/economiaAcumulada";
const linhas = readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean);
let ok = 0, comEnvio = 0; const dif: any[] = []; const sit: Record<string, number> = {}; const cob: Record<string, number> = {};
const temItens = (p: any) => Array.isArray(p?.itens) && p.itens.length > 0;
for (const l of linhas) {
  const c = JSON.parse(l);
  const enviados = pedidosEnviadosValidos(c.pedidos);
  const s = c.sql;
  if (!enviados.length) { if (s.pedidos_enviados !== 0) dif.push({ id: c.id, campo: "pedidos_enviados", ts: 0, sql: s.pedidos_enviados }); else ok++; continue; }
  comEnvio++;
  const e = calcularEconomiaEnviada(enviados, c.produtos, c.precos);
  const sem = e.situacao === "sem-base";
  const cobertura = sem ? "sem-base" : e.itensSemMedia === 0 && enviados.every(temItens) ? "completa" : "parcial";
  const ts = { situacao: e.situacao, cobertura, custo_medio: sem ? null : e.custoMedio, total_comparado: sem ? null : e.totalComparado, economia: sem ? null : e.economia,
    percentual: sem ? null : e.percentual, itens_comparados: e.itensComparados, itens_sem_media: e.itensSemMedia, pedidos_enviados: enviados.length, pedidos_sem_itens: enviados.filter((p: any) => !temItens(p)).length };
  sit[ts.situacao] = (sit[ts.situacao] ?? 0) + 1; cob[cobertura] = (cob[cobertura] ?? 0) + 1;
  const d = Object.keys(ts).filter((k) => (ts as any)[k] !== s[k]);
  if (d.length) dif.push({ id: c.id, campos: Object.fromEntries(d.map((k) => [k, { ts: (ts as any)[k], sql: s[k] }])) }); else ok++;
}
console.log(JSON.stringify({ cotacoes: linhas.length, comPedidoEnviado: comEnvio, iguais: ok, diferentes: dif.length, situacoes: sit, coberturas: cob }));
for (const x of dif.slice(0, 8)) console.log(JSON.stringify(x));
process.exit(dif.length ? 1 : 0);
