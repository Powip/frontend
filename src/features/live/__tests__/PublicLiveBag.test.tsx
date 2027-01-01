import { configure, fireEvent, render, screen, within } from "@testing-library/react";
import { getPublicLive } from "../liveService";
import PublicLivePage from "../PublicLivePage";
import type { LiveBagView, LivePublicData, LiveReservation } from "../types";

configure({ asyncUtilTimeout: 1500 });
jest.setTimeout(20000);
jest.mock("../liveService", () => ({
  ...jest.requireActual("../liveService"),
  getPublicLive: jest.fn(),
  liveVisitorToken: jest.fn(() => "visitor-private"),
}));
const customer = { name: "María Prueba", phone: "955000801" };
const serverNow = "2026-12-28T17:00:00Z";
const data: LivePublicData = {
  store: { id: "store", name: "Tienda" },
  config: {
    enabled: true,
    allowBuyNow: true,
    allowReservations: true,
    reservationMinutes: 15,
    maxReservedUnits: 5,
    allowAccumulation: false,
    combineShipping: false,
    homeShipping: 8,
    agencyShipping: null,
    reminderEnabled: false,
    showBackLink: false,
    allowSellerLive: false,
    closePolicy: "MANUAL",
    liveUrl: "",
  },
  session: { id: "session", status: "LIVE", platform: "TIKTOK", pinnedVariantId: null },
  products: [
    {
      variantId: "polo-m",
      productId: "shirt",
      variantLabel: "Talla M",
      name: "Polo",
      sku: "polo-m",
      livePrice: 20,
      regularPrice: 25,
      availableStock: 10,
      maxPerCustomer: 5,
      enabled: true,
    },
  ],
  reservations: [],
  isTrusted: false,
  paymentMethods: ["yape"],
  serverNow,
};
const hold: LiveReservation = {
  id: "hold-1",
  variantId: "polo-m",
  productName: "Polo",
  variantLabel: "Talla M",
  quantity: 1,
  unitPrice: 20,
  customer,
  status: "ACTIVE",
  expiresAt: "2099-10-29T17:15:00Z",
  createdAt: serverNow,
  type: "TIMED",
};
const bag = (extra: Partial<LiveBagView> = {}): LiveBagView => ({
  status: "OPEN",
  orderNumber: "LIVE-0042",
  openedAt: "2026-12-26T15:00:00.000Z",
  expiresAt: "2027-01-02T15:00:00.000Z",
  closedAt: null,
  units: 3,
  total: 150,
  paid: 30,
  review: 0,
  due: 120,
  shipping: { amount: 10, when: "CLOSING" },
  surcharge: 0,
  canShip: true,
  purchases: [
    {
      checkoutId: "c1",
      createdAt: "2026-12-26T15:00:00.000Z",
      channel: "LIVE",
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
      channel: "LIVE",
      units: 1,
      items: [],
      amount: 50,
      payMode: "FULL",
      payNow: 50,
      paymentStatus: "UNDER_REVIEW",
    },
  ],
  trackingUrl: `/p/${"b".repeat(43)}`,
  ...extra,
});
const load = (extra: Partial<LivePublicData> = {}) =>
  (getPublicLive as jest.Mock).mockResolvedValue({ ...data, customer, ...extra });
beforeEach(() => jest.clearAllMocks());

test("el cliente con bolsa abierta la ve en el catálogo: prendas, compras, envío y lo que falta", async () => {
  load({ bag: bag() });
  render(<PublicLivePage storeId="store" />);
  const card = await screen.findByTestId("live-bag-card");
  expect(card).toHaveTextContent("Mi bolsa · 3 prendas · 2 compras");
  expect(card).toHaveTextContent("Se envía el 2 ene");
  expect(card).toHaveTextContent("falta pagar");
  expect(card).toHaveTextContent("120.00");
  expect(card).toHaveTextContent("Con saldo");
  expect(within(card).getByRole("link", { name: "Ver mi bolsa" })).toHaveAttribute("href", `/p/${"b".repeat(43)}`);
});

test("todo pagado dice «todo pagado»", async () => {
  load({ bag: bag({ due: 0, review: 0, paid: 150 }) });
  render(<PublicLivePage storeId="store" />);
  const card = await screen.findByTestId("live-bag-card");
  expect(card).toHaveTextContent("todo pagado");
  expect(card).toHaveTextContent("Pagado");
});

test("sin bolsa o con la bolsa cerrada no sale la tarjeta", async () => {
  load();
  const view = render(<PublicLivePage storeId="store" />);
  await screen.findByRole("article", { name: "Polo" });
  expect(screen.queryByTestId("live-bag-card")).not.toBeInTheDocument();
  view.unmount();
  load({ bag: bag({ status: "CLOSED", canShip: false }) });
  render(<PublicLivePage storeId="store" />);
  await screen.findByRole("article", { name: "Polo" });
  expect(screen.queryByTestId("live-bag-card")).not.toBeInTheDocument();
});

test("en el carrito, con bolsa abierta avisa que se suma a ella y que el envío va al cierre", async () => {
  load({ bag: bag(), reservations: [hold] });
  render(<PublicLivePage storeId="store" />);
  fireEvent.click(await screen.findByRole("button", { name: /Ver mi pedido/ }));
  const notice = within(screen.getByRole("dialog")).getByTestId("cart-bag-notice");
  expect(notice).toHaveTextContent("Se suma a tu bolsa LIVE-0042 (3 prendas)");
  expect(notice).toHaveTextContent("se envía el 2 ene o cuando tú pidas");
  expect(notice).toHaveTextContent("El envío se paga al cerrar tu bolsa.");
});

test("en el carrito, con la bolsa activada y sin bolsa abierta, pregunta si seguirá comprando", async () => {
  load({
    reservations: [hold],
    config: {
      ...data.config,
      bag: {
        enabled: true,
        payEach: true,
        deposit: false,
        depositPct: 30,
        depositFor: "ALL",
        days: 7,
        shipping: "CLOSING",
        surcharge: false,
        surchargeFrom: 10,
        surchargeAmount: 5,
      },
    },
  });
  render(<PublicLivePage storeId="store" />);
  fireEvent.click(await screen.findByRole("button", { name: /Ver mi pedido/ }));
  const notice = within(screen.getByRole("dialog")).getByTestId("cart-bag-notice");
  expect(notice).toHaveTextContent("¿Vas a seguir comprando?");
  expect(notice).toHaveTextContent("hasta el 4 ene va en un solo envío");
  expect(notice).toHaveTextContent("El envío lo pagas al final.");
});

test("con la bolsa apagada el carrito no dice nada de bolsa", async () => {
  load({ reservations: [hold] });
  render(<PublicLivePage storeId="store" />);
  fireEvent.click(await screen.findByRole("button", { name: /Ver mi pedido/ }));
  expect(screen.queryByTestId("cart-bag-notice")).not.toBeInTheDocument();
});
