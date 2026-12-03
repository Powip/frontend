/**
 * FEAT-39 T2 — «Generar guía» con la ficha del courier:
 * 1. El selector muestra «atiende N de M» y no ofrece operadores como courier.
 * 2. El costo por pedido viene precargado con su fuente y margen; solo lo editado viaja en `orderCarrierCosts`.
 * 3. Tarifa variable: sin el monto del viaje no se genera; con él viaja `tripAmount`.
 * 4. Operador de almacén opcional → `operatorCourierId`.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { estimateGuide } from "@/features/shipping/shippingService";
import type { GuideEstimate, GuideEstimateInput } from "@/features/shipping/types";
import CreateGuideModal from "../CreateGuideModal";

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "company", stores: [{ id: "web" }] }, accessToken: "token" }, hasPermission: () => false }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/courierService", () => ({
  fetchCouriers: jest.fn().mockResolvedValue([
    { id: "moto", name: "Moto Juan" },
    { id: "indrive", name: "InDrive" },
    { id: "eva", name: "EVA" },
  ]),
}));
jest.mock("@/features/shipping/shippingService", () => ({ estimateGuide: jest.fn() }));

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

const order = (n: number) => ({
  id: `o-${n}`, storeId: "web", orderNumber: `ORD-${n}`, clientName: `Cliente ${n}`, address: "Av 1", district: "Miraflores",
  total: 50, pendingPayment: 0, zone: "LIMA_SUR",
});
const coverage = (courierId: string, name: string, patch: Partial<GuideEstimate["couriers"][number]> = {}) => ({
  courierId, name, courierClass: "EMPRESA" as const, integration: null, defaultChargeType: null, model: "FLAT" as const,
  perUnit: "PACKAGE" as const, hasTariff: true, needsTripAmount: false, served: 2, total: 2, ...patch,
});
function response(input: GuideEstimateInput): GuideEstimate {
  const variable = input.courierId === "indrive";
  const trip = input.tripAmount ? Math.round(input.tripAmount * 100) : null;
  return {
    day: "2026-12-03",
    couriers: [
      coverage("moto", "Moto Juan", { defaultChargeType: "A", served: 1 }),
      coverage("indrive", "InDrive", { model: "VARIABLE", perUnit: "TRIP", needsTripAmount: true }),
    ],
    operators: [{ courierId: "eva", name: "EVA", hasTariff: true }],
    missingOrderIds: [],
    selected: input.courierId
      ? {
          courierId: input.courierId,
          tariff: null,
          needsTripAmount: variable && trip === null,
          tripCents: trip,
          served: 2,
          total: 2,
          totals: { estimatedCents: 0, operatorCents: 0, chargedCents: 0, marginCents: 0, missing: 0 },
          orders: input.orderIds.map((orderId, i) => ({
            orderId,
            status: variable ? (trip === null ? "POR_VIAJE" : "OK") : i === 0 ? "OK" : "NO_ATIENDE",
            cents: variable ? (trip === null ? null : trip / 2) : i === 0 ? 800 : null,
            source: variable ? (trip === null ? null : "VIAJE") : i === 0 ? "TARIFA" : null,
            label: variable ? "Viaje" : i === 0 ? "Lima S/ 8.00" : "Fuera de zonas",
            tariffId: "t1",
            operatorCents: input.operatorCourierId ? 250 : null,
            chargedCents: 1000,
          })),
        }
      : null,
  } as GuideEstimate;
}

function setup(defaultCourierId: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onConfirm = jest.fn().mockResolvedValue(false);
  render(
    <QueryClientProvider client={client}>
      <CreateGuideModal open onClose={jest.fn()} selectedOrders={[order(1), order(2)]} storeId="web" onConfirm={onConfirm} defaultCourierId={defaultCourierId} />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), onConfirm };
}

beforeEach(() => {
  jest.mocked(estimateGuide).mockReset().mockImplementation(async (_company, input) => response(input));
});

it("precarga el costo de la ficha con su fuente; solo lo editado viaja y se ve el tipo de cobro de la ficha", async () => {
  const { user, onConfirm } = setup("moto");
  const first = await screen.findByLabelText("Costo de envío (courier)", { selector: "#guide-cost-o-1" });
  await waitFor(() => expect(first).toHaveValue("8.00"));
  expect(screen.getByText("Tarifa · Lima S/ 8.00")).toBeInTheDocument();
  expect(screen.getByText("Fuera de zonas: escríbelo a mano")).toBeInTheDocument();
  expect(screen.getByText(/Tipo A — Courier cobra/)).toBeInTheDocument();
  const totals = screen.getByLabelText("Costo de la guía");
  expect(within(totals).getByText("S/ 20.00")).toBeInTheDocument(); // cobrado
  expect(within(totals).getByText(/1 pedido sin costo/)).toBeInTheDocument();

  await user.type(screen.getByLabelText("Costo de envío (courier)", { selector: "#guide-cost-o-2" }), "12.5");
  expect(within(totals).getByText("S/ 20.50")).toBeInTheDocument(); // costo 8 + 12.50
  await user.click(screen.getByRole("button", { name: /Generar Guía/ }));
  const [[guides]] = onConfirm.mock.calls;
  expect(guides[0]).toMatchObject({ courierId: "moto", orderCarrierCosts: { "o-2": 12.5 } });
  expect(guides[0]).not.toHaveProperty("tripAmount");
  expect(guides[0]).not.toHaveProperty("operatorCourierId");
  expect(estimateGuide).toHaveBeenCalledWith("company", expect.objectContaining({ orderIds: ["o-1", "o-2"], courierId: "moto" }), expect.anything());
});

it("tarifa variable: sin monto del viaje no se genera; con él reparte y viaja tripAmount", async () => {
  const { user, onConfirm } = setup("indrive");
  const trip = await screen.findByLabelText(/Monto total del viaje/);
  const submit = screen.getByRole("button", { name: /Generar Guía/ });
  expect(submit).toBeDisabled();
  await user.type(trip, "30");
  await waitFor(() => expect(screen.getByLabelText("Costo de envío (courier)", { selector: "#guide-cost-o-1" })).toHaveValue("15.00"));
  expect(submit).toBeEnabled();
  await user.click(submit);
  expect(onConfirm.mock.calls[0][0][0]).toMatchObject({ courierId: "indrive", tripAmount: 30, orderCarrierCosts: {} });
});

it("los operadores no se ofrecen como courier; elegido como operador viaja su id", async () => {
  const { user, onConfirm } = setup("moto");
  await screen.findByText("Tarifa · Lima S/ 8.00");
  await user.click(screen.getByRole("combobox", { name: "Courier" }));
  expect(await screen.findByRole("option", { name: /InDrive/ })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /^EVA/ })).not.toBeInTheDocument();
  expect(screen.getByRole("option", { name: /Moto Juan · atiende 1 de 2/ })).toBeInTheDocument();
  await user.keyboard("{Escape}");

  await user.click(screen.getByRole("combobox", { name: "Operador de almacén" }));
  await user.click(await screen.findByRole("option", { name: "EVA" }));
  await waitFor(() => expect(screen.getAllByText(/operador S\/ 2.50/).length).toBeGreaterThan(0));
  await user.click(screen.getByRole("button", { name: /Generar Guía/ }));
  expect(onConfirm.mock.calls[0][0][0]).toMatchObject({ courierId: "moto", operatorCourierId: "eva" });
});
