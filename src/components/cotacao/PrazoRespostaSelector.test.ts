import { afterEach, describe, expect, it, vi } from "vitest";
import { addHoursIsoFromNow, datetimeLocalToIso, isoToDatetimeLocal } from "./PrazoRespostaSelector";

afterEach(() => vi.useRealTimers());
describe("prazo local compartilhado", () => {
  it.each([
    ["2026-12-19T23:30", 4, "2026-12-20T03:30"],
    ["2026-01-31T22:00", 8, "2026-02-01T06:00"],
    ["2026-12-31T23:30", 24, "2027-01-01T23:30"],
    ["2026-12-31T23:30", 48, "2027-01-02T23:30"],
  ])("atalho a partir de %s mantém horário local na virada", (now, hours, expected) => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(now));
    expect(isoToDatetimeLocal(addHoursIsoFromNow(hours))).toBe(expected);
  });
  it.each(["2020-12-31T23:30", "2027-01-01T09:30", "2028-02-29T18:00"])("converte %s sem avançar data", value => {
    expect(isoToDatetimeLocal(datetimeLocalToIso(value))).toBe(value);
    expect(datetimeLocalToIso(value)).toBe(new Date(value).toISOString());
  });
  it("preserva ausência de prazo e rejeita texto inválido", () => {
    expect(datetimeLocalToIso("")).toBeNull();
    expect(datetimeLocalToIso("inválido")).toBeNull();
  });
});
