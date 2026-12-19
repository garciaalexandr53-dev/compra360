type PrecosEdicao = Record<string, Record<string, string>>;

/** Preserve unsaved fields while accepting new server prices in untouched cells. */
export function preservarPrecosEditados(previous: PrecosEdicao, previousSeed: PrecosEdicao, incoming: PrecosEdicao): PrecosEdicao {
  const next = { ...incoming };
  Object.entries(incoming).forEach(([cpId, values]) => {
    next[cpId] = { ...values };
    Object.keys(values).forEach((fId) => {
      const draft = previous[cpId]?.[fId];
      if (draft !== undefined && draft !== previousSeed[cpId]?.[fId]) next[cpId][fId] = draft;
    });
  });
  return next;
}
