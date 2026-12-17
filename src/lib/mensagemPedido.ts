import { formatBRL } from "./format";
import { formatNomeLoja } from "./masks";

export interface ItemMensagemPedido {
  produto: string;
  embalagem: string;
  quantidade: number;
  fator?: number;
  preco: number;
  total: number;
}

export interface LojaMensagemPedido {
  nome: string;
  razao_social?: string | null;
  cnpj?: string | null;
  inscricao_estadual?: string | null;
  endereco?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cep?: string | null;
}

interface FornecedorMensagemPedido {
  nome: string;
  prazo_pagamento?: string | null;
}

const DIVISOR = "──────────────────────────";

const quantidade = (valor: number) =>
  Number(valor || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Texto único do pedido enviado pelo botão individual e pela fila de envios. */
export function buildMensagemPedido(opts: {
  fornecedor: FornecedorMensagemPedido;
  loja?: LojaMensagemPedido | null;
  items: ItemMensagemPedido[];
  pedidoNumero?: number | null;
  atualizado?: boolean;
}): string {
  const { fornecedor: f, loja, items, pedidoNumero = null, atualizado = false } = opts;
  const linhas: string[] = [];

  if (atualizado) {
    linhas.push(`⚠️ *PEDIDO ATUALIZADO${pedidoNumero ? ` #${pedidoNumero}` : ""}* — substitui o envio anterior`);
  }
  linhas.push(`📋 *PEDIDO DE COMPRA${pedidoNumero ? ` #${pedidoNumero}` : ""}*`);
  linhas.push("");

  if (loja) {
    const nome = formatNomeLoja(loja.nome);
    const razaoSocial = loja.razao_social?.trim();
    if (nome || razaoSocial) {
      linhas.push(`*Comprador:* ${nome}${razaoSocial ? ` (${razaoSocial})` : ""}`);
      linhas.push("");
    }

    const documentos = [
      loja.cnpj ? `*CNPJ:* ${loja.cnpj}` : "",
      loja.inscricao_estadual ? `*IE:* ${loja.inscricao_estadual}` : "",
    ].filter(Boolean);
    if (documentos.length) linhas.push(documentos.join(" | "), "");

    const cidadeUf = [loja.cidade, loja.uf].filter(Boolean).join(" - ");
    const endereco = [loja.endereco, cidadeUf].filter(Boolean).join(" - ");
    if (endereco || loja.cep) {
      linhas.push(`*Endereço:* ${endereco}${loja.cep ? `${endereco ? " | " : ""}CEP: ${loja.cep}` : ""}`);
      linhas.push("");
    }
  }

  linhas.push(
    `*Fornecedor:* ${f.nome}${f.prazo_pagamento ? ` | *Prazo:* ${f.prazo_pagamento}` : ""}`,
    "",
    DIVISOR,
    "",
  );

  [...items]
    .sort((a, b) => a.produto.localeCompare(b.produto))
    .forEach((it, index) => {
      const fator = Number(it.fator) > 0 ? Number(it.fator) : 1;
      const embalagem = (it.embalagem || "UN").trim().toUpperCase();
      const fatorLabel = fator > 1 ? ` c/${quantidade(fator)}` : "";
      const equivalente = fator > 1 ? ` (${quantidade(it.quantidade * fator)} un)` : "";
      linhas.push(
        `${index + 1}. *${it.produto}*`,
        `   ${quantidade(it.quantidade)} ${embalagem}${fatorLabel}${equivalente} • ${formatBRL(it.preco)} un = *${formatBRL(it.total)}*`,
        "",
      );
    });

  const total = items.reduce((soma, it) => soma + it.total, 0);
  linhas.push(DIVISOR, `*${items.length} ITENS* | *TOTAL: ${formatBRL(total)}*`);
  linhas.push(
    "",
    "📌 *Por favor, confirme o recebimento e informe a previsão de entrega.*",
    "_Pedido emitido via Compra360_",
  );

  return linhas.join("\n");
}
