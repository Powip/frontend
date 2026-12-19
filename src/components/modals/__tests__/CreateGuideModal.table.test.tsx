/**
 * FEAT-39 T6 (6.8) — «Generar guía» con la tabla por pedido del mockup `pedidos`: Pedido / Destino / Cobrado al cliente
 * / Costo de envío (logística) / Margen. La agencia es la de la venta, de solo lectura (V6). Alerta cuando el courier no
 * atiende el destino. Los couriers marketplace no se ofrecen (salvo el ya elegido).
 */
import { render, screen, waitFor, within } from "@testing-library/react";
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
    { id: "moto", name: "Moto Juan" },
    { id: "falabella", name: "Falabella" },
  ]),
}));
jest.mock("@/features/shipping/shippingService", () => ({ estimateGuide: jest.fn() }));

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

const order = (n: number, pendingPayment = 0) => ({
  id: `o-${n}`, storeId: "web", orderNumber: `ORD-${n}`, clientName: `Cliente ${n}`, address: "Av 1", district: `Distrito ${n}`,
  total: 100, pendingPayment, zone: "PROVINCIAS",
});
const coverage = (courierId: string, name: string, patch: Partial<GuideEstimate["couriers"][number]> = {}) => ({
  courierId, name, courierClass: "EMPRESA" as const, integration: null, defaultChargeType: null, model: "FLAT" as const,
  perUnit: "PACKAGE" as const, hasTariff: true, needsTripAmount: false, served: 3, total: 3, ...patch,
});
const saleOrder = (orderId: string, patch: Partial<GuideSaleOrder> = {}): GuideSaleOrder => ({
  orderId, saleCourierId: "shalom", saleCourierName: "Shalom", deliveryType: "PUNTO_EXTERNO", agencyName: null, agencyId: null,
  district: null, region: "PROVINCIA", chargedCents: 1000, shippingRule: "Tarifa fija", ...patch,
});
function response(input: GuideEstimateInput): GuideEstimate {
  return {
    day: "2026-12-05",
    couriers: [
      coverage("shalom", "Shalom", { integration: "SHALOM" }),
      coverage("moto", "Moto Juan"),
      coverage("falabella", "Falabella", { courierClass: "MARKETPLACE" }),
    ],
    operators: [],
    missingOrderIds: [],
    saleCourier: { courierId: "shalom", name: "Shalom" },
    saleCouriersMixed: false,
    orders: [
      saleOrder("o-1", { agencyName: "Shalom — Trujillo Av. España", district: "Trujillo" }),
      saleOrder("o-2", { deliveryType: "DOMICILIO", district: "Miraflores", chargedCents: 1500 }),
      saleOrder("o-3", { deliveryType: "DOMICILIO", district: "Surco", chargedCents: 0 }),
    ],
    selected: input.courierId
      ? {
          courierId: input.courierId, tariff: null, needsTripAmount: false, tripCents: null, served: 2, total: 3,
          totals: { estimatedCents: 0, operatorCents: 0, chargedCents: 0, marginCents: 0, missing: 0 },
          orders: input.orderIds.map((orderId) => {
            const charged = orderId === "o-2" ? 1500 : orderId === "o-3" ? 0 : 1000;
            return orderId === "o-3"
              ? { orderId, status: "NO_ATIENDE" as const, cents: null, source: null, label: "Fuera de zonas", tariffId: "t", operatorCents: null, chargedCents: charged }
              : { orderId, status: "OK" as const, cents: 1200, source: "TARIFA" as const, label: "Provincia S/ 12.00", tariffId: "t", operatorCents: null, chargedCents: charged };
          }),
        }
      : null,
  };
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CreateGuideModal open onClose={jest.fn()} selectedOrders={[order(1, 50), order(2), order(3, 20)]} storeId="web" onConfirm={jest.fn()} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const rowOf = (orderNumber: string) => screen.getByText(orderNumber).closest("tr") as HTMLElement;

beforeEach(() => {
  jest.mocked(estimateGuide).mockReset().mockImplementation(async (_c, input) => response(input));
});

it("tabla por pedido: destino de la venta, cobrado, costo (logística) y margen", async () => {
  setup();
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Courier" })).toHaveTextContent("Shalom"));
  const table = await screen.findByRole("table", { name: "Pedidos de la guía" });
  for (const header of ["Pedido", "Destino", "Envío cobrado al cliente", "Costo de envío (logística)", "Margen"]) {
    expect(within(table).getByRole("columnheader", { name: header })).toBeInTheDocument();
  }
  await waitFor(() => expect(screen.getByLabelText("Costo de envío (logística) de ORD-1")).toHaveValue("12.00"));

  const first = rowOf("ORD-1");
  expect(first).toHaveTextContent("Cliente 1");
  expect(first).toHaveTextContent("Distrito 1 · Cobrar S/ 50.00");
  expect(within(first).getByText("Trujillo Av. España")).toBeInTheDocument();
  expect(within(first).getByText("de la venta")).toBeInTheDocument();
  expect(first).not.toHaveTextContent("Shalom — ");
  expect(first).toHaveTextContent("S/ 10.00"); // cobrado
  expect(first).toHaveTextContent("S/ -2.00"); // margen = 10 − 12

  // Shalom entrega en agencia: sin agencia en la venta, se elige en Shalom Pro.
  expect(within(rowOf("ORD-2")).getByText("Sin agencia: se elige en Shalom Pro")).toBeInTheDocument();
  expect(rowOf("ORD-2")).toHaveTextContent("Distrito 2 · Pagado");

  // La agencia es de solo lectura: no hay selector de agencia.
  expect(screen.queryByRole("combobox", { name: /agencia/i })).not.toBeInTheDocument();
});

it("con un courier a domicilio: «A domicilio · distrito» y alerta si no atiende el destino", async () => {
  const user = setup();
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Courier" })).toHaveTextContent("Shalom"));
  await user.click(screen.getByRole("combobox", { name: "Courier" }));
  await user.click(await screen.findByRole("option", { name: /^Moto Juan/ }));

  await waitFor(() => expect(within(rowOf("ORD-2")).getByText("A domicilio · Miraflores")).toBeInTheDocument());
  expect(within(rowOf("ORD-1")).getByText("Trujillo Av. España")).toBeInTheDocument();
  expect(await screen.findByText("Moto Juan no atiende este destino: escribe el costo acordado o cambia de courier.", { exact: false })).toBeInTheDocument();

  await user.type(screen.getByLabelText("Costo de envío (logística) de ORD-3"), "5");
  await waitFor(() => expect(screen.queryByText(/no atiende este destino/)).not.toBeInTheDocument());
});

it("totales: por cobrar (COD), cobrado al cliente, costo estimado y margen", async () => {
  const user = setup();
  await waitFor(() => expect(screen.getByLabelText("Costo de envío (logística) de ORD-1")).toHaveValue("12.00"));
  const totals = screen.getByLabelText("Costo de la guía");
  const value = (label: string) => within(totals).getByText(label).nextElementSibling;
  expect(value("Por cobrar (COD)")).toHaveTextContent("S/ 70.00");
  expect(value("Cobrado al cliente (envío)")).toHaveTextContent("S/ 25.00");
  expect(value("Costo de envío estimado")).toHaveTextContent("S/ 24.00");
  // Margen solo de los pedidos con costo (lo mismo que las filas: −2 + 3); ORD-3 no atiende y se marca «faltan 1».
  expect(value("Margen de envío")).toHaveTextContent("S/ 1.00");
  expect(within(totals).getByText("parcial · faltan 1")).toBeInTheDocument();
  expect(within(totals).getByText(/1 pedido sin costo/)).toBeInTheDocument();

  await user.selectOptions(screen.getByLabelText("Tipo de cobro"), "PREPAGADO");
  expect(value("Por cobrar (COD)")).toHaveTextContent("S/ 0.00");
});

it("los couriers marketplace no se ofrecen", async () => {
  const user = setup();
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Courier" })).toHaveTextContent("Shalom"));
  await user.click(screen.getByRole("combobox", { name: "Courier" }));
  expect(await screen.findByRole("option", { name: /^Moto Juan/ })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /^Falabella/ })).not.toBeInTheDocument();
});

it("con Otros y sin costos escritos: ni costo S/ 0.00 ni margen igual a todo lo cobrado", async () => {
  const user = setup();
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Courier" })).toHaveTextContent("Shalom"));
  await user.click(screen.getByRole("combobox", { name: "Courier" }));
  await user.click(await screen.findByRole("option", { name: "Otros" }));

  const totals = screen.getByLabelText("Costo de la guía");
  const value = (label: string) => within(totals).getByText(label).nextElementSibling;
  await waitFor(() => expect(value("Costo de envío estimado")).toHaveTextContent(/^—$/));
  expect(value("Margen de envío")).toHaveTextContent(/^—$/);
  expect(value("Cobrado al cliente (envío)")).toHaveTextContent("S/ 25.00");
  expect(within(rowOf("ORD-1")).getAllByText("—").length).toBeGreaterThan(0); // margen de la fila

  await user.type(screen.getByLabelText("Costo de envío (logística) de ORD-1"), "4");
  await waitFor(() => expect(value("Costo de envío estimado")).toHaveTextContent("S/ 4.00"));
  expect(value("Margen de envío")).toHaveTextContent("S/ 6.00");
  expect(within(totals).getByText("parcial · faltan 2")).toBeInTheDocument();
});
