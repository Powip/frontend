import { render, screen } from "@testing-library/react";
import GuiasKpiRow, { computeGuideKpis } from "../GuiasKpiRow";

// FEAT-39 T6 (6.10, V8) — KPIs de Guías & Courier: «Sin enviar al courier» (creadas + aprobadas de un courier integrado
// con pedidos sin registrar), «Entregadas» del mes y el costo de envío de las guías del mes (real + estimado, sin
// sumar como 0 lo que falta).

const state = { guides: [] as Record<string, unknown>[], orders: [] as Record<string, unknown>[] };
jest.mock("@/hooks/useBusinessGuides", () => ({
  useBusinessGuides: () => ({ guides: state.guides, loading: false, error: false, retry: jest.fn() }),
}));
jest.mock("@/hooks/useBusinessOrders", () => ({
  useBusinessOrders: () => ({ orders: state.orders, loading: false, error: false, retry: jest.fn() }),
}));

const NOW = new Date("2026-12-15T15:00:00.000Z");
const THIS_MONTH = "2026-12-10T15:00:00.000Z";
const LAST_MONTH = "2026-11-20T15:00:00.000Z";
const guide = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  guideNumber: `GE-${id}`,
  storeId: "s",
  status: "APROBADA",
  courierName: "Moto Juan",
  orderIds: [] as string[],
  created_at: THIS_MONTH,
  updated_at: THIS_MONTH,
  ...over,
});

const guides = [
  guide("creada", { status: "CREADA" }),
  guide("shalom-falta", { courierName: "Shalom", orderIds: ["s1", "s2"] }),
  guide("shalom-ok", { courierName: "Shalom", orderIds: ["s3"] }),
  guide("olva-falta", { courierName: "Olva Courier", orderIds: ["o1"] }),
  guide("moto", { orderIds: ["m1", "m2"] }),
  guide("entregada", { status: "ENTREGADA", orderIds: ["r1"] }),
  guide("entregada-vieja", { status: "ENTREGADA", created_at: LAST_MONTH, updated_at: LAST_MONTH, orderIds: ["v1"] }),
  guide("cancelada", { status: "CANCELADA", orderIds: ["c1"] }),
];
const orders = [
  { id: "s1", status: "EN_ENVIO", shalomStatus: null, carrierShippingCost: "12.00" },
  { id: "s2", shalomStatus: "PENDIENTE", carrierShippingCost: "12.00" },
  { id: "s3", shalomStatus: "EXITOSO", carrierShippingCost: null },
  { id: "o1", status: "EN_ENVIO", externalTrackingNumber: null, carrierShippingCost: "0", shippingCostSource: "TARIFA" },
  { id: "m1", carrierShippingCost: "8.00" },
  { id: "m2", carrierShippingCost: "0" },
  { id: "r1", shippingCostReal: "5.50" },
  { id: "v1", shippingCostReal: "99.00" },
  { id: "c1", carrierShippingCost: "40.00" },
];

describe("computeGuideKpis", () => {
  const kpis = computeGuideKpis(guides as never, orders as never, NOW);

  it("sin enviar al courier = creadas + aprobadas de un courier integrado con pedidos sin registrar", () => {
    expect(kpis.sinAprobar).toBe(1);
    expect(kpis.sinRegistrar).toBe(2); // shalom-falta y olva-falta; shalom-ok ya está registrado y moto no es integrado
  });

  it("un pedido ya entregado sin estado de Shalom (registrado fuera de Powip) no es «sin registrar»", () => {
    const delivered = [guide("g", { courierName: "Shalom", orderIds: ["x"] }), guide("e", { courierName: "EVA", orderIds: ["y"] })];
    const rows = [{ id: "x", status: "ENTREGADO", shalomStatus: null }, { id: "y", status: "ENTREGADO", evaStatus: null }];
    expect(computeGuideKpis(delivered as never, rows as never, NOW).sinRegistrar).toBe(0);
  });

  it("costo: un pedido que está en dos guías del mes se cuenta una vez", () => {
    const twice = [guide("a", { orderIds: ["d1", "d2", "d3"] }), guide("b", { orderIds: ["d2", "d3"], quotedAmount: "30.00" }), guide("c", { orderIds: ["d2", "d4"], quotedAmount: "50.00" })];
    const rows = [{ id: "d1", carrierShippingCost: "8.00" }, { id: "d2", carrierShippingCost: "5.00" }, { id: "d3" }, { id: "d4", carrierShippingCost: "7.00" }];
    const result = computeGuideKpis(twice as never, rows as never, NOW);
    // a: 8 + 5 (d3 falta); b: todos ya contados (su cotizado no se suma); c: solo d4 (sin el cotizado de la guía entera).
    expect(result.costoMes).toBe(20);
    expect(result.costoFaltan).toBe(1);
  });

  it("entregadas del mes (como «Cerradas este mes»)", () => {
    expect(kpis.entregadasMes).toBe(1);
  });

  it("costo: suma las guías creadas en el mes (sin canceladas) y cuenta los pedidos sin costo", () => {
    // 24 (Shalom) + 0 (Olva, tarifa 0) + 8 (moto) + 5.50 (real); s3 y m2 no tienen costo: no suman como 0, faltan 2.
    expect(kpis.costoMes).toBe(37.5);
    expect(kpis.costoFaltan).toBe(2);
  });

  it("guías activas sin cambios (todas menos entregadas y canceladas)", () => {
    expect(kpis.activas).toBe(5);
    expect(kpis.totalGuias).toBe(8);
  });
});

describe("GuiasKpiRow", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ["setTimeout", "setInterval", "queueMicrotask", "nextTick", "setImmediate"] });
    state.guides = guides;
    state.orders = orders;
  });
  afterEach(() => jest.useRealTimers());

  it("muestra los 4 KPIs del mockup con su detalle", () => {
    render(<GuiasKpiRow />);
    const card = (label: string) => screen.getByText(label).closest("div[data-kpi]") as HTMLElement;

    expect(card("Guías activas")).toHaveTextContent("5");
    expect(card("Sin enviar al courier")).toHaveTextContent("3");
    expect(card("Sin enviar al courier")).toHaveTextContent("1 sin aprobar · 2 sin registrar");
    expect(card("Entregadas")).toHaveTextContent("1");
    expect(card("Entregadas")).toHaveTextContent("Este mes");
    expect(card("Costo de envío")).toHaveTextContent("S/ 37.50");
    expect(card("Costo de envío")).toHaveTextContent("real + estimado · faltan 2");
    expect(screen.queryByText("Sin aprobar")).not.toBeInTheDocument();
    expect(screen.queryByText("Cerradas este mes")).not.toBeInTheDocument();
  });

  it("sin pedidos sin costo no dice «faltan»", () => {
    state.guides = [guide("moto", { orderIds: ["m1"] })];
    render(<GuiasKpiRow />);
    const cost = screen.getByText("Costo de envío").closest("div[data-kpi]") as HTMLElement;
    expect(cost).toHaveTextContent("S/ 8.00");
    expect(cost).toHaveTextContent("real + estimado");
    expect(cost).not.toHaveTextContent("faltan");
  });
});
