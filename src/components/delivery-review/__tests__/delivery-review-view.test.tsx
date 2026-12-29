import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import type { DeliveryReviewListItem } from "@/services/deliveryReviewService";
import * as links from "@/services/deliveryLinksService";
import * as service from "@/services/deliveryReviewService";
import { PhotoFailuresCard } from "../../delivery-links/PhotoFailuresCard";
import { DeliveryReviewView } from "../DeliveryReviewView";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() },
}));
jest.mock("@/components/orders/OrderDetailModal", () => ({ OrderDetailButton: () => null }));
jest.mock("../DeliveryReviewDialog", () => ({ DeliveryReviewDialog: () => null }));
jest.mock("@/services/deliveryLinksService", () => ({
  ...jest.requireActual("@/services/deliveryLinksService"),
  listDeliveryRouteOrders: jest.fn(),
}));
jest.mock("@/services/deliveryReviewService", () => ({
  ...jest.requireActual("@/services/deliveryReviewService"),
  listDeliveryReviews: jest.fn(),
  approveDeliveryReviews: jest.fn(),
  authorizeShortCollection: jest.fn(),
  uploadStoreDeliveryPhoto: jest.fn(),
  listPhotoFailures: jest.fn(),
}));

const list = jest.mocked(service.listDeliveryReviews);
const approve = jest.mocked(service.approveDeliveryReviews);
const routeOrders = jest.mocked(links.listDeliveryRouteOrders);
const authorize = jest.mocked(service.authorizeShortCollection);
const upload = jest.mocked(service.uploadStoreDeliveryPhoto);
const failures = jest.mocked(service.listPhotoFailures);

const row = (
  id: string,
  overrides: Partial<DeliveryReviewListItem> = {},
): DeliveryReviewListItem => ({
  orderId: id,
  orderNumber: `ORD-${id}`,
  clientName: "Lucía",
  linkId: "l-1",
  linkLabel: "MOT-24DIC",
  driverName: "Ana Torres",
  courierName: "Moto propia",
  deliveredAt: "2026-12-24T19:32:00.000Z",
  deliveredVia: "CODE",
  reviewStatus: "PENDING",
  reviewedAt: null,
  reviewedByEmail: null,
  reviewReason: null,
  clientConfirmedAt: null,
  pendingPayments: 0,
  photos: 1,
  photo: { state: "OK", reason: null },
  toCollect: 50,
  collected: 50,
  ...overrides,
});

const show = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {ui}
    </QueryClientProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  routeOrders.mockResolvedValue({ orders: [], routes: [] });
  let n = 0;
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `key-${++n}`,
  });
});

describe("DeliveryReviewView", () => {
  it("agrupa por ruta y aprueba solo las que tienen foto, una vez aunque se toque dos veces", async () => {
    list.mockResolvedValue({
      items: [
        row("1"),
        row("2"),
        row("3", { photos: 0, photo: { state: "NONE", reason: "Se dañó la cámara" } }),
        row("4", { linkId: "l-2", driverName: "Beto" }),
      ],
      pending: 4,
    });
    approve.mockResolvedValue({
      approved: ["1"],
      skipped: [{ orderId: "2", reason: "Ya se revisó." }],
    });
    show(<DeliveryReviewView />);

    const routes = await screen.findAllByTestId("delivery-review-route");
    expect(routes).toHaveLength(2);
    const first = within(routes[0]);
    expect(first.getByText("Cerrar ruta · Ana Torres · Moto propia")).toBeInTheDocument();
    expect(first.getByText("Sin foto: Se dañó la cámara")).toBeInTheDocument();
    expect(first.getByText(/1 sin foto: revísalas una por una/)).toBeInTheDocument();
    expect(first.queryByText(/lo valida Finanzas aparte/)).not.toBeInTheDocument();
    expect(first.getByText(/Los pagos que registró el repartidor se validan antes de aprobar/)).toBeInTheDocument();
    const button = first.getByRole("button", { name: "Aprobar 2 entregas con foto" });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("1 entrega aprobada."));
    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve.mock.calls[0][0]).toEqual(["1", "2"]);
    expect(toast.warning).toHaveBeenCalledWith("1 no se aprobó: Ya se revisó.");
  });

  it("la entrega sin foto porque la tienda no la pide se aprueba con un clic y no ofrece subir foto", async () => {
    list.mockResolvedValue({
      items: [
        row("1"),
        row("5", { photos: 0, photo: { state: "NONE", reason: service.PHOTO_NOT_REQUIRED_REASON } }),
        row("6", { photos: 0, photo: { state: "NONE", reason: "Se dañó la cámara" } }),
      ],
      pending: 3,
    });
    approve.mockResolvedValue({ approved: ["1", "5"], skipped: [] });
    show(<DeliveryReviewView />);

    const route = within(await screen.findByTestId("delivery-review-route"));
    expect(route.getByRole("button", { name: "Marcar conforme ORD-5" })).toBeInTheDocument();
    expect(route.queryByRole("button", { name: "Marcar conforme ORD-6" })).not.toBeInTheDocument();
    expect(route.getByText(/la tienda no la pide en esta entrega/)).toBeInTheDocument();
    expect(route.queryByLabelText("Subir foto de ORD-5")).not.toBeInTheDocument();
    expect(route.getByLabelText("Subir foto de ORD-6")).toBeInTheDocument();
    expect(route.getByText(/1 sin foto: revísalas una por una/)).toBeInTheDocument();
    fireEvent.click(route.getByRole("button", { name: "Aprobar 2 entregas" }));
    await waitFor(() => expect(approve).toHaveBeenCalled());
    expect(approve.mock.calls[approve.mock.calls.length - 1][0]).toEqual(["1", "5"]);
  });

  it("sube la foto que llegó por WhatsApp y reintenta con la misma clave", async () => {
    list.mockResolvedValue({
      items: [row("3", { photos: 0, photo: { state: "PENDING", reason: null } })],
      pending: 1,
    });
    upload.mockRejectedValueOnce(new Error("red")).mockResolvedValueOnce(undefined);
    show(<DeliveryReviewView />);
    expect(
      await screen.findByText("Foto en camino: el repartidor está sin señal"),
    ).toBeInTheDocument();
    const file = new File(["x"], "foto.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Subir foto de ORD-3"), { target: { files: [file] } });
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("Subir foto de ORD-3"), { target: { files: [file] } });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("ORD-3: foto guardada."));
    expect(upload.mock.calls.map((call) => call[3])).toEqual(["key-1", "key-1"]);
    expect(screen.getByRole("button", { name: "Aprobar 0 entregas con foto" })).toBeDisabled();
  });

  it("«Revisadas» no repite lo pendiente y «Códigos de entrega» solo sale si se puede ver", async () => {
    list.mockResolvedValue({
      items: [row("1"), row("9", { reviewStatus: "APPROVED" })],
      pending: 1,
    });
    const { unmount } = show(<DeliveryReviewView initialView="codes" />);
    expect(screen.queryByRole("tab", { name: "Códigos de entrega" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Revisadas (7 días)" }));
    expect(await screen.findByText("ORD-9")).toBeInTheDocument();
    expect(screen.queryByText("ORD-1")).toBeNull();
    unmount();

    list.mockClear();
    show(<DeliveryReviewView initialView="codes" codes={<p>códigos aquí</p>} />);
    expect(screen.getByText("códigos aquí")).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });
});

describe("dinero de la ruta", () => {
  const route = {
    linkId: "l-1",
    active: true,
    collected: 80,
    direct: 0,
    cash: 80,
    deposited: 50,
    approved: 0,
    toRender: 30,
    shortage: 20,
    deposits: [{ id: "d-1", amount: 50, status: "PENDING" as const, proofUrl: "https://x/p.jpg" }],
  };

  it("muestra cobro, depósito, deuda y lo que sigue en ruta", async () => {
    list.mockResolvedValue({ items: [row("1", { collected: 30 })], pending: 1, routes: [route] });
    routeOrders.mockResolvedValue({
      routes: [],
      orders: ["DELIVERED", "FAILED", "REASSIGNED"].map((status, index) => ({
        linkId: "l-1",
        orderId: `r-${index}`,
        orderNumber: `RUTA-${status}`,
        status,
        orderStatus: "EN_ENVIO",
        reviewStatus: null,
        clientName: null,
        district: null,
        photos: 0,
        code: "ready" as const,
        toCollect: 15,
        collected: 0,
        shortRequested: false,
      })),
    });
    show(<DeliveryReviewView />);
    expect(await screen.findByText("RUTA-FAILED")).toBeInTheDocument();
    expect(screen.queryByText("RUTA-DELIVERED")).toBeNull();
    expect(screen.queryByText("RUTA-REASSIGNED")).toBeNull();
    expect(screen.getByText("Te debe el repartidor").querySelector("b")).toHaveTextContent(
      "S/ 30.00",
    );
    expect(screen.getByText("Faltó cobrar al cliente").querySelector("b")).toHaveTextContent(
      "S/ 20.00",
    );
    expect(screen.getByRole("link", { name: "Ver comprobante" })).toHaveAttribute(
      "href",
      "https://x/p.jpg",
    );
    approve.mockResolvedValue({ approved: ["1"], skipped: [] });
    fireEvent.click(screen.getByRole("button", { name: "Marcar conforme ORD-1" }));
    await waitFor(() => expect(approve.mock.calls[0][0]).toEqual(["1"]));
  });

  it("autorizar un cobro menor pide confirmación y manda el monto que se ve", async () => {
    list.mockResolvedValue({
      items: [],
      pending: 0,
      shortCollections: [
        {
          orderId: "o-1",
          orderNumber: "ORD-7",
          clientName: "Lucía",
          linkId: "l-1",
          linkLabel: "MOT",
          driverName: "Ana",
          courierName: "Moto",
          toCollect: 50,
          collected: 38,
          missing: 12,
        },
      ],
    });
    authorize.mockResolvedValue(undefined);
    show(<DeliveryReviewView />);
    fireEvent.click(await screen.findByRole("button", { name: "Autorizar entrega de ORD-7" }));
    expect(authorize).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sí, entregar con S/ 12.00 menos" }));
    await waitFor(() => expect(authorize).toHaveBeenCalledWith("l-1", "o-1", 12));
  });
});

describe("PhotoFailuresCard", () => {
  it("muestra pedido o ruta, motivo y cómo está ahora", async () => {
    failures.mockResolvedValue([
      {
        id: "f-1",
        orderId: null,
        orderNumber: null,
        linkId: "l-1",
        linkLabel: "MOT-24DIC",
        driverName: "Ana Torres",
        kind: "deposito",
        device: "Android 13 · Chrome",
        reason: "Sin señal",
        now: "PEDIR",
        createdAt: "2026-12-24T19:32:00.000Z",
      },
    ]);
    show(<PhotoFailuresCard companyId="c-1" />);
    expect(await screen.findByText("MOT-24DIC")).toBeInTheDocument();
    expect(screen.getByText("Pedir otra foto")).toBeInTheDocument();
  });
});
