import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import GuiasActivasTab from "../GuiasActivasTab";

const state = { v23: true, role: "OPERACIONES" };
const modal: { props: null | { orderIds: string[]; onChanged: () => void } } = { props: null };
const guide = (n: number, over: Record<string, unknown> = {}) => ({
  id: `g${n}`, guideNumber: `GE-${n}`, storeId: "s", status: "APROBADA", courierName: "Shalom", orderIds: [`o${n}`],
  created_at: `2026-12-${20 - n}T12:00:00.000Z`, ...over,
});
const guides = [guide(1, { orderIds: ["o1", "o2"] }), guide(2, { orderIds: ["o2", "o3"] }), guide(3, { status: "CREADA" })];

jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: (active: boolean) => active && state.v23 }));
jest.mock("@/hooks/useBusinessGuides", () => ({ useBusinessGuides: () => ({ guides, loading: false, error: false, refetch: jest.fn() }) }));
jest.mock("@/hooks/useBusinessOrders", () => ({ useBusinessOrders: () => ({ orders: [], loading: false, error: false, refetch: jest.fn() }) }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ storeIds: ["s"] }) }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "c" }, user: { role: state.role } }, hasPermission: () => false }),
}));
jest.mock("@/contexts/OperationsRoleContext", () => ({
  useOperationsRole: () => ({ can: () => true }),
  OPS_PERMISSIONS: { MANAGE_GUIDES: "a", MANAGE_LIQUIDACIONES: "b" },
}));
jest.mock("@/features/shipping/shippingService", () => ({ listCourierCards: jest.fn().mockResolvedValue({ couriers: [] }) }));
jest.mock("@/components/modals/GuideDetailsModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/olva/send-to-olva/SendGuidesToOlvaModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/operaciones/estado-manual/CambiarEstadoModal", () => ({
  __esModule: true,
  default: (props: NonNullable<typeof modal.props>) => { modal.props = props; return <div role="dialog" />; },
}));

const open = () => render(<QueryClientProvider client={new QueryClient()}><GuiasActivasTab /></QueryClientProvider>);

beforeEach(() => { state.v23 = true; state.role = "OPERACIONES"; modal.props = null; });

describe("GuiasActivasTab · cambiar estado de varias guías", () => {
  it("marca las aprobadas y manda sus pedidos una sola vez", async () => {
    open();
    expect(screen.queryByRole("checkbox", { name: "Elegir la guía GE-3" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Marcar las 2 guías en camino" }));
    expect(screen.getByText("2 guías marcadas")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cambiar estado" }));
    expect(modal.props!.orderIds).toEqual(["o1", "o2", "o3"]);
    await userEvent.click(screen.getByRole("button", { name: "Quitar marcas" }));
    expect(screen.queryByText("2 guías marcadas")).not.toBeInTheDocument();
  });

  it.each([["sin la versión nueva", false, "OPERACIONES"], ["con rol Ventas", true, "VENTAS"]])("%s la tabla queda como siempre", (_n, v23, role) => {
    state.v23 = v23;
    state.role = role;
    open();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")).toHaveLength(11);
  });
});
