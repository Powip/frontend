/**
 * FEAT-39 T6 (6.10) — Guías activas como el mockup `guias-activas`:
 * - columna «Tipo» (A/B/C) con la ficha solo en guías desde el corte de T5 (V9: sin el tipo de «Gestionar» de
 *   Liquidaciones); si la ficha no carga, la regla del nombre;
 * - «Costo envío» con «real (liquidado)», «estimado por tarifa», «parcial · faltan N», «cotizado» y «— sin tarifa»;
 * - «Liquidar →» en entregadas o parciales, solo con Finanzas o «Gestionar liquidaciones»;
 * - «Registrar en Shalom (N)» en la fila (V7): abre «Gestionar» ya en Shalom Pro.
 */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { listCourierCards } from "@/features/shipping/shippingService";
import GuiasActivasTab from "../GuiasActivasTab";

const state = {
  guides: [] as Record<string, unknown>[],
  orders: [] as Record<string, unknown>[],
  ops: new Set<string>(["OPS_MANAGE_GUIDES"]),
  perms: new Set<string>(),
};
const details: { props: null | Record<string, unknown> } = { props: null };

jest.mock("@/hooks/useBusinessGuides", () => ({
  useBusinessGuides: () => ({ guides: state.guides, loading: false, error: false, refetch: jest.fn() }),
}));
jest.mock("@/hooks/useBusinessOrders", () => ({
  useBusinessOrders: () => ({ orders: state.orders, loading: false, error: false, refetch: jest.fn() }),
}));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ storeIds: ["store-1"] }) }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "company-1" } }, hasPermission: (p: string) => state.perms.has(p) }),
}));
jest.mock("@/contexts/OperationsRoleContext", () => ({
  useOperationsRole: () => ({ can: (p: string) => state.ops.has(p) }),
  OPS_PERMISSIONS: { MANAGE_GUIDES: "OPS_MANAGE_GUIDES", MANAGE_LIQUIDACIONES: "OPS_MANAGE_LIQUIDACIONES" },
}));
jest.mock("@/features/shipping/shippingService", () => ({ listCourierCards: jest.fn() }));
jest.mock("@/components/modals/GuideDetailsModal", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    details.props = props;
    return props.open ? <div role="dialog">Gestionar {String(props.guideId)}</div> : null;
  },
}));
jest.mock("@/components/olva/send-to-olva/SendGuidesToOlvaModal", () => ({ __esModule: true, default: () => null }));

const AFTER_T5 = "2026-12-05T12:00:00.000Z";
const BEFORE_T5 = "2026-12-03T12:00:00.000Z";
const guide = (n: number, over: Record<string, unknown> = {}) => ({
  id: `g${n}`,
  guideNumber: `GE-${n}`,
  storeId: "store-1",
  status: "APROBADA",
  courierId: "moto",
  courierName: "Moto Juan",
  chargeType: "CONTRA_ENTREGA",
  orderIds: [`o${n}`],
  created_at: AFTER_T5,
  updated_at: AFTER_T5,
  ...over,
});
const card = (id: string, name: string, defaultChargeType: string | null) => ({
  id, name, isActive: true, profile: { defaultChargeType },
});

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return render(<GuiasActivasTab />, { wrapper });
}
const rowOf = (guideNumber: string) => screen.getByText(guideNumber).closest("tr") as HTMLElement;
const typeOf = (guideNumber: string) => within(rowOf(guideNumber)).getByTestId("guide-charge-type");

beforeEach(() => {
  jest.clearAllMocks();
  details.props = null;
  state.ops = new Set(["OPS_MANAGE_GUIDES"]);
  state.perms = new Set();
  state.guides = [];
  state.orders = [];
  jest.mocked(listCourierCards).mockResolvedValue({
    couriers: [card("shalom", "Shalom", "B"), card("moto", "Moto Juan", "C")],
    capabilities: { canManage: false },
  } as never);
});

describe("columna Tipo", () => {
  it("contra entrega → A; prepagada usa la ficha solo desde el corte de T5", async () => {
    state.guides = [
      guide(1),
      guide(2, { courierId: "shalom", courierName: "Shalom", chargeType: "PREPAGADO" }),
      guide(3, { courierId: "shalom", courierName: "Shalom", chargeType: "PREPAGADO", created_at: BEFORE_T5 }),
      // Sin courierId: la ficha se busca por nombre (como ms-courier).
      guide(4, { courierId: null, courierName: "moto juan", chargeType: "CORTESIA" }),
    ];
    renderTab();

    expect(screen.getByRole("columnheader", { name: "Tipo" })).toBeInTheDocument();
    expect(typeOf("GE-1")).toHaveTextContent(/^A$/);
    await waitFor(() => expect(typeOf("GE-2")).toHaveTextContent(/^B$/));
    expect(typeOf("GE-3")).toHaveTextContent(/^C$/); // antes del corte: Shalom → C (regla del nombre)
    expect(typeOf("GE-4")).toHaveTextContent(/^C$/);
  });

  it("antes del corte, la regla del nombre usa el nombre de la ficha (como ms-courier), no el guardado en la guía", async () => {
    state.guides = [guide(6, { courierId: "shalom", courierName: "Agencia S", chargeType: "PREPAGADO", created_at: BEFORE_T5 })];
    renderTab();
    await waitFor(() => expect(typeOf("GE-6")).toHaveTextContent(/^C$/));
  });

  it("si la ficha no carga, el tipo sale por el nombre", async () => {
    jest.mocked(listCourierCards).mockRejectedValue(new Error("403"));
    state.guides = [guide(2, { courierId: "shalom", courierName: "Shalom", chargeType: "PREPAGADO" }), guide(5, { chargeType: "PREPAGADO" })];
    renderTab();

    await waitFor(() => expect(listCourierCards).toHaveBeenCalled());
    expect(typeOf("GE-2")).toHaveTextContent(/^C$/);
    expect(typeOf("GE-5")).toHaveTextContent(/^B$/);
  });
});

describe("costo envío", () => {
  it("etiquetas del mockup y «— sin tarifa» cuando ningún pedido tiene costo", () => {
    state.guides = [
      guide(1, { orderIds: ["real"] }),
      guide(2, { orderIds: ["est"] }),
      guide(3, { orderIds: ["est2", "sin"] }),
      guide(4, { orderIds: ["sin2"] }),
      guide(5, { orderIds: ["sin3"], quotedAmount: "30.00" }),
      guide(6, { orderIds: ["cero"] }),
    ];
    state.orders = [
      { id: "real", shippingCostReal: "5.50" },
      { id: "est", carrierShippingCost: "56.00" },
      { id: "est2", carrierShippingCost: "8.00" },
      { id: "sin", carrierShippingCost: null },
      { id: "sin2", carrierShippingCost: "0" },
      { id: "sin3", carrierShippingCost: null },
      { id: "cero", carrierShippingCost: "0.00", shippingCostSource: "TARIFA" },
    ];
    renderTab();

    const cost = (n: number) => within(rowOf(`GE-${n}`)).getByTestId("guide-shipping-cost");
    expect(cost(1)).toHaveTextContent("S/ 5.50real (liquidado)");
    expect(cost(2)).toHaveTextContent("S/ 56.00estimado por tarifa");
    expect(cost(3)).toHaveTextContent("S/ 8.00parcial · faltan 1");
    expect(cost(4)).toHaveTextContent(/^— sin tarifa$/);
    expect(cost(5)).toHaveTextContent("S/ 30.00cotizado");
    expect(cost(6)).toHaveTextContent("S/ 0.00estimado por tarifa");
  });
});

describe("«Liquidar →»", () => {
  const delivered = () => [guide(1, { status: "ENTREGADA" }), guide(2, { status: "PARCIAL" }), guide(3, { status: "APROBADA" })];

  it.each([
    ["Finanzas", () => state.perms.add("VIEW_FINANCES")],
    ["Gestionar liquidaciones", () => state.ops.add("OPS_MANAGE_LIQUIDACIONES")],
  ])("con %s: en entregadas y parciales, lleva a Liquidaciones con la guía", (_name, grant) => {
    grant();
    state.guides = delivered();
    renderTab();

    expect(within(rowOf("GE-1")).getByRole("link", { name: "Liquidar →" })).toHaveAttribute("href", "/operaciones/liquidaciones?guia=GE-1");
    expect(within(rowOf("GE-2")).getByRole("link", { name: "Liquidar →" })).toHaveAttribute("href", "/operaciones/liquidaciones?guia=GE-2");
    expect(within(rowOf("GE-3")).queryByRole("link", { name: "Liquidar →" })).not.toBeInTheDocument();
  });

  it("sin Finanzas ni «Gestionar liquidaciones» no aparece", () => {
    state.guides = delivered();
    renderTab();
    expect(screen.queryByRole("link", { name: "Liquidar →" })).not.toBeInTheDocument();
  });
});

describe("«Registrar en Shalom (N)» en la fila", () => {
  beforeEach(() => {
    state.guides = [
      guide(1, { courierId: "shalom", courierName: "Shalom", orderIds: ["s1", "s2", "s3", "s4"] }),
      guide(2, { courierId: "shalom", courierName: "Shalom", orderIds: ["s3"] }),
      guide(3, { courierId: "shalom", courierName: "Shalom", status: "CREADA", orderIds: ["s1"] }),
      // Aprobada pero ya entregada, registrada fuera de Powip: no hay nada que registrar (ni que pagar de nuevo).
      guide(4, { courierId: "shalom", courierName: "Shalom", orderIds: ["s4"] }),
    ];
    state.orders = [
      { id: "s1", status: "EN_ENVIO", shalomStatus: null },
      { id: "s2", status: "ASIGNADO_A_GUIA", shalomStatus: "FALLIDO" },
      { id: "s3", status: "EN_ENVIO", shalomStatus: "EXITOSO" },
      { id: "s4", status: "ENTREGADO", shalomStatus: null },
    ];
  });

  it("aparece en aprobadas de Shalom con pedidos que faltan y abre «Gestionar» ya en Shalom Pro", async () => {
    const user = userEvent.setup();
    renderTab();

    expect(within(rowOf("GE-2")).queryByRole("button", { name: /Registrar en Shalom/ })).not.toBeInTheDocument();
    expect(within(rowOf("GE-3")).queryByRole("button", { name: /Registrar en Shalom/ })).not.toBeInTheDocument();
    expect(within(rowOf("GE-4")).queryByRole("button", { name: /Registrar en Shalom/ })).not.toBeInTheDocument();
    await user.click(within(rowOf("GE-1")).getByRole("button", { name: "Registrar en Shalom (2)" }));

    expect(screen.getByRole("dialog")).toHaveTextContent("Gestionar g1");
    expect(details.props).toMatchObject({ open: true, guideId: "g1", initialAction: "shalom" });
  });

  it("«Gestionar» abre el detalle sin posicionarlo en Shalom Pro", async () => {
    const user = userEvent.setup();
    renderTab();

    await user.click(within(rowOf("GE-1")).getByRole("button", { name: /Registrar en Shalom/ }));
    act(() => (details.props!.onClose as () => void)());
    await user.click(within(rowOf("GE-1")).getByRole("button", { name: "Gestionar" }));
    expect(details.props).toMatchObject({ open: true, guideId: "g1", initialAction: undefined });
  });

  it("sin permiso para gestionar guías no aparece", () => {
    state.ops = new Set();
    renderTab();
    expect(screen.queryByRole("button", { name: /Registrar en Shalom/ })).not.toBeInTheDocument();
  });
});
