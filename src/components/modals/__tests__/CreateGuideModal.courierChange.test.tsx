/**
 * FEAT-39 T6 (6.7, §12 l.558) — si el courier elegido no es el de la venta, cada pedido avisa: «La venta registró X:
 * el cobro se mantiene en S/ Y; el costo se recalcula con Z.» (Y = lo cobrado en ese pedido).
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
  ]),
}));
jest.mock("@/features/shipping/shippingService", () => ({ estimateGuide: jest.fn() }));

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

const order = (n: number) => ({
  id: `o-${n}`, storeId: "web", orderNumber: `ORD-${n}`, clientName: `Cliente ${n}`, address: "Av 1", district: "Trujillo",
  total: 50, pendingPayment: 0, zone: "PROVINCIAS", courierId: "shalom", courier: "Shalom",
});
const coverage = (courierId: string, name: string) => ({
  courierId, name, courierClass: "EMPRESA" as const, integration: null, defaultChargeType: null, model: "FLAT" as const,
  perUnit: "PACKAGE" as const, hasTariff: true, needsTripAmount: false, served: 2, total: 2,
});
const saleOrder = (orderId: string, chargedCents: number): GuideSaleOrder => ({
  orderId, saleCourierId: "shalom", saleCourierName: "Shalom", deliveryType: "PUNTO_EXTERNO", agencyName: "Shalom — Trujillo Av. España",
  agencyId: "12", district: "Trujillo", region: "PROVINCIA", chargedCents, shippingRule: "Tarifa fija",
});
function response(input: GuideEstimateInput): GuideEstimate {
  return {
    day: "2026-12-05",
    couriers: [coverage("shalom", "Shalom"), coverage("olva", "Olva Courier")],
    operators: [],
    missingOrderIds: [],
    saleCourier: { courierId: "shalom", name: "Shalom" },
    saleCouriersMixed: false,
    orders: [saleOrder("o-1", 1000), saleOrder("o-2", 1500)],
    selected: input.courierId
      ? {
          courierId: input.courierId, tariff: null, needsTripAmount: false, tripCents: null, served: 2, total: 2,
          totals: { estimatedCents: 0, operatorCents: 0, chargedCents: 0, marginCents: 0, missing: 0 },
          orders: input.orderIds.map((orderId, i) => ({
            orderId, status: "OK" as const, cents: 700, source: "TARIFA" as const, label: "Tarifa", tariffId: "t", operatorCents: null,
            chargedCents: i === 0 ? 1000 : 1500,
          })),
        }
      : null,
  };
}

beforeEach(() => {
  jest.mocked(estimateGuide).mockReset().mockImplementation(async (_c, input) => response(input));
});

it("con el courier de la venta no avisa; al cambiarlo avisa por pedido con lo cobrado y el nuevo courier", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CreateGuideModal open onClose={jest.fn()} selectedOrders={[order(1), order(2)]} storeId="web" onConfirm={jest.fn()} />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Courier" })).toHaveTextContent("Shalom"));
  expect(screen.queryByText(/La venta registró/)).not.toBeInTheDocument();

  await user.click(screen.getByRole("combobox", { name: "Courier" }));
  await user.click(await screen.findByRole("option", { name: /^Olva Courier/ }));

  expect(await screen.findByText("La venta registró Shalom: el cobro se mantiene en S/ 10.00; el costo se recalcula con Olva Courier.")).toBeInTheDocument();
  expect(screen.getByText("La venta registró Shalom: el cobro se mantiene en S/ 15.00; el costo se recalcula con Olva Courier.")).toBeInTheDocument();

  await user.click(screen.getByRole("combobox", { name: "Courier" }));
  await user.click(await screen.findByRole("option", { name: "Otros" }));
  expect(await screen.findAllByText(/el costo se recalcula con Otros\.$/)).toHaveLength(2);
});
