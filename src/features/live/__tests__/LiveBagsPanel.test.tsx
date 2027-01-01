import { fireEvent, render, screen, within } from "@testing-library/react";
import LiveReservationsPanel from "../LiveReservationsPanel";
import type { LiveAdminBag, LiveBagConfig, LiveConsoleData } from "../types";

const bagConfig: LiveBagConfig = {
  enabled: true,
  payEach: true,
  deposit: true,
  depositPct: 30,
  depositFor: "ALL",
  days: 7,
  shipping: "CLOSING",
  surcharge: false,
  surchargeFrom: 10,
  surchargeAmount: 5,
};
const bag = (extra: Partial<LiveAdminBag> = {}): LiveAdminBag => ({
  id: "bag-1",
  orderId: "order-1",
  status: "OPEN",
  orderNumber: "V-0042",
  openedAt: "2026-12-24T15:00:00Z",
  expiresAt: "2026-12-31T15:00:00Z",
  closedAt: null,
  units: 3,
  total: 250,
  paid: 90,
  review: 30,
  due: 130,
  shipping: { amount: 20, when: "CLOSING" },
  surcharge: 0,
  canShip: true,
  customer: { name: "Ana Torres", phone: "955000001" },
  purchases: [
    {
      checkoutId: "c1",
      createdAt: "2026-12-24T15:00:00Z",
      channel: "LIVE",
      units: 2,
      items: [{ name: "Short Sastre", quantity: 2 }],
      amount: 160,
      payMode: "DEPOSIT",
      payNow: 48,
      paymentStatus: "APPROVED",
    },
    {
      checkoutId: "c2",
      createdAt: "2026-12-26T15:00:00Z",
      channel: "WHATSAPP",
      units: 1,
      items: [{ name: "Polo", quantity: 1 }],
      amount: 70,
      payMode: "FULL",
      payNow: 70,
      paymentStatus: "UNDER_REVIEW",
    },
  ],
  ...extra,
});
const data = (config: Partial<LiveConsoleData["config"]> = {}) =>
  ({
    config: { allowAccumulation: false, bag: bagConfig, ...config },
    products: [],
    reservations: [],
    customers: [],
    trustedCustomers: [],
    serverNow: "2026-12-28T15:00:00Z",
  }) as unknown as LiveConsoleData;
const handlers = () => ({
  onLink: jest.fn(),
  onClose: jest.fn(),
  onConfig: jest.fn(),
  onRetry: jest.fn(),
});
const open = (bags: LiveAdminBag[] | null, value = data(), h = handlers(), error = "") => {
  render(
    <LiveReservationsPanel
      data={value}
      canManage
      canOperate
      busy={false}
      onRelease={jest.fn()}
      onTrust={jest.fn()}
      onTrustPhone={jest.fn()}
      onPaymentLink={jest.fn()}
      bagsTab={{ bags, error, ...h }}
    />,
  );
  fireEvent.click(screen.getByRole("tab", { name: /Bolsas abiertas/ }));
  return h;
};

describe("Apartados › Bolsas abiertas (punto 18)", () => {
  test("la pestaña lleva el número de bolsas", () => {
    open([bag(), bag({ id: "bag-2" })]);
    expect(screen.getByRole("tab", { name: /Bolsas abiertas/ })).toHaveTextContent("2");
  });

  test("sin bolsas dice que no hay", () => {
    open([]);
    expect(screen.getByText("No hay bolsas abiertas.")).toBeInTheDocument();
  });

  test("apagada en Configuración ofrece ir a cambiarla", () => {
    const h = open([], data({ bag: { ...bagConfig, enabled: false } }));
    expect(screen.getByText(/Está apagado en Configuración/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar →" }));
    expect(h.onConfig).toHaveBeenCalled();
  });

  test("encendida resume los términos del negocio", () => {
    open([]);
    expect(screen.getByText(/plazo 7 días · envío al cerrar la bolsa/)).toBeInTheDocument();
  });

  test("la tarjeta muestra cliente, orden, plazo, compras y totales", () => {
    open([bag()]);
    const card = screen.getByRole("article");
    expect(within(card).getByText(/Ana Torres/)).toBeInTheDocument();
    expect(within(card).getByText("V-0042")).toBeInTheDocument();
    expect(within(card).getByText("Se envía en 3 días")).toBeInTheDocument();
    expect(within(card).getByText(/2 compras · 3 prendas/)).toBeInTheDocument();
    expect(within(card).getByText(/Adelanto S\/\s?48/)).toBeInTheDocument();
    expect(within(card).getByText(/Pago total S\/\s?70/)).toBeInTheDocument();
    expect(within(card).getByText("Pagado").nextSibling).toHaveTextContent(/90/);
    expect(within(card).getByText("Falta").nextSibling).toHaveTextContent(/130/);
    expect(within(card).getByText(/Envío .*20.* al cerrar/)).toBeInTheDocument();
  });

  test("pasado el plazo avisa que hay que enviar", () => {
    open([bag({ expiresAt: "2026-12-26T15:00:00Z" })]);
    expect(screen.getByText("Se pasó del plazo · enviar")).toBeInTheDocument();
  });

  test("«Link para pagar lo que falta» pide el link de esa bolsa", () => {
    const h = open([bag()]);
    fireEvent.click(screen.getByRole("button", { name: "Link para pagar lo que falta" }));
    expect(h.onLink).toHaveBeenCalledWith(expect.objectContaining({ id: "bag-1" }));
  });

  test("sin saldo no hay link que mandar", () => {
    open([bag({ due: 0 })]);
    expect(screen.getByRole("button", { name: "Link para pagar lo que falta" })).toBeDisabled();
  });

  test("cerrar pide confirmar y avisa cuánto queda por cobrar", () => {
    const h = open([bag()]);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar bolsa y pasar a despacho" }));
    expect(h.onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/por cobrar/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sí, cerrar" }));
    expect(h.onClose).toHaveBeenCalledWith(expect.objectContaining({ id: "bag-1" }));
  });

  test("con pagos por validar manda a Finanzas", () => {
    open([bag()]);
    expect(screen.getByRole("link", { name: "Validar en Finanzas →" })).toHaveAttribute(
      "href",
      expect.stringContaining("/finanzas"),
    );
  });

  test("sin permiso de operar no se puede cerrar", () => {
    render(
      <LiveReservationsPanel
        data={data()}
        canManage
        canOperate={false}
        busy={false}
        onRelease={jest.fn()}
        onTrust={jest.fn()}
        onTrustPhone={jest.fn()}
        onPaymentLink={jest.fn()}
        bagsTab={{ bags: [bag()], error: "", ...handlers() }}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /Bolsas abiertas/ }));
    expect(screen.getByRole("button", { name: "Cerrar bolsa y pasar a despacho" })).toBeDisabled();
  });

  test("si falla la carga muestra el error y deja reintentar", () => {
    const h = open(null, data(), handlers(), "No se pudieron cargar las bolsas.");
    expect(screen.getByText("No se pudieron cargar las bolsas.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(h.onRetry).toHaveBeenCalled();
  });

  test("sin bagsTab la pestaña no aparece", () => {
    render(
      <LiveReservationsPanel
        data={data()}
        canManage
        canOperate
        busy={false}
        onRelease={jest.fn()}
        onTrust={jest.fn()}
        onTrustPhone={jest.fn()}
        onPaymentLink={jest.fn()}
      />,
    );
    expect(screen.queryByRole("tab", { name: /Bolsas abiertas/ })).not.toBeInTheDocument();
  });
});
