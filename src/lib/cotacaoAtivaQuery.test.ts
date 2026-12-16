import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Todas as telas dividem a mesma memória ["cotacao-ativa", loja]. Se uma delas buscar
// só parte dos campos, o prazo some do Painel ("Sem prazo definido").
function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.(ts|tsx)$/.test(nome) && !/\.test\./.test(nome) ? [p] : [];
  });
}

describe("consulta da cotação ativa", () => {
  it("busca todos os campos em todas as telas que usam a mesma chave", () => {
    const parciais: string[] = [];
    let total = 0;
    for (const arq of arquivos("src")) {
      const src = readFileSync(arq, "utf8");
      const re = /queryKey: \["cotacao-ativa", [^\]]+\],[\s\S]{0,400}?from\("cotacoes"\)\.select\(("[^"]*")\)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        total++;
        if (m[1] !== '"*"') parciais.push(`${arq}: select(${m[1]})`);
      }
    }
    expect(total).toBeGreaterThan(5);
    expect(parciais).toEqual([]);
  });
});
