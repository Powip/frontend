import { fireEvent, render, screen } from "@testing-library/react";
import type { PauMode, PauSettings } from "@/types/crm";
import { ChannelAccountsCard } from "../AjustesPlanCards";
import { PauNumberMode } from "../PauNumberMode";
import { storeMode } from "../pau";

const mockMutate = jest.fn();
let mockSettings: Partial<PauSettings> | undefined;
let mockIsAdmin = true;

jest.mock("@/hooks/useCrmPau", () => ({
  usePauSettings: () => ({ data: mockSettings }),
  useUpdatePauSettings: () => ({ mutate: mockMutate, isPending: false }),
}));
jest.mock("@/hooks/useCrmMe", () => ({
  useCrmMe: () => ({ isAdmin: mockIsAdmin, stores: [{ id: "kunca", name: "Kunca" }] }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { user: { role: "admin" } } }) }));
jest.mock("@/hooks/useCrmPlan", () => ({
  useChannelAccounts: () => ({
    isLoading: false,
    isError: false,
    data: [
      { id: "a1", channel: "whatsapp", accountId: "num-ventas", name: "Ventas", storeId: "kunca", isActive: true, createdAt: "2026-12-01" },
      { id: "a2", channel: "whatsapp", accountId: "num-postventa", name: "Postventa", storeId: "kunca", isActive: true, createdAt: "2026-12-01" },
    ],
  }),
  useCrmAccess: () => ({ data: undefined }),
  useCrmPlan: () => ({ data: undefined }),
  useUpdateChannelAccount: () => ({ mutate: jest.fn(), isPending: false }),
  useDisconnectChannelAccount: () => ({ mutate: jest.fn(), isPending: false }),
  useReconnectChannelAccount: () => ({ mutate: jest.fn(), isPending: false }),
  useDeleteChannelAccount: () => ({ mutate: jest.fn(), isPending: false }),
  useDismissInboundFailures: () => ({ mutate: jest.fn(), isPending: false }),
}));

/** Negocio con dos números en la misma tienda (Kunca) y un tercero sin modo propio. */
const base = {
  mode: "off" as PauMode,
  storeModes: { kunca: "copilot" as PauMode },
  channelModes: { "num-ventas": "auto" as PauMode, "num-postventa": "off" as PauMode },
};

describe("Modo de Pau por número", () => {
  it("dos números del mismo negocio y tienda con modos distintos: cada chat usa el de su número", () => {
    expect(storeMode(base, "kunca", "num-ventas")).toBe("auto");
    expect(storeMode(base, "kunca", "num-postventa")).toBe("off");
  });

  it("número sin modo propio: usa el de su tienda y, si la tienda no tiene, el general", () => {
    expect(storeMode(base, "kunca", "num-nuevo")).toBe("copilot");
    expect(storeMode(base, "otra", "num-nuevo")).toBe("off");
    expect(storeMode(base, null, "num-nuevo")).toBe("off");
    expect(storeMode({ mode: "auto", storeModes: {} }, "kunca", "num-nuevo")).toBe("auto");
  });

  it("sin número (resumen por tienda) sigue siendo el modo de la tienda", () => {
    expect(storeMode(base, "kunca")).toBe("copilot");
    expect(storeMode(base, "kunca", null)).toBe("copilot");
  });
});

describe("<PauNumberMode />", () => {
  beforeEach(() => {
    mockMutate.mockClear();
    mockIsAdmin = true;
    mockSettings = { ...base, hasProvider: true };
  });

  const renderNew = () =>
    render(<PauNumberMode accountId="num-nuevo" label="Ventas Lima" storeId="kunca" storeName="Kunca" />);

  it("dice a qué número aplica y que sin modo propio usa el de la tienda", () => {
    renderNew();
    const select = screen.getByLabelText("Modo de Pau en Ventas Lima") as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(screen.getByRole("option", { name: "Igual que la tienda Kunca (Copiloto)" })).toBeInTheDocument();
    expect(screen.getByText(/Aplica solo a los chats que entran por Ventas Lima/)).toHaveTextContent(
      "Sin modo propio, usa el de la tienda Kunca.",
    );
  });

  it("guarda el modo solo para ese número", () => {
    renderNew();
    fireEvent.change(screen.getByLabelText("Modo de Pau en Ventas Lima"), { target: { value: "off" } });
    expect(mockMutate).toHaveBeenCalledWith({ channelModes: { "num-nuevo": "off" } }, expect.anything());
  });

  it("«vende sola» pide confirmar antes de guardar", () => {
    renderNew();
    fireEvent.change(screen.getByLabelText("Modo de Pau en Ventas Lima"), { target: { value: "auto" } });
    expect(mockMutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sí, que venda sola" }));
    expect(mockMutate).toHaveBeenCalledWith({ channelModes: { "num-nuevo": "auto" } }, expect.anything());
  });

  it("«Igual que la tienda» quita el modo propio del número", () => {
    render(<PauNumberMode accountId="num-postventa" label="Postventa" storeId="kunca" storeName="Kunca" />);
    const select = screen.getByLabelText("Modo de Pau en Postventa") as HTMLSelectElement;
    expect(select.value).toBe("off");
    fireEvent.change(select, { target: { value: "" } });
    expect(mockMutate).toHaveBeenCalledWith({ channelModes: { "num-postventa": null } }, expect.anything());
  });

  it("sin proveedor de IA solo se puede elegir «Solo CRM»", () => {
    mockSettings = { ...base, hasProvider: false };
    renderNew();
    expect(screen.getByRole("option", { name: "Copiloto" })).toBeDisabled();
    expect(screen.getByRole("option", { name: "Pau vende y cobra" })).toBeDisabled();
    expect(screen.getByRole("option", { name: "Solo CRM" })).not.toBeDisabled();
  });

  it("quien no es administrador ve el modo que aplica, sin poder cambiarlo", () => {
    mockIsAdmin = false;
    render(<PauNumberMode accountId="num-ventas" label="Ventas" storeId="kunca" storeName="Kunca" />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Pau vende y cobra")).toBeInTheDocument();
  });
});

describe("Ajustes › Cuentas conectadas", () => {
  beforeEach(() => {
    mockIsAdmin = true;
    mockSettings = { ...base, hasProvider: true };
  });

  it("cada tarjeta de número trae su propio modo de Pau", () => {
    render(<ChannelAccountsCard />);
    expect((screen.getByLabelText("Modo de Pau en Ventas") as HTMLSelectElement).value).toBe("auto");
    expect((screen.getByLabelText("Modo de Pau en Postventa") as HTMLSelectElement).value).toBe("off");
  });
});
