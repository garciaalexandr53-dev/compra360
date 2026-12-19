/**
 * Conta as respostas que valem para a cotação: só entram fornecedores que
 * continuam participando dela. Os preços de quem foi removido ficam guardados
 * para a readição, mas não contam como resposta ativa.
 */
export function contarRespostasAtivas(
  fornecedoresAtivos: Iterable<string>,
  respondidos: ReadonlySet<string>,
): number {
  let total = 0;
  for (const id of new Set(fornecedoresAtivos)) {
    if (respondidos.has(id)) total += 1;
  }
  return total;
}
