import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { DeliveryLinkSummary, DeliveryRouteMoney, DeliveryRouteOrder } from "@/services/deliveryLinksService";
import * as service from "@/services/deliveryLinksService";
import { DeliveryLinksView } from "../DeliveryLinksView";
import { RouteCodePill, RouteRenditionLine } from "../routeMoney";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ hasPermission: () => true }) }));
jest.mock("@/components/modals/CustomerServiceModal", () => ({
  __esModule: true,
  default: ({ open, orderId }: { open: boolean; orderId: string }) =>
    open ? <div role="dialog">Resumen de {orderId}</div> : null,
}));
jest.mock("../PhotoFailuresCard", () => ({ PhotoFailuresCard: () => null }));
jest.mock("@/services/deliveryLinksService", () => ({
  ...jest.requireActual("@/services/deliveryLinksService"),
  listDeliveryLinks: jest.fn(),
  listDeliveryRouteOrders: jest.fn(),
  getDeliveryLink: jest.fn(),
}));

const links = jest.mocked(service.listDeliveryLinks);
const orders = jest.mocked(service.listDeliveryRouteOrders);
const detail = jest.mocked(service.getDeliveryLink);

const link = (id: string): DeliveryLinkSummary => ({
  id,
  label: `MOT-${id}`,
  guideId: "g",
  guideNumber: "GE-1",
  driverName: "Ana",
  driverPhone: null,
  courierName: "Moto",
  status: "ACTIVE",
  validity: "TODAY",
  expiresAt: "2026-12-25T04:59:00.000Z",
  config: service.DEFAULT_DELIVERY_LINK_CONFIG,
  openCount: 0,
  lastOpenedAt: null,
  createdAt: "2026-12-24T12:00:00.000Z",
  createdByEmail: null,
  cancelledAt: null,
  cancelReason: null,
  counts: { orders: 1, delivered: 0, failed: 0, pending: 1 },
});
const route = (over: Partial<DeliveryRouteMoney> = {}): DeliveryRouteMoney => ({
  linkId: "1",
  active: true,
  collected: 80,
  direct: 0,
  cash: 80,
  deposited: 0,
  approved: 0,
  toRender: 80,
  shortage: 0,
  deposits: [],
  ...over,
});

describe("DeliveryLinksView", () => {
  it("pide los pedidos de la página en una sola llamada y abre el portal del repartidor", async () => {
    links.mockResolvedValue({
      items: Array.from({ length: 21 }, (_, index) => link(String(index + 1))),
      kpis: { activeLinks: 21, ordersInRoute: 1, deliveredToday: 0, failedToday: 0 },
    });
    orders.mockResolvedValue({
      routes: [route()],
      orders: [
        {
          linkId: "1",
          orderId: "o",
          orderNumber: "ORD-1",
          status: "ASSIGNED",
          orderStatus: "EN_ENVIO",
          reviewStatus: null,
          clientName: "Lucía",
          district: "Surco",
          photos: 0,
          code: "locked",
          toCollect: 0,
          collected: 0,
          shortRequested: false,
        },
      ],
    });
    detail.mockResolvedValue({ link: link("1"), url: "https://portal/rep/x", orders: [] });
    const popup = { opener: {}, location: { href: "" }, close: jest.fn() };
    jest.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DeliveryLinksView companyId="c" guides={[]} ordersByGuide={{}} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Surco")).toBeInTheDocument();
    const cards = screen.getAllByTestId("delivery-link-row");
    expect(cards).toHaveLength(20);
    expect(orders).toHaveBeenCalledTimes(1);
    expect(orders.mock.calls[0][0]).toHaveLength(20);
    const first = within(cards[0]);
    expect(first.getByText("Pagado")).toBeInTheDocument();
    expect(first.getByText("Bloqueado")).toBeInTheDocument();
    expect(first.getByText("Por rendir: S/ 80.00")).toBeInTheDocument();
    expect(within(cards[1]).getByText("Este link no tiene pedidos.")).toBeInTheDocument();
    // «Ver» abre el resumen del pedido, no la lista de pedidos del link.
    fireEvent.click(first.getByRole("button", { name: "Ver ORD-1" }));
    expect(await screen.findByText("Resumen de o")).toBeInTheDocument();
    expect(detail).not.toHaveBeenCalled();
    fireEvent.click(first.getByRole("button", { name: /Abrir como repartidor/ }));
    await waitFor(() => expect(popup.location.href).toBe("https://portal/rep/x"));
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() => expect(orders.mock.calls.at(-1)?.[0]).toEqual(["21"]));
  });
});

describe("RouteRenditionLine", () => {
  const text = (over: Partial<DeliveryRouteMoney>) =>
    render(<RouteRenditionLine route={route(over)} />).container.textContent;
  it("dice en qué va el efectivo", () => {
    expect(text({ collected: 0, cash: 0, toRender: 0 })).toBe("");
    expect(text({ cash: 0, toRender: 0 })).toBe(
      "Le pagaron por Yape/Plin a la tienda. No tiene efectivo por rendir.",
    );
    const deposit = { id: "d", amount: 80, proofUrl: "x" };
    expect(
      text({ toRender: 0, deposited: 80, deposits: [{ ...deposit, status: "PENDING" }] }),
    ).toContain("Depositó S/ 80.00. Falta que Finanzas lo valide.");
    expect(
      text({
        toRender: 30,
        deposited: 50,
        approved: 50,
        deposits: [{ ...deposit, amount: 50, status: "APPROVED" }],
      }),
    ).toBe(
      "Por rendir: S/ 30.00. No se borra aunque el link venza. Rindió S/ 50.00, validado por Finanzas.",
    );
  });
});

describe("RouteCodePill", () => {
  const text = (over: Partial<DeliveryRouteOrder>) => {
    const view = render(<RouteCodePill order={{ status: "ASSIGNED", code: "ready", ...over } as DeliveryRouteOrder} />);
    const content = view.container.textContent;
    view.unmount();
    return content;
  };
  it("dice si la entrega sin código está liberada o pedida", () => {
    expect(text({ releaseStatus: "APPROVED" })).toBe("Liberado");
    expect(text({ code: "locked", releaseStatus: "REQUESTED" })).toBe("Pide liberar");
    expect(text({ code: "used", releaseStatus: "APPROVED" })).toBe("Validado");
    expect(text({ status: "DELIVERED", releaseStatus: "APPROVED" })).toBe("—");
  });
  it("sin el dato (servidor anterior), rechazada o sin pedir: como siempre", () => {
    expect(text({})).toBe("Activo");
    expect(text({ code: "locked", releaseStatus: "REJECTED" })).toBe("Bloqueado");
    expect(text({ releaseStatus: "NONE" })).toBe("Activo");
  });
});
