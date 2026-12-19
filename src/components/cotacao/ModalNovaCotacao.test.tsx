import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ModalNovaCotacao from "./ModalNovaCotacao";

const fromMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (...args: unknown[]) => fromMock(...args) },
}));

function mockImportCounts(total = 0, recent = 0) {
  const counts = [total, recent];
  const filters: Array<Record<string, unknown>> = [];
  fromMock.mockImplementation(() => {
    const count = counts.shift() ?? 0;
    const current: Record<string, unknown> = {};
    filters.push(current);
    const query: any = {
      select: vi.fn(() => query),
      eq: vi.fn((field: string, value: unknown) => {
        current[field] = value;
        return query;
      }),
      gte: vi.fn((field: string, value: unknown) => {
        current[field] = value;
        return query;
      }),
      then: (resolve: (value: { count: number }) => unknown) => Promise.resolve({ count }).then(resolve),
    };
    return query;
  });
  return filters;
}

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  novaCotacaoOpt: null as "manter" | "manter_precos" | "zerar" | null,
  setNovaCotacaoOpt: vi.fn(),
  onConfirm: vi.fn(),
  lojaId: "loja-a",
};

function renderModal(overrides: Partial<typeof defaultProps> = {}) {
  return render(<ModalNovaCotacao {...defaultProps} {...overrides} />);
}

async function clickStart() {
  const button = await screen.findByRole("button", { name: "Iniciar nova cotação" });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

describe("ModalNovaCotacao", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockImportCounts();
  });

  it("apresenta as três opções e o prazo completo sem alterar o horário padrão", async () => {
    renderModal();

    expect(screen.getByRole("heading", { name: "Nova cotação" })).toBeVisible();
    expect(screen.getByText("A compra concluída permanece no histórico.")).toBeVisible();
    expect(screen.getByRole("radio", { name: /Manter produtos e preços/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Manter apenas os produtos/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Começar com lista nova/ })).toBeInTheDocument();
    expect((screen.getByLabelText("Data e hora limite para resposta") as HTMLInputElement).value).toContain("T18:00");
    expect(await screen.findByRole("button", { name: "Iniciar nova cotação" })).toBeDisabled();
    expect(screen.queryByText("🔄")).not.toBeInTheDocument();
  });

  it("mantém os identificadores das três opções ao selecionar", () => {
    const setNovaCotacaoOpt = vi.fn();
    renderModal({ setNovaCotacaoOpt });

    fireEvent.click(screen.getByRole("radio", { name: /Manter produtos e preços/ }));
    expect(setNovaCotacaoOpt).toHaveBeenLastCalledWith("manter_precos");
    fireEvent.click(screen.getByRole("radio", { name: /Manter apenas os produtos/ }));
    expect(setNovaCotacaoOpt).toHaveBeenLastCalledWith("manter");
    fireEvent.click(screen.getByRole("radio", { name: /Começar com lista nova/ }));
    expect(setNovaCotacaoOpt).toHaveBeenLastCalledWith("zerar");
  });

  it.each(["manter_precos", "manter", "zerar"] as const)("confirma a opção %s com data e horário futuros escolhidos", async (novaCotacaoOpt) => {
    const onConfirm = vi.fn();
    renderModal({ novaCotacaoOpt, onConfirm });

    fireEvent.change(screen.getByLabelText("Data e hora limite para resposta"), { target: { value: "2099-12-31T09:30" } });
    await clickStart();

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    const prazo = new Date(onConfirm.mock.calls[0][0]);
    expect(prazo.getFullYear()).toBe(2099);
    expect(prazo.getMonth()).toBe(11);
    expect(prazo.getDate()).toBe(31);
    expect(prazo.getHours()).toBe(9);
    expect(prazo.getMinutes()).toBe(30);
  });

  it("preserva Sem prazo definido e envia null", async () => {
    const onConfirm = vi.fn();
    renderModal({ novaCotacaoOpt: "manter", onConfirm });

    fireEvent.click(screen.getByLabelText("Sem prazo definido"));
    expect(screen.getByLabelText("Data e hora limite para resposta")).toBeDisabled();
    await clickStart();

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(null));
  });

  it("mantém a proteção da lista nova, com contagem recente isolada pela loja", async () => {
    const filters = mockImportCounts(50, 46);
    const onConfirm = vi.fn();
    renderModal({ novaCotacaoOpt: "zerar", onConfirm });

    await waitFor(() => expect(filters).toHaveLength(2));
    await waitFor(() => expect(filters[1].created_at).toEqual(expect.any(String)));
    fireEvent.click(screen.getByLabelText("Sem prazo definido"));
    await clickStart();

    expect(await screen.findByRole("alert")).toHaveTextContent("46 itens de falta");
    expect(screen.getByRole("alert")).toHaveTextContent("nos últimos 7 dias");
    expect(onConfirm).not.toHaveBeenCalled();
    expect(filters).toHaveLength(2);
    for (const filter of filters) {
      expect(filter.importado).toBe(true);
      expect(filter.loja_id).toBe("loja-a");
    }
    expect(filters[1].created_at).toEqual(expect.any(String));

    fireEvent.click(screen.getByRole("button", { name: "Iniciar lista nova" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("cancela o aviso sem criar a cotação e permite voltar às opções", async () => {
    const filters = mockImportCounts(50, 46);
    const onConfirm = vi.fn();
    renderModal({ novaCotacaoOpt: "zerar", onConfirm });

    await waitFor(() => expect(filters).toHaveLength(2));
    await waitFor(() => expect(filters[1].created_at).toEqual(expect.any(String)));
    fireEvent.click(screen.getByLabelText("Sem prazo definido"));
    await clickStart();
    expect(await screen.findByRole("alert")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: /Começar com lista nova/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Iniciar nova cotação" })).toBeVisible();
  });

  it("não permite confirmar enquanto as contagens de proteção estão pendentes", () => {
    fromMock.mockImplementation(() => {
      const query: any = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        gte: vi.fn(() => query),
        then: () => new Promise(() => {}),
      };
      return query;
    });
    const onConfirm = vi.fn();
    renderModal({ novaCotacaoOpt: "zerar", onConfirm });

    const button = screen.getByRole("button", { name: "Verificando itens..." });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("fecha pelo cancelamento sem executar a criação", () => {
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn();
    renderModal({ novaCotacaoOpt: "manter", onOpenChange, onConfirm });

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it("exige confirmação explícita de prazo vencido sem mudar data", async () => {
    const onConfirm = vi.fn();
    renderModal({ novaCotacaoOpt: "manter", onConfirm });
    fireEvent.change(screen.getByLabelText("Data e hora limite para resposta"), { target: { value: "2020-12-31T23:30" } });
    await clickStart();
    expect(screen.getByText("Prazo já vencido")).toBeVisible();
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Voltar e ajustar" }));
    expect(screen.getByLabelText("Data e hora limite para resposta")).toHaveValue("2020-12-31T23:30");
    await clickStart();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar prazo vencido" }));
    expect(onConfirm).toHaveBeenCalledWith(new Date("2020-12-31T23:30").toISOString());
  });

  it("aplica atalhos e remove Sem prazo definido", () => {
    renderModal({ novaCotacaoOpt: "manter" });
    fireEvent.click(screen.getByLabelText("Sem prazo definido"));
    const before = Date.now();
    fireEvent.click(screen.getByRole("button", { name: "+48h" }));
    expect(screen.getByLabelText("Sem prazo definido")).not.toBeChecked();
    const value = (screen.getByLabelText("Data e hora limite para resposta") as HTMLInputElement).value;
    expect(new Date(value).getTime()).toBeGreaterThan(before + 48 * 3600000 - 60000);
  });

});
