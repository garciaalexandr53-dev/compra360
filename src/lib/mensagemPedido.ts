import { ASSINATURA_MENSAGEM, DIVISOR_MENSAGEM, formatBRL } from "./format";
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

/** Embalagens que já são a própria unidade de venda. */
const UNITARIAS = new Set(["UN", "UND", "UNID", "UNIDADE", "PC", "PÇ"]);
/** Medidas de peso, volume e comprimento: nunca entram na soma de unidades. */
const MEDIDAS: Record<string, string> = {
  KG: "kg", KILO: "kg", QUILO: "kg", G: "g", GR: "g",
  L: "L", LT: "L", LITRO: "L", ML: "ml", M: "m", MT: "m",
};

const quantidade = (valor: number) =>
  Number(valor || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });

const semAcento = (valor: string) =>
  valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const escapar = (valor: string) => valor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Remove cidade e UF repetidas no fim do endereço cadastrado. */
export function enderecoSemCidade(endereco?: string | null, cidade?: string | null, uf?: string | null): string {
  let texto = (endereco || "").normalize("NFC").replace(/\s+/g, " ").trim();
  const repetidos = [cidade, uf].map((v) => (v || "").normalize("NFC").trim()).filter(Boolean);
  let mudou = true;
  while (mudou && texto) {
    mudou = false;
    for (const trecho of repetidos) {
      const achado = new RegExp(`\\s*[-–/,]\\s*${escapar(semAcento(trecho))}\\s*$`).exec(semAcento(texto));
      if (achado) {
        texto = texto.slice(0, achado.index).trim();
        mudou = true;
      }
    }
  }
  return texto.replace(/[\s\-–/,]+$/, "");
}

/** Aviso exclusivo dos pedidos reenviados; o número fica só no cabeçalho principal. */
export function avisoPedidoAtualizado(): string {
  return "⚠️ *PEDIDO ATUALIZADO*\nSubstitui integralmente o envio anterior.";
}

function linhaItem(it: ItemMensagemPedido): { texto: string; unidades: number | null } {
  const fator = Number(it.fator) > 0 ? Number(it.fator) : 1;
  const embalagem = (it.embalagem || "UN").trim().toUpperCase();
  const qtd = quantidade(it.quantidade);
  const preco = formatBRL(it.preco);
  if (fator > 1) {
    const unidades = it.quantidade * fator;
    return { texto: `${qtd} ${embalagem} c/${quantidade(fator)} (${quantidade(unidades)} un.) × ${preco}/un.`, unidades };
  }
  if (UNITARIAS.has(embalagem)) return { texto: `${qtd} UN × ${preco}/un.`, unidades: it.quantidade };
  const medida = MEDIDAS[embalagem];
  if (medida) return { texto: `${qtd} ${medida} × ${preco}/${medida}`, unidades: null };
  // Embalagem sem fator cadastrado: o preço é da própria embalagem.
  return { texto: `${qtd} ${embalagem} × ${preco}/${embalagem.toLowerCase()}`, unidades: null };
}

/** Texto único do pedido enviado pelo botão individual e pela fila de envios. */
export function buildMensagemPedido(opts: {
  fornecedor: FornecedorMensagemPedido;
  loja?: LojaMensagemPedido | null;
  items: ItemMensagemPedido[];
  pedidoNumero?: number | null;
  atualizado?: boolean;
  emissao?: Date;
}): string {
  const { fornecedor: f, loja, items, pedidoNumero = null, atualizado = false, emissao = new Date() } = opts;
  const linhas: string[] = [];

  if (atualizado) linhas.push(avisoPedidoAtualizado(), "");
  linhas.push(`*COMPRA360 | ${pedidoNumero ? `PEDIDO Nº ${pedidoNumero}` : "PEDIDO DE COMPRA"}*`, "");
  linhas.push(`Fornecedor: ${f.nome.trim()}`, `Emissão: ${emissao.toLocaleDateString("pt-BR")}`);
  const pagamento = f.prazo_pagamento?.trim();
  if (pagamento) linhas.push(`Pagamento: ${pagamento}`);

  if (loja) {
    const cidade = formatNomeLoja(loja.cidade);
    const uf = loja.uf?.trim().toUpperCase() || "";
    const cidadeUf = [cidade, uf].filter(Boolean).join(" – ");
    const cep = loja.cep?.trim();
    const faturamento = [
      loja.nome ? `*${formatNomeLoja(loja.nome)}*` : "",
      loja.razao_social?.trim() || "",
      loja.cnpj ? `CNPJ: ${loja.cnpj}` : "",
      loja.inscricao_estadual ? `IE: ${loja.inscricao_estadual}` : "",
      enderecoSemCidade(loja.endereco, loja.cidade, loja.uf),
      [cidadeUf, cep ? `CEP ${cep}` : ""].filter(Boolean).join(" | "),
    ].filter(Boolean);
    if (faturamento.length) linhas.push("", DIVISOR_MENSAGEM, "*DADOS PARA FATURAMENTO*", "", ...faturamento);
  }

  linhas.push("", DIVISOR_MENSAGEM, "*ITENS DO PEDIDO*");

  let unidades: number | null = 0;
  [...items]
    .sort((a, b) => a.produto.localeCompare(b.produto))
    .forEach((it, index) => {
      const linha = linhaItem(it);
      unidades = unidades === null || linha.unidades === null ? null : unidades + linha.unidades;
      linhas.push(
        "",
        `*${String(index + 1).padStart(2, "0")}. ${it.produto.trim()}*`,
        linha.texto,
        `Subtotal: *${formatBRL(it.total)}*`,
      );
    });

  const total = items.reduce((soma, it) => soma + it.total, 0);
  const resumo = [`${items.length} ${items.length === 1 ? "item" : "itens"}`];
  // Só soma quando todos os itens são contados em unidades; kg, litros e caixas sem fator ficam de fora.
  if (unidades !== null && items.length) resumo.push(`${quantidade(unidades)} ${unidades === 1 ? "unidade" : "unidades"}`);
  linhas.push(
    "",
    DIVISOR_MENSAGEM,
    resumo.join(" | "),
    "",
    `*TOTAL DO PEDIDO: ${formatBRL(total)}*`,
    "",
    "Favor confirmar o recebimento e a previsão de entrega.",
    "",
    `_${ASSINATURA_MENSAGEM}_`,
  );

  return linhas.join("\n");
}
