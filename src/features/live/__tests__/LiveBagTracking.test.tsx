import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import LiveOrderTracking from "../LiveOrderTracking";
import { shipLiveBag } from "../liveService";
import type { LiveBagView } from "../types";

jest.mock("axios", () => {
  const instance = { get: jest.fn(), interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } } };
  return { __esModule: true, default: { ...instance, create: () => instance, isAxiosError: (e: { isAxiosError?: boolean }) => !!e?.isAxiosError } };
});
jest.mock("../liveService", () => ({ ...jest.requireActual("../liveService"), shipLiveBag: jest.fn() }));
const dialog = jest.fn((_props: Record<string, unknown>) => null);
jest.mock("../LiveManualPaymentDialog", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => dialog(props),
}));
const TOKEN = "A".repeat(43);
const bag = (extra: Partial<LiveBagView> = {}): LiveBagView => ({
  status: "OPEN",
  orderNumber: "LIVE-0042",
  openedAt: "2026-12-26T15:00:00.000Z",
  expiresAt: "2027-01-02T15:00:00.000Z",
  closedAt: null,
  units: 3,
  total: 150,
  paid: 30,
  review: 20,
  due: 100,
  shipping: { amount: 10, when: "CLOSING" },
  surcharge: 0,
  canShip: true,
  purchases: [
    {
      checkoutId: "c1",
      createdAt: "2026-12-26T15:00:00.000Z",
      channel: "LIVE",
      platform: "TIKTOK",
      units: 2,
      items: [],
      amount: 100,
      payMode: "DEPOSIT",
      payNow: 30,
      paymentStatus: "APPROVED",
    },
    {
      checkoutId: "c2",
      createdAt: "2026-12-27T15:00:00.000Z",
      channel: "WHATSAPP",
      units: 1,
      items: [],
      amount: 40,
      payMode: "FULL",
      payNow: 40,
      paymentStatus: "UNDER_REVIEW",
    },
  ],
  ...extra,
});
const tracking = (b: LiveBagView | null) => ({
  storeId: "store-1",
  orderNumber: "LIVE-0042",
  status: "PENDIENTE",
  buyerStatus: "UNDER_REVIEW",
  businessName: "Tienda de prueba",
  customer: { fullName: "Rosa" },
  items: [],
  totals: { grandTotal: 150, totalPaid: 30, pendingAmount: 120 },
  paymentReviewAmount: 20,
  timeline: [],
  payments: [],
  ...(b ? { bag: b } : {}),
});
beforeEach(() => {
  jest.resetAllMocks();
  dialog.mockImplementation(() => null);
});
const show = async (b: LiveBagView | null) => {
  (axios.get as jest.Mock).mockResolvedValue({ data: tracking(b) });
  render(<LiveOrderTracking token={TOKEN} />);
  await screen.findByText("LIVE-0042");
};

test("un pedido sin bolsa no muestra la sección", async () => {
  await show(null);
  expect(screen.queryByTestId("live-bag")).not.toBeInTheDocument();
});

test("muestra la bolsa: plazo, cada compra, total, pagado, validando y lo que falta", async () => {
  await show(bag());
  const box = await screen.findByTestId("live-bag");
  expect(box).toHaveTextContent("Tu bolsa");
  expect(box).toHaveTextContent("abierta hasta el 2 ene");
  expect(box).toHaveTextContent("26 dic · Live Tiktok");
  expect(box).toHaveTextContent("adelanto");
  expect(box).toHaveTextContent("27 dic · WhatsApp");
  expect(box).toHaveTextContent("Pagado");
  expect(box).toHaveTextContent("Validando");
  expect(screen.getByTestId("bag-due")).toHaveTextContent("100.00");
  expect(screen.getByTestId("bag-shipping-note")).toHaveTextContent("Incluye el envío");
  expect(screen.getByTestId("bag-shipping-note")).toHaveTextContent("se paga al cerrar la bolsa");
});

test("con saldo, el botón pide pagar lo que falta y abre el cobro del saldo que manda el servidor", async () => {
  const snapshot = { checkoutId: "bal-1", status: "PENDING", quote: { total: 100, items: [] } };
  (shipLiveBag as jest.Mock).mockResolvedValue({ bag: bag(), checkout: snapshot, serverNow: "x" });
  await show(bag());
  fireEvent.click(await screen.findByRole("button", { name: /Ya no compraré más · pagar S\/\s?100\.00 y enviar/ }));
  await waitFor(() => expect(shipLiveBag).toHaveBeenCalledWith(TOKEN));
  await waitFor(() =>
    expect(dialog).toHaveBeenCalledWith(
      expect.objectContaining({ checkoutId: "bal-1", initial: snapshot, visitor: TOKEN }),
    ),
  );
  expect(screen.getByText(/Si no lo pides, lo enviamos el 2 ene \(antes te pediremos lo que falta\)/)).toBeInTheDocument();
});

test("todo pagado: el botón pide el envío directo y recarga el pedido", async () => {
  (shipLiveBag as jest.Mock).mockResolvedValue({ bag: bag({ status: "CLOSING" }), checkout: null, serverNow: "x" });
  await show(bag({ due: 0, review: 0, paid: 150 }));
  fireEvent.click(await screen.findByRole("button", { name: "Ya no compraré más · envíenme mi pedido" }));
  await waitFor(() => expect(shipLiveBag).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2));
  expect(dialog).not.toHaveBeenCalled();
});

test("si el servidor rechaza el envío, muestra el motivo y no abre nada", async () => {
  (shipLiveBag as jest.Mock).mockRejectedValue({
    isAxiosError: true,
    response: { status: 409, data: { message: "Tienes una compra esperando su comprobante." } },
  });
  await show(bag());
  fireEvent.click(await screen.findByRole("button", { name: /Ya no compraré más/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Tienes una compra esperando su comprobante.");
  expect(dialog).not.toHaveBeenCalled();
});

test("bolsa cerrada: dice que está en preparación y ya no ofrece el botón", async () => {
  await show(bag({ status: "CLOSED", canShip: false, due: 0 }));
  const box = await screen.findByTestId("live-bag");
  expect(box).toHaveTextContent("cerrada · en preparación");
  expect(screen.queryByRole("button", { name: /Ya no compraré más/ })).not.toBeInTheDocument();
});
