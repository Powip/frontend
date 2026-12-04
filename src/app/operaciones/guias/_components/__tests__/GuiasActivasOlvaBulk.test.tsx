import { act, render as rtlRender, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import GuiasActivasTab from "../GuiasActivasTab";

// FEAT-39 T6: la pestaña lee las fichas de los couriers con React Query (columna «Tipo»).
function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return rtlRender(ui, { wrapper });
}

const state = {
  guides: [] as Record<string, unknown>[],
  orders: [] as Record<string, unknown>[],
  guidesError: false,
  canManage: true,
  storeIds: ["store-1"],
};
const invalidate = jest.fn();
const modal: { props: null | Record<string, any> } = { props: null };

jest.mock("@/hooks/useBusinessGuides", () => ({
  useBusinessGuides: () => ({ guides: state.guides, loading: false, error: state.guidesError, refetch: jest.fn() }),
}));
jest.mock("@/hooks/useBusinessOrders", () => ({
  useBusinessOrders: () => ({ orders: state.orders, loading: false, error: false, refetch: jest.fn() }),
}));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => invalidate }));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ storeIds: state.storeIds }) }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { company: { id: "company-1" } }, hasPermission: () => false }) }));
jest.mock("@/contexts/OperationsRoleContext", () => ({
  useOperationsRole: () => ({ can: () => state.canManage }),
  OPS_PERMISSIONS: { MANAGE_GUIDES: "OPS_MANAGE_GUIDES", MANAGE_LIQUIDACIONES: "OPS_MANAGE_LIQUIDACIONES" },
}));
jest.mock("@/features/shipping/shippingService", () => ({ listCourierCards: jest.fn().mockResolvedValue({ couriers: [] }) }));
jest.mock("@/components/modals/GuideDetailsModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/olva/send-to-olva/SendGuidesToOlvaModal", () => ({
  __esModule: true,
  default: (props: Record<string, any>) => {
    modal.props = props;
    return props.open ? <div role="dialog">Modal Olva</div> : null;
  },
}));

const guide = (n: number, over: Record<string, unknown> = {}) => ({
  id: `g${n}`,
  guideNumber: `GE-${n}`,
  storeId: "store-1",
  status: "APROBADA",
  courierName: "Olva Courier",
  courierId: "olva-card",
  orderIds: [`o${n}`],
  created_at: `2026-11-${String(30 - n).padStart(2, "0")}T12:00:00.000Z`,
  ...over,
});
const order = (n: number | string, over: Record<string, unknown> = {}) => ({
  id: `o${n}`,
  status: "EN_ENVIO",
  externalTrackingNumber: null,
  created_at: "2026-11-01T12:00:00.000Z",
  ...over,
});
const box = (n: number) => screen.queryByRole("checkbox", { name: `Elegir la guía GE-${n}` });
const bulkButton = () => screen.queryByRole("button", { name: /Registrar en Olva/ });

beforeEach(() => {
  jest.clearAllMocks();
  modal.props = null;
  state.guidesError = false;
  state.canManage = true;
  state.storeIds = ["store-1"];
  state.guides = [guide(1), guide(2)];
  state.orders = [order(1), order(2)];
});

describe("GuiasActivasTab · registro masivo en Olva", () => {
  it("solo deja elegir guías de Olva aprobadas con pedidos por enviar", () => {
    state.guides = [
      guide(1),
      guide(2, { courierName: "Shalom" }),
      guide(3, { status: "CREADA" }),
      guide(4),
      guide(5),
      guide(6, { courierName: "OLVA CURIER" }),
    ];
    state.orders = [
      order(1),
      order(2),
      order(3),
      order(4, { status: "ENTREGADO" }),
      order(5, { externalTrackingNumber: "3223015-26" }),
      order(6),
    ];
    render(<GuiasActivasTab />);

    expect(box(1)).toBeInTheDocument();
    expect(box(6)).toBeInTheDocument();
    for (const n of [2, 3, 4, 5]) expect(box(n)).not.toBeInTheDocument();
  });

  it("sin guías de Olva por enviar la tabla queda como siempre", () => {
    state.guides = [guide(1, { courierName: "Shalom" })];
    render(<GuiasActivasTab />);

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")).toHaveLength(11); // FEAT-39 T6: + «Tipo»
    expect(bulkButton()).not.toBeInTheDocument();
  });

  it("no se ofrece a quien no puede gestionar guías", () => {
    state.canManage = false;
    render(<GuiasActivasTab />);

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("manda solo los pedidos que se pueden enviar de las guías elegidas", async () => {
    state.guides = [guide(1, { orderIds: ["o1", "o9"] }), guide(2), guide(3)];
    state.orders = [order(1), order(9, { status: "ENTREGADO" }), order(2), order(3)];
    const user = userEvent.setup();
    render(<GuiasActivasTab />);

    expect(bulkButton()).not.toBeInTheDocument();
    await user.click(box(1)!);
    await user.click(box(2)!);
    await user.click(screen.getByRole("button", { name: "Registrar en Olva (2)" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(modal.props!.companyId).toBe("company-1");
    // courierId: el modal de varias guías lee la ficha de Olva con él (sin él funciona igual, sin precargar).
    expect(modal.props!.guides).toEqual([
      { id: "g1", orderIds: ["o1"], courierId: "olva-card" },
      { id: "g2", orderIds: ["o2"], courierId: "olva-card" },
    ]);
  });

  it("cuenta una sola vez un pedido que está en dos guías", async () => {
    state.guides = [guide(1), guide(2, { orderIds: ["o1", "o2"] })];
    const user = userEvent.setup();
    render(<GuiasActivasTab />);

    await user.click(box(1)!);
    await user.click(box(2)!);

    expect(screen.getByRole("button", { name: "Registrar en Olva (2)" })).toBeEnabled();
  });

  it("no pasa de 25 pedidos por vez", async () => {
    const ids = Array.from({ length: 26 }, (_, i) => `m${i}`);
    state.guides = [guide(1, { orderIds: ids.map((id) => `o${id}`) })];
    state.orders = ids.map((id) => order(id));
    const user = userEvent.setup();
    render(<GuiasActivasTab />);

    await user.click(box(1)!);

    expect(screen.getByRole("button", { name: "Registrar en Olva (26)" })).toBeDisabled();
    expect(screen.getByText(/hasta 25 pedidos por vez/)).toBeInTheDocument();
  });

  it("olvida lo elegido al cambiar el filtro o la tienda", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<GuiasActivasTab />);

    await user.click(box(1)!);
    await user.type(screen.getByPlaceholderText(/Buscar por N° guía/), "GE");
    expect(bulkButton()).not.toBeInTheDocument();

    await user.click(box(1)!);
    expect(bulkButton()).toBeInTheDocument();
    state.storeIds = ["store-2"];
    rerender(<GuiasActivasTab />);
    expect(bulkButton()).not.toBeInTheDocument();
  });

  it("no pierde los resultados si la lista falla o cambia mientras está abierto", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<GuiasActivasTab />);

    await user.click(box(1)!);
    await user.click(bulkButton()!);
    const sent = modal.props!.guides;

    act(() => modal.props!.onSuccess());
    expect(invalidate).not.toHaveBeenCalled();

    state.guidesError = true;
    rerender(<GuiasActivasTab />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(modal.props!.guides).toBe(sent);

    state.guidesError = false;
    act(() => modal.props!.onClose());
    rerender(<GuiasActivasTab />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(bulkButton()).not.toBeInTheDocument();
  });

  it("cancelar conserva lo elegido y no recarga la lista", async () => {
    const user = userEvent.setup();
    render(<GuiasActivasTab />);

    await user.click(box(1)!);
    await user.click(bulkButton()!);
    act(() => modal.props!.onClose());

    expect(box(1)).toBeChecked();
    expect(bulkButton()).toBeInTheDocument();
    expect(invalidate).not.toHaveBeenCalled();
  });
});
