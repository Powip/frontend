/**
 * FEAT-39 T6 (6.7) — «Generar guía» precarga el courier de la venta, en orden: el que manda ms-courier (C2) → las props
 * → el de los pedidos si todos coinciden. Solo si es ofrecible (no operador ni marketplace): precargar mal es peor que
 * no precargar. Con pedidos de couriers distintos no precarga y lo dice. El cobro de la venta nunca viaja al generar.
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { estimateGuide } from "@/features/shipping/shippingService";
import type { GuideEstimate, GuideEstimateInput, GuideSaleOrder } from "@/features/shipping/types";
import CreateGuideModal from "../CreateGuideModal";

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "company", stores: [{ id: "web" }] }, accessToken: "token" }, hasPermission: () => false }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/courierService", () => ({
  fetchCouriers: jest.fn().mockResolvedValue([
    { id: "shalom", name: "Shalom" },
    { id: "olva", name: "Olva Courier" },
    { id: "falabella", name: "Falabella" },
  ]),
}));
jest.mock("@/features/shipping/shippingService", () => ({ estimateGuide: jest.fn() }));

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

type Order = { id: string; courierId?: string | null; courier?: string | null };
const order = (n: number, patch: Partial<Order> = {}) => ({
  id: `o-${n}`, storeId: "web", orderNumber: `ORD-${n}`, clientName: `Cliente ${n}`, address: "Av 1", district: "Trujillo",
  total: 50, pendingPayment: 0, zone: "PROVINCIAS", ...patch,
});
const coverage = (courierId: string, name: string, courierClass: "EMPRESA" | "MARKETPLACE" = "EMPRESA") => ({
  courierId, name, courierClass, integration: null, defaultChargeType: null, model: "FLAT" as const, perUnit: "PACKAGE" as const,
  hasTariff: true, needsTripAmount: false, served: 2, total: 2,
});
const saleOrder = (orderId: string, patch: Partial<GuideSaleOrder> = {}): GuideSaleOrder => ({
  orderId, saleCourierId: "shalom", saleCourierName: "Shalom", deliveryType: "PUNTO_EXTERNO", agencyName: null, agencyId: null,
  district: "Trujillo", region: "PROVINCIA", chargedCents: 1000, shippingRule: "Tarifa fija S/ 10.00", ...patch,
});
function response(input: GuideEstimateInput, t6: Partial<GuideEstimate> = {}): GuideEstimate {
  return {
    day: "2026-12-05",
    couriers: [coverage("shalom", "Shalom"), coverage("olva", "Olva Courier"), coverage("falabella", "Falabella", "MARKETPLACE")],
    operators: [],
    missingOrderIds: [],
    selected: input.courierId
      ? {
          courierId: input.courierId, tariff: null, needsTripAmount: false, tripCents: null, served: 2, total: 2,
          totals: { estimatedCents: 0, operatorCents: 0, chargedCents: 0, marginCents: 0, missing: 0 },
          orders: input.orderIds.map((orderId) => ({ orderId, status: "OK" as const, cents: 800, source: "TARIFA" as const, label: "Tarifa", tariffId: "t", operatorCents: null, chargedCents: 1000 })),
        }
      : null,
    ...t6,
  };
}

function setup(orders: ReturnType<typeof order>[], props: { defaultCourierId?: string; defaultCourierName?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onConfirm = jest.fn().mockResolvedValue(false);
  render(
    <QueryClientProvider client={client}>
      <CreateGuideModal open onClose={jest.fn()} selectedOrders={orders} storeId="web" onConfirm={onConfirm} {...props} />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), onConfirm };
}
const courierCombo = () => screen.getByRole("combobox", { name: "Courier" });

beforeEach(() => jest.mocked(estimateGuide).mockReset());

it("mismo courier en la venta (C2) → lo precarga, aunque el pedido no traiga el courier", async () => {
  jest.mocked(estimateGuide).mockImplementation(async (_c, input) =>
    response(input, { saleCourier: { courierId: "shalom", name: "Shalom" }, saleCouriersMixed: false, orders: [saleOrder("o-1"), saleOrder("o-2")] }),
  );
  setup([order(1), order(2)]);
  await waitFor(() => expect(courierCombo()).toHaveTextContent("Shalom"));
  expect(screen.queryByText(/couriers distintos/)).not.toBeInTheDocument();
});

it("couriers distintos en la venta → no precarga y pide elegir uno, aunque lleguen las props", async () => {
  jest.mocked(estimateGuide).mockImplementation(async (_c, input) =>
    response(input, { saleCourier: null, saleCouriersMixed: true, orders: [saleOrder("o-1"), saleOrder("o-2", { saleCourierId: "olva", saleCourierName: "Olva Courier" })] }),
  );
  setup([order(1, { courierId: "shalom", courier: "Shalom" }), order(2, { courierId: "olva", courier: "Olva Courier" })], { defaultCourierId: "olva" });
  expect(await screen.findByText("Los pedidos tienen couriers distintos en la venta: elige uno")).toBeInTheDocument();
  expect(courierCombo()).toHaveTextContent("Seleccionar courier");
});

it("ms-courier sin T6 (sin saleCourier): precarga por los pedidos, por nombre", async () => {
  jest.mocked(estimateGuide).mockImplementation(async (_c, input) => response(input));
  setup([order(1, { courier: "SHALOM" }), order(2, { courier: "Shalom" })]);
  await waitFor(() => expect(courierCombo()).toHaveTextContent("Shalom"));
});

it("el estimado falla y llegan las props → precarga con las props", async () => {
  jest.mocked(estimateGuide).mockRejectedValue(new Error("503"));
  setup([order(1)], { defaultCourierId: "olva" });
  await waitFor(() => expect(courierCombo()).toHaveTextContent("Olva Courier"));
});

it("el courier de los pedidos es marketplace → no lo precarga ni lo ofrece", async () => {
  jest.mocked(estimateGuide).mockImplementation(async (_c, input) => response(input, { saleCourier: null, saleCouriersMixed: false }));
  const { user } = setup([order(1, { courierId: "falabella", courier: "Falabella" })]);
  await waitFor(() => expect(estimateGuide).toHaveBeenCalled());
  await screen.findByText("Pedidos a incluir (1)");
  expect(courierCombo()).toHaveTextContent("Seleccionar courier");
  await user.click(courierCombo());
  expect(await screen.findByRole("option", { name: /^Shalom/ })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /^Falabella/ })).not.toBeInTheDocument();
});

it("al generar no viaja el cobro de la venta (shippingTotal ni shippingRule)", async () => {
  jest.mocked(estimateGuide).mockImplementation(async (_c, input) =>
    response(input, { saleCourier: { courierId: "shalom", name: "Shalom" }, saleCouriersMixed: false, orders: [saleOrder("o-1")] }),
  );
  const { user, onConfirm } = setup([order(1)]);
  await waitFor(() => expect(courierCombo()).toHaveTextContent("Shalom"));
  await user.click(screen.getByRole("button", { name: /Generar Guía/ }));
  const [[guides]] = onConfirm.mock.calls;
  expect(guides[0]).toMatchObject({ courierId: "shalom", courierName: "Shalom" });
  expect(guides[0]).not.toHaveProperty("shippingTotal");
  expect(guides[0]).not.toHaveProperty("shippingRule");
});
