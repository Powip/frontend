import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getPublicLive, reserveLiveProduct } from "../liveService";
import PublicLivePage from "../PublicLivePage";
import type { LivePublicData } from "../types";

// Punto 15: el pack «a elegir» se vende en el catálogo del comprador con color y talla por prenda y un solo botón.
configure({ asyncUtilTimeout: 1500 });
jest.setTimeout(20000);
jest.mock("../liveService", () => ({
  ...jest.requireActual("../liveService"),
  getPublicLive: jest.fn(),
  reserveLiveProduct: jest.fn(),
  liveVisitorToken: jest.fn(() => "visitor-private"),
}));
const customer = { name: "María Torres", phone: "987654321" };
const opt = (variantId: string, Color: string, Talla: string, availableStock: number) => ({
  variantId,
  sku: variantId,
  attributes: { Talla, Color },
  label: `${Color} / ${Talla}`,
  availableStock,
});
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
      variantId: "pack-var",
      productId: "pack-prod",
      name: "Pack 2 Polos a elegir",
      sku: "PK-1",
      livePrice: 79,
      regularPrice: 100,
      availableStock: 4,
      maxPerCustomer: null,
      enabled: true,
      packChoose: {
        slots: [
          {
            slot: 1,
            quantity: 2,
            name: "Polo Aura",
            options: [opt("bl-s", "Blanco", "S", 3), opt("bl-m", "Blanco", "M", 4), opt("bl-l", "Blanco", "L", 0), opt("ng-s", "Negro", "S", 1)],
          },
        ],
      },
    },
    { variantId: "polo-m", productId: "shirt", name: "Polo", sku: "P", livePrice: 20, regularPrice: 25, availableStock: 10, maxPerCustomer: 5, enabled: true },
  ],
  reservations: [],
  isTrusted: false,
  paymentMethods: ["yape"],
  serverNow: "2026-11-24T17:00:00Z",
  customer,
};
const pick = (garment: number, key: string, value: string) =>
  fireEvent.click(screen.getByRole("button", { name: `${key} ${value} de la prenda ${garment}` }));

beforeEach(() => {
  jest.clearAllMocks();
  (getPublicLive as jest.Mock).mockResolvedValue(data);
  (reserveLiveProduct as jest.Mock).mockResolvedValue({ reservation: {} });
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: jest.fn(() => "dc94e9b1-2439-4f75-a458-f83d2a740013") });
});

test("the pack card asks color and size of each garment and keeps one button that says what is missing", async () => {
  render(<PublicLivePage storeId="store" />);
  const card = within(await screen.findByRole("article", { name: "Pack 2 Polos a elegir" }));
  expect(card.getByText(/2 prendas · eliges color y talla de cada una · Ahorras S\/\s21\.00/)).toBeInTheDocument();
  expect(card.getByRole("button", { name: "Elige color y talla de la prenda 1" })).toBeDisabled();
  pick(1, "Color", "Blanco");
  // La talla L de Blanco no tiene stock.
  expect(screen.getByRole("button", { name: "Talla L de la prenda 1" })).toBeDisabled();
  pick(1, "Talla", "S");
  expect(card.getByRole("button", { name: "Elige color y talla de la prenda 2" })).toBeDisabled();
  pick(2, "Color", "Blanco");
  pick(2, "Talla", "M");
  expect(card.getByRole("button", { name: /^Separar pack ·/ })).toBeEnabled();
});

test("separating sends the packChoice (one entry per chosen variant) and a normal product is untouched", async () => {
  render(<PublicLivePage storeId="store" />);
  await screen.findByRole("article", { name: "Pack 2 Polos a elegir" });
  pick(1, "Color", "Blanco");
  pick(1, "Talla", "S");
  pick(2, "Color", "Blanco");
  pick(2, "Talla", "M");
  fireEvent.click(screen.getByRole("button", { name: /^Separar pack ·/ }));
  await waitFor(() => expect(reserveLiveProduct).toHaveBeenCalledTimes(1));
  const [, , body] = (reserveLiveProduct as jest.Mock).mock.calls[0];
  expect(body.variantId).toBe("pack-var");
  expect(body.quantity).toBe(1);
  expect(body.packChoice).toEqual([
    { slot: 1, variantId: "bl-s", quantity: 1 },
    { slot: 1, variantId: "bl-m", quantity: 1 },
  ]);
  // El producto normal sigue con su botón de siempre y sin packChoice.
  fireEvent.click(within(screen.getByRole("article", { name: "Polo" })).getByRole("button", { name: /Separar ·/ }));
  await waitFor(() => expect(reserveLiveProduct).toHaveBeenCalledTimes(2));
  expect((reserveLiveProduct as jest.Mock).mock.calls[1][2].packChoice).toBeUndefined();
});

test("a sold out pack says so and cannot be separated", async () => {
  (getPublicLive as jest.Mock).mockResolvedValue({
    ...data,
    products: [{ ...data.products[0], availableStock: 0 }, data.products[1]],
  });
  render(<PublicLivePage storeId="store" />);
  const card = within(await screen.findByRole("article", { name: "Pack 2 Polos a elegir" }));
  pick(1, "Color", "Blanco");
  pick(1, "Talla", "S");
  pick(2, "Color", "Blanco");
  pick(2, "Talla", "M");
  expect(card.getByRole("button", { name: "Pack agotado" })).toBeDisabled();
});
