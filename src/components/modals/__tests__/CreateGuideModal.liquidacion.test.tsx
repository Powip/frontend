/**
 * FEAT-39 T5 R9 — «Generar guía» muestra el tipo con el que se va a liquidar (la misma tabla que ms-courier):
 * contra entrega → A; prepagado o cortesía con ficha B/C → el de la ficha («(de la ficha)»); si no, Shalom/Olva → C y el resto → B.
 */

import { render, screen, waitFor } from "@testing-library/react";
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
    { id: "shalom", name: "Shalom" },
  ]),
}));
jest.mock("@/features/shipping/shippingService", () => ({ estimateGuide: jest.fn() }));

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

const order = { id: "o-1", storeId: "web", orderNumber: "ORD-1", clientName: "Cliente", address: "Av 1", district: "Miraflores", total: 50, pendingPayment: 0, zone: "LIMA_SUR" };
const coverage = (courierId: string, name: string, defaultChargeType: "A" | "B" | "C" | null) => ({
  courierId, name, courierClass: "EMPRESA" as const, integration: null, defaultChargeType, model: "FLAT" as const,
  perUnit: "PACKAGE" as const, hasTariff: true, needsTripAmount: false, served: 1, total: 1,
});
function response(input: GuideEstimateInput): GuideEstimate {
  return {
    day: "2026-12-04",
    couriers: [coverage("moto", "Moto Juan", "C"), coverage("shalom", "Shalom", null)],
    operators: [],
    missingOrderIds: [],
    selected: input.courierId
      ? {
          courierId: input.courierId, tariff: null, needsTripAmount: false, tripCents: null, served: 1, total: 1,
          totals: { estimatedCents: 800, operatorCents: 0, chargedCents: 0, marginCents: 0, missing: 0 },
          orders: [{ orderId: "o-1", status: "OK", cents: 800, source: "TARIFA", label: "Lima S/ 8.00", tariffId: "t1", operatorCents: null, chargedCents: 0 }],
        }
      : null,
  } as GuideEstimate;
}

function setup(defaultCourierId: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CreateGuideModal open onClose={jest.fn()} selectedOrders={[order]} storeId="web" onConfirm={jest.fn().mockResolvedValue(false)} defaultCourierId={defaultCourierId} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const liquidationLine = () => screen.getByText((_, el) => el?.tagName === "P" && /^Liquidación:/.test(el.textContent ?? ""));

beforeEach(() => {
  jest.mocked(estimateGuide).mockReset().mockImplementation(async (_company, input) => response(input));
});

it("contra entrega liquida como A aunque la ficha diga C; prepagado toma el de la ficha y lo dice", async () => {
  const user = setup("moto");
  await screen.findByText("Tarifa · Lima S/ 8.00");
  expect(liquidationLine()).toHaveTextContent(/Tipo A — Courier cobra/);
  expect(liquidationLine()).not.toHaveTextContent(/de la ficha/);

  await user.selectOptions(screen.getByLabelText("Tipo de cobro"), "PREPAGADO");
  expect(liquidationLine()).toHaveTextContent(/Tipo C — Prepagado \(de la ficha\)/);
});

it("prepagado sin tipo en la ficha: Shalom liquida como C, sin «(de la ficha)»", async () => {
  const user = setup("shalom");
  await screen.findByText("Tarifa · Lima S/ 8.00");
  await user.selectOptions(screen.getByLabelText("Tipo de cobro"), "CORTESIA");
  await waitFor(() => expect(liquidationLine()).toHaveTextContent(/Tipo C — Prepagado/));
  expect(liquidationLine()).not.toHaveTextContent(/de la ficha/);
});

it("motorizado propio de cortesía liquida como B (el negocio paga el flete)", async () => {
  const user = setup("moto");
  await screen.findByText("Tarifa · Lima S/ 8.00");
  await user.click(screen.getByRole("combobox", { name: "Courier" }));
  await user.click(await screen.findByRole("option", { name: "Motorizado Propio" }));
  await user.selectOptions(screen.getByLabelText("Tipo de cobro"), "CORTESIA");
  expect(liquidationLine()).toHaveTextContent(/Tipo B — Cliente al negocio/);
  expect(liquidationLine()).not.toHaveTextContent(/de la ficha/);
});
