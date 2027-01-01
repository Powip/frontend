import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getPublicLive, identifyLiveCustomer, reserveLiveProduct } from "../liveService";
import PublicLivePage from "../PublicLivePage";
import type { LiveProduct, LivePublicData } from "../types";

configure({ asyncUtilTimeout: 1500 });
jest.setTimeout(20000);

jest.mock("../liveService", () => ({
  ...jest.requireActual("../liveService"),
  getPublicLive: jest.fn(),
  reserveLiveProduct: jest.fn(),
  identifyLiveCustomer: jest.fn(),
  liveVisitorToken: jest.fn(() => "visitor-private"),
}));

const customer = { name: "María Torres", phone: "987654321" };
const dress = (size: string, over: Partial<LiveProduct> = {}): LiveProduct => ({
  variantId: `dress-${size}`,
  productId: "dress",
  variantLabel: `Rojo / ${size}`,
  name: "Vestido",
  sku: `V-${size}`,
  attributes: { Color: "Rojo", Talla: size },
  livePrice: 50,
  regularPrice: 60,
  availableStock: 5,
  maxPerCustomer: null,
  enabled: true,
  ...over,
});
const base = (products: LiveProduct[], maxReservedUnits = 20): LivePublicData => ({
  store: { id: "store", name: "Tienda" },
  config: {
    enabled: true,
    allowBuyNow: true,
    allowReservations: true,
    reservationMinutes: 15,
    maxReservedUnits,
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
  products,
  reservations: [],
  isTrusted: false,
  paymentMethods: ["yape"],
  serverNow: "2026-10-29T17:00:00Z",
  customer,
});
const card = () => within(screen.getByRole("article", { name: "Vestido" }));
// El color se elige una vez y se conserva al agregar otra talla.
const pick = (size: string) => {
  const color = card().getByRole("button", { name: "Rojo" });
  if (color.getAttribute("aria-pressed") !== "true") fireEvent.click(color);
  fireEvent.click(card().getByRole("button", { name: size }));
};
const addAnother = () => fireEvent.click(card().getByRole("button", { name: /Agregar otra talla/ }));
const sent = () => (reserveLiveProduct as jest.Mock).mock.calls.map((call) => [call[2].variantId, call[2].quantity]);

async function open(products: LiveProduct[], maxReservedUnits?: number, known = true) {
  const data = base(products, maxReservedUnits);
  (getPublicLive as jest.Mock).mockResolvedValue(known ? data : { ...data, customer: undefined });
  render(<PublicLivePage storeId="store" />);
  if (!known) fireEvent.click(await screen.findByRole("button", { name: /Solo quiero mirar primero/ }));
  await screen.findByRole("article", { name: "Vestido" });
}

beforeEach(() => {
  jest.clearAllMocks();
  (reserveLiveProduct as jest.Mock).mockReset().mockResolvedValue({});
  let sequence = 0;
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: jest.fn(() => `command-${++sequence}`) });
});

describe("catálogo del live: varias tallas en un solo «Separar»", () => {
  it("S y M juntas: separa las dos con su stock y avisa de ambas", async () => {
    await open([dress("S"), dress("M")]);
    expect(card().queryByRole("button", { name: /Agregar otra/ })).not.toBeInTheDocument(); // aún no eligió talla
    pick("S");
    addAnother();
    expect(card().getByRole("list", { name: "Variantes para separar" })).toHaveTextContent("Rojo / S × 1");
    pick("M");
    expect(card().getByRole("button", { name: /Separar 2 · S\/.100/ })).toBeEnabled();
    fireEvent.click(card().getByRole("button", { name: /Separar 2/ }));
    await waitFor(() => expect(reserveLiveProduct).toHaveBeenCalledTimes(2));
    expect(sent()).toEqual([["dress-S", 1], ["dress-M", 1]]);
    expect(await screen.findByRole("status")).toHaveTextContent("✓ Separado: 1 × Vestido (Rojo / S) · 1 × Vestido (Rojo / M)");
    expect(card().queryByRole("list", { name: "Variantes para separar" })).not.toBeInTheDocument();
  });

  it("2 de la misma talla sigue siendo un solo apartado de 2", async () => {
    await open([dress("S"), dress("M")]);
    pick("S");
    fireEvent.click(card().getByRole("button", { name: /Sumar cantidad/ }));
    fireEvent.click(card().getByRole("button", { name: /Separar/ }));
    await waitFor(() => expect(reserveLiveProduct).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual([["dress-S", 2]]);
  });

  it("si suma la misma talla dos veces, las cantidades se juntan y el stock de esa talla manda", async () => {
    await open([dress("S", { availableStock: 3 }), dress("M")]);
    pick("S");
    fireEvent.click(card().getByRole("button", { name: /Sumar cantidad/ }));
    addAnother(); // 2 S en la lista
    pick("S"); // otra vez S: queda 1 de 3
    expect(card().getByRole("button", { name: /Sumar cantidad/ })).toBeDisabled();
    addAnother(); // 3 S
    expect(card().getByRole("list", { name: "Variantes para separar" })).toHaveTextContent("Rojo / S × 3");
    pick("S"); // ya no queda ninguna S
    expect(card().getByText("Ya sumaste todo lo disponible")).toBeInTheDocument();
    pick("M");
    fireEvent.click(card().getByRole("button", { name: /Separar 4/ }));
    await waitFor(() => expect(reserveLiveProduct).toHaveBeenCalledTimes(2));
    expect(sent()).toEqual([["dress-S", 3], ["dress-M", 1]]);
  });

  it("el «Máximo por cliente» del producto se reparte entre las tallas", async () => {
    const limit = { maxPerCustomer: 3, remainingLimit: 3 };
    await open([dress("S", limit), dress("M", limit)]);
    pick("S");
    fireEvent.click(card().getByRole("button", { name: /Sumar cantidad/ }));
    addAnother(); // 2 S de 3
    pick("M");
    expect(card().getByRole("button", { name: /Sumar cantidad/ })).toBeDisabled(); // solo queda 1
    fireEvent.click(card().getByRole("button", { name: /Separar 3/ }));
    await waitFor(() => expect(reserveLiveProduct).toHaveBeenCalledTimes(2));
    expect(sent()).toEqual([["dress-S", 2], ["dress-M", 1]]);
  });

  it("el tope de prendas del cliente también cuenta lo sumado", async () => {
    await open([dress("S"), dress("M")], 3);
    pick("S");
    fireEvent.click(card().getByRole("button", { name: /Sumar cantidad/ }));
    fireEvent.click(card().getByRole("button", { name: /Sumar cantidad/ }));
    addAnother(); // 3 S = todo lo permitido
    pick("M");
    expect(card().getByText("Ya sumaste todo lo disponible")).toBeInTheDocument();
    expect(card().getByRole("button", { name: /Separar 3/ })).toBeEnabled();
  });

  it("si una talla falla se detiene: las ya separadas salen de la lista y la que falló queda para reintentar", async () => {
    await open([dress("S"), dress("M")]);
    (reserveLiveProduct as jest.Mock).mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("No queda stock suficiente."));
    pick("S");
    addAnother();
    pick("M");
    fireEvent.click(card().getByRole("button", { name: /Separar 2/ }));
    await waitFor(() => expect(reserveLiveProduct).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(card().queryByText("Rojo / S × 1")).not.toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveTextContent("✓ Separado: 1 × Vestido (Rojo / S)");
    expect(card().getByRole("button", { name: /Separar/ })).toBeEnabled(); // M sigue elegida para reintentar
  });

  it("una talla sumada se puede quitar antes de separar", async () => {
    await open([dress("S"), dress("M")]);
    pick("S");
    addAnother();
    fireEvent.click(card().getByRole("button", { name: "Quitar Rojo / S de la lista" }));
    expect(card().queryByRole("list", { name: "Variantes para separar" })).not.toBeInTheDocument();
    expect(card().getByRole("button", { name: "Elige talla" })).toBeDisabled();
    expect(card().getByRole("button", { name: "Rojo" })).toHaveAttribute("aria-pressed", "true");
  });

  it("si aún no dejó su WhatsApp, pide el número una sola vez y luego separa todas las tallas", async () => {
    (identifyLiveCustomer as jest.Mock).mockResolvedValue({ customer });
    await open([dress("S"), dress("M")], undefined, false);
    pick("S");
    addAnother();
    pick("M");
    fireEvent.click(card().getByRole("button", { name: /Separar 2/ }));
    expect(reserveLiveProduct).not.toHaveBeenCalled();
    fireEvent.change(await screen.findByLabelText("WhatsApp"), { target: { value: customer.phone } });
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: customer.name } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar a comprar" }));
    await waitFor(() => expect(reserveLiveProduct).toHaveBeenCalledTimes(2));
    expect(sent()).toEqual([["dress-S", 1], ["dress-M", 1]]);
  });
});
