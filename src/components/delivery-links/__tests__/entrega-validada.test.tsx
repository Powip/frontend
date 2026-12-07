import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { DeliveryLinkSummary } from "@/services/deliveryLinksService";
import * as service from "@/services/deliveryLinksService";
import { DeliveryLinkOrdersDialog, orderCollectionText } from "../DeliveryLinkOrdersDialog";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() },
}));
jest.mock("@/services/deliveryLinksService", () => ({
  ...jest.requireActual("@/services/deliveryLinksService"),
  getDeliveryLink: jest.fn(),
  listDeliveryLinks: jest.fn(),
  renewDeliveryLinkOrder: jest.fn(),
}));

const getLink = jest.mocked(service.getDeliveryLink);
const listLinks = jest.mocked(service.listDeliveryLinks);
const renew = jest.mocked(service.renewDeliveryLinkOrder);

const link = (overrides: Partial<DeliveryLinkSummary> = {}): DeliveryLinkSummary => ({
  id: "l-1",
  label: "OLV-07DIC",
  guideId: "g-1",
  guideNumber: "GE-202612-00001",
  driverName: "Ana Torres",
  driverPhone: "987654321",
  courierName: "Moto propia",
  status: "ACTIVE",
  validity: "48H",
  expiresAt: "2026-12-09T04:59:59.000Z",
  config: service.DEFAULT_DELIVERY_LINK_CONFIG,
  openCount: 0,
  lastOpenedAt: null,
  createdAt: "2026-12-07T15:00:00.000Z",
  createdByEmail: null,
  cancelledAt: null,
  cancelReason: null,
  counts: { orders: 1, delivered: 0, failed: 1, pending: 0 },
  ...overrides,
});

function withQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } });
});

describe("Entrega validada (B): lo cobrado por el repartidor no es «nada por cobrar»", () => {
  it("separa lo que falta de lo que el repartidor declaró y está por validar", () => {
    expect(orderCollectionText({ missing: 0, pendingDriver: 0 })).toBe("Nada por cobrar");
    expect(orderCollectionText({})).toBe("Nada por cobrar");
    expect(orderCollectionText({ missing: 0, pendingDriver: 115 })).toBe(
      "S/ 115.00 cobrado por el repartidor · por validar",
    );
    expect(orderCollectionText({ missing: 20, pendingDriver: 95 })).toBe(
      "Falta cobrar S/ 20.00 · S/ 95.00 cobrado por el repartidor · por validar",
    );
  });

  it("el diálogo muestra el cobro por validar y el estado de la revisión con su motivo", async () => {
    getLink.mockResolvedValue({
      link: link(),
      url: null,
      orders: [
        {
          orderId: "o-1",
          orderNumber: "ORD-164742",
          status: "DELIVERED",
          orderStatus: "EN_ENVIO",
          deliveredAt: "2026-12-07T19:32:00.000Z",
          customerName: "Lucía",
          grandTotal: 115,
          advance: 0,
          missing: 0,
          pendingDriver: 115,
          reviewStatus: "PENDING",
          photos: [],
        },
        {
          orderId: "o-2",
          orderNumber: "ORD-2",
          status: "FAILED",
          orderStatus: "EN_ENVIO",
          customerName: "Pedro",
          grandTotal: 50,
          missing: 50,
          failureReason: "STORE_REJECTED",
          failureNote: "La foto no muestra el paquete",
          reviewStatus: "REJECTED",
          reviewReason: "La foto no muestra el paquete",
          photos: [],
        },
      ],
    });
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    expect(
      await screen.findByText(/S\/ 115\.00 cobrado por el repartidor · por validar/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nada por cobrar/)).not.toBeInTheDocument();
    expect(screen.getByText("Entregado · por validar")).toBeInTheDocument();
    expect(screen.getByText("No conforme")).toBeInTheDocument();
    expect(screen.getByText("Motivo: La foto no muestra el paquete")).toBeInTheDocument();
    expect(screen.getByText(/La tienda la marcó no conforme/)).toBeInTheDocument();
  });
});

describe("Entrega validada (A): link vencido sin otro activo", () => {
  const orders = [
    {
      orderId: "o-1",
      orderNumber: "ORD-9",
      status: "ASSIGNED",
      orderStatus: "EN_ENVIO",
      photos: [],
    },
  ];

  it("ofrece crear un link nuevo y mover el pedido desde la misma ventana", async () => {
    const expired = link({ status: "EXPIRED" });
    getLink.mockResolvedValue({ link: expired, url: null, orders });
    listLinks.mockResolvedValue({
      items: [],
      kpis: { activeLinks: 0, ordersInRoute: 0, deliveredToday: 0, failedToday: 0 },
    });
    renew.mockResolvedValue({
      link: link({ id: "l-9", label: "OLV-08DIC" }),
      url: "http://localhost:3063/rep/tok-nuevo",
    });
    render(withQuery(<DeliveryLinkOrdersDialog link={expired} onClose={jest.fn()} />));
    fireEvent.click(await screen.findByRole("button", { name: /Reasignar a otro link/ }));
    expect(await screen.findByText(/Crea un link nuevo aquí mismo/)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: /Crear link nuevo y mover/ });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(renew).toHaveBeenCalledTimes(1));
    expect(renew).toHaveBeenCalledWith("l-1", "o-1");
    expect(await screen.findByTestId("failed-order-renewed-url")).toHaveTextContent(
      "http://localhost:3063/rep/tok-nuevo",
    );
    expect(screen.getByRole("link", { name: /WhatsApp/ }).getAttribute("href")).toContain(
      "wa.me/51987654321",
    );
    fireEvent.click(screen.getByRole("button", { name: /Copiar/ }));
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        "http://localhost:3063/rep/tok-nuevo",
      ),
    );
  });

  it("la URL del link nuevo sigue visible cuando la recarga ya no trae el pedido movido", async () => {
    const expired = link({ status: "EXPIRED" });
    const other = { orderId: "o-2", orderNumber: "ORD-10", status: "DELIVERED", orderStatus: "ENTREGADO", photos: [] };
    getLink.mockResolvedValue({ link: expired, url: null, orders: [...orders, other] });
    listLinks.mockResolvedValue({
      items: [],
      kpis: { activeLinks: 0, ordersInRoute: 0, deliveredToday: 0, failedToday: 0 },
    });
    renew.mockImplementation(async () => {
      // Igual que ms-ventas: el detalle del link omite los pedidos reasignados.
      getLink.mockResolvedValue({ link: expired, url: null, orders: [other] });
      return { link: link({ id: "l-9", label: "OLV-08DIC" }), url: "http://localhost:3063/rep/tok-2" };
    });
    render(withQuery(<DeliveryLinkOrdersDialog link={expired} onClose={jest.fn()} />));
    fireEvent.click(await screen.findByRole("button", { name: /Reasignar a otro link/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Crear link nuevo y mover/ }));
    await waitFor(() => expect(getLink.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(await screen.findByTestId("failed-order-renewed-url")).toHaveTextContent(
      "http://localhost:3063/rep/tok-2",
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Reasignar a otro link/ })).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId("failed-order-renewed")).toBeInTheDocument();
  });

  it("con el link todavía activo no ofrece link nuevo (se reasigna o sigue ahí)", async () => {
    getLink.mockResolvedValue({
      link: link(),
      url: null,
      orders: [{ ...orders[0], status: "FAILED", failureReason: "NO_CONTESTA" as const }],
    });
    listLinks.mockResolvedValue({
      items: [link()],
      kpis: { activeLinks: 1, ordersInRoute: 0, deliveredToday: 0, failedToday: 0 },
    });
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    fireEvent.click(await screen.findByRole("button", { name: /Reasignar a otro link/ }));
    expect(await screen.findByText(/No hay otro link activo/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Crear link nuevo y mover/ }),
    ).not.toBeInTheDocument();
  });
});
