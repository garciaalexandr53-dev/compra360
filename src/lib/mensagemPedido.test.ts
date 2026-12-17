import { describe, expect, it } from "vitest";
import { buildMensagemPedido } from "./mensagemPedido";

const loja = {
  nome: "BRAND VAREJÃO - CIANORTE",
  razao_social: "A G C V MERCADO LTDA",
  cnpj: "05.127.184/0001-79",
  inscricao_estadual: "90260330-10",
  endereco: "Av. America, 915",
  cidade: "Cianorte",
  uf: "PR",
  cep: "87200-000",
};

const itens = [
  { produto: "Detergente Limpol 500ml", embalagem: "cx", quantidade: 2, fator: 24, preco: 2.07, total: 99.36 },
  { produto: "Achocolatado Toddy 750g", embalagem: "CX", quantidade: 1, fator: 12, preco: 14.89, total: 178.68 },
];

const texto = (opts: Parameters<typeof buildMensagemPedido>[0]) => buildMensagemPedido(opts).replace(/\u00a0/g, " ");

describe("mensagem compacta do pedido", () => {
  it("monta cabeçalho comercial e ordena os produtos", () => {
    const msg = texto({ fornecedor: { nome: "MUFFATO MAX", prazo_pagamento: "21 dias" }, loja, items: itens, pedidoNumero: 1059 });
    expect(msg).toContain("📋 *PEDIDO DE COMPRA #1059*");
    expect(msg).toContain("*Comprador:* Brand Varejão - Cianorte (A G C V MERCADO LTDA)");
    expect(msg).toContain("*CNPJ:* 05.127.184/0001-79 | *IE:* 90260330-10");
    expect(msg).toContain("*Endereço:* Av. America, 915 - Cianorte - PR | CEP: 87200-000");
    expect(msg.indexOf("Achocolatado")).toBeLessThan(msg.indexOf("Detergente"));
  });

  it("mostra quantidade, fator, equivalência, preço e subtotal em uma linha", () => {
    const msg = texto({ fornecedor: { nome: "MUFFATO MAX" }, loja, items: itens });
    expect(msg).toContain("1 CX c/12 (12 un) • R$ 14,89 un = *R$ 178,68*");
    expect(msg).toContain("2 CX c/24 (48 un) • R$ 2,07 un = *R$ 99,36*");
    expect(msg).toContain("*2 ITENS* | *TOTAL: R$ 278,04*");
  });

  it("não repete a equivalência quando a embalagem já é unitária", () => {
    const msg = texto({ fornecedor: { nome: "Fornecedor" }, items: [{ produto: "Repelente", embalagem: "un", quantidade: 6, fator: 1, preco: 14.87, total: 89.22 }] });
    expect(msg).toContain("6 UN • R$ 14,87 un = *R$ 89,22*");
    expect(msg).not.toContain("c/1");
    expect(msg).not.toContain("(6 un)");
  });

  it("pede confirmação do recebimento e previsão de entrega", () => {
    const msg = texto({ fornecedor: { nome: "Fornecedor" }, items: [itens[0]] });
    expect(msg).toContain("📌 *Por favor, confirme o recebimento e informe a previsão de entrega.*");
    expect(msg).toContain("_Pedido emitido via Compra360_");
  });

  it("gera o modelo #1072 com os quatro itens e total preservados", () => {
    const msg = texto({ fornecedor: { nome: "ATACADAO", prazo_pagamento: "21 dias" }, pedidoNumero: 1072, items: [
      { produto: "Achocolatado Po Toddy Pote 200g", embalagem: "CX", quantidade: 1, fator: 24, preco: 6.39, total: 153.36 },
      { produto: "Leite Coco Sococo Vidro Tradicional 200ml", embalagem: "CX", quantidade: 1, fator: 24, preco: 5.99, total: 143.76 },
      { produto: "Maionese Hellmanns Pote 500g", embalagem: "CX", quantidade: 8, fator: 12, preco: 7.17, total: 688.32 },
      { produto: "Maionese Hellmanns Sache 400g", embalagem: "CX", quantidade: 3, fator: 12, preco: 6.99, total: 251.64 },
    ] });
    expect(msg).toContain("📋 *PEDIDO DE COMPRA #1072*\n\n");
    expect(msg).toContain("*R$ 153,36*\n\n2. *Leite Coco");
    expect(msg).toContain("8 CX c/12 (96 un) • R$ 7,17 un = *R$ 688,32*");
    expect(msg).toContain("*4 ITENS* | *TOTAL: R$ 1.237,08*");
  });

  it("mostra o prazo de pagamento apenas uma vez no cabeçalho", () => {
    const msg = texto({ fornecedor: { nome: "Fornecedor", prazo_pagamento: "21 dias" }, items: [itens[0]] });
    expect(msg).toContain("*Fornecedor:* Fornecedor | *Prazo:* 21 dias");
    expect(msg.match(/21 dias/g)).toHaveLength(1);
  });

  it("omite dados opcionais sem escrever null ou undefined", () => {
    const msg = texto({ fornecedor: { nome: "Fornecedor" }, loja: { nome: "Loja" }, items: [itens[0]] });
    expect(msg).not.toContain("CNPJ");
    expect(msg).not.toContain("Endereço");
    expect(msg).not.toContain("Condição");
    expect(msg).not.toMatch(/null|undefined/);
  });

  it("avisa quando o pedido substitui um envio anterior", () => {
    const msg = texto({ fornecedor: { nome: "Fornecedor" }, items: [itens[0]], pedidoNumero: 8, atualizado: true });
    expect(msg.split("\n").slice(0, 2)).toEqual([
      "⚠️ *PEDIDO ATUALIZADO #8* — substitui o envio anterior",
      "📋 *PEDIDO DE COMPRA #8*",
    ]);
  });
});
