import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DeliveryLinkGuideCard } from "../DeliveryLinkGuideCard";
import { DeliveryLinkOrdersDialog } from "../DeliveryLinkOrdersDialog";
import { DELIVERY_POLL_MS, DELIVERY_POLL_OPTIONS } from "../delivery-polling";
import * as service from "@/services/deliveryLinksService";
import type { DeliveryLinkSummary } from "@/services/deliveryLinksService";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
jest.mock("@/services/deliveryLinksService", () => ({
  ...jest.requireActual("@/services/deliveryLinksService"),
  listGuideDeliveryLinks: jest.fn(),
  getDeliveryLink: jest.fn(),
}));

const listByGuide = jest.mocked(service.listGuideDeliveryLinks);
const getLink = jest.mocked(service.getDeliveryLink);

const GUIDE = { id: "g-1", guideNumber: "GE-1", courierName: "Olva", courierPhone: null, status: "APROBADA" };
const link = (delivered: number): DeliveryLinkSummary => ({
  id: "l-1",
  label: "OLV-02DIC",
  guideId: "g-1",
  guideNumber: "GE-1",
  driverName: "Carlos",
  driverPhone: "987654321",
  courierName: "Olva",
  status: "ACTIVE",
  validity: "TODAY",
  expiresAt: "2026-12-02T04:59:59.000Z",
  config: service.DEFAULT_DELIVERY_LINK_CONFIG,
  openCount: 0,
  lastOpenedAt: null,
  createdAt: "2026-12-01T15:00:00.000Z",
  createdByEmail: null,
  cancelledAt: null,
  cancelReason: null,
  counts: { orders: 2, delivered, failed: 0, pending: 2 - delivered },
});

const setVisibility = (value: "visible" | "hidden") =>
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
const advance = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  setVisibility("visible");
});
afterEach(() => {
  jest.useRealTimers();
  setVisibility("visible");
});

describe("auto-refresco del módulo repartidor", () => {
  it("opciones: 10-15 s, solo con la pestaña visible y al volver a ella", () => {
    expect(DELIVERY_POLL_MS).toBeGreaterThanOrEqual(10_000);
    expect(DELIVERY_POLL_MS).toBeLessThanOrEqual(15_000);
    expect(DELIVERY_POLL_OPTIONS).toMatchObject({
      refetchInterval: DELIVERY_POLL_MS,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
    });
  });

  it("tarjeta de guía: se actualiza sola, sin spinner, y con la pestaña oculta no consulta", async () => {
    listByGuide.mockResolvedValue([link(0)]);
    render(<QueryClientProvider client={new QueryClient()}><DeliveryLinkGuideCard guide={GUIDE} orders={[]} /></QueryClientProvider>);
    await advance(0);
    expect(await screen.findByText(/OLV-02DIC · 2 pedidos/)).toBeInTheDocument();
    expect(listByGuide).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    await advance(DELIVERY_POLL_MS * 2);
    expect(listByGuide).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    listByGuide.mockResolvedValue([link(1)]);
    await advance(DELIVERY_POLL_MS);
    expect(listByGuide.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/OLV-02DIC · 2 pedidos/)).toBeInTheDocument();
  });

  it("tarjeta de guía: un refresco que falla no tapa lo que ya se veía", async () => {
    listByGuide.mockResolvedValue([link(0)]);
    render(<QueryClientProvider client={new QueryClient()}><DeliveryLinkGuideCard guide={GUIDE} orders={[]} /></QueryClientProvider>);
    await advance(0);
    expect(await screen.findByText(/OLV-02DIC · 2 pedidos/)).toBeInTheDocument();
    listByGuide.mockRejectedValue(new Error("red"));
    await advance(DELIVERY_POLL_MS);
    expect(screen.getByText(/OLV-02DIC · 2 pedidos/)).toBeInTheDocument();
  });

  it("pedidos del link: vuelve a consultar solo cada 12 s con el diálogo abierto", async () => {
    getLink.mockResolvedValue({ link: link(0), url: null, orders: [] });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <DeliveryLinkOrdersDialog link={link(0)} onClose={() => undefined} />
      </QueryClientProvider>,
    );
    await advance(0);
    expect(getLink).toHaveBeenCalledTimes(1);
    await advance(DELIVERY_POLL_MS + 100);
    expect(getLink).toHaveBeenCalledTimes(2);
  });
});
