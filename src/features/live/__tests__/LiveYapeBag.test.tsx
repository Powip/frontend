import { render, screen } from "@testing-library/react";
import LiveManualPaymentDialog from "../LiveManualPaymentDialog";
import { getLiveCheckoutSnapshot } from "../liveService";
import type { LiveCheckoutSnapshot, LiveQuote } from "../types";

jest.mock("../liveService", () => ({
  ...jest.requireActual("../liveService"),
  getLiveCheckoutSnapshot: jest.fn(),
  uploadLiveYapeProof: jest.fn(),
}));
const manual = {
  status: "AWAITING_PROOF" as const,
  phone: "955000801",
  holder: "Tienda de prueba",
  proofDeadlineAt: "2026-12-29T12:00:00Z",
  reviewDeadlineAt: null,
};
const snapshot = (quote: Partial<LiveQuote>): LiveCheckoutSnapshot => ({
  checkoutId: "checkout-1",
  status: "PENDING",
  method: "yape",
  orderNumber: "LIVE-0042",
  trackingUrl: `/p/${"a".repeat(43)}`,
  quote: { quoteId: "q", expiresAt: "2026-12-29T20:00:00Z", subtotal: 100, shipping: 0, total: 100, ...quote },
  customer: { name: "Rosa Prueba", phone: "955000801" },
  manualPayment: manual,
});
function show(snap: LiveCheckoutSnapshot) {
  (getLiveCheckoutSnapshot as jest.Mock).mockResolvedValue(snap);
  render(
    <LiveManualPaymentDialog
      storeId="store"
      visitor="visitor"
      checkoutId="checkout-1"
      initial={snap}
      onClose={jest.fn()}
      onUpdated={jest.fn()}
    />,
  );
}
beforeEach(() => jest.resetAllMocks());

test("una compra con adelanto pide por Yape solo el adelanto y dice cuánto falta", async () => {
  show(
    snapshot({
      bag: {
        orderNumber: "LIVE-0042",
        units: 1,
        expiresAt: "2026-12-31T15:00:00Z",
        pendingShipping: 10,
        surcharge: 0,
        canDeposit: true,
        depositPct: 30,
        deposit: 30,
        payMode: "DEPOSIT",
        payNow: 30,
        balance: 70,
      },
    }),
  );
  expect(await screen.findByText(/Yapeaste|Abre tu app de/i)).toBeInTheDocument();
  expect(screen.getAllByText(/30\.00/).length).toBeGreaterThan(0);
  expect(screen.getByTestId("bag-deposit-line")).toHaveTextContent(/Adelanto 30% de S\/\s?100\.00/);
  expect(screen.getByTestId("bag-deposit-line")).toHaveTextContent("falta");
  expect(screen.getByText("Envío: lo pagas al cerrar tu bolsa")).toBeInTheDocument();
});

test("el cobro del saldo de la bolsa pide lo que falta, sin productos ni envío", async () => {
  show(snapshot({ items: [], subtotal: 70, total: 70 }));
  expect(await screen.findByText("Lo que falta de tu bolsa")).toBeInTheDocument();
  expect(screen.queryByTestId("bag-deposit-line")).not.toBeInTheDocument();
  expect(screen.getAllByText(/70\.00/).length).toBeGreaterThan(0);
});
