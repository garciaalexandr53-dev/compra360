// Fila de envio do link da cotação aos fornecedores (WhatsApp).
// A memória é separada por cotação: o que foi enviado em uma cotação nunca
// marca fornecedores de outra (outra loja ou cotação anterior).

export type StatusFila = "pending" | "sent" | "skipped";
export type FilaEnvio = Record<string, StatusFila>;

const PREFIXO = "send-queue-state-";
/** Chave antiga, única para todas as cotações — causava mistura entre elas. */
const CHAVE_ANTIGA = "send-queue-state";

export const chaveFila = (cotacaoId: string) => `${PREFIXO}${cotacaoId}`;

export function carregarFila(cotacaoId?: string | null): FilaEnvio {
  if (!cotacaoId) return {};
  try {
    const salvo = localStorage.getItem(chaveFila(cotacaoId));
    const dados = salvo ? JSON.parse(salvo) : null;
    return dados && typeof dados === "object" && !Array.isArray(dados) ? (dados as FilaEnvio) : {};
  } catch {
    return {};
  }
}

export function salvarFila(cotacaoId: string, fila: FilaEnvio) {
  try { localStorage.setItem(chaveFila(cotacaoId), JSON.stringify(fila)); } catch { /* sem espaço/privado */ }
}

export function removerFilaAntiga() {
  try { localStorage.removeItem(CHAVE_ANTIGA); } catch { /* ignore */ }
}

/** Fornecedor sem registro na fila ainda não recebeu o link. */
export function statusNaFila(fila: FilaEnvio, fornecedorId: string): StatusFila {
  return fila[fornecedorId] ?? "pending";
}

/** O envio só termina quando todos os fornecedores da cotação foram enviados ou pulados. */
export function filaConcluida(fornecedorIds: string[], fila: FilaEnvio): boolean {
  return fornecedorIds.length > 0 && fornecedorIds.every((id) => statusNaFila(fila, id) !== "pending");
}

/**
 * Fornecedores da cotação que ainda não receberam o link.
 * Só aponta pendências quando o envio desta cotação começou neste aparelho
 * (sem registro nenhum não dá para afirmar que alguém ficou sem receber).
 * Quem já respondeu recebeu o link, então nunca entra na lista.
 */
export function faltamReceberLink(
  fornecedorIds: string[],
  fila: FilaEnvio,
  jaResponderam: Set<string> = new Set(),
): string[] {
  const envioIniciado = fornecedorIds.some((id) => fila[id] === "sent" || fila[id] === "skipped");
  if (!envioIniciado) return [];
  return fornecedorIds.filter((id) => statusNaFila(fila, id) === "pending" && !jaResponderam.has(id));
}
