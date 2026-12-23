/** Unidade comercial e nome da embalagem para os textos do link do fornecedor. */

const norm = (v: string | null | undefined) =>
  (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();

export interface UnidadePreco {
  /** "quilo" | "litro" | "unidade" */
  nome: string;
  /** "Informe o preço por quilo." */
  orientacao: string;
  /** "Confira o valor por quilo." / "Confira o valor unitário." */
  conferir: string;
}

/** Preço é pedido por quilo, litro ou unidade, conforme a unidade do produto. */
export function unidadePreco(embalagem: string | null | undefined): UnidadePreco {
  const e = norm(embalagem);
  const nome = /^(KG|KGS|QUILO|QUILOS|KILO|KILOS)$/.test(e) ? "quilo"
    : /^(L|LT|LTS|LITRO|LITROS)$/.test(e) ? "litro"
    : "unidade";
  return {
    nome,
    orientacao: `Informe o preço por ${nome}.`,
    conferir: nome === "unidade" ? "Confira o valor unitário." : `Confira o valor por ${nome}.`,
  };
}

const EMBALAGENS: Array<[RegExp, string]> = [
  [/^(CX|CXS|CAIXA|CAIXAS)$/, "da caixa"],
  [/^(FD|FDO|FARDO|FARDOS)$/, "do fardo"],
  [/^(PCT|PC|PCTE|PACOTE|PACOTES)$/, "do pacote"],
  [/^(PACK|SIX)$/, "do pack"],
  [/^(DZ|DUZIA|DUZIAS)$/, "da dúzia"],
  [/^(DP|DISPLAY|DISPLAYS)$/, "do display"],
  [/^(SC|SACO|SACOS)$/, "do saco"],
  [/^(GL|GALAO|GALOES)$/, "do galão"],
];

/** "da caixa", "do fardo"… ou "da embalagem" quando a sigla não é conhecida. */
export function nomeEmbalagem(embalagem: string | null | undefined): string {
  const e = norm(embalagem);
  return EMBALAGENS.find(([re]) => re.test(e))?.[1] ?? "da embalagem";
}

/** "Você informou o preço da caixa? Confira o valor unitário." */
export function avisoEmbalagem(embalagem: string | null | undefined): string {
  return `Você informou o preço ${nomeEmbalagem(embalagem)}? ${unidadePreco(embalagem).conferir}`;
}
