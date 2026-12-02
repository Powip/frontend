import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { AnularLinkDialog } from "../AnularLinkDialog";
import { cashDifference, DeliveryLinkClosingDialog, parseCashAmount } from "../DeliveryLinkClosingDialog";
import { DeliveryLinkGuideCard } from "../DeliveryLinkGuideCard";
import { DeliveryLinkOrdersDialog } from "../DeliveryLinkOrdersDialog";
import { NuevoLinkDialog } from "../NuevoLinkDialog";
import * as service from "@/services/deliveryLinksService";
import type { DeliveryLinkSummary } from "@/services/deliveryLinksService";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/deliveryLinksService", () => ({
  ...jest.requireActual("@/services/deliveryLinksService"),
  createDeliveryLink: jest.fn(),
  cancelDeliveryLink: jest.fn(),
  listGuideDeliveryLinks: jest.fn(),
  getDeliveryLink: jest.fn(),
  getDeliveryLinkClosing: jest.fn(),
  closeDeliveryLinkDay: jest.fn(),
  receiveDeliveryLinkCash: jest.fn(),
}));

const createLink = jest.mocked(service.createDeliveryLink);
const cancelLink = jest.mocked(service.cancelDeliveryLink);
const listByGuide = jest.mocked(service.listGuideDeliveryLinks);
const getLink = jest.mocked(service.getDeliveryLink);
const getClosing = jest.mocked(service.getDeliveryLinkClosing);
const closeDay = jest.mocked(service.closeDeliveryLinkDay);
const receiveCash = jest.mocked(service.receiveDeliveryLinkCash);

const GUIDE = { id: "g-1", guideNumber: "GE-202611-00001", courierName: "Olva Courier", courierPhone: null, status: "APROBADA" };
const ORDERS = [
  { id: "o-1", orderNumber: "ORD-000005", customerName: "Ana", status: "ASIGNADO_A_GUIA" },
  { id: "o-2", orderNumber: "ORD-000006", customerName: "Luis", status: "EN_ENVIO" },
  { id: "o-3", orderNumber: "ORD-000007", customerName: "Rosa", status: "ENTREGADO" },
];
const link = (overrides: Partial<DeliveryLinkSummary> = {}): DeliveryLinkSummary => ({
  id: "l-1",
  label: "OLV-02DIC",
  guideId: "g-1",
  guideNumber: "GE-202611-00001",
  driverName: "Carlos",
  driverPhone: "987654321",
  courierName: "Olva Courier",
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
  counts: { orders: 2, delivered: 0, failed: 0, pending: 2 },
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

describe("NuevoLinkDialog", () => {
  it("desde una guía: marca los pedidos listos, bloquea el entregado y crea con la validez elegida", async () => {
    createLink.mockResolvedValue({ link: link(), url: "http://localhost:3063/rep/abc" });
    const onCreated = jest.fn();
    render(<NuevoLinkDialog open onOpenChange={jest.fn()} guide={GUIDE} ordersByGuide={{ "g-1": ORDERS }} onCreated={onCreated} />);

    expect(screen.getByLabelText("Pedido ORD-000005")).toBeChecked();
    expect(screen.getByLabelText("Pedido ORD-000006")).toBeChecked();
    expect(screen.getByLabelText("Pedido ORD-000007")).toBeDisabled();
    expect(screen.getByLabelText("Courier")).toHaveValue("Olva Courier");

    const submit = screen.getByRole("button", { name: /Generar y copiar link/ });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Nombre del repartidor"), { target: { value: " Carlos " } });
    fireEvent.change(screen.getByLabelText("Validez del link"), { target: { value: "48H" } });
    fireEvent.click(screen.getByLabelText("Pedido ORD-000006"));
    fireEvent.click(submit);

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(createLink).toHaveBeenCalledWith(
      expect.objectContaining({ guideId: "g-1", orderIds: ["o-1"], driverName: "Carlos", courierName: "Olva Courier", validity: "48H" }),
    );
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("http://localhost:3063/rep/abc");
  });

  it("sin guía fija: pide elegir la guía", () => {
    render(<NuevoLinkDialog open onOpenChange={jest.fn()} guides={[GUIDE]} onCreated={jest.fn()} />);
    expect(screen.getByText("Elige la guía.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Guía"), { target: { value: "g-1" } });
    expect(screen.getByText("Irán todos los pedidos de la guía listos para entregar.")).toBeInTheDocument();
  });
});

describe("AnularLinkDialog", () => {
  it("exige motivo de 3 caracteres y lo envía", async () => {
    cancelLink.mockResolvedValue(link({ status: "CANCELLED" }));
    const onCancelled = jest.fn();
    render(<AnularLinkDialog link={link()} onClose={jest.fn()} onCancelled={onCancelled} />);
    const button = screen.getByRole("button", { name: "Anular link" });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "no" } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "  Cambió de ruta " } });
    fireEvent.click(button);
    await waitFor(() => expect(onCancelled).toHaveBeenCalled());
    expect(cancelLink).toHaveBeenCalledWith("l-1", "Cambió de ruta");
  });
});

describe("DeliveryLinkGuideCard", () => {
  it("muestra el link activo con copiar, WhatsApp y anular", async () => {
    listByGuide.mockResolvedValue([link(), link({ id: "l-0", label: "OLV-01DIC", status: "CANCELLED" })]);
    render(withQuery(<DeliveryLinkGuideCard guide={GUIDE} orders={ORDERS} />));
    expect(await screen.findByText(/OLV-02DIC · 2 pedidos/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copiar link/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /WhatsApp/ })).toBeInTheDocument();
    expect(screen.getByText("Anulado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear link" })).toBeInTheDocument();
  });

  it("guía sin aprobar: no ofrece crear", async () => {
    listByGuide.mockResolvedValue([]);
    render(withQuery(<DeliveryLinkGuideCard guide={{ ...GUIDE, status: "CREADA" }} orders={ORDERS} />));
    expect(await screen.findByText("Aprueba la guía para crear un link.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear link" })).toBeNull();
  });
});

describe("DeliveryLinkOrdersDialog (parte 2)", () => {
  it("muestra el no entregado con motivo, nota y la foto del repartidor", async () => {
    getLink.mockResolvedValue({
      link: link({ counts: { orders: 2, delivered: 0, failed: 1, pending: 1 } }),
      url: null,
      orders: [
        {
          orderId: "o-1",
          orderNumber: "ORD-000005",
          status: "FAILED",
          orderStatus: "EN_ENVIO",
          failedAt: "2026-12-02T19:32:00.000Z",
          failureReason: "NO_CONTESTA",
          failureNote: "Toqué 3 veces",
          photos: [{ type: "DELIVERY_FAILED", url: "https://storage.test/foto.jpg", createdAt: "2026-12-02T19:32:00.000Z" }],
        },
        { orderId: "o-2", orderNumber: "ORD-000006", status: "ASSIGNED", orderStatus: "EN_ENVIO", photos: [] },
      ],
    });
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    expect(await screen.findByText("ORD-000005")).toBeInTheDocument();
    expect(screen.getByText("No entregado")).toBeInTheDocument();
    expect(screen.getByText(/No contesta/)).toBeInTheDocument();
    expect(screen.getByText("Toqué 3 veces")).toBeInTheDocument();
    expect(screen.getByText("Pendiente")).toBeInTheDocument();
    expect(screen.getByAltText("Foto del repartidor")).toHaveAttribute("src", "https://storage.test/foto.jpg");
    expect(getLink).toHaveBeenCalledWith("l-1");
  });

  it("foto sin URL firmada: muestra el marcador, no una imagen rota", async () => {
    getLink.mockResolvedValue({
      link: link(),
      url: null,
      orders: [
        {
          orderId: "o-1",
          orderNumber: "ORD-000005",
          status: "FAILED",
          orderStatus: "EN_ENVIO",
          failureReason: "OTRO",
          failureNote: "Portón cerrado",
          photos: [{ type: "DELIVERY_FAILED", url: null, createdAt: "2026-12-02T19:32:00.000Z" }],
        },
      ],
    });
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    expect(await screen.findByTitle("Foto no disponible")).toBeInTheDocument();
    expect(screen.queryByAltText("Foto del repartidor")).not.toBeInTheDocument();
  });

  it("muestra cliente, montos, etiqueta del método, comprobante y foto de entrega", async () => {
    getLink.mockResolvedValue({
      link: link(),
      url: null,
      orders: [
        {
          orderId: "o-1",
          orderNumber: "JR-3",
          status: "DELIVERED",
          orderStatus: "ENTREGADO",
          deliveredAt: "2026-12-02T19:32:00.000Z",
          customerName: "Lucía Prueba",
          address: "Av. Test 123, Miraflores",
          dni: "12345678",
          grandTotal: 120,
          advance: 20,
          missing: 100,
          payment: { method: "YAPE", status: "PENDING", amount: 100, hasVoucher: true },
          voucherUrl: "https://storage.test/voucher.jpg",
          photos: [{ type: "DELIVERY", url: "https://storage.test/entrega.jpg", createdAt: "2026-12-02T19:32:00.000Z" }],
        },
        {
          orderId: "o-2",
          orderNumber: "JR-2",
          status: "ASSIGNED",
          orderStatus: "EN_ENVIO",
          customerName: "Pedro Efectivo",
          grandTotal: 80,
          advance: 0,
          missing: 80,
          payment: { method: "EFECTIVO", status: "PENDING", amount: 80, hasVoucher: false },
          voucherUrl: null,
          photos: [],
        },
      ],
    });
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    expect(await screen.findByText("Lucía Prueba")).toBeInTheDocument();
    expect(screen.getByText("Av. Test 123, Miraflores")).toBeInTheDocument();
    expect(screen.getByText("DNI 12345678")).toBeInTheDocument();
    expect(screen.getByText(/Total S\/ 120\.00 · Adelanto S\/ 20\.00 · Falta cobrar S\/ 100\.00/)).toBeInTheDocument();
    const tags = screen.getAllByTestId("delivery-link-method-tag").map((tag) => tag.textContent);
    expect(tags).toEqual(["YAPE", "EFECTIVO"]);
    expect(screen.getByRole("link", { name: "Ver comprobante" })).toHaveAttribute("href", "https://storage.test/voucher.jpg");
    expect(screen.getByRole("link", { name: "Ver foto de entrega" })).toHaveAttribute("href", "https://storage.test/entrega.jpg");
    expect(screen.getAllByRole("link", { name: "Ver comprobante" })).toHaveLength(1);
  });
});

describe("DeliveryLinkClosingDialog (parte 5)", () => {
  const figures = { delivered: 2, failed: 1, pending: 1, cashExpected: 90.3, cashPending: 90.3, vouchersPending: 1 };
  const view = (overrides: Partial<service.DeliveryLinkClosingView> = {}): service.DeliveryLinkClosingView => ({
    link: {
      id: "l-1",
      label: "OLV-02DIC",
      driverName: "Rosa",
      courierName: "Olva Courier",
      guideNumber: "GE-202611-00001",
      status: "ACTIVE",
      expiresAt: "2026-12-02T04:59:59.000Z",
      closedAt: null,
    },
    closing: null,
    figures,
    failedOrders: [{ orderId: "o-1", orderNumber: "ORD-000005", failureReason: "NO_CONTESTA", failureNote: "Toqué 3 veces" }],
    pendingOrders: [{ orderId: "o-2", orderNumber: "ORD-000006" }],
    payments: [
      { id: "p-1", orderNumber: "ORD-000007", method: "EFECTIVO", amount: 50, status: "PENDING" },
      { id: "p-2", orderNumber: "ORD-000008", method: "YAPE", amount: 40.3, status: "PENDING" },
    ],
    canClose: true,
    canReceiveCash: false,
    ...overrides,
  });
  const closed = {
    closedBy: "DRIVER" as const,
    closedAt: "2026-12-02T22:00:00.000Z",
    delivered: 2,
    failed: 1,
    pending: 1,
    cashExpected: 90.3,
    cashDeclared: 80,
    vouchersPending: 1,
    note: "Di vuelto de más",
    cashReceived: null,
    reviewedAt: null,
    reviewedByEmail: null,
    declaredDifference: -10.3,
    receivedDifference: null,
  };

  it("día abierto: vista previa, no entregados con motivo, pedidos que vuelven y cerrar con nota", async () => {
    getClosing.mockResolvedValueOnce(view()).mockResolvedValue(view({ closing: { ...closed, closedBy: "USER", cashDeclared: null, declaredDifference: null, note: "Cierra tienda" }, canClose: false, canReceiveCash: true }));
    closeDay.mockResolvedValue({});
    const onChanged = jest.fn();
    render(withQuery(<DeliveryLinkClosingDialog link={link()} canHandleCash onClose={jest.fn()} onChanged={onChanged} />));

    expect(await screen.findByText(/vista previa del cierre/)).toBeInTheDocument();
    expect(screen.getByText(/ORD-000005 · No contesta/)).toBeInTheDocument();
    expect(screen.getByText("ORD-000006")).toBeInTheDocument();
    expect(screen.getAllByTestId("closing-payment")).toHaveLength(2);
    expect(screen.getByText("S/ 90.30")).toBeInTheDocument();
    expect(screen.getByText(/el pedido sin entregar queda libre/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nota (opcional)"), { target: { value: "Cierra tienda" } });
    fireEvent.click(screen.getByRole("button", { name: /Cerrar día/ }));
    await waitFor(() => expect(closeDay).toHaveBeenCalledWith("l-1", "Cierra tienda"));
    expect(onChanged).toHaveBeenCalled();
    expect(await screen.findByText(/Cerrado por la tienda/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cerrar día/ })).toBeNull();
  });

  it("cerrado por el repartidor con faltante: muestra la diferencia y Finanzas recibe el efectivo", async () => {
    getClosing.mockResolvedValue(view({ closing: closed, canClose: false, canReceiveCash: true }));
    receiveCash.mockResolvedValue({});
    render(withQuery(<DeliveryLinkClosingDialog link={link()} canHandleCash onClose={jest.fn()} onChanged={jest.fn()} />));

    expect(await screen.findByText(/Cerrado por el repartidor/)).toBeInTheDocument();
    expect(screen.getByText("Faltan S/ 10.30")).toBeInTheDocument();
    expect(screen.getByTestId("closing-note")).toHaveTextContent("Di vuelto de más");

    const amount = screen.getByLabelText("Monto recibido (S/)");
    expect(amount).toHaveValue("80.00");
    fireEvent.change(amount, { target: { value: "abc" } });
    expect(screen.getByRole("button", { name: /Recibí el efectivo/ })).toBeDisabled();
    fireEvent.change(amount, { target: { value: "80" } });
    fireEvent.click(screen.getByRole("button", { name: /Recibí el efectivo/ }));
    await waitFor(() => expect(receiveCash).toHaveBeenCalledWith("l-1", 80, ""));
  });

  it("sin VIEW_FINANCES no ofrece recibir el efectivo", async () => {
    getClosing.mockResolvedValue(view({ closing: closed, canClose: false, canReceiveCash: true }));
    render(withQuery(<DeliveryLinkClosingDialog link={link()} canHandleCash={false} onClose={jest.fn()} onChanged={jest.fn()} />));
    expect(await screen.findByText("Solo Finanzas puede registrar el efectivo recibido.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Recibí el efectivo/ })).toBeNull();
  });

  it("diferencia y monto", () => {
    expect(cashDifference(null)).toBeNull();
    expect(cashDifference(0)).toEqual({ text: "Cuadra", badge: "success" });
    expect(cashDifference(-10.3)).toEqual({ text: "Faltan S/ 10.30", badge: "error" });
    expect(cashDifference(2)).toEqual({ text: "Sobran S/ 2.00", badge: "warning" });
    expect(parseCashAmount("80,5")).toBe(80.5);
    expect(parseCashAmount("0")).toBe(0);
    expect(parseCashAmount("1.234")).toBeNull();
    expect(parseCashAmount("")).toBeNull();
  });
});
