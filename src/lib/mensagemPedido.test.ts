import { describe, expect, it } from "vitest";
import { buildMensagemPedido, enderecoSemCidade } from "./mensagemPedido";
import { cabecalhoAtualizado } from "./pedidoItens";

const loja = {
  nome: "BRAND VAREJÃO - SÃO TOMÉ",
  razao_social: "Viquete e Garcia Ltda",
  cnpj: "50.118.649/0001-80",
  inscricao_estadual: "90996017-76",
  endereco: "Av. José Madureira, 472 - SÃO TOMÉ ",
  cidade: "São Tomé",
  uf: "PR",
};

const itens1072 = [
  { produto: "Maionese Hellmanns Pote 500g", embalagem: "CX", quantidade: 8, fator: 12, preco: 7.17, total: 688.32 },
  { produto: "Achocolatado Po Toddy Pote 200g", embalagem: "cx", quantidade: 1, fator: 24, preco: 6.39, total: 153.36 },
  { produto: "Maionese Hellmanns Sache 400g", embalagem: "CX", quantidade: 3, fator: 12, preco: 6.99, total: 251.64 },
  { produto: "Leite Coco Sococo Vidro Tradicional 200ml", embalagem: "CX", quantidade: 1, fator: 24, preco: 5.99, total: 143.76 },
];

const emissao = new Date(2026, 11, 16, 10, 0);
const texto = (opts: Parameters<typeof buildMensagemPedido>[0]) =>
  buildMensagemPedido({ emissao, ...opts }).replace(/\u00a0/g, " ");

const MODELO_1072 = `*COMPRA360 | PEDIDO Nº 1072*

Fornecedor: ATACADÃO
Emissão: 16/12/2026
Pagamento: 21 dias

────────────────
*DADOS PARA FATURAMENTO*

*Brand Varejão - São Tomé*
Viquete e Garcia Ltda
CNPJ: 50.118.649/0001-80
IE: 90996017-76
Av. José Madureira, 472
São Tomé – PR

────────────────
*ITENS DO PEDIDO*

*01. Achocolatado Po Toddy Pote 200g*
1 CX c/24 (24 un.) × R$ 6,39/un.
Subtotal: *R$ 153,36*

*02. Leite Coco Sococo Vidro Tradicional 200ml*
1 CX c/24 (24 un.) × R$ 5,99/un.
Subtotal: *R$ 143,76*

*03. Maionese Hellmanns Pote 500g*
8 CX c/12 (96 un.) × R$ 7,17/un.
Subtotal: *R$ 688,32*

*04. Maionese Hellmanns Sache 400g*
3 CX c/12 (36 un.) × R$ 6,99/un.
Subtotal: *R$ 251,64*

────────────────
4 itens | 180 unidades

*TOTAL DO PEDIDO: R$ 1.237,08*

Favor confirmar o recebimento e a previsão de entrega.

_Enviado via Compra360_`;

describe("mensagem do pedido no padrão Compra360", () => {
  it("reproduz o modelo aprovado do pedido #1072, linha a linha", () => {
    const msg = texto({ fornecedor: { nome: "ATACADÃO", prazo_pagamento: "21 dias" }, loja, items: itens1072, pedidoNumero: 1072 });
    expect(msg).toBe(MODELO_1072);
  });

  it("não usa emojis, recuos nem separadores longos", () => {
    const msg = texto({ fornecedor: { nome: "ATACADÃO", prazo_pagamento: "21 dias" }, loja, items: itens1072, pedidoNumero: 1072 });
    expect(msg).not.toMatch(/\p{Extended_Pictographic}/u);
    for (const linha of msg.split("\n")) {
      expect(linha).toBe(linha.trim());
      if (linha.startsWith("─")) expect(linha.length).toBeLessThanOrEqual(20);
    }
    expect(msg).not.toContain("\n\n\n");
  });

  it("usa asteriscos somente em pares fechados na mesma linha", () => {
    const msg = texto({ fornecedor: { nome: "ATACADÃO" }, loja, items: itens1072, pedidoNumero: 1072, atualizado: true });
    for (const linha of msg.split("\n")) {
      const qtd = (linha.match(/\*/g) || []).length;
      expect([0, 2]).toContain(qtd);
      if (qtd === 2) expect(linha).toMatch(/^(?:(?:⚠️ |Subtotal: )?\*)\S.*\S\*$/);
    }
  });

  it("pedido atualizado só acrescenta o aviso no início, sem repetir o número", () => {
    const normal = texto({ fornecedor: { nome: "ATACADÃO", prazo_pagamento: "21 dias" }, loja, items: itens1072, pedidoNumero: 1072 });
    const atualizado = texto({ fornecedor: { nome: "ATACADÃO", prazo_pagamento: "21 dias" }, loja, items: itens1072, pedidoNumero: 1072, atualizado: true });
    expect(atualizado).toBe(`⚠️ *PEDIDO ATUALIZADO*\nSubstitui integralmente o envio anterior.\n\n${normal}`);
    expect(atualizado.match(/1072/g)).toHaveLength(1);
    expect(cabecalhoAtualizado(1072)).not.toContain("1072");
  });

  it("mostra o pagamento uma única vez e omite dados que a loja não tem", () => {
    const msg = texto({ fornecedor: { nome: "Fornecedor", prazo_pagamento: "21 dias" }, loja: { nome: "Loja" }, items: [itens1072[0]] });
    expect(msg.match(/21 dias/g)).toHaveLength(1);
    expect(msg).toContain("*DADOS PARA FATURAMENTO*\n\n*Loja*\n\n────────────────");
    expect(msg).not.toMatch(/CNPJ|IE:|CEP|null|undefined/);
    const semLoja = texto({ fornecedor: { nome: "Fornecedor" }, items: [itens1072[0]] });
    expect(semLoja).not.toContain("DADOS PARA FATURAMENTO");
    expect(semLoja).not.toContain("Pagamento");
    expect(semLoja).toContain("*COMPRA360 | PEDIDO DE COMPRA*");
  });

  it("não repete cidade e UF que já estão no endereço cadastrado", () => {
    expect(enderecoSemCidade("Av. José Madureria, 472 - SÃO TOMÉ  - São Tomé - PR", "São Tomé", "PR")).toBe("Av. José Madureria, 472");
    expect(enderecoSemCidade("Av. America, 915, Cianorte/PR", "CIANORTE", "pr")).toBe("Av. America, 915");
    expect(enderecoSemCidade("Rua São Tomé, 10", "São Tomé", "PR")).toBe("Rua São Tomé, 10");
    const msg = texto({ fornecedor: { nome: "F" }, loja: { ...loja, cep: "87220-000" }, items: [itens1072[0]] });
    expect(msg.match(/São Tomé – PR/g)).toHaveLength(1);
    expect(msg).toContain("Av. José Madureira, 472\nSão Tomé – PR | CEP 87220-000");
  });

  it("respeita a unidade em que o preço foi formado", () => {
    const msg = texto({ fornecedor: { nome: "F" }, items: [
      { produto: "Repelente", embalagem: "un", quantidade: 6, fator: 1, preco: 14.87, total: 89.22 },
      { produto: "Acém", embalagem: "kg", quantidade: 12.5, fator: 1, preco: 29.9, total: 373.75 },
      { produto: "Óleo a granel", embalagem: "LT", quantidade: 20, fator: 1, preco: 6.5, total: 130 },
      { produto: "Refrigerante 2L", embalagem: "FD", quantidade: 4, fator: 6, preco: 7.5, total: 180 },
      { produto: "Papel Toalha", embalagem: "PCT", quantidade: 3, preco: 12, total: 36 },
    ] });
    expect(msg).toContain("6 UN × R$ 14,87/un.");
    expect(msg).toContain("12,5 kg × R$ 29,90/kg");
    expect(msg).toContain("20 L × R$ 6,50/L");
    expect(msg).toContain("4 FD c/6 (24 un.) × R$ 7,50/un.");
    expect(msg).toContain("3 PCT × R$ 12,00/pct");
    expect(msg).not.toContain("c/1");
  });

  it("soma unidades só quando todos os itens são contados em unidades", () => {
    const unidade = { produto: "Repelente", embalagem: "un", quantidade: 1, fator: 1, preco: 10, total: 10 };
    const quilo = { produto: "Acém", embalagem: "kg", quantidade: 5, fator: 1, preco: 30, total: 150 };
    expect(texto({ fornecedor: { nome: "F" }, items: [unidade] })).toContain("\n1 item | 1 unidade\n");
    expect(texto({ fornecedor: { nome: "F" }, items: [unidade, itens1072[0]] })).toContain("\n2 itens | 97 unidades\n");
    const misto = texto({ fornecedor: { nome: "F" }, items: [unidade, quilo] });
    expect(misto).toContain("\n2 itens\n");
    expect(misto).not.toContain("unidades");
    expect(misto).toContain("*TOTAL DO PEDIDO: R$ 160,00*");
  });
});
