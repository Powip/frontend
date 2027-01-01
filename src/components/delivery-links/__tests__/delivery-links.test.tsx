import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { AnularLinkDialog } from "../AnularLinkDialog";
import { cashDifference, DeliveryLinkClosingDialog, parseCashAmount } from "../DeliveryLinkClosingDialog";
import { DeliveryLinkGuideCard } from "../DeliveryLinkGuideCard";
import { DeliveryLinkOrdersDialog } from "../DeliveryLinkOrdersDialog";
import { NuevoLinkDialog } from "../NuevoLinkDialog";
import * as service from "@/services/deliveryLinksService";
import * as codesService from "@/services/deliveryCodesService";
import type { DeliveryLinkSummary } from "@/services/deliveryLinksService";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
jest.mock("@/services/deliveryLinksService", () => ({
  ...jest.requireActual("@/services/deliveryLinksService"),
  createDeliveryLink: jest.fn(),
  cancelDeliveryLink: jest.fn(),
  listGuideDeliveryLinks: jest.fn(),
  getDeliveryLink: jest.fn(),
  getDeliveryLinkClosing: jest.fn(),
  closeDeliveryLinkDay: jest.fn(),
  receiveDeliveryLinkCash: jest.fn(),
  listDeliveryLinks: jest.fn(),
  reassignDeliveryLinkOrder: jest.fn(),
  returnDeliveryLinkOrderToPrepared: jest.fn(),
  settleDeliveryLinkGuide: jest.fn(),
}));

jest.mock("@/services/deliveryCodesService", () => ({
  ...jest.requireActual("@/services/deliveryCodesService"),
  getDeliveryCodeSettings: jest.fn(),
}));

const getStoreSettings = jest.mocked(codesService.getDeliveryCodeSettings);
const createLink = jest.mocked(service.createDeliveryLink);
const cancelLink = jest.mocked(service.cancelDeliveryLink);
const listByGuide = jest.mocked(service.listGuideDeliveryLinks);
const getLink = jest.mocked(service.getDeliveryLink);
const getClosing = jest.mocked(service.getDeliveryLinkClosing);
const closeDay = jest.mocked(service.closeDeliveryLinkDay);
const receiveCash = jest.mocked(service.receiveDeliveryLinkCash);
const listLinks = jest.mocked(service.listDeliveryLinks);
const reassignOrder = jest.mocked(service.reassignDeliveryLinkOrder);
const returnOrder = jest.mocked(service.returnDeliveryLinkOrderToPrepared);
const settleGuide = jest.mocked(service.settleDeliveryLinkGuide);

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
  getStoreSettings.mockResolvedValue({
    requireDeliveryCode: true,
    updatedAt: null,
    updatedByEmail: null,
    requireDeliveryPhoto: true,
    photoUpdatedAt: null,
    photoUpdatedByEmail: null,
  });
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } });
});

describe("NuevoLinkDialog", () => {
  it("desde una guía: marca los pedidos listos, bloquea el entregado y crea con la validez elegida", async () => {
    createLink.mockResolvedValue({ link: link(), url: "http://localhost:3063/rep/abc" });
    const onCreated = jest.fn();
    render(withQuery(<NuevoLinkDialog open onOpenChange={jest.fn()} guide={GUIDE} ordersByGuide={{ "g-1": ORDERS }} onCreated={onCreated} />));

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
    // Sin tocar los interruptores no se manda elección propia: vale el ajuste de la tienda.
    const sentConfig = createLink.mock.calls[0][0].config;
    expect(sentConfig).not.toHaveProperty("requireCode");
    expect(sentConfig).not.toHaveProperty("requirePhoto");
  });

  it("parte del ajuste de la tienda y manda la elección solo si se cambia para esta guía", async () => {
    getStoreSettings.mockResolvedValue({
      requireDeliveryCode: true,
      updatedAt: null,
      updatedByEmail: null,
      requireDeliveryPhoto: true,
      photoUpdatedAt: null,
      photoUpdatedByEmail: null,
    });
    createLink.mockResolvedValue({ link: link(), url: "http://localhost:3063/rep/abc" });
    const onCreated = jest.fn();
    render(withQuery(<NuevoLinkDialog open onOpenChange={jest.fn()} guide={GUIDE} ordersByGuide={{ "g-1": ORDERS }} onCreated={onCreated} />));

    const photo = screen.getByLabelText("Pedir la foto de la entrega");
    const code = screen.getByLabelText("Pedir el código del cliente");
    await waitFor(() => expect(photo).not.toBeDisabled());
    expect(photo).toBeChecked();
    expect(code).toBeChecked();
    expect(screen.getAllByText("Igual que la tienda: se pide.")).toHaveLength(2);

    fireEvent.click(photo);
    expect(photo).not.toBeChecked();
    expect(screen.getByText("Cambiado solo para esta guía: no se pide.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nombre del repartidor"), { target: { value: "Carlos" } });
    fireEvent.click(screen.getByRole("button", { name: /Generar y copiar link/ }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    const sentConfig = createLink.mock.calls[0][0].config;
    expect(sentConfig).toMatchObject({ requirePhoto: false });
    expect(sentConfig).not.toHaveProperty("requireCode");
  });

  it("si la tienda no pide código ni foto, los interruptores parten apagados y volver a prender manda la elección", async () => {
    getStoreSettings.mockResolvedValue({
      requireDeliveryCode: false,
      updatedAt: null,
      updatedByEmail: null,
      requireDeliveryPhoto: false,
      photoUpdatedAt: null,
      photoUpdatedByEmail: null,
    });
    createLink.mockResolvedValue({ link: link(), url: "http://localhost:3063/rep/abc" });
    const onCreated = jest.fn();
    render(withQuery(<NuevoLinkDialog open onOpenChange={jest.fn()} guide={GUIDE} ordersByGuide={{ "g-1": ORDERS }} onCreated={onCreated} />));

    const code = screen.getByLabelText("Pedir el código del cliente");
    await waitFor(() => expect(screen.getAllByText("Igual que la tienda: no se pide.")).toHaveLength(2));
    expect(code).not.toBeChecked();
    expect(screen.getByLabelText("Pedir la foto de la entrega")).not.toBeChecked();

    fireEvent.click(code);
    expect(code).toBeChecked();
    fireEvent.change(screen.getByLabelText("Nombre del repartidor"), { target: { value: "Carlos" } });
    fireEvent.click(screen.getByRole("button", { name: /Generar y copiar link/ }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    const sentConfig = createLink.mock.calls[0][0].config;
    expect(sentConfig).toMatchObject({ requireCode: true });
    expect(sentConfig).not.toHaveProperty("requirePhoto");
  });

  it("si no se puede leer el ajuste de la tienda, parte pidiendo todo como hoy", async () => {
    getStoreSettings.mockRejectedValue(new Error("403"));
    render(withQuery(<NuevoLinkDialog open onOpenChange={jest.fn()} guide={GUIDE} ordersByGuide={{ "g-1": ORDERS }} onCreated={jest.fn()} />));
    await waitFor(() => expect(screen.getByLabelText("Pedir la foto de la entrega")).not.toBeDisabled());
    expect(screen.getByLabelText("Pedir la foto de la entrega")).toBeChecked();
    expect(screen.getByLabelText("Pedir el código del cliente")).toBeChecked();
  });

  it("sin guía fija: pide elegir la guía", () => {
    render(withQuery(<NuevoLinkDialog open onOpenChange={jest.fn()} guides={[GUIDE]} onCreated={jest.fn()} />));
    expect(screen.getByText("Elige la guía.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Guía"), { target: { value: "g-1" } });
    expect(screen.getByText("Irán todos los pedidos de la guía listos para entregar.")).toBeInTheDocument();
  });

  it("v2.3: solo ofrece guías y couriers de motorizado o courier manual", () => {
    const moto = { ...GUIDE, id: "g-2", guideNumber: "GE-202611-00002", courierName: "Motorizado Propio" };
    render(withQuery(<NuevoLinkDialog open soloManual onOpenChange={jest.fn()} guides={[GUIDE, moto]} onCreated={jest.fn()} />));
    const options = (label: string) => [...(screen.getByLabelText(label) as HTMLSelectElement).options].map((option) => option.text);
    expect(options("Guía")).toEqual(["Seleccionar guía…", "GE-202611-00002 · Motorizado Propio"]);
    expect(options("Courier")).toEqual(["Seleccionar courier…", "Motorizado propio", "InDriver", "Otro"]);
  });

  it("v2.3: sin guías que lleven link, lo dice", () => {
    render(withQuery(<NuevoLinkDialog open soloManual onOpenChange={jest.fn()} guides={[GUIDE]} onCreated={jest.fn()} />));
    expect(screen.getByText("No hay guías de motorizado o courier manual aprobadas, asignadas ni en ruta.")).toBeInTheDocument();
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
  it("v2.3: una guía de courier integrado no ofrece crear y dice por qué; la de motorizado sí", async () => {
    listByGuide.mockResolvedValue([]);
    const view = render(withQuery(<DeliveryLinkGuideCard guide={GUIDE} orders={ORDERS} guiasV23 />));
    expect(await screen.findByText("El link es solo para motorizado propio o courier manual.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear link" })).not.toBeInTheDocument();
    view.unmount();
    render(withQuery(<DeliveryLinkGuideCard guide={{ ...GUIDE, courierName: "Motorizado Propio" }} orders={ORDERS} guiasV23 />));
    expect(await screen.findByRole("button", { name: "Crear link" })).toBeInTheDocument();
  });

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
    resolved: { reassigned: 0, returned: 0 },
    guide: { state: "PENDING", guideId: "g-1", guideNumber: "GE-202611-00001", guideStatus: "EN_RUTA", total: 3, delivered: 2, pending: 1, message: null },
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


  it('muestra la guía, lo resuelto desde el panel y reintenta cuando quedó sin marcar', async () => {
    const blocked = { state: 'BLOCKED' as const, guideId: 'g-1', guideNumber: 'GE-202611-00001', guideStatus: 'APROBADA', total: 2, delivered: 2, pending: 0, message: 'Todos los pedidos de la guía GE-202611-00001 están entregados, pero la guía sigue APROBADA.' };
    getClosing.mockResolvedValueOnce(view({ guide: blocked, resolved: { reassigned: 1, returned: 2 } })).mockResolvedValue(view({ guide: { ...blocked, state: 'DELIVERED', guideStatus: 'ENTREGADA', message: null } }));
    settleGuide.mockResolvedValue({ ...blocked, state: 'DELIVERED', guideStatus: 'ENTREGADA', message: null });
    render(withQuery(<DeliveryLinkClosingDialog link={link()} canHandleCash={false} onClose={jest.fn()} onChanged={jest.fn()} />));
    const section = await screen.findByTestId('closing-guide');
    expect(section).toHaveTextContent('Todos los pedidos de la guía GE-202611-00001 están entregados, pero la guía sigue APROBADA.');
    expect(section).toHaveTextContent('1 reasignado a otro link · 2 devueltos a preparado');
    fireEvent.click(screen.getByRole('button', { name: /Marcar guía como entregada/ }));
    await waitFor(() => expect(settleGuide).toHaveBeenCalledWith('l-1'));
    expect(await screen.findByText(/la guía quedó cerrada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Marcar guía como entregada/ })).not.toBeInTheDocument();
  });

  it('guía pendiente: dice cuántos van y que se cierra sola', async () => {
    getClosing.mockResolvedValue(view());
    render(withQuery(<DeliveryLinkClosingDialog link={link()} canHandleCash={false} onClose={jest.fn()} onChanged={jest.fn()} />));
    expect(await screen.findByTestId('closing-guide')).toHaveTextContent('2 de 3 pedidos entregados');
    expect(screen.queryByRole('button', { name: /Marcar guía como entregada/ })).not.toBeInTheDocument();
  });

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

describe('DeliveryLinkOrdersDialog: pedidos no entregados', () => {
  const failedOrders = {
    link: link(),
    url: null,
    orders: [
      { orderId: 'o-1', orderNumber: 'ORD-000005', status: 'FAILED', orderStatus: 'EN_ENVIO', failureReason: 'NO_CONTESTA' as const, failureNote: 'Sin portero', photos: [] },
      { orderId: 'o-2', orderNumber: 'ORD-000006', status: 'ASSIGNED', orderStatus: 'EN_ENVIO', photos: [] },
      { orderId: 'o-3', orderNumber: 'ORD-000007', status: 'REASSIGNED', orderStatus: 'EN_ENVIO', photos: [] },
      { orderId: 'o-4', orderNumber: 'ORD-000008', status: 'REMOVED', orderStatus: 'PREPARADO', photos: [] },
    ],
  };
  const result = (overrides = {}) => ({ orderId: 'o-1', orderNumber: 'ORD-000005', action: 'RETURNED' as const, alreadyDone: false, message: 'ORD-000005 volvió a preparado y salió de la guía.', ...overrides });

  it('solo el pedido no entregado ofrece las dos acciones; los demás muestran su destino', async () => {
    getLink.mockResolvedValue(failedOrders);
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    expect(await screen.findByText('ORD-000005')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Reasignar a otro link/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Devolver a preparado/ })).toHaveLength(1);
    expect(screen.getByText('Pasó al link de otro repartidor.')).toBeInTheDocument();
    expect(screen.getByText('Volvió a preparado y salió de la guía.')).toBeInTheDocument();
  });

  it('un pendiente de un link cerrado también se puede resolver', async () => {
    getLink.mockResolvedValue({ ...failedOrders, link: link({ status: 'CLOSED' }) });
    render(withQuery(<DeliveryLinkOrdersDialog link={link({ status: 'CLOSED' })} onClose={jest.fn()} />));
    await screen.findByText('ORD-000006');
    expect(screen.getAllByRole('button', { name: /Devolver a preparado/ })).toHaveLength(2);
  });

  it('devolver a preparado pide confirmar y manda una sola petición aunque se haga doble clic', async () => {
    getLink.mockResolvedValue(failedOrders);
    let finish: (value: ReturnType<typeof result>) => void = () => undefined;
    returnOrder.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    fireEvent.click(await screen.findByRole('button', { name: /Devolver a preparado/ }));
    expect(returnOrder).not.toHaveBeenCalled();
    const confirm = screen.getByRole('button', { name: /Sí, devolver/ });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(returnOrder).toHaveBeenCalledTimes(1));
    expect(returnOrder).toHaveBeenCalledWith('l-1', 'o-1');
    expect(confirm).toBeDisabled();
    finish(result());
    await waitFor(() => expect(screen.queryByTestId('failed-order-return')).not.toBeInTheDocument());
  });

  it('reasignar: lista solo otros links activos y manda el elegido', async () => {
    getLink.mockResolvedValue(failedOrders);
    listLinks.mockResolvedValue({
      items: [link(), link({ id: 'l-2', driverName: 'Marta', label: 'MOT-02DIC' }), link({ id: 'l-3', driverName: 'Cerrado', status: 'CLOSED' })],
      kpis: { activeLinks: 2, ordersInRoute: 0, deliveredToday: 0, failedToday: 0 },
    });
    reassignOrder.mockResolvedValue(result({ action: 'REASSIGNED', message: 'ORD-000005 pasó al link de Marta.' }));
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    fireEvent.click(await screen.findByRole('button', { name: /Reasignar a otro link/ }));
    const select = await screen.findByLabelText('Link de destino');
    expect(Array.from((select as HTMLSelectElement).options).map((option) => option.text)).toEqual(['Elige un repartidor…', 'Marta · MOT-02DIC']);
    const submit = screen.getByRole('button', { name: 'Reasignar' });
    expect(submit).toBeDisabled();
    fireEvent.change(select, { target: { value: 'l-2' } });
    fireEvent.click(submit);
    await waitFor(() => expect(reassignOrder).toHaveBeenCalledWith('l-1', 'o-1', 'l-2'));
  });

  it('reasignar sin otro link activo avisa y no deja enviar', async () => {
    getLink.mockResolvedValue(failedOrders);
    listLinks.mockResolvedValue({ items: [link()], kpis: { activeLinks: 1, ordersInRoute: 0, deliveredToday: 0, failedToday: 0 } });
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    fireEvent.click(await screen.findByRole('button', { name: /Reasignar a otro link/ }));
    expect(await screen.findByText(/No hay otro link activo/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reasignar' })).toBeDisabled();
  });

  it('si el servidor rechaza (link cerrado), muestra el motivo y recarga', async () => {
    const { toast } = jest.requireMock('sonner') as { toast: { error: jest.Mock } };
    getLink.mockResolvedValue(failedOrders);
    returnOrder.mockRejectedValue({ response: { data: { message: 'La guía GE-1 está CANCELADA: no se pueden devolver pedidos.' } } });
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    fireEvent.click(await screen.findByRole('button', { name: /Devolver a preparado/ }));
    fireEvent.click(screen.getByRole('button', { name: /Sí, devolver/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('La guía GE-1 está CANCELADA: no se pueden devolver pedidos.'));
    await waitFor(() => expect(getLink.mock.calls.length).toBeGreaterThan(1));
  });

  it('avisa cuando la guía quedó entregada o bloqueada tras devolver', async () => {
    const { toast } = jest.requireMock('sonner') as { toast: { success: jest.Mock; warning: jest.Mock } };
    getLink.mockResolvedValue(failedOrders);
    returnOrder.mockResolvedValue(result({ guide: { state: 'BLOCKED', guideId: 'g-1', guideNumber: 'GE-1', guideStatus: 'CREADA', total: 1, delivered: 1, pending: 0, message: 'La guía GE-1 está en estado CREADA.' } }));
    render(withQuery(<DeliveryLinkOrdersDialog link={link()} onClose={jest.fn()} />));
    fireEvent.click(await screen.findByRole('button', { name: /Devolver a preparado/ }));
    fireEvent.click(screen.getByRole('button', { name: /Sí, devolver/ }));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith('La guía GE-1 está en estado CREADA.'));
  });
});
