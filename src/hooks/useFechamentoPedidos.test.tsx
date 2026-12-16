import { act, renderHook, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useFechamentoPedidos } from "./useFechamentoPedidos";
import { carregarFechamento, salvarFechamento } from "@/lib/ajustesPedidos";

describe("recuperação do fechamento por cotação", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);
  it("recupera a estratégia e a quantidade ao sair e voltar", () => {
    const estado = { estrategiaId: "consolidado", aplicada: true, ajustes: { produto: { quantidade: 3 } } };
    const primeiro = renderHook(() => useFechamentoPedidos("cot-1"));
    act(() => primeiro.result.current.definir(estado));
    primeiro.unmount();
    const segundo = renderHook(() => useFechamentoPedidos("cot-1"));
    expect(segundo.result.current.fechamento).toEqual(estado);
  });
  it("trocar de loja/cotação nunca expõe ajustes da anterior", () => {
    salvarFechamento("cot-1", { estrategiaId: "consolidado", aplicada: true, ajustes: { produto: { quantidade: 3 } } });
    const { result, rerender } = renderHook(({ id }) => useFechamentoPedidos(id), { initialProps: { id: "cot-1" } });
    rerender({ id: "cot-2" });
    expect(result.current.fechamento.ajustes).toEqual({});
    act(() => result.current.definir({ estrategiaId: "melhor-preco", aplicada: false, ajustes: { outro: { quantidade: 2 } } }));
    expect(carregarFechamento("cot-1").ajustes).toEqual({ produto: { quantidade: 3 } });
    expect(carregarFechamento("cot-2").ajustes).toEqual({ outro: { quantidade: 2 } });
  });
});