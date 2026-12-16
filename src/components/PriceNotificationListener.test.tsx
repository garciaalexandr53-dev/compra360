import { act, cleanup, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PriceNotificationListener from "./PriceNotificationListener";

const mocks = vi.hoisted(() => ({
  callbacks: {} as Record<string, (payload: { new: { fornecedor_id: string } }) => void>,
  toast: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { info: mocks.toast } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: () => {
      const channel = {
        on: (_type: string, filter: { event: string }, callback: typeof mocks.callbacks[string]) => {
          mocks.callbacks[filter.event] = callback;
          return channel;
        },
        subscribe: () => channel,
      };
      return channel;
    },
    removeChannel: vi.fn(),
    from: () => ({ select: () => ({ eq: (_key: string, id: string) => ({ single: async () => ({ data: { nome: id } }) }) }) }),
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mocks.callbacks = {};
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function receivePrices() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["precos"], [{ preco: 10 }]);
  render(<QueryClientProvider client={client}><PriceNotificationListener /></QueryClientProvider>);
  await act(async () => {
    mocks.callbacks.INSERT({ new: { fornecedor_id: "Fornecedor A" } });
    mocks.callbacks.INSERT({ new: { fornecedor_id: "Fornecedor B" } });
    mocks.callbacks.UPDATE({ new: { fornecedor_id: "Fornecedor C" } });
    await vi.advanceTimersByTimeAsync(3000);
  });
  return client;
}

describe("alertas de preços no celular", () => {
  it("mantém os três alertas e invalida preços quando o Android rejeita o construtor", async () => {
    vi.stubGlobal("Notification", Object.assign(vi.fn(() => { throw new TypeError("Illegal constructor"); }), { permission: "granted" }));
    const client = await receivePrices();
    expect(mocks.toast).toHaveBeenCalledTimes(3);
    expect(client.getQueryState(["precos"])?.isInvalidated).toBe(true);
  });

  it("funciona quando o navegador não oferece Notification", async () => {
    vi.stubGlobal("Notification", undefined);
    const client = await receivePrices();
    expect(mocks.toast).toHaveBeenCalledTimes(3);
    expect(client.getQueryState(["precos"])?.isInvalidated).toBe(true);
  });

  it("usa a inscrição ativa para notificar sem o construtor bloqueado no Android", async () => {
    const constructor = vi.fn(() => { throw new TypeError("Illegal constructor"); });
    const showNotification = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("Notification", Object.assign(constructor, { permission: "granted" }));
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: vi.fn().mockResolvedValue({ active: {}, showNotification }) } });
    const client = await receivePrices();
    expect(showNotification).toHaveBeenCalledTimes(3);
    expect(constructor).not.toHaveBeenCalled();
    expect(client.getQueryState(["precos"])?.isInvalidated).toBe(true);
  });

  it("não interrompe os alertas quando a notificação da inscrição falha", async () => {
    vi.stubGlobal("Notification", Object.assign(vi.fn(), { permission: "granted" }));
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: vi.fn().mockResolvedValue({ active: {}, showNotification: vi.fn().mockRejectedValue(new Error("Not allowed")) }) } });
    const client = await receivePrices();
    expect(mocks.toast).toHaveBeenCalledTimes(3);
    expect(client.getQueryState(["precos"])?.isInvalidated).toBe(true);
  });
});