import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import LiveCheckoutDelivery from "../LiveCheckoutDelivery";
import { checkoutLivePurchase, quoteLivePurchase } from "../liveService";
import type { LiveQuote, LiveQuoteBag, LiveReservation } from "../types";
jest.mock("../liveService", () => ({
  ...jest.requireActual("../liveService"),
  quoteLivePurchase: jest.fn(),
  checkoutLivePurchase: jest.fn(),
  liveShippingOptions: jest.fn(),
}));
beforeEach(() => {
  jest.resetAllMocks();
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: jest.fn(() => "00000000-0000-4000-8000-000000000001"),
  });
});
const bag = (extra: Partial<LiveQuoteBag> = {}): LiveQuoteBag => ({
  orderNumber: null,
  units: 0,
  expiresAt: "2026-12-31T15:00:00.000Z",
  pendingShipping: 0,
  surcharge: 0,
  canDeposit: true,
  depositPct: 30,
  deposit: 30,
  payMode: "FULL",
  payNow: 100,
  balance: 0,
  ...extra,
});
/** El servidor responde según payMode: con adelanto se paga solo el 30%. */
function serverQuote(extra: Partial<LiveQuoteBag> = {}, quote: Partial<LiveQuote> = {}) {
  (quoteLivePurchase as jest.Mock).mockImplementation(async (_s, _v, input) => {
    const deposit = input.payMode === "DEPOSIT" && extra.canDeposit !== false;
    return {
      quoteId: deposit ? "q-dep" : "q-full",
      expiresAt: "2026-12-28T20:00:00.000Z",
      subtotal: 100,
      shipping: 0,
      total: 100,
      bag: bag({ ...extra, payMode: deposit ? "DEPOSIT" : "FULL", payNow: deposit ? 30 : 100, balance: deposit ? 70 : 0 }),
      ...quote,
    };
  });
}
function Checkout() {
  return (
    <LiveCheckoutDelivery
      storeId="store"
      visitor="visitor"
      customer={{
        name: "Comprador de prueba",
        phone: "955000801",
        savedDelivery: {
          type: "HOME",
          courier: "MOTORIZADO",
          department: "Lima",
          province: "Lima",
          district: "Lima",
          address: "Calle de prueba 123",
        },
        savedReceipt: { type: "BOLETA" },
      }}
      reservations={[{ id: "hold", quantity: 1, unitPrice: 100 } as LiveReservation]}
      options={[]}
      methods={["yape"]}
      onClose={jest.fn()}
      onYape={jest.fn()}
    />
  );
}
const cta = () => screen.findByRole("button", { name: /^Continuar/ });

test("sin bolsa no hay aviso ni opciones y se paga el total de siempre", async () => {
  (quoteLivePurchase as jest.Mock).mockResolvedValue({ quoteId: "q", subtotal: 100, shipping: 10, total: 110 });
  render(<Checkout />);
  await cta();
  await waitFor(() => expect(screen.getByRole("button", { name: /^Continuar/ })).toHaveTextContent(/110\.00/));
  expect(screen.queryByTestId("bag-notice")).not.toBeInTheDocument();
  expect(screen.queryByTestId("bag-pay-mode")).not.toBeInTheDocument();
});

test("bolsa nueva: avisa hasta cuándo suma y deja elegir cuánto pagar hoy", async () => {
  serverQuote();
  render(<Checkout />);
  expect(await screen.findByTestId("bag-notice")).toHaveTextContent("¿Vas a seguir comprando?");
  expect(screen.getByTestId("bag-notice")).toHaveTextContent("hasta el 31 dic va en un solo envío");
  expect(screen.getByText("¿Cuánto pagas ahora?")).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: /Todo/ })).toBeChecked();
  expect(screen.getByRole("radio", { name: /Adelanto 30%/ })).not.toBeChecked();
});

test("elegir adelanto recotiza con payMode y cobra solo el adelanto", async () => {
  serverQuote();
  (checkoutLivePurchase as jest.Mock).mockResolvedValue({ checkoutId: "c1" });
  render(<Checkout />);
  fireEvent.click(await screen.findByRole("radio", { name: /Adelanto 30%/ }));
  await waitFor(() => expect(quoteLivePurchase).toHaveBeenCalledTimes(2));
  expect((quoteLivePurchase as jest.Mock).mock.calls[1][2].payMode).toBe("DEPOSIT");
  expect((quoteLivePurchase as jest.Mock).mock.calls[0][2].payMode).toBeUndefined();
  await waitFor(() => expect(screen.getByRole("button", { name: /^Continuar/ })).toBeEnabled());
  expect(screen.getByRole("button", { name: /^Continuar/ })).toHaveTextContent("30.00");
  expect(screen.getByTestId("bag-deposit-line")).toHaveTextContent("Adelanto 30% de");
  expect(screen.getByTestId("bag-deposit-line")).toHaveTextContent("falta");
  expect(screen.getByTestId("bag-deposit-line")).toHaveTextContent("70.00");
  expect(screen.getByRole("radio", { name: /Adelanto 30%/ })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
  await waitFor(() => expect(checkoutLivePurchase).toHaveBeenCalled());
  const body = (checkoutLivePurchase as jest.Mock).mock.calls[0][2];
  expect(body.payMode).toBe("DEPOSIT");
  expect(body.quoteId).toBe("q-dep");
});

test("si el servidor no ofrece adelanto no muestra la pregunta", async () => {
  serverQuote({ canDeposit: false, deposit: 0 });
  render(<Checkout />);
  await screen.findByTestId("bag-notice");
  expect(screen.queryByTestId("bag-pay-mode")).not.toBeInTheDocument();
});

test("bolsa abierta con el envío para el cierre: lo dice y muestra el recargo", async () => {
  serverQuote({ orderNumber: "LIVE-0042", units: 3, pendingShipping: 10, surcharge: 5 });
  render(<Checkout />);
  const notice = await screen.findByTestId("bag-notice");
  expect(notice).toHaveTextContent("Se suma a tu bolsa LIVE-0042 (3 prendas)");
  expect(notice).toHaveTextContent("El envío se paga al cerrar tu bolsa.");
  expect(screen.getByText("Envío: lo pagas al cerrar tu bolsa")).toBeInTheDocument();
  expect(screen.getByTestId("bag-surcharge")).toHaveTextContent("Incluye");
  expect(screen.getByTestId("bag-surcharge")).toHaveTextContent("recargo por bolsa grande");
});

test("bolsa abierta con el envío ya pagado: no paga envío otra vez", async () => {
  serverQuote({ orderNumber: "LIVE-0042", units: 1, pendingShipping: 0 });
  render(<Checkout />);
  expect(await screen.findByTestId("bag-notice")).toHaveTextContent("No pagas envío otra vez.");
});

test("otra dirección: avisa que va como pedido aparte", async () => {
  (quoteLivePurchase as jest.Mock).mockResolvedValue({
    quoteId: "q",
    subtotal: 100,
    shipping: 10,
    total: 110,
    bagNotice: "DIFFERENT_DELIVERY",
  });
  render(<Checkout />);
  expect(await screen.findByTestId("bag-different-delivery")).toHaveTextContent("pedido aparte");
});
