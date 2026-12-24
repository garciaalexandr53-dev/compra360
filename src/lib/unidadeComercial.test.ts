import { describe, expect, it } from "vitest";
import { avisoEmbalagem, unidadePreco } from "./unidadeComercial";
describe("Unidade comercial do link do fornecedor", () => {
  it.each(["KG", " kg ", "Quilo", "QUILOS"])("orienta preço por quilo: %s", (e) => expect(unidadePreco(e).nome).toBe("quilo"));
  it.each(["L", "LT", " litro "])("orienta preço por litro: %s", (e) => expect(unidadePreco(e).nome).toBe("litro"));
  it.each(["CX", "UN", "FD", "PCT", "DP", "DZ"])("não infere peso/volume do nome ou embalagem: %s", (e) => expect(unidadePreco(e).nome).toBe("unidade"));
  it.each([["CX", "da caixa"], ["FD", "do fardo"], ["PCT", "do pacote"], ["DP", "do display"], ["DZ", "da dúzia"]])("aviso usa a embalagem real: %s", (e, nome) => {
    expect(avisoEmbalagem(e)).toBe(`Você informou o preço ${nome}? Confira o valor unitário.`);
  });
});
