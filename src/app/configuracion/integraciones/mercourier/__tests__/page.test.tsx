/**
 * Tests: pantalla de MERCourier (app/configuracion/integraciones/mercourier/page.tsx)
 *
 * 1. Sin conectar: muestra «Conectar con MERCourier» y, al pulsarlo, va a la dirección de MERCourier.
 * 2. Quien no es administrador no ve el botón de conectar.
 * 3. Vuelta con `?conexion=error&motivo=permiso_denegado`: muestra el motivo en español simple.
 * 4. Cuenta en revisión: avisa y no muestra el formulario de pedidos.
 * 5. Conectada: cotiza un envío.
 * 6. Conectada: revisa (sin crear) y registra un pedido con cobro al entregar, con llave de registro.
 * 7. Error por campo y límite de solicitudes (espera N segundos).
 * 8. Lista: «Anular» solo en pedidos pendientes; anula con motivo.
 * 9. Desconectar pide confirmación.
 * 10. Finanzas (solo administrador): totales, caja por día, liquidaciones y detalle; máximo 31 días.
 */
import type React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/services/mercourierService", () => {
  const actual = jest.requireActual("@/services/mercourierService");
  return {
    ...actual,
    getMercourierConnection: jest.fn(),
    refreshMercourierConnection: jest.fn(),
    startMercourierConnect: jest.fn(),
    disconnectMercourier: jest.fn(),
    getMercourierCatalog: jest.fn(),
    quoteMercourier: jest.fn(),
    validateMercourierShipment: jest.fn(),
    createMercourierShipment: jest.fn(),
    listMercourierShipments: jest.fn(),
    getMercourierShipment: jest.fn(),
    getMercourierLabel: jest.fn(),
    cancelMercourierShipment: jest.fn(),
    rescheduleMercourierShipment: jest.fn(),
    getMercourierFinanceDays: jest.fn(),
    getMercourierFinanceDay: jest.fn(),
    getMercourierPayouts: jest.fn(),
  };
});
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import { useAuth } from "@/contexts/AuthContext";
import * as service from "@/services/mercourierService";
import MercourierPage from "../page";

const api = service as jest.Mocked<typeof service>;
const mockAuth = useAuth as jest.Mock;

const disconnected: service.MercourierConnection = {
  connected: false,
  status: "desconectada",
  statusReason: null,
  storeId: null,
  brandName: null,
  contactName: null,
  email: null,
  allowedServices: [],
  connectedAt: null,
  activatedAt: null,
};
const activeConnection: service.MercourierConnection = {
  ...disconnected,
  connected: true,
  status: "activa",
  storeId: "77",
  brandName: "Tienda Prueba Powip",
  email: "tienda@example.com",
  allowedServices: ["normal", "express"],
  connectedAt: "2026-11-30T15:00:00.000Z",
};
const catalog: service.MercourierCatalog = {
  services: [
    { value: "normal", label: "Normal" },
    { value: "express", label: "Express" },
  ],
  branches: [],
  districts: [
    { name: "Miraflores", rates: { normal: 10 } },
    { name: "Surco", rates: { normal: 12 } },
  ],
  nextServiceDate: null,
};
const pendingRow: service.MercourierShipmentRow = {
  trackingCode: "MERC-9000001",
  trackingUrl: null,
  externalReference: "P-1",
  status: "PENDIENTE",
  statusLabel: "Pendiente de recojo",
  statusAt: null,
  serviceLabel: "MERC Emprendedor",
  scheduledDate: "2026-12-01",
  recipientName: "María López",
  recipientPhone: "987654321",
  recipientDistrict: "Miraflores",
  paymentMode: "EFECTIVO",
  operationAmount: 95,
  shippingCost: 10,
  cancelReason: null,
  createdAt: null,
};
const deliveredRow: service.MercourierShipmentRow = { ...pendingRow, trackingCode: "MERC-9000002", status: "ENTREGADO", statusLabel: "Entregado" };

const axiosError = (status: number, data: unknown, headers: Record<string, string> = {}) =>
  Object.assign(new Error("fail"), { isAxiosError: true, response: { status, data, headers } });

const signIn = (role = "ADMINISTRADOR") =>
  mockAuth.mockReturnValue({ auth: { company: { id: "c1" }, accessToken: "t", user: { id: "u1", role, permissions: [] } } });

const renderActive = async () => {
  api.getMercourierConnection.mockResolvedValue(activeConnection);
  render(<MercourierPage />);
  await screen.findByText("Cotizar un envío");
};

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, "", "/configuracion/integraciones/mercourier");
  signIn();
  api.getMercourierConnection.mockResolvedValue(disconnected);
  api.getMercourierCatalog.mockResolvedValue(catalog);
  api.listMercourierShipments.mockResolvedValue({ items: [], total: 0, page: 1, perPage: 10 });
  api.getMercourierFinanceDays.mockResolvedValue([]);
  api.getMercourierPayouts.mockResolvedValue({ items: [], total: 0, page: 1, perPage: 50 });
});

describe("MERCourier · conexión", () => {
  it("sin conectar: el botón lleva a MERCourier", async () => {
    api.startMercourierConnect.mockReturnValue(new Promise(() => undefined));
    render(<MercourierPage />);
    const button = await screen.findByRole("button", { name: "Conectar con MERCourier" });
    expect(screen.getByText("Sin conectar")).toBeInTheDocument();
    expect(screen.queryByText("Registrar un pedido")).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(api.startMercourierConnect).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "Abriendo MERCourier…" })).toBeDisabled();
  });

  it("quien no es administrador no puede conectar", async () => {
    signIn("Vendedor");
    render(<MercourierPage />);
    expect(await screen.findByText(/Solo un administrador de la empresa/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Conectar con MERCourier" })).not.toBeInTheDocument();
  });

  it("explica por qué no se conectó al volver de MERCourier", async () => {
    window.history.replaceState(null, "", "/configuracion/integraciones/mercourier?conexion=error&motivo=permiso_denegado");
    render(<MercourierPage />);
    expect(await screen.findByText(/No diste el permiso en MERCourier/)).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("avisa que quedó conectada al volver de MERCourier", async () => {
    window.history.replaceState(null, "", "/configuracion/integraciones/mercourier?conexion=ok");
    api.getMercourierConnection.mockResolvedValue(activeConnection);
    render(<MercourierPage />);
    expect(await screen.findByText("Tu tienda quedó conectada con MERCourier.")).toBeInTheDocument();
    expect(await screen.findByText("Tienda Prueba Powip")).toBeInTheDocument();
  });

  it("cuenta en revisión: avisa y no deja registrar", async () => {
    api.getMercourierConnection.mockResolvedValue({ ...activeConnection, status: "pendiente_aprobacion" });
    render(<MercourierPage />);
    expect(await screen.findByText(/MERCourier está revisando tu cuenta/)).toBeInTheDocument();
    expect(screen.queryByText("Registrar un pedido")).not.toBeInTheDocument();
    expect(api.getMercourierCatalog).not.toHaveBeenCalled();
  });

  it("desconectar pide confirmación", async () => {
    api.disconnectMercourier.mockResolvedValue(disconnected);
    await renderActive();
    await userEvent.click(screen.getByRole("button", { name: "Desconectar" }));
    expect(api.disconnectMercourier).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(api.disconnectMercourier).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("button", { name: "Conectar con MERCourier" })).toBeInTheDocument();
  });
});

describe("MERCourier · cotizar y registrar", () => {
  it("cotiza un envío", async () => {
    api.quoteMercourier.mockResolvedValue({ district: "Miraflores", serviceType: "normal", shippingCost: 10 });
    await renderActive();
    await userEvent.selectOptions(screen.getByLabelText("Distrito de entrega"), "Miraflores");
    await userEvent.click(screen.getByRole("button", { name: "Cotizar" }));
    expect(api.quoteMercourier).toHaveBeenCalledWith("normal", "Miraflores");
    expect(await screen.findByTestId("merc-quote-result")).toHaveTextContent("S/ 10.00");
  });

  const fillForm = async (withCharge: boolean) => {
    await userEvent.type(screen.getByLabelText("Nombre de quien recibe"), "María López");
    await userEvent.type(screen.getByLabelText("Celular"), "987654321");
    await userEvent.type(screen.getByLabelText("Dirección de entrega"), "Av. Larco 450");
    await userEvent.selectOptions(screen.getByLabelText("Distrito"), "Miraflores");
    if (withCharge) {
      await userEvent.selectOptions(screen.getByLabelText("¿Se cobra al entregar?"), "EFECTIVO");
      await userEvent.type(screen.getByLabelText("Monto a cobrar (S/)"), "95");
    }
  };

  it("revisa sin crear y luego registra con cobro al entregar", async () => {
    const shipment = { tracking_code: "MERC-9000001", status: "PENDIENTE", service_label: "MERC Emprendedor", scheduled_date: "2026-12-01", payment: { mode: "EFECTIVO", operation_amount: 95, shipping_cost: 10 } };
    api.validateMercourierShipment.mockResolvedValue({ dryRun: true, replayed: false, shipment: { ...shipment, tracking_code: undefined } });
    api.createMercourierShipment.mockResolvedValue({ dryRun: false, replayed: false, shipment });
    await renderActive();
    await fillForm(true);

    await userEvent.click(screen.getByRole("button", { name: "Revisar pedido" }));
    expect(await screen.findByTestId("merc-review")).toHaveTextContent("Aún no se registró");
    expect(api.createMercourierShipment).not.toHaveBeenCalled();
    expect(api.validateMercourierShipment).toHaveBeenCalledWith(
      expect.objectContaining({ recipientDistrict: "Miraflores", paymentMode: "EFECTIVO", operationAmount: 95, serviceType: "normal" }),
    );

    await userEvent.click(screen.getByRole("button", { name: "Registrar pedido" }));
    expect(await screen.findByTestId("merc-created")).toHaveTextContent("MERC-9000001");
    const [input, key] = api.createMercourierShipment.mock.calls[0];
    expect(input).toEqual(expect.objectContaining({ paymentMode: "EFECTIVO", operationAmount: 95 }));
    expect(typeof key).toBe("string");
    expect(key.length).toBeGreaterThan(10);
    // la lista se vuelve a cargar con el pedido nuevo
    await waitFor(() => expect(api.listMercourierShipments).toHaveBeenCalledTimes(2));
  });

  it("sin cobro: no pide ni manda monto", async () => {
    api.validateMercourierShipment.mockResolvedValue({ dryRun: true, replayed: false, shipment: { payment: { mode: "NO_COBRAR", shipping_cost: 10 } } });
    await renderActive();
    await fillForm(false);
    expect(screen.queryByLabelText("Monto a cobrar (S/)")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Revisar pedido" }));
    expect(await screen.findByTestId("merc-review")).toHaveTextContent("No se cobra");
    const sent = api.validateMercourierShipment.mock.calls[0][0];
    expect(sent.paymentMode).toBe("NO_COBRAR");
    expect(sent).not.toHaveProperty("operationAmount");
  });

  it("muestra el error del campo que falló", async () => {
    api.validateMercourierShipment.mockRejectedValue(
      axiosError(422, { code: "validation_error", message: "Hay datos inválidos o incompletos.", fields: { recipient_phone: ["El celular no es válido."] } }),
    );
    await renderActive();
    await fillForm(false);
    await userEvent.click(screen.getByRole("button", { name: "Revisar pedido" }));
    expect(await screen.findByText("El celular no es válido.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Hay datos inválidos o incompletos.");
  });

  it("si MERCourier pide esperar, dice cuántos segundos", async () => {
    api.quoteMercourier.mockRejectedValue(
      axiosError(429, { code: "rate_limited", message: "MERCourier recibió demasiadas solicitudes.", retryAfterSeconds: 20 }, { "retry-after": "20" }),
    );
    await renderActive();
    await userEvent.selectOptions(screen.getByLabelText("Distrito de entrega"), "Surco");
    await userEvent.click(screen.getByRole("button", { name: "Cotizar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Espera 20 segundos y vuelve a intentar.");
  });
});

describe("MERCourier · pedidos registrados", () => {
  it("solo deja anular los pendientes y anula con motivo", async () => {
    api.listMercourierShipments.mockResolvedValue({ items: [pendingRow, deliveredRow], total: 2, page: 1, perPage: 10 });
    api.cancelMercourierShipment.mockResolvedValue({ tracking_code: "MERC-9000001", status: "ANULADO" });
    await renderActive();
    await screen.findByText("MERC-9000002");
    expect(screen.getAllByRole("button", { name: "Anular" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Rótulo" })).toHaveLength(2);

    await userEvent.click(screen.getByRole("button", { name: "Anular" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Anular pedido" });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText("Motivo"), "El cliente canceló");
    await userEvent.click(confirm);
    await waitFor(() => expect(api.cancelMercourierShipment).toHaveBeenCalledWith("MERC-9000001", "El cliente canceló"));
  });

  it("«Reprogramar» solo en pendientes: pide fecha nueva y avisa que cambia la guía", async () => {
    api.listMercourierShipments.mockResolvedValue({ items: [pendingRow, deliveredRow], total: 2, page: 1, perPage: 10 });
    api.rescheduleMercourierShipment.mockResolvedValue({ previousTrackingCode: "MERC-9000001", replayed: false, shipment: { tracking_code: "MERC-9000099" } });
    await renderActive();
    await screen.findByText("MERC-9000002");
    expect(screen.getAllByRole("button", { name: "Reprogramar" })).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Reprogramar" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("El número de guía cambia");
    const confirm = within(dialog).getByRole("button", { name: "Reprogramar pedido" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Nueva fecha de entrega"), { target: { value: "2099-03-10" } });
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() => expect(api.rescheduleMercourierShipment).toHaveBeenCalledWith("MERC-9000001", "2099-03-10"));
    expect(await within(dialog).findByRole("status")).toHaveTextContent("MERC-9000099");
    expect(within(dialog).getByRole("status")).toHaveTextContent("10/03/2099");
  });

  it("reprogramar: no deja elegir una fecha pasada ni la misma fecha", async () => {
    api.listMercourierShipments.mockResolvedValue({ items: [pendingRow], total: 1, page: 1, perPage: 10 });
    await renderActive();
    await userEvent.click(await screen.findByRole("button", { name: "Reprogramar" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Reprogramar pedido" });
    fireEvent.change(within(dialog).getByLabelText("Nueva fecha de entrega"), { target: { value: "2020-01-01" } });
    expect(confirm).toBeDisabled();
    expect(dialog).toHaveTextContent("no puede ser anterior a hoy");
    expect(api.rescheduleMercourierShipment).not.toHaveBeenCalled();
  });

  it("reprogramar: si MERCourier ya lo recogió, muestra el motivo y no cierra", async () => {
    api.listMercourierShipments.mockResolvedValue({ items: [pendingRow], total: 1, page: 1, perPage: 10 });
    api.rescheduleMercourierShipment.mockRejectedValue(
      axiosError(409, { code: "not_reschedulable", message: "MERCourier ya procesó el pedido MERC-9000001 (estado RECOGIDO)." }),
    );
    await renderActive();
    await userEvent.click(await screen.findByRole("button", { name: "Reprogramar" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nueva fecha de entrega"), { target: { value: "2099-03-10" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Reprogramar pedido" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("ya procesó el pedido");
    expect(within(dialog).getByRole("button", { name: "Reprogramar pedido" })).toBeEnabled();
  });

  it("si ya no se puede anular, muestra el motivo", async () => {
    api.listMercourierShipments.mockResolvedValue({ items: [pendingRow], total: 1, page: 1, perPage: 10 });
    api.cancelMercourierShipment.mockRejectedValue(axiosError(409, { code: "not_cancellable", message: "Este pedido ya no se puede anular porque MERCourier ya lo recogió." }));
    await renderActive();
    await userEvent.click(await screen.findByRole("button", { name: "Anular" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Motivo"), "Prueba");
    await userEvent.click(within(dialog).getByRole("button", { name: "Anular pedido" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("ya no se puede anular");
  });

  it("muestra el seguimiento con sus movimientos", async () => {
    api.listMercourierShipments.mockResolvedValue({ items: [pendingRow], total: 1, page: 1, perPage: 10 });
    api.getMercourierShipment.mockResolvedValue({
      tracking_code: "MERC-9000001",
      status: "EN_RUTA",
      status_label: "En ruta",
      recipient: { name: "María López", phone: "987654321", address: "Av. Larco 450", district: "Miraflores" },
      payment: { mode: "EFECTIVO", operation_amount: 95, shipping_cost: 10 },
      timeline: [{ status: "PENDIENTE", label: "Pedido registrado", at: "2026-11-30T15:00:00Z" }, { status: "EN_RUTA", label: "Salió a reparto", at: "2026-12-01T14:00:00Z" }],
    });
    await renderActive();
    await userEvent.click(await screen.findByRole("button", { name: "Seguimiento" }));
    const panel = await screen.findByTestId("merc-tracking");
    expect(panel).toHaveTextContent("En ruta");
    expect(panel).toHaveTextContent("Salió a reparto");
    expect(panel).toHaveTextContent("S/ 95.00 · Efectivo");
  });

  it("muestra las fechas como día/mes/año y oculta la barra del rótulo que no funciona", async () => {
    api.listMercourierShipments.mockResolvedValue({ items: [pendingRow], total: 1, page: 1, perPage: 10 });
    api.getMercourierShipment.mockResolvedValue({
      tracking_code: "MERC-9000001",
      status: "PENDIENTE",
      scheduled_date: "2026-12-01",
      timeline: [{ event: "CREATED", event_label: "Pedido registrado", status: "PENDIENTE", at: "01/12/2026 09:30" }],
    });
    api.getMercourierLabel.mockResolvedValue('<div class="bar"><button>Imprimir</button></div>');
    await renderActive();
    await userEvent.click(await screen.findByRole("button", { name: "Seguimiento" }));
    const panel = await screen.findByTestId("merc-tracking");
    expect(panel).toHaveTextContent("01/12/2026");
    expect(panel).toHaveTextContent("01/12/2026 09:30");
    expect(panel).not.toHaveTextContent("2026-12-01");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Rótulo" }));
    const frame = await screen.findByTitle("Rótulo MERC-9000001");
    expect(frame.getAttribute("srcdoc")).toContain(".bar{display:none!important}");
  });
});

describe("MERCourier · finanzas", () => {
  const day: service.MercourierFinanceDay = {
    date: "2026-12-01",
    orders: { total: 2, delivered: 1, onRoute: 0, pending: 1, incidents: 0 },
    collectedTotal: 85.5,
    collectedByMerc: 85.5,
    paidDirectlyToBrand: 0,
    posCommission: 0,
    serviceCost: 20,
    serviceCostInProgress: 0,
    balance: 65.5,
    balanceType: null,
    dayClosed: false,
    paidByMerc: 30,
    paidByStore: 0,
    underReview: 0,
    pending: 35.5,
    paymentStatus: "en_proceso",
  };

  it("muestra lo cobrado, lo descontado, lo depositado, el saldo y el detalle del día", async () => {
    api.getMercourierFinanceDays.mockResolvedValue([day]);
    api.getMercourierPayouts.mockResolvedValue({
      items: [{ id: "7", date: "2026-12-02", action: "pagar_a_cliente", amount: 30, note: null }],
      total: 1,
      page: 1,
      perPage: 50,
    });
    api.getMercourierFinanceDay.mockResolvedValue({
      ...day,
      shipments: [{ trackingCode: "MERC-9000002", recipientName: "Ana", recipientDistrict: "Barranco", status: "ENTREGADO", collectedTotal: 85.5, paidToBrand: 0, serviceCost: 10, costInProgress: true }],
    });
    await renderActive();
    const card = await screen.findByTestId("merc-finance");
    await waitFor(() => expect(within(card).getByTestId("merc-finance-collected")).toHaveTextContent("S/ 85.50"));
    expect(within(card).getByTestId("merc-finance-cost")).toHaveTextContent("S/ 20.00");
    expect(within(card).getByTestId("merc-finance-paid")).toHaveTextContent("S/ 30.00");
    expect(within(card).getByTestId("merc-finance-balance")).toHaveTextContent("A tu favor S/ 65.50");
    expect(within(card).getByText("01/12/2026")).toBeInTheDocument();
    expect(within(card).getByText("MERCourier te depositó")).toBeInTheDocument();

    await userEvent.click(within(card).getByRole("button", { name: "Ver pedidos" }));
    const detail = await screen.findByTestId("merc-finance-detail");
    expect(api.getMercourierFinanceDay).toHaveBeenCalledWith("2026-12-01");
    expect(within(detail).getByText("MERC-9000002")).toBeInTheDocument();
  });

  it("sin movimientos lo dice claro, y no deja pedir más de 31 días", async () => {
    await renderActive();
    const card = await screen.findByTestId("merc-finance");
    expect(await within(card).findByText("No hay movimientos en estas fechas.")).toBeInTheDocument();
    expect(within(card).getByText("Aún no hay liquidaciones en estas fechas.")).toBeInTheDocument();
    api.getMercourierFinanceDays.mockClear();
    const from = within(card).getByLabelText("Desde");
    await userEvent.clear(from);
    await userEvent.type(from, "2026-01-01");
    await userEvent.click(within(card).getByRole("button", { name: "Ver fechas" }));
    expect(await within(card).findByText("Elige como máximo 31 días.")).toBeInTheDocument();
    expect(api.getMercourierFinanceDays).not.toHaveBeenCalled();
  });

  it("quien no es administrador no ve las finanzas", async () => {
    signIn("VENDEDOR");
    await renderActive();
    expect(screen.queryByTestId("merc-finance")).not.toBeInTheDocument();
    expect(api.getMercourierFinanceDays).not.toHaveBeenCalled();
  });
});
