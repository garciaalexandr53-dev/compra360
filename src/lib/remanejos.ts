// Remanejos feitos no fechamento: itens passados de um fornecedor abaixo do
// mínimo para outro que já tem pedido. A memória é separada por cotação, para
// uma troca nunca valer em outra cotação ou loja.

export interface Remanejo { origem: string; destino: string }
export type Remanejos = Record<string, Remanejo>; // chave: id do item da cotação

const PREFIXO = "remanejos-";

export const chaveRemanejos = (cotacaoId: string) => `${PREFIXO}${cotacaoId}`;

export function carregarRemanejos(cotacaoId?: string | null): Remanejos {
  if (!cotacaoId) return {};
  try {
    const salvo = localStorage.getItem(chaveRemanejos(cotacaoId));
    const dados = salvo ? JSON.parse(salvo) : null;
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) return {};
    const ok: Remanejos = {};
    for (const [cpId, r] of Object.entries(dados as Record<string, any>)) {
      if (r && typeof r.origem === "string" && typeof r.destino === "string") ok[cpId] = { origem: r.origem, destino: r.destino };
    }
    return ok;
  } catch {
    return {};
  }
}

export function salvarRemanejos(cotacaoId: string, remanejos: Remanejos) {
  try {
    if (Object.keys(remanejos).length) localStorage.setItem(chaveRemanejos(cotacaoId), JSON.stringify(remanejos));
    else localStorage.removeItem(chaveRemanejos(cotacaoId));
  } catch { /* sem espaço/privado */ }
}

/** Mapa simples item -> fornecedor de destino. */
export function destinosDosRemanejos(remanejos: Remanejos): Record<string, string> {
  const m: Record<string, string> = {};
  for (const [cpId, r] of Object.entries(remanejos)) m[cpId] = r.destino;
  return m;
}

/** Remove todos os remanejos que saíram de um fornecedor (Desfazer). */
export function semRemanejosDaOrigem(remanejos: Remanejos, origem: string): Remanejos {
  return Object.fromEntries(Object.entries(remanejos).filter(([, r]) => r.origem !== origem));
}
