import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useFilaEnvio } from "./useFilaEnvio";

beforeEach(() => localStorage.clear());

describe("useFilaEnvio", () => {
  it("trocar de cotação (outra loja) começa com a fila vazia e voltar recupera a anterior", () => {
    const { result, rerender } = renderHook(({ id }) => useFilaEnvio(id), { initialProps: { id: "cianorte" } });
    act(() => { result.current.marcar("marco", "sent"); result.current.marcar("martins", "sent"); });
    expect(result.current.fila).toEqual({ marco: "sent", martins: "sent" });

    rerender({ id: "sao-tome" });
    expect(result.current.fila).toEqual({});
    act(() => { result.current.marcar("marco", "sent"); });
    expect(result.current.fila).toEqual({ marco: "sent" });

    rerender({ id: "cianorte" });
    expect(result.current.fila).toEqual({ marco: "sent", martins: "sent" });
  });

  it("sair da tela e voltar mantém quem já recebeu o link", () => {
    const primeira = renderHook(() => useFilaEnvio("c1"));
    act(() => { primeira.result.current.marcar("adega", "sent"); });
    primeira.unmount();
    const segunda = renderHook(() => useFilaEnvio("c1"));
    expect(segunda.result.current.fila).toEqual({ adega: "sent" });
  });
});
