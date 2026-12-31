/** FEAT-43 T2 (§5.8) — «¿Quién paga el flete?» en Generar Guía de Envío. */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axiosAuth from "@/lib/axiosAuth";
import { estimateGuide } from "@/features/shipping/shippingService";
import CreateGuideModal from "../CreateGuideModal";

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "company", stores: [{ id: "web" }] }, accessToken: "token" }, hasPermission: () => false }),
}));
let mockV23 = true;
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => mockV23 }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn() } }));
jest.mock("@/services/courierService", () => ({ fetchCouriers: jest.fn().mockResolvedValue([{ id: "shalom", name: "Shalom" }]) }));
jest.mock("@/features/shipping/shippingService", () => ({ estimateGuide: jest.fn() }));

const post = axiosAuth.post as jest.Mock;
const orders = [1, 2].map((n) => ({
  id: `o-${n}`, storeId: "web", orderNumber: `ORD-${n}`, clientName: `Cliente ${n}`, address: "", district: "Trujillo", total: 110, pendingPayment: 110,
}));
const estimado = (acepta = true) => ({
  day: "2026-12-24",
  couriers: [{
    courierId: "shalom", name: "Shalom", courierClass: "EMPRESA", integration: "SHALOM", defaultChargeType: "B", model: "API", perUnit: "PACKAGE",
    hasTariff: true, needsTripAmount: false, served: 2, total: 2, aceptaClientePaga: acepta, pagoFlete: "saldo",
  }],
  operators: [], missingOrderIds: [], saleCourier: { courierId: "shalom", name: "Shalom" }, saleCouriersMixed: false,
  orders: orders.map((o, i) => ({
    orderId: o.id, saleCourierId: "shalom", saleCourierName: "Shalom", deliveryType: "PUNTO_EXTERNO", agencyName: "Trujillo", agencyId: "1",
    district: "Trujillo", region: "PROVINCIA", chargedCents: i === 0 ? 1000 : 0, shippingRule: null, fletePaga: "negocio",
  })),
  selected: {
    courierId: "shalom", tariff: null, needsTripAmount: false, tripCents: null, served: 2, total: 2,
    totals: { estimatedCents: 1600, operatorCents: 0, chargedCents: 1000, marginCents: -600, missing: 0 },
    orders: orders.map((o, i) => ({ orderId: o.id, status: "OK", cents: 800, source: "API", label: "Trujillo", tariffId: null, operatorCents: null, chargedCents: i === 0 ? 1000 : 0 })),
  },
});
const abrir = async (onConfirm = jest.fn().mockResolvedValue(true)) => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CreateGuideModal open onClose={jest.fn()} selectedOrders={orders} storeId="web" onConfirm={onConfirm} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByRole("button", { name: /Generar Guía/ })).toBeEnabled());
  return onConfirm;
};
const paga = (n: number) => within(screen.getByRole("group", { name: `Quién paga el flete de ORD-${n}` }));
const total = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling;

beforeEach(() => {
  jest.clearAllMocks();
  mockV23 = true;
  (estimateGuide as jest.Mock).mockResolvedValue(estimado());
});

it("apagado: la ventana de siempre, con la columna Margen", async () => {
  mockV23 = false;
  await abrir();
  expect(screen.getByRole("columnheader", { name: "Margen" })).toBeInTheDocument();
  expect(screen.queryByText("¿Quién paga el flete?")).not.toBeInTheDocument();
});

it("sin tocar nada genera la guía sin escribir en la venta", async () => {
  const onConfirm = await abrir();
  fireEvent.click(screen.getByRole("button", { name: /Generar Guía/ }));
  await waitFor(() => expect(onConfirm).toHaveBeenCalled());
  expect(post).not.toHaveBeenCalled();
  expect(onConfirm.mock.calls[0][0][0].amountToCollect).toBe(220);
});

it("pasa todos a Cliente: pide qué hacer con lo cobrado (el motivo es opcional), saca el flete del costo y guarda antes de la guía", async () => {
  const onConfirm = await abrir();
  expect(total("Costo de envío estimado")).toHaveTextContent("S/ 16.00");
  fireEvent.click(screen.getByRole("button", { name: "Cliente (2)" }));
  const generar = screen.getByRole("button", { name: /Generar Guía/ });
  expect(generar).toBeDisabled();
  expect(total("Costo de envío estimado")).toHaveTextContent("S/ 0.00");
  expect(screen.getByText(/Los clientes pagan S\/ 16.00 a Shalom/)).toBeInTheDocument();
  expect(screen.getByText(/1 pedido se vendió con envío gratis/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Restar del saldo" }));
  expect(screen.getByText("ORD-1: de S/ 110.00 a S/ 100.00.")).toBeInTheDocument();
  expect(generar).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Motivo del cambio en el envío (2, opcional)"), { target: { value: "Lo pidió" } });
  expect(generar).toBeEnabled();

  post.mockResolvedValue({ data: { cambiados: [
    { id: "o-1", fletePaga: "cliente", envioCobrado: 0, saldo: 100, porDevolver: 0 },
    { id: "o-2", fletePaga: "cliente", envioCobrado: 0, saldo: 110, porDevolver: 0 },
  ], omitidos: [] } });
  fireEvent.click(generar);
  await waitFor(() => expect(onConfirm).toHaveBeenCalled());
  expect(post).toHaveBeenCalledWith(expect.stringContaining("/order-header/envio-pagador"), {
    orders: [{ id: "o-1", fletePaga: "cliente", yaCobrado: "restar" }, { id: "o-2", fletePaga: "cliente" }],
    motivo: "Lo pidió", courier: "Shalom",
  });
  expect(onConfirm.mock.calls[0][0][0].amountToCollect).toBe(210);
});

it("marcar algunos cambia solo esos y después se desmarcan", async () => {
  await abrir();
  fireEvent.click(screen.getByRole("checkbox", { name: "Marcar ORD-2" }));
  expect(screen.getByText("Se aplica a 1 pedido marcado.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cliente (1)" }));
  expect(paga(1).getByRole("button", { name: "Negocio" })).toHaveAttribute("aria-pressed", "true");
  expect(paga(2).getByRole("button", { name: "Cliente" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("checkbox", { name: "Marcar ORD-2" })).not.toBeChecked();
});

it("editar lo cobrado muestra la diferencia; un monto mal escrito no deja generar", async () => {
  await abrir();
  const input = screen.getByLabelText("Envío cobrado al cliente en ORD-1");
  expect(screen.getByText("Te quedan S/ 2.00")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: "5" } });
  expect(screen.getByText("Asumes S/ 3.00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cobrar S/ 8.00" }));
  expect(input).toHaveValue("8.00");
  fireEvent.change(input, { target: { value: "x" } });
  expect(screen.getByText("Escribe un monto válido")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Generar Guía/ })).toBeDisabled();
});

it("si un pedido no se pudo cambiar, no genera la guía y dice cuál", async () => {
  const onConfirm = await abrir();
  fireEvent.click(paga(2).getByRole("button", { name: "Cliente" }));
  fireEvent.change(screen.getByLabelText(/Motivo del cambio/), { target: { value: "m" } });
  post.mockResolvedValue({ data: { cambiados: [], omitidos: [{ id: "o-2", motivo: "El pedido está DESPACHADO" }] } });
  fireEvent.click(screen.getByRole("button", { name: /Generar Guía/ }));
  expect(await screen.findByText("ORD-2: El pedido está DESPACHADO")).toBeInTheDocument();
  expect(onConfirm).not.toHaveBeenCalled();
});

it("si el courier no acepta que pague el cliente, no deja generar", async () => {
  (estimateGuide as jest.Mock).mockResolvedValue(estimado(false));
  await abrir();
  fireEvent.click(paga(2).getByRole("button", { name: "Cliente" }));
  fireEvent.change(screen.getByLabelText(/Motivo del cambio/), { target: { value: "m" } });
  expect(screen.getByText("Shalom no acepta que el cliente pague el envío.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Generar Guía/ })).toBeDisabled();
});
