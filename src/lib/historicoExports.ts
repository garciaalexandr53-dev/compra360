import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { formatBRL, formatDateTime } from "@/lib/format";
import { withAssetVersion } from "@/lib/assetVersion";

export interface ExportRow {
  id?: string;
  nome: string;
  embalagem: string;
  fator: number;
  qtd: number;
  fornecedor: string;
  precoUnit: number | null;
  total: number | null;
  allPrecos: Array<{ id: string; preco: number; fornecedores?: { nome?: string } | null }>;
}

export interface ExportPedidoForn {
  fornecedor: string;
  itens: ExportRow[];
  total: number;
  numero?: number;
  /** Grupo teórico pelo menor preço cotado: referência, não é pedido enviado. */
  referencia?: boolean;
  /** Pedido enviado antigo sem lista gravada: o valor é o registrado e os itens são estimados. */
  itensEstimados?: boolean;
}

export interface ExportCotacaoMeta {
  nome: string;
  created_at: string;
  finalizada_at?: string | null;
  status: string;
  loja_nome?: string | null;
  /** Valor dos pedidos enviados, confirmados e recebidos; null quando não houve pedido enviado. */
  total_pedido: number | null;
  produtos_count: number;
  fornecedores_count: number;
}

const LOGO_URL = withAssetVersion("https://gkokwhkpjfozhtgfcrhz.supabase.co/storage/v1/object/public/logoatualizada//logo-completa.png");

async function fetchLogoBlob(): Promise<Blob | null> {
  try {
    const res = await fetch(LOGO_URL);
    return res.ok ? await res.blob() : null;
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function loadLogoDataUrl(): Promise<string | null> {
  const blob = await fetchLogoBlob();
  return blob ? blobToDataUrl(blob) : null;
}

type LogoOtimizado = { dataUrl: string; proporcao: number };

/** Só o PDF individual: corta o espaço transparente e evita incorporar a imagem original de 2 MB. */
async function gerarLogoOtimizado(): Promise<LogoOtimizado | null> {
  const blob = await fetchLogoBlob();
  if (!blob) return null;
  const originalDataUrl = await blobToDataUrl(blob);
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = objectUrl;
    await img.decode();

    const source = document.createElement("canvas");
    source.width = img.naturalWidth;
    source.height = img.naturalHeight;
    const sourceCtx = source.getContext("2d", { willReadFrequently: true });
    if (!sourceCtx) return originalDataUrl ? { dataUrl: originalDataUrl, proporcao: 1.5 } : null;
    sourceCtx.drawImage(img, 0, 0);

    const pixels = sourceCtx.getImageData(0, 0, source.width, source.height).data;
    let left = source.width;
    let top = source.height;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < source.height; y += 1) {
      for (let x = 0; x < source.width; x += 1) {
        if (pixels[(y * source.width + x) * 4 + 3] <= 12) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left || bottom < top) return originalDataUrl ? { dataUrl: originalDataUrl, proporcao: 1.5 } : null;

    const pad = 4;
    left = Math.max(0, left - pad);
    top = Math.max(0, top - pad);
    right = Math.min(source.width - 1, right + pad);
    bottom = Math.min(source.height - 1, bottom + pad);
    const cropW = right - left + 1;
    const cropH = bottom - top + 1;
    const output = document.createElement("canvas");
    output.width = Math.min(480, cropW);
    output.height = Math.max(1, Math.round(output.width * cropH / cropW));
    const outputCtx = output.getContext("2d");
    if (!outputCtx) return originalDataUrl ? { dataUrl: originalDataUrl, proporcao: cropW / cropH } : null;
    outputCtx.imageSmoothingEnabled = true;
    outputCtx.imageSmoothingQuality = "high";
    outputCtx.drawImage(source, left, top, cropW, cropH, 0, 0, output.width, output.height);
    const optimizedBlob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, "image/png"));
    const dataUrl = optimizedBlob ? await blobToDataUrl(optimizedBlob) : originalDataUrl;
    return dataUrl ? { dataUrl, proporcao: output.width / output.height } : null;
  } catch {
    return originalDataUrl ? { dataUrl: originalDataUrl, proporcao: 1.5 } : null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

let logoOtimizadoPromise: Promise<LogoOtimizado | null> | undefined;
function loadLogoOtimizado() {
  logoOtimizadoPromise ??= gerarLogoOtimizado();
  return logoOtimizadoPromise;
}

export const SEM_PEDIDO_ENVIADO = "Sem pedido enviado";
export const ROTULO_TOTAL_COMPRADO = "Total dos pedidos enviados";
export const ROTULO_REFERENCIA = "Menores preços cotados (referência — não são pedidos enviados)";
export const NOTA_ITENS_ESTIMADOS = "Valor registrado no pedido. Itens não registrados; lista estimada pelo menor preço.";

/** Valor comprado para exibição: nunca R$ 0,00 quando não houve pedido enviado. */
export const textoTotalComprado = (total: number | null | undefined) =>
  total == null ? SEM_PEDIDO_ENVIADO : formatBRL(total);

/** Separa os pedidos enviados dos grupos teóricos de referência. */
export function separarGrupos(pedidos: ExportPedidoForn[]) {
  return { enviados: pedidos.filter((g) => !g.referencia), referencia: pedidos.filter((g) => g.referencia) };
}

/** Total comprado por fornecedor entre várias cotações, só com pedidos enviados. */
export function totalPorFornecedor(cotacoes: { meta: { nome: string }; pedidos: ExportPedidoForn[] }[]) {
  const agg = new Map<string, { total: number; pedidos: number; cots: Set<string> }>();
  cotacoes.forEach((c, i) => {
    for (const g of c.pedidos) {
      if (g.referencia) continue;
      if (!agg.has(g.fornecedor)) agg.set(g.fornecedor, { total: 0, pedidos: 0, cots: new Set() });
      const e = agg.get(g.fornecedor)!;
      e.total += g.total;
      e.pedidos += 1;
      e.cots.add(`${i}:${c.meta.nome}`);
    }
  });
  return Array.from(agg.entries())
    .map(([nome, e]) => ({ nome, cotacoes: e.cots.size, pedidos: e.pedidos, total: Math.round(e.total * 100) / 100 }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
}

function safeFile(name: string) {
  return name.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 60);
}

/* ============== EXCEL ============== */
export function exportCotacaoToExcel(
  meta: ExportCotacaoMeta,
  rows: ExportRow[],
  pedidos: ExportPedidoForn[]
) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Resumo
  const resumoData = [
    ["Compra360 — Relatório de Cotação"],
    [],
    ["Cotação", meta.nome],
    ["Criada em", formatDateTime(meta.created_at)],
    ["Finalizada em", meta.finalizada_at ? formatDateTime(meta.finalizada_at) : "—"],
    ["Status", meta.status],
    ["Unidade", meta.loja_nome || "—"],
    ["Produtos", meta.produtos_count],
    ["Fornecedores que responderam", meta.fornecedores_count],
    [ROTULO_TOTAL_COMPRADO, meta.total_pedido ?? SEM_PEDIDO_ENVIADO],
    [],
    [ROTULO_REFERENCIA],
    ["Produto", "Embalagem", "Fator", "Qtd", "Fornecedor com menor preço", "Menor preço un.", "Total (referência)"],
    ...rows.map((r) => [
      r.nome,
      r.embalagem,
      r.fator,
      r.qtd,
      r.fornecedor,
      r.precoUnit ?? "—",
      r.total ?? "—",
    ]),
    [],
    ["", "", "", "", "", "TOTAL PELO MENOR PREÇO (REFERÊNCIA)", rows.reduce((a, r) => a + (r.total || 0), 0)],
  ];
  const wsResumo = XLSX.utils.aoa_to_sheet(resumoData);
  wsResumo["!cols"] = [{ wch: 36 }, { wch: 14 }, { wch: 8 }, { wch: 8 }, { wch: 28 }, { wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsResumo, "Resumo");

  // Sheet 2: Pedidos enviados por fornecedor; Sheet 3: grupos teóricos (referência)
  const grupos = separarGrupos(pedidos);
  const folhaGrupos = (lista: ExportPedidoForn[], titulo: string, rotuloTotal: string, nome: string) => {
    if (!lista.length) return;
    const data: any[][] = [[titulo], [], ["Fornecedor", "Produto", "Embalagem", "Qtd", "Preço un.", "Total"]];
    for (const g of lista) {
      if (g.itensEstimados) data.push([g.fornecedor, NOTA_ITENS_ESTIMADOS]);
      for (const it of g.itens) {
        data.push(g.itensEstimados
          ? [g.fornecedor, it.nome, it.embalagem, it.qtd, "—", "—"]
          : [g.fornecedor, it.nome, it.embalagem, it.qtd, it.precoUnit ?? "—", it.total ?? "—"]);
      }
      data.push(["", "", "", "", `${rotuloTotal} ${g.fornecedor}`, g.total]);
      data.push([]);
    }
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws["!cols"] = [{ wch: 24 }, { wch: 36 }, { wch: 14 }, { wch: 8 }, { wch: 14 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, nome);
  };
  folhaGrupos(grupos.enviados, `Pedidos enviados — ${ROTULO_TOTAL_COMPRADO.toLowerCase()}: ${textoTotalComprado(meta.total_pedido)}`, "Valor do pedido", "Pedidos por fornecedor");
  folhaGrupos(grupos.referencia, ROTULO_REFERENCIA, "Subtotal (referência)", "Menores preços (referência)");

  // Sheet: Itens sem preço (nenhum fornecedor cotou)
  const semPreco = rows.filter((r) => r.precoUnit == null);
  if (semPreco.length) {
    const data: any[][] = [
      ["Itens sem preço — nenhum fornecedor informou preço, não entraram em nenhum pedido"],
      [],
      ["Item", "Embalagem", "Fator", "Quantidade"],
      ...semPreco.map((r) => [r.nome, r.embalagem, r.fator, r.qtd]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws["!cols"] = [{ wch: 40 }, { wch: 14 }, { wch: 8 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws, "Itens sem preço");
  }

  // Sheet 3: Todos os preços

  const precosData: any[][] = [["Produto", "Fornecedor", "Preço", "Menor preço?"]];
  for (const r of rows) {
    if (!r.allPrecos.length) {
      precosData.push([r.nome, "—", "—", ""]);
      continue;
    }
    r.allPrecos.forEach((p, idx) => {
      precosData.push([r.nome, p.fornecedores?.nome || "—", Number(p.preco), idx === 0 ? "Sim" : ""]);
    });
  }
  const wsPrecos = XLSX.utils.aoa_to_sheet(precosData);
  wsPrecos["!cols"] = [{ wch: 36 }, { wch: 28 }, { wch: 14 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, wsPrecos, "Todos os preços");

  XLSX.writeFile(wb, `${safeFile(meta.nome)}_compra360.xlsx`);
}

/* ============== PDF ============== */
export async function exportCotacaoToPdf(
  meta: ExportCotacaoMeta,
  rows: ExportRow[],
  pedidos: ExportPedidoForn[]
) {
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const grupos = separarGrupos(pedidos);
  const logo = await loadLogoOtimizado();

  // Cabeçalho com a marca recortada e em resolução adequada para impressão.
  if (logo) {
    try {
      const largura = 132;
      const altura = Math.min(46, largura / logo.proporcao);
      doc.addImage(logo.dataUrl, "PNG", 36, 28, largura, altura, undefined, "FAST");
    } catch {
      // O relatório continua legível mesmo se a imagem não puder ser incorporada.
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(35, 45, 65);
  doc.text("Relatório de Cotação", pageW - 36, 48, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(105);
  doc.text(`Gerado em ${formatDateTime(new Date().toISOString())}`, pageW - 36, 64, { align: "right" });
  doc.setDrawColor(42, 166, 91);
  doc.setLineWidth(1.5);
  doc.line(36, 84, pageW - 36, 84);

  let y = 108;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(25);
  const nomeLinhas = doc.splitTextToSize(meta.nome, pageW - 72);
  doc.text(nomeLinhas, 36, y);
  y += nomeLinhas.length * 16 + 2;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(85);
  const lineA = [
    `Criada em: ${formatDateTime(meta.created_at)}`,
    meta.finalizada_at ? `Finalizada em: ${formatDateTime(meta.finalizada_at)}` : null,
    `Status: ${meta.status}`,
    meta.loja_nome ? `Unidade: ${meta.loja_nome}` : null,
  ].filter(Boolean).join("  ·  ");
  const lineB = [
    `Produtos: ${meta.produtos_count}`,
    `Fornecedores que responderam: ${meta.fornecedores_count}`,
    `Fornecedores com pedido enviado: ${grupos.enviados.length}`,
  ].join("  ·  ");
  const wrappedA = doc.splitTextToSize(lineA, pageW - 72);
  const wrappedB = doc.splitTextToSize(lineB, pageW - 72);
  doc.text(wrappedA, 36, y);
  y += wrappedA.length * 11;
  doc.text(wrappedB, 36, y);
  y += wrappedB.length * 11 + 12;

  // O total usa exclusivamente o valor aprovado dos pedidos enviados.
  const temPedido = meta.total_pedido != null;
  doc.setFillColor(...(temPedido ? [237, 248, 241] : [244, 245, 247]) as [number, number, number]);
  doc.roundedRect(36, y, pageW - 72, 46, 6, 6, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...(temPedido ? [32, 112, 65] : [95, 100, 110]) as [number, number, number]);
  doc.text(temPedido ? ROTULO_TOTAL_COMPRADO.toUpperCase() : "COMPRAS REGISTRADAS", 48, y + 15);
  doc.setFontSize(temPedido ? 16 : 12);
  doc.text(temPedido ? formatBRL(meta.total_pedido!) : SEM_PEDIDO_ENVIADO, 48, y + 34);
  y += 46;

  const cursorAtual = () => ((doc as any).lastAutoTable?.finalY ?? y) + 18;
  const garantirEspaco = (cursor: number, necessario = 100) => {
    if (cursor + necessario <= pageH - 44) return cursor;
    doc.addPage();
    return 42;
  };
  const quantidadePdf = (it: ExportRow) => [
    `${it.qtd} × ${it.embalagem}`,
    `Fator: ${it.fator} · ${it.qtd * it.fator} ${it.qtd * it.fator === 1 ? "unidade" : "unidades"}`,
  ].join("\n");

  // Pedidos enviados por fornecedor e, à parte, os grupos teóricos de referência.
  const secao = (lista: ExportPedidoForn[], titulo: string, cor: [number, number, number]) => {
    if (!lista.length) return;
    let cursor = garantirEspaco(cursorAtual(), 86);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(35, 45, 65);
    const tituloLinhas = doc.splitTextToSize(titulo, pageW - 72);
    doc.text(tituloLinhas, 36, cursor);
    cursor += tituloLinhas.length * 12;

    for (const g of lista) {
      cursor = garantirEspaco(cursor, 170);
      const fornecedor = `${g.fornecedor}${!g.referencia && g.numero ? ` · Pedido #${g.numero}` : ""}`;
      autoTable(doc, {
        startY: cursor + 6,
        head: [
          [
            { content: fornecedor, colSpan: 3 },
            { content: `${g.referencia ? "Subtotal" : "Total do pedido"}\n${formatBRL(g.total)}` },
          ],
          ["Produto", "Quantidade", "Preço unitário", "Subtotal"],
        ],
        body: [
          ...(g.itensEstimados ? [[{ content: NOTA_ITENS_ESTIMADOS, colSpan: 4, styles: { fontStyle: "italic" as const, textColor: 110 } }]] : []),
          ...g.itens.map((it) => [
            it.nome,
            quantidadePdf(it),
            !g.itensEstimados && it.precoUnit != null ? formatBRL(it.precoUnit) : "—",
            !g.itensEstimados && it.total != null ? formatBRL(it.total) : "—",
          ]),
        ] as any,
        styles: {
          fontSize: 8.2,
          cellPadding: 4,
          valign: "top",
          lineColor: [224, 228, 234],
          lineWidth: 0.4,
        },
        headStyles: { fillColor: cor, textColor: 255, fontStyle: "bold" },
        alternateRowStyles: { fillColor: [249, 250, 252] },
        columnStyles: {
          0: { cellWidth: 244 },
          1: { cellWidth: 100 },
          2: { cellWidth: 84, halign: "right" },
          3: { halign: "right" },
        },
        margin: { left: 36, right: 36, top: 42, bottom: 44 },
        rowPageBreak: "avoid",
        showHead: "everyPage",
        didParseCell: (data) => {
          if (data.section === "head" && data.row.index === 0 && data.column.index === 3) {
            data.cell.styles.halign = "right";
          }
          if (data.section === "head" && data.row.index === 1) {
            data.cell.styles.fillColor = [232, 237, 244];
            data.cell.styles.textColor = [45, 55, 75];
            data.cell.styles.fontSize = 7.5;
          }
        },
      });
      cursor = (doc as any).lastAutoTable.finalY + 14;
    }
  };
  secao(grupos.enviados, "Pedidos por fornecedor", [48, 83, 113]);
  secao(grupos.referencia, ROTULO_REFERENCIA, [115, 120, 130]);

  // Itens sem preço
  const semPrecoPdf = rows.filter((r) => r.precoUnit == null);
  if (semPrecoPdf.length) {
    let cursor = garantirEspaco(cursorAtual(), 110);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(35, 45, 65);
    doc.text(`Itens sem preço (${semPrecoPdf.length})`, 36, cursor);
    cursor += 13;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(105);
    doc.text(
      "Nenhum fornecedor informou preço para estes itens, então eles não entraram em nenhum pedido.",
      36,
      cursor,
      { maxWidth: pageW - 72 },
    );
    doc.setTextColor(0);
    autoTable(doc, {
      startY: cursor + 9,
      head: [["Produto", "Embalagem", "Fator", "Quantidade"]],
      body: semPrecoPdf.map((r) => [r.nome, r.embalagem, `×${r.fator}`, String(r.qtd)]),
      styles: { fontSize: 8.5, cellPadding: 4 },
      headStyles: { fillColor: [150, 70, 40], textColor: 255 },
      columnStyles: { 0: { cellWidth: 300 }, 2: { halign: "center" }, 3: { halign: "center" } },
      margin: { left: 36, right: 36, top: 42, bottom: 44 },
      rowPageBreak: "avoid",
      showHead: "everyPage",
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(225);
    doc.setLineWidth(0.5);
    doc.line(36, pageH - 32, pageW - 36, pageH - 32);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(130);
    const rodape = doc.splitTextToSize(`Compra360 · ${meta.nome}`, pageW - 150)[0];
    doc.text(rodape, 36, pageH - 17);
    doc.text(`Página ${i}/${pageCount}`, pageW - 36, pageH - 17, { align: "right" });
  }

  doc.save(`${safeFile(meta.nome)}_compra360.pdf`);
}

/* ============== PRINT ============== */
export function printCotacao(
  meta: ExportCotacaoMeta,
  rows: ExportRow[],
  pedidos: ExportPedidoForn[]
) {
  const w = window.open("", "_blank", "width=900,height=700");
  if (!w) return;

  const grupos = separarGrupos(pedidos);
  const gruposHtml = (lista: ExportPedidoForn[]) => lista.map((g) => `
    <div class="pf">
      <div class="pf-h"><span>${escapeHtml(g.fornecedor)}</span><span class="mono b">${formatBRL(g.total)}</span></div>
      ${g.itensEstimados ? `<div class="meta">${NOTA_ITENS_ESTIMADOS}</div>` : ""}
      <ul>${g.itens.map((it) => `<li><span>${escapeHtml(it.nome)} <small>(${it.qtd})</small></span><span class="mono">${g.itensEstimados ? "" : formatBRL(it.total || 0)}</span></li>`).join("")}</ul>
    </div>`).join("");
  const pedidosHtml = gruposHtml(grupos.enviados);
  const referenciaHtml = gruposHtml(grupos.referencia);

  const semPrecoPrint = rows.filter((r) => r.precoUnit == null);
  const semPrecoHtml = semPrecoPrint.map((r) => `
    <tr>
      <td>${escapeHtml(r.nome)}</td>
      <td class="c">${escapeHtml(r.embalagem)}</td>
      <td class="c">×${r.fator}</td>
      <td class="c">${r.qtd}</td>
    </tr>`).join("");


  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/>
<title>${escapeHtml(meta.nome)} — Compra360</title>
<style>
  *{box-sizing:border-box}
  body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#111;margin:24px;font-size:12px}
  header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #28324b;padding-bottom:10px;margin-bottom:14px}
  header img{height:34px}
  h1{font-size:18px;margin:0}
  .meta{color:#555;font-size:11px;margin-top:4px}
  h2{font-size:13px;margin:18px 0 6px;text-transform:uppercase;letter-spacing:.04em;color:#28324b}
  table{width:100%;border-collapse:collapse;font-size:11px}
  th,td{border:1px solid #ddd;padding:5px 7px;text-align:left;vertical-align:top}
  th{background:#28324b;color:#fff;font-weight:600}
  .c{text-align:center}.r{text-align:right}.b{font-weight:700}.mono{font-family:ui-monospace,Menlo,Consolas,monospace}
  tfoot td{background:#f0f0f5;font-weight:700}
  .pf{border:1px solid #ddd;border-radius:6px;padding:8px 10px;margin:8px 0;page-break-inside:avoid}
  .pf-h{display:flex;justify-content:space-between;font-weight:700;border-bottom:1px solid #eee;padding-bottom:4px;margin-bottom:4px}
  .pf ul{list-style:none;padding:0;margin:0}
  .pf li{display:flex;justify-content:space-between;padding:2px 0;color:#444}
  small{color:#888}
  @media print{body{margin:14mm}}
</style></head>
<body>
  <header>
    <div><img src="${LOGO_URL}" alt="Compra360"/></div>
    <div style="text-align:right">
      <h1>Relatório de Cotação</h1>
      <div class="meta">Gerado em ${formatDateTime(new Date().toISOString())}</div>
    </div>
  </header>
  <h1 style="font-size:15px;margin:0">${escapeHtml(meta.nome)}</h1>
  <div class="meta">
    Criada em: ${formatDateTime(meta.created_at)}${meta.finalizada_at ? ` · Finalizada em: ${formatDateTime(meta.finalizada_at)}` : ""} · Status: ${escapeHtml(meta.status)}
    ${meta.loja_nome ? ` · Unidade: ${escapeHtml(meta.loja_nome)}` : ""}
    · Produtos: ${meta.produtos_count} · Fornecedores: ${meta.fornecedores_count}
    · <b>${meta.total_pedido != null ? `${ROTULO_TOTAL_COMPRADO}: ${formatBRL(meta.total_pedido)}` : SEM_PEDIDO_ENVIADO}</b>
  </div>

  ${grupos.enviados.length ? `<h2>Pedidos por fornecedor</h2>${pedidosHtml}` : ""}
  ${grupos.referencia.length ? `<h2>${escapeHtml(ROTULO_REFERENCIA)}</h2>${referenciaHtml}` : ""}

  ${semPrecoPrint.length ? `<h2>Itens sem preço (${semPrecoPrint.length})</h2>
  <div class="meta" style="margin-bottom:6px">Nenhum fornecedor informou preço para estes itens, então eles não entraram em nenhum pedido.</div>
  <table>
    <thead><tr><th>Item</th><th>Embal.</th><th>Fator</th><th>Qtd</th></tr></thead>
    <tbody>${semPrecoHtml}</tbody>
  </table>` : ""}


  <script>window.onload=()=>{setTimeout(()=>window.print(),300)}</script>
</body></html>`);
  w.document.close();
}

function escapeHtml(s: string) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!)
  );
}

/* ============== CONSOLIDATED EXPORT (multi-cotação) ============== */

export interface ConsolidatedCotacao {
  meta: ExportCotacaoMeta;
  rows: ExportRow[];
  pedidos: ExportPedidoForn[];
}

export interface ConsolidatedSummary {
  /** Display label, e.g. "Últimos 30 dias" or "12/04/2025 → 02/05/2025". */
  periodoLabel: string;
  /** Optional store filter label. */
  lojaLabel?: string | null;
  totalGeral: number;
  totalCotacoes: number;
  totalProdutos: number;
  totalFornecedores: number;
}

export function exportConsolidadoToExcel(
  summary: ConsolidatedSummary,
  cotacoes: ConsolidatedCotacao[]
) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Resumo geral
  const resumo: any[][] = [
    ["Compra360 — Relatório Consolidado de Cotações"],
    [],
    ["Período", summary.periodoLabel],
    ["Loja", summary.lojaLabel || "Todas"],
    ["Total de cotações", summary.totalCotacoes],
    ["Total de produtos (linhas)", summary.totalProdutos],
    ["Fornecedores com pedido enviado", summary.totalFornecedores],
    [ROTULO_TOTAL_COMPRADO, summary.totalGeral],
    [],
    ["Cotação", "Data", "Status", "Loja", "Produtos", "Fornecedores que responderam", ROTULO_TOTAL_COMPRADO],
    ...cotacoes.map((c) => [
      c.meta.nome,
      formatDateTime(c.meta.created_at),
      c.meta.status,
      c.meta.loja_nome || "—",
      c.meta.produtos_count,
      c.meta.fornecedores_count,
      c.meta.total_pedido ?? SEM_PEDIDO_ENVIADO,
    ]),
    [],
    ["", "", "", "", "", "TOTAL DOS PEDIDOS ENVIADOS", summary.totalGeral],
  ];
  const wsResumo = XLSX.utils.aoa_to_sheet(resumo);
  wsResumo["!cols"] = [
    { wch: 30 },
    { wch: 18 },
    { wch: 12 },
    { wch: 22 },
    { wch: 10 },
    { wch: 12 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsResumo, "Resumo Consolidado");

  // Sheet 2: Itens detalhados (todas cotações)
  const itens: any[][] = [
    [ROTULO_REFERENCIA],
    ["Cotação", "Data", "Produto", "Embalagem", "Fator", "Qtd", "Fornecedor com menor preço", "Menor preço un.", "Total (referência)"],
  ];
  for (const c of cotacoes) {
    for (const r of c.rows) {
      itens.push([
        c.meta.nome,
        formatDateTime(c.meta.created_at),
        r.nome,
        r.embalagem,
        r.fator,
        r.qtd,
        r.fornecedor,
        r.precoUnit ?? "—",
        r.total ?? "—",
      ]);
    }
  }
  const wsItens = XLSX.utils.aoa_to_sheet(itens);
  wsItens["!cols"] = [
    { wch: 28 }, { wch: 18 }, { wch: 36 }, { wch: 12 }, { wch: 6 },
    { wch: 8 }, { wch: 24 }, { wch: 12 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsItens, "Itens Detalhados");

  // Sheet 3: Total comprado por fornecedor (só pedidos enviados)
  const fornData: any[][] = [["Fornecedor", "Cotações", "Pedidos enviados", "Total comprado"]];
  for (const f of totalPorFornecedor(cotacoes)) fornData.push([f.nome, f.cotacoes, f.pedidos, f.total]);
  const wsForn = XLSX.utils.aoa_to_sheet(fornData);
  wsForn["!cols"] = [{ wch: 28 }, { wch: 12 }, { wch: 16 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsForn, "Por Fornecedor");

  XLSX.writeFile(
    wb,
    `consolidado_${summary.totalCotacoes}cotacoes_compra360.xlsx`
  );
}

export async function exportConsolidadoToPdf(
  summary: ConsolidatedSummary,
  cotacoes: ConsolidatedCotacao[]
) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const logo = await loadLogoDataUrl();

  // Header
  let y = 36;
  if (logo) {
    try {
      doc.addImage(logo, "PNG", 36, y, 90, 28, undefined, "FAST");
    } catch {
      // ignore
    }
  }
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("Relatório Consolidado", pageW - 36, y + 14, { align: "right" });
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(110);
  doc.text(`Gerado em ${formatDateTime(new Date().toISOString())}`, pageW - 36, y + 28, { align: "right" });
  doc.setTextColor(0);

  y += 56;
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text(`Período: ${summary.periodoLabel}`, 36, y);
  y += 14;
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(90);
  const summaryA = `Loja: ${summary.lojaLabel || "Todas"}`;
  const summaryB = [
    `Cotações: ${summary.totalCotacoes}`,
    `Produtos: ${summary.totalProdutos}`,
    `Fornecedores com pedido enviado: ${summary.totalFornecedores}`,
  ].join("  ·  ");
  const summaryC = `${ROTULO_TOTAL_COMPRADO}: ${formatBRL(summary.totalGeral)}`;
  doc.text(summaryA, 36, y);
  y += 11;
  doc.text(summaryB, 36, y);
  y += 11;
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0);
  doc.text(summaryC, 36, y);
  y += 12;
  doc.setFont("helvetica", "normal");

  // Cotação summary table
  autoTable(doc, {
    startY: y,
    head: [["Cotação", "Data", "Status", "Loja", "Prod.", "Forn.", "Pedidos enviados"]],
    body: cotacoes.map((c) => [
      c.meta.nome,
      formatDateTime(c.meta.created_at),
      c.meta.status,
      c.meta.loja_nome || "—",
      String(c.meta.produtos_count),
      String(c.meta.fornecedores_count),
      textoTotalComprado(c.meta.total_pedido),
    ]),
    foot: [["", "", "", "", "", "TOTAL", formatBRL(summary.totalGeral)]],
    styles: { fontSize: 8, cellPadding: 3.5 },
    headStyles: { fillColor: [40, 50, 75], textColor: 255 },
    footStyles: { fillColor: [240, 240, 245], textColor: 20, fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 130 },
      4: { halign: "center" },
      5: { halign: "center" },
      6: { halign: "right" },
    },
    margin: { left: 36, right: 36 },
  });

  // Por fornecedor (só pedidos enviados)
  const porFornecedor = totalPorFornecedor(cotacoes);
  if (porFornecedor.length > 0) {
    let cursor = (doc as any).lastAutoTable.finalY + 18;
    if (cursor > 700) {
      doc.addPage();
      cursor = 40;
    }
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text("Total comprado por fornecedor", 36, cursor);
    cursor += 6;
    autoTable(doc, {
      startY: cursor + 4,
      head: [["Fornecedor", "Cotações", "Pedidos enviados", "Total comprado"]],
      body: porFornecedor.map((f) => [f.nome, String(f.cotacoes), String(f.pedidos), formatBRL(f.total)]),
      styles: { fontSize: 8.5, cellPadding: 3.5 },
      headStyles: { fillColor: [60, 80, 110], textColor: 255 },
      columnStyles: {
        1: { halign: "center" },
        2: { halign: "center" },
        3: { halign: "right" },
      },
      margin: { left: 36, right: 36 },
    });
  }

  // Page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(140);
    doc.text(
      `Compra360 · Consolidado · Página ${i}/${pageCount}`,
      pageW / 2,
      doc.internal.pageSize.getHeight() - 18,
      { align: "center" }
    );
  }

  doc.save(`consolidado_${summary.totalCotacoes}cotacoes_compra360.pdf`);
}

