/**
 * Tests: extender una suscripción manual y dar o quitar add-ons desde el superadmin (FEAT-37 tanda 2).
 * Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AdminClient, VistaPreviaAddOn, VistaPreviaQuitarAddOn } from "@/lib/superadmin/types";
import {
  agregarAddOn,
  extender,
  getCatalogoAddOnsAdmin,
  previsualizarAddOn,
  previsualizarQuitarAddOn,
  quitarAddOn,
} from "@/services/superadminActions";
import { AddOnDialog, QuitarAddOnDialog, sePuedeQuitar } from "../_components/acciones/AddOnDialog";
import { ExtenderDialog } from "../_components/acciones/ExtenderDialog";

jest.mock("@/services/superadminActions", () => ({
  extender: jest.fn(),
  agregarAddOn: jest.fn(),
  quitarAddOn: jest.fn(),
  previsualizarAddOn: jest.fn(),
  previsualizarQuitarAddOn: jest.fn(),
  getCatalogoAddOnsAdmin: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const NOW = new Date("2026-12-10T15:00:00Z");
const AVISO = "Verá el aviso de pasarse a Flow y se bloquea el día después del vencimiento si no se registra el pago";

const client = (over: Partial<AdminClient> = {}): AdminClient => ({
  userId: "u1",
  state: "PAYING",
  chargeInProgress: false,
  access: "OK",
  plan: "Basic",
  gateway: "MANUAL",
  startDate: "2026-11-13",
  endDate: "2026-12-12",
  autoRenewal: false,
  mrr: 99,
  planMrr: 99,
  addOnsMrr: 0,
  nextChargeDate: "2026-12-13",
  nextAmount: 99,
  pendingPlan: null,
  scheduled: null,
  addOns: [],
  extraRucs: [],
  firstPaymentAt: null,
  lastPaymentAt: null,
  lastPaymentAmount: null,
  paymentsCount: 1,
  totalPaid: 99,
  lastFailedAt: null,
  checkoutAttempts: 0,
  subscriptionId: "s1",
  flowCharging: null,
  acquisitionChannel: null,
  acquisitionPartnerCode: null,
  cancelRequestedAt: null,
  cancelReason: null,
  canUndoCancel: false,
  ...over,
});

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}` });
});

/** D5-6: lo que respondería el backend para el add-on «ia» de una mensual (30 de catálogo); valores fijos. */
const previaAddOn = (cuerpo: { code: string; courtesy: boolean; amount: number | null }, over: Partial<VistaPreviaAddOn> = {}): VistaPreviaAddOn => ({
  code: cuerpo.code,
  name: "Asistente IA",
  durationDays: 30,
  annual: false,
  chargedBy: "MANUAL",
  catalogAmount: 30,
  amount: cuerpo.amount ?? 30,
  perMonth: cuerpo.amount ?? 30,
  warnings: [],
  ...over,
});
const mockPreviaAddOn = previsualizarAddOn as jest.Mock;
const mockPreviaQuitar = previsualizarQuitarAddOn as jest.Mock;
const previaQuitar = (over: Partial<VistaPreviaQuitarAddOn> = {}): VistaPreviaQuitarAddOn => ({
  code: "ia",
  name: "Asistente IA",
  flow: false,
  immediate: false,
  lastDay: "2026-12-12",
  ...over,
});

beforeEach(() => {
  (extender as jest.Mock).mockReset();
  (agregarAddOn as jest.Mock).mockReset();
  (quitarAddOn as jest.Mock).mockReset();
  mockPreviaAddOn.mockReset();
  mockPreviaAddOn.mockImplementation((_id: string, cuerpo: { code: string; courtesy: boolean; amount: number | null }) =>
    Promise.resolve(previaAddOn(cuerpo)),
  );
  mockPreviaQuitar.mockReset();
  mockPreviaQuitar.mockResolvedValue(previaQuitar());
  (getCatalogoAddOnsAdmin as jest.Mock).mockResolvedValue([
    { id: "a1", code: "ia", name: "Asistente IA", amount: 30, currency: "PEN", active: true },
    { id: "a2", code: "viejo", name: "Add-on viejo", amount: 10, currency: "PEN", active: false },
  ]);
});

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

const conQuery = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const confirmar = () => screen.getByRole("button", { name: "Confirmar" });

describe("Extender", () => {
  it("pide motivo y respeta el rango", async () => {
    (extender as jest.Mock).mockResolvedValue({ id: "s1", endDate: "2027-01-15" });
    const onClose = jest.fn();
    conQuery(<ExtenderDialog client={client()} onClose={onClose} now={NOW} />);
    const fecha = screen.getByLabelText("Nuevo fin");
    expect(fecha).toHaveAttribute("min", "2026-12-13");
    expect(fecha).toHaveAttribute("max", "2027-03-12");
    expect(screen.getByText(AVISO)).toBeInTheDocument();

    fireEvent.change(fecha, { target: { value: "2027-01-15" } });
    expect(confirmar()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "   " } });
    expect(confirmar()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Compensación por caída" } });
    expect(confirmar()).toBeEnabled();

    fireEvent.change(fecha, { target: { value: "2026-12-12" } });
    expect(confirmar()).toBeDisabled();
    fireEvent.change(fecha, { target: { value: "2027-03-13" } });
    expect(confirmar()).toBeDisabled();

    fireEvent.change(fecha, { target: { value: "2027-01-15" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(extender).toHaveBeenCalledWith("s1", { requestId: expect.any(String), newEndDate: "2027-01-15", reason: "Compensación por caída" });
  });

  it("vencida hace días: el mínimo es hoy, no el día siguiente al fin", () => {
    conQuery(<ExtenderDialog client={client({ endDate: "2026-11-30", state: "OVERDUE" })} onClose={jest.fn()} now={NOW} />);
    expect(screen.getByLabelText("Nuevo fin")).toHaveAttribute("min", "2026-12-10");
  });

  it("después de una falla sin respuesta no deja cambiar la fecha ni el motivo", async () => {
    (extender as jest.Mock).mockRejectedValueOnce(new Error("Network Error"));
    conQuery(<ExtenderDialog client={client()} onClose={jest.fn()} now={NOW} />);
    fireEvent.change(screen.getByLabelText("Nuevo fin"), { target: { value: "2027-01-15" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Compensación por caída" } });
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Nuevo fin")).toBeDisabled();
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
    expect(confirmar()).toBeEnabled();
  });

  it("con Flow cobrando no se extiende", () => {
    conQuery(<ExtenderDialog client={client({ flowCharging: { subscriptionId: "s9", nextChargeDate: "2026-12-21" } })} onClose={jest.fn()} now={NOW} />);
    expect(screen.getByText("Flow le cobra el 21-12. No se extiende a mano.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
  });

  it("con una Shopify cobrando (cliente manual) no se extiende y se nombra a Shopify", () => {
    conQuery(
      <ExtenderDialog
        client={client({ gateway: "MANUAL", flowCharging: { subscriptionId: "s9", nextChargeDate: "2026-12-21", gateway: "SHOPIFY" } })}
        onClose={jest.fn()}
        now={NOW}
      />,
    );
    expect(screen.getByText("Este cliente paga con Shopify.")).toBeInTheDocument();
    expect(screen.getByText("Shopify le cobra el 21-12. No se extiende a mano.")).toBeInTheDocument();
    expect(screen.queryByText(/Flow/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
  });

  it("un 409 con details.gateway SHOPIFY nombra a Shopify; sin él, a Flow", async () => {
    const error409 = (details: Record<string, unknown>) =>
      Object.assign(new Error("Request failed"), {
        isAxiosError: true,
        response: { status: 409, data: { code: "FLOW_CHARGING", details } },
      });
    (extender as jest.Mock)
      .mockRejectedValueOnce(error409({ nextChargeDate: "2026-12-21", gateway: "SHOPIFY" }))
      .mockRejectedValueOnce(error409({ nextChargeDate: "2026-12-21" }));
    conQuery(<ExtenderDialog client={client()} onClose={jest.fn()} now={NOW} />);
    fireEvent.change(screen.getByLabelText("Nuevo fin"), { target: { value: "2027-01-15" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Compensación por caída" } });
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Este cliente paga con Shopify: Shopify le cobra el 21-12.");
    fireEvent.click(confirmar());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Este cliente paga con Flow: Flow le cobra el 21-12."));
  });
});

describe("Add-ons", () => {
  it("en Flow la cortesía sigue igual", async () => {
    (agregarAddOn as jest.Mock).mockResolvedValue([]);
    const onClose = jest.fn();
    conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} onClose={onClose} now={NOW} />);
    expect(screen.getByRole("heading", { name: "Agregar add-on" })).toBeInTheDocument();
    expect(screen.queryByText(/llega más adelante/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Cortesía")).toBeChecked();
    expect(screen.queryByLabelText("Monto pactado (S/)")).not.toBeInTheDocument();
    await screen.findByRole("option", { name: "Asistente IA" });
    expect(screen.getByRole("option", { name: "Add-on viejo (solo cortesía)" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Prueba de un mes" } });
    fireEvent.change(screen.getByLabelText("Hasta (opcional)"), { target: { value: "2027-01-10" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(agregarAddOn).toHaveBeenCalledWith("s1", {
      requestId: expect.any(String),
      code: "ia",
      amount: null,
      courtesy: true,
      until: "2027-01-10",
      reason: "Prueba de un mes",
    });
  });

  it("en Shopify también solo cortesía, y el diálogo no nombra a Flow", async () => {
    conQuery(<AddOnDialog client={client({ gateway: "SHOPIFY" })} onClose={jest.fn()} now={NOW} />);
    expect(screen.getByRole("heading", { name: "Regalar add-on" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Pago en Flow")).not.toBeInTheDocument();
    expect(screen.queryByText(/Flow/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Monto pactado (S/)")).not.toBeInTheDocument();
    await screen.findByRole("option", { name: "Asistente IA" });
  });

  it.each([
    ["SHOPIFY", "Ese add-on ya lo paga con Shopify."],
    ["FLOW", "Ese add-on ya lo paga con Flow."],
  ])("un add-on que ya paga la pasarela (%s) lo dice con su nombre y no deja agregarlo", async (gateway, aviso) => {
    const pago = { code: "ia", name: "Asistente IA", amount: 30, endDate: null, manual: false };
    conQuery(<AddOnDialog client={client({ gateway, addOns: [pago] })} onClose={jest.fn()} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Prueba de un mes" } });

    expect(screen.getByText(aviso)).toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
  });

  it("addOnPagoEnFlow", async () => {
    (agregarAddOn as jest.Mock).mockResolvedValue([]);
    const onClose = jest.fn();
    conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} onClose={onClose} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.change(screen.getByLabelText("Hasta (opcional)"), { target: { value: "2027-01-10" } });
    expect(screen.queryByText(/a la próxima factura/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Pago en Flow"));
    expect(await screen.findByText("Flow suma S/ 30.00 a la próxima factura")).toBeInTheDocument();
    expect(mockPreviaAddOn).toHaveBeenLastCalledWith("s1", { code: "ia", courtesy: false, amount: null }, expect.anything());
    // El precio es el del catálogo y no lleva fecha de fin: no hay campos para ninguno de los dos.
    expect(screen.queryByLabelText("Monto pactado (S/)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Hasta (opcional)")).not.toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lo pidió el cliente" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(agregarAddOn).toHaveBeenCalledWith("s1", {
      requestId: expect.any(String),
      code: "ia",
      amount: null,
      courtesy: false,
      until: null,
      reason: "Lo pidió el cliente",
    });
  });

  it("pago en Flow: FLOW_REVIEW_NEEDED muestra los ids de Flow y ya no ofrece confirmar", async () => {
    (agregarAddOn as jest.Mock).mockRejectedValue(
      Object.assign(new Error("Request failed"), {
        isAxiosError: true,
        response: { status: 409, data: { code: "FLOW_REVIEW_NEEDED", error: "revisar", details: { subscriptionId: "s1", addOnId: "x1", addOnCode: "ia" } } },
      }),
    );
    conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} onClose={jest.fn()} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.click(screen.getByLabelText("Pago en Flow"));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lo pidió el cliente" } });
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow pudo haber aplicado el cambio");
    expect(screen.getByText("Add-on: ia")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
    expect(agregarAddOn).toHaveBeenCalledTimes(1);
  });

  it("mientras guarda bloquea los campos, para que una falla no deje valores cambiados bajo el mismo requestId", async () => {
    (agregarAddOn as jest.Mock).mockReturnValue(new Promise(() => {}));
    conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} onClose={jest.fn()} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.click(screen.getByLabelText("Pago en Flow"));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lo pidió el cliente" } });
    fireEvent.click(confirmar());
    await screen.findByRole("button", { name: "Guardando…" });
    expect(screen.getByLabelText("Add-on")).toBeDisabled();
    expect(screen.getByLabelText("Pago en Flow")).toBeDisabled();
    expect(screen.getByLabelText("Cortesía")).toBeDisabled();
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
  });

  it("pago en Flow: después de PENDING_INVOICE no vuelve a ofrecer confirmar", async () => {
    (agregarAddOn as jest.Mock).mockRejectedValue(errorHttp(409, { code: "PENDING_INVOICE", error: "pendiente" }));
    conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} onClose={jest.fn()} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.click(screen.getByLabelText("Pago en Flow"));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lo pidió el cliente" } });
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow tiene un cobro pendiente");
    expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
  });

  it("pago en Flow: tras una falla sin respuesta reintenta lo mismo con el mismo requestId", async () => {
    (agregarAddOn as jest.Mock).mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce([]);
    const onClose = jest.fn();
    conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} onClose={onClose} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.click(screen.getByLabelText("Pago en Flow"));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lo pidió el cliente" } });
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Pago en Flow")).toBeDisabled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [primero, segundo] = (agregarAddOn as jest.Mock).mock.calls;
    expect(segundo[1]).toEqual(primero[1]);
  });

  it("en Mercado Pago sigue siendo solo cortesía", async () => {
    conQuery(<AddOnDialog client={client({ gateway: "MERCADOPAGO" })} onClose={jest.fn()} now={NOW} />);
    expect(screen.getByRole("heading", { name: "Regalar add-on" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Pago en Flow")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Hasta (opcional)")).toBeInTheDocument();
  });

  it("en manual se elige entre monto pactado y cortesía", async () => {
    (agregarAddOn as jest.Mock).mockResolvedValue([]);
    const onClose = jest.fn();
    conQuery(<AddOnDialog client={client()} onClose={onClose} now={NOW} />);
    expect(screen.getByRole("heading", { name: "Agregar add-on" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Pago en Flow")).not.toBeInTheDocument();
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    // D5-6: el campo arranca vacío y vale el de catálogo del ciclo, que dice el backend.
    expect(screen.getByLabelText("Monto pactado (S/)")).toHaveValue("");
    expect(await screen.findByText("Vacío = S/ 30.00, el de catálogo.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Hasta (opcional)")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Monto pactado (S/)"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Pactado por WhatsApp" } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(agregarAddOn).toHaveBeenCalledWith("s1", {
      requestId: expect.any(String),
      code: "ia",
      amount: 25,
      courtesy: false,
      until: null,
      reason: "Pactado por WhatsApp",
    });
  });

  it("en manual, con el monto vacío manda null (el backend pone el de catálogo del ciclo)", async () => {
    (agregarAddOn as jest.Mock).mockResolvedValue([]);
    const onClose = jest.fn();
    conQuery(<AddOnDialog client={client()} onClose={onClose} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Pactado por WhatsApp" } });
    await screen.findByText("Vacío = S/ 30.00, el de catálogo.");
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((agregarAddOn as jest.Mock).mock.calls[0][1]).toMatchObject({ amount: null, courtesy: false });
  });

  it("en un anual manual el de catálogo es el del año y un monto mensual avisa sin bloquear", async () => {
    mockPreviaAddOn.mockImplementation((_id: string, cuerpo: { code: string; courtesy: boolean; amount: number | null }) =>
      Promise.resolve(
        previaAddOn(cuerpo, {
          durationDays: 365,
          annual: true,
          catalogAmount: 360,
          amount: cuerpo.amount ?? 360,
          warnings:
            cuerpo.amount === 30
              ? [{ code: "ADDON_AMOUNT_LOOKS_MONTHLY", addOnCode: "ia", message: "El plan es anual y Asistente IA quedó con S/ 30: parece el monto mensual.", blocking: false }]
              : [],
        }),
      ),
    );
    conQuery(<AddOnDialog client={client({ durationDays: 365 })} onClose={jest.fn()} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    expect(await screen.findByText("Vacío = S/ 360.00 por año, el de catálogo.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Monto pactado (S/)"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Pactado" } });
    expect(await screen.findByText(/parece el monto mensual/)).toBeInTheDocument();
    expect(confirmar()).toBeEnabled();
  });

  it("un aviso que bloquea (sin precio de catálogo ni monto) no deja confirmar; si la vista previa falla, sí", async () => {
    mockPreviaAddOn.mockImplementation((_id: string, cuerpo: { code: string; courtesy: boolean; amount: number | null }) =>
      Promise.resolve(
        previaAddOn(cuerpo, {
          catalogAmount: 0,
          amount: cuerpo.amount ?? 0,
          warnings: cuerpo.amount === null ? [{ code: "AMOUNT_REQUIRED", message: "Falta el monto pactado con el cliente.", blocking: true }] : [],
        }),
      ),
    );
    const { unmount } = conQuery(<AddOnDialog client={client()} onClose={jest.fn()} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Pactado" } });
    expect(await screen.findByText("Falta el monto pactado con el cliente.")).toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
    unmount();

    mockPreviaAddOn.mockReset();
    mockPreviaAddOn.mockRejectedValue(new Error("Network Error"));
    conQuery(<AddOnDialog client={client()} onClose={jest.fn()} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Pactado" } });
    expect(await screen.findByText(/No hay vista previa/)).toBeInTheDocument();
    expect(confirmar()).toBeEnabled();
  });

  describe("un add-on que no está a la venta (active: false, como el CRM apagado)", () => {
    it("en manual sale marcado, solo se regala de cortesía y manda courtesy sin monto", async () => {
      (agregarAddOn as jest.Mock).mockResolvedValue([]);
      const onClose = jest.fn();
      conQuery(<AddOnDialog client={client()} onClose={onClose} now={NOW} />);
      await screen.findByRole("option", { name: "Add-on viejo (solo cortesía)" });
      expect(screen.getByLabelText("Monto pactado")).toBeChecked();
      fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "viejo" } });

      expect(screen.getByText(/No está a la venta: solo se puede regalar de cortesía/)).toBeInTheDocument();
      expect(screen.queryByLabelText("Monto pactado")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Monto pactado (S/)")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Cortesía")).not.toBeInTheDocument();
      expect(mockPreviaAddOn).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText("Hasta (opcional)"), { target: { value: "2027-01-10" } });
      fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Prueba del CRM" } });
      fireEvent.click(confirmar());
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(agregarAddOn).toHaveBeenCalledWith("s1", {
        requestId: expect.any(String),
        code: "viejo",
        amount: null,
        courtesy: true,
        until: "2027-01-10",
        reason: "Prueba del CRM",
      });
    });

    it("en Flow con renovación no ofrece «Pago en Flow»; al volver a uno a la venta, sí", async () => {
      conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} onClose={jest.fn()} now={NOW} />);
      await screen.findByRole("option", { name: "Add-on viejo (solo cortesía)" });
      fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "viejo" } });
      expect(screen.queryByLabelText("Pago en Flow")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Hasta (opcional)")).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
      expect(screen.getByLabelText("Pago en Flow")).toBeInTheDocument();
      expect(screen.getByLabelText("Cortesía")).toBeChecked();
      expect(screen.queryByText(/No está a la venta/)).not.toBeInTheDocument();
    });
  });

  it("la cortesía no pide vista previa (no hay plata)", async () => {
    conQuery(<AddOnDialog client={client({ gateway: "SHOPIFY" })} onClose={jest.fn()} now={NOW} />);
    await screen.findByRole("option", { name: "Asistente IA" });
    fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    expect(mockPreviaAddOn).not.toHaveBeenCalled();
  });

  describe("pago en Flow: precio y renovación", () => {
    const elegirIa = async (c: AdminClient) => {
      conQuery(<AddOnDialog client={c} onClose={jest.fn()} now={NOW} />);
      await screen.findByRole("option", { name: "Asistente IA" });
      fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
    };

    it("pagoEnFlowMuestraElPrecio: dice cuánto suma Flow, el del catálogo", async () => {
      await elegirIa(client({ gateway: "FLOW", autoRenewal: true }));
      fireEvent.click(screen.getByLabelText("Pago en Flow"));
      expect(await screen.findByText("Flow suma S/ 30.00 a la próxima factura")).toBeInTheDocument();
      expect(screen.queryByText("Flow lo suma a la próxima factura")).not.toBeInTheDocument();
    });

    it("pagoEnFlowMuestraElPrecio: en un plan anual dice el monto anual que da el backend", async () => {
      mockPreviaAddOn.mockImplementation((_id: string, cuerpo: { code: string; courtesy: boolean; amount: number | null }) =>
        Promise.resolve(previaAddOn(cuerpo, { chargedBy: "FLOW", durationDays: 365, annual: true, catalogAmount: 330, amount: 330, perMonth: 27.5 })),
      );
      await elegirIa(client({ gateway: "FLOW", autoRenewal: true, durationDays: 365 }));
      fireEvent.click(screen.getByLabelText("Pago en Flow"));
      expect(await screen.findByText("Flow suma S/ 330.00 por año a la próxima factura")).toBeInTheDocument();
    });

    it("pagoEnFlowMuestraElPrecio: sin elegir add-on, sin monto en el catálogo o sin vista previa, queda el texto de antes", async () => {
      mockPreviaAddOn.mockImplementation((_id: string, cuerpo: { code: string; courtesy: boolean; amount: number | null }) =>
        Promise.resolve(previaAddOn(cuerpo, { chargedBy: "FLOW", catalogAmount: 0, amount: 0, perMonth: 0 })),
      );
      conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} onClose={jest.fn()} now={NOW} />);
      await screen.findByRole("option", { name: "Asistente IA" });
      fireEvent.click(screen.getByLabelText("Pago en Flow"));
      expect(screen.getByText("Flow lo suma a la próxima factura")).toBeInTheDocument();
      expect(mockPreviaAddOn).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
      await waitFor(() => expect(mockPreviaAddOn).toHaveBeenCalled());
      await waitFor(() => expect(screen.queryByText("Calculando…")).not.toBeInTheDocument());
      expect(screen.getByText("Flow lo suma a la próxima factura")).toBeInTheDocument();
    });

    it("renovacionApagadaSinPagoEnFlow: con la renovación de Flow apagada solo se ofrece la cortesía", async () => {
      conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: false })} onClose={jest.fn()} now={NOW} />);
      await screen.findByRole("option", { name: "Asistente IA" });
      expect(screen.queryByLabelText("Pago en Flow")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Cortesía")).toBeChecked();
      expect(screen.getByText("De cortesía, sin cobro.")).toBeInTheDocument();
    });

    it("con la renovación prendida (o sin dato) «Pago en Flow» se ofrece", async () => {
      const { unmount } = conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} onClose={jest.fn()} now={NOW} />);
      expect(screen.getByLabelText("Pago en Flow")).toBeInTheDocument();
      unmount();
      conQuery(<AddOnDialog client={client({ gateway: "FLOW", autoRenewal: null })} onClose={jest.fn()} now={NOW} />);
      expect(screen.getByLabelText("Pago en Flow")).toBeInTheDocument();
    });
  });

  describe("un add-on pago en Flow que ya se está quitando", () => {
    // `removeAddOn` lo deja en la lista con la fecha de fin de la suscripción; volver a agregarlo deshace la baja.
    const quitandose = { code: "ia", name: "Asistente IA", amount: 30, endDate: "2026-12-12", manual: false };
    const flowConQuita = () => client({ gateway: "FLOW", autoRenewal: true, addOns: [quitandose] });

    it("addOnYaQuitadoSePuedeVolverAAgregar: con «Pago en Flow» se vuelve a agregar y se deshace la quita", async () => {
      (agregarAddOn as jest.Mock).mockResolvedValue([]);
      const onClose = jest.fn();
      conQuery(<AddOnDialog client={flowConQuita()} onClose={onClose} now={NOW} />);
      await screen.findByRole("option", { name: "Asistente IA" });
      fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
      expect(screen.queryByText("Ese add-on ya lo paga con Flow.")).not.toBeInTheDocument();
      expect(screen.getByText(/se está quitando/)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Se arrepintió" } });
      // Por defecto va de cortesía, que el backend rechaza (ya está activo): solo se deja volver a agregar con Flow.
      expect(confirmar()).toBeDisabled();
      fireEvent.click(screen.getByLabelText("Pago en Flow"));
      expect(confirmar()).toBeEnabled();
      fireEvent.click(confirmar());
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(agregarAddOn).toHaveBeenCalledWith("s1", {
        requestId: expect.any(String),
        code: "ia",
        amount: null,
        courtesy: false,
        until: null,
        reason: "Se arrepintió",
      });
    });

    it("un add-on pago de Flow que no se está quitando sigue sin poder agregarse otra vez", async () => {
      const c = client({ gateway: "FLOW", autoRenewal: true, addOns: [{ ...quitandose, endDate: null }] });
      conQuery(<AddOnDialog client={c} onClose={jest.fn()} now={NOW} />);
      await screen.findByRole("option", { name: "Asistente IA" });
      fireEvent.change(screen.getByLabelText("Add-on"), { target: { value: "ia" } });
      expect(screen.getByText("Ese add-on ya lo paga con Flow.")).toBeInTheDocument();
      fireEvent.click(screen.getByLabelText("Pago en Flow"));
      fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Otra vez" } });
      expect(confirmar()).toBeDisabled();
    });

    it("quitarAddOnPagoEnFlowDiceHastaCuando: el texto dice hasta el último día que da el backend, no «Se quita hoy»", async () => {
      mockPreviaQuitar.mockResolvedValue(previaQuitar({ flow: true, lastDay: "2026-12-12" }));
      conQuery(<QuitarAddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} addOn={{ ...quitandose, endDate: null }} onClose={jest.fn()} />);
      expect(await screen.findByText("Rige hasta el 12-12-2026.")).toBeInTheDocument();
      expect(screen.queryByText("Se quita hoy.")).not.toBeInTheDocument();
      expect(mockPreviaQuitar).toHaveBeenCalledWith("s1", "ia", expect.anything());
    });

    it("pinta el último día que calcula el backend (Flow lo deja hasta hoy si ya llegó a su fin)", async () => {
      mockPreviaQuitar.mockResolvedValue(previaQuitar({ flow: true, lastDay: "2026-12-10" }));
      conQuery(<QuitarAddOnDialog client={client({ gateway: "FLOW", endDate: "2026-12-08" })} addOn={{ ...quitandose, endDate: null }} onClose={jest.fn()} />);
      expect(await screen.findByText("Rige hasta el 10-12-2026.")).toBeInTheDocument();
    });

    it("la cortesía de una suscripción de Flow se quita hoy", async () => {
      mockPreviaQuitar.mockResolvedValue(previaQuitar({ immediate: true, lastDay: null }));
      conQuery(<QuitarAddOnDialog client={client({ gateway: "FLOW" })} addOn={{ ...quitandose, amount: 0, manual: true }} onClose={jest.fn()} />);
      expect(await screen.findByText("Se quita hoy.")).toBeInTheDocument();
    });

    it("sePuedeQuitar: el pago de Flow que ya se quita no vuelve a ofrecer «Quitar»; la cortesía con fecha sí", () => {
      const flow = client({ gateway: "FLOW", autoRenewal: true });
      expect(sePuedeQuitar(quitandose, flow)).toBe(false);
      expect(sePuedeQuitar({ ...quitandose, endDate: null }, flow)).toBe(true);
      expect(sePuedeQuitar({ ...quitandose, amount: 0, manual: true }, flow)).toBe(true);
      // En manual el pago con fecha (la del fin de lo pagado) se puede volver a quitar: el backend lo acepta.
      expect(sePuedeQuitar(quitandose, client())).toBe(true);
    });
  });

  it("quitar un add-on pago en manual dice hasta cuándo rige", async () => {
    (quitarAddOn as jest.Mock).mockResolvedValue([]);
    const onClose = jest.fn();
    const addOn = { code: "ia", name: "Asistente IA", amount: 25, endDate: null, manual: false };
    conQuery(<QuitarAddOnDialog client={client()} addOn={addOn} onClose={onClose} />);
    expect(await screen.findByText("Rige hasta el 12-12-2026.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lo pidió el cliente" } });
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(quitarAddOn).toHaveBeenCalledWith("s1", "ia", { requestId: expect.any(String), reason: "Lo pidió el cliente" });
  });

  it("quitar una cortesía dice que se quita hoy", async () => {
    mockPreviaQuitar.mockResolvedValue(previaQuitar({ immediate: true, lastDay: null }));
    const addOn = { code: "ia", name: "Asistente IA", amount: 0, endDate: "2027-01-10", manual: true };
    conQuery(<QuitarAddOnDialog client={client({ gateway: "FLOW", autoRenewal: true })} addOn={addOn} onClose={jest.fn()} />);
    expect(await screen.findByText("Se quita hoy.")).toBeInTheDocument();
  });

  it("quitar sin vista previa: dice que no se pudo calcular y deja quitar igual", async () => {
    (quitarAddOn as jest.Mock).mockResolvedValue([]);
    mockPreviaQuitar.mockRejectedValue(new Error("Network Error"));
    const onClose = jest.fn();
    const addOn = { code: "ia", name: "Asistente IA", amount: 25, endDate: null, manual: false };
    conQuery(<QuitarAddOnDialog client={client()} addOn={addOn} onClose={onClose} />);
    expect(await screen.findByText("No se pudo calcular hasta cuándo rige.")).toBeInTheDocument();
    expect(screen.getByText(/No hay vista previa/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lo pidió el cliente" } });
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  describe("quitar un add-on pago en Flow", () => {
    const pagoEnFlow = { code: "ia", name: "Asistente IA", amount: 30, endDate: null, manual: false };
    const NOTA_FLOW = "Flow lo saca de la próxima factura. Lo ya cobrado no se devuelve";
    const flow = () => client({ gateway: "FLOW", autoRenewal: true });
    const motivo = () => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lo pidió el cliente" } });

    it("explica que Flow lo saca de la próxima factura y manda el DELETE", async () => {
      (quitarAddOn as jest.Mock).mockResolvedValue([]);
      const onClose = jest.fn();
      conQuery(<QuitarAddOnDialog client={flow()} addOn={pagoEnFlow} onClose={onClose} />);
      expect(screen.getByText(NOTA_FLOW)).toBeInTheDocument();
      motivo();
      fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(quitarAddOn).toHaveBeenCalledWith("s1", "ia", { requestId: expect.any(String), reason: "Lo pidió el cliente" });
    });

    it("tras una falla sin respuesta reintenta con el mismo requestId", async () => {
      (quitarAddOn as jest.Mock).mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce([]);
      const onClose = jest.fn();
      conQuery(<QuitarAddOnDialog client={flow()} addOn={pagoEnFlow} onClose={onClose} />);
      motivo();
      fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
      expect(screen.getByLabelText("Motivo")).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      const [primero, segundo] = (quitarAddOn as jest.Mock).mock.calls;
      expect(segundo).toEqual(primero);
      expect(primero[2].requestId).toEqual(expect.any(String));
    });

    it("FLOW_REVIEW_NEEDED muestra los ids de Flow y no ofrece quitar de nuevo", async () => {
      (quitarAddOn as jest.Mock).mockRejectedValue(
        errorHttp(409, { code: "FLOW_REVIEW_NEEDED", error: "revisar", details: { subscriptionId: "s1", addOnId: "x1", addOnCode: "ia" } }),
      );
      conQuery(<QuitarAddOnDialog client={flow()} addOn={pagoEnFlow} onClose={jest.fn()} />);
      motivo();
      fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Flow pudo haber aplicado el cambio");
      expect(screen.getByText("Add-on: ia")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Quitar" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Cerrar" })).toBeEnabled();
      expect(quitarAddOn).toHaveBeenCalledTimes(1);
    });

    it("después de PENDING_INVOICE no vuelve a ofrecer quitar", async () => {
      (quitarAddOn as jest.Mock).mockRejectedValue(errorHttp(409, { code: "PENDING_INVOICE", error: "pendiente" }));
      conQuery(<QuitarAddOnDialog client={flow()} addOn={pagoEnFlow} onClose={jest.fn()} />);
      motivo();
      fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("cerrá esta ventana y volvé a abrirla");
      expect(screen.queryByRole("button", { name: "Quitar" })).not.toBeInTheDocument();
    });

    it("mientras guarda bloquea el motivo", async () => {
      (quitarAddOn as jest.Mock).mockReturnValue(new Promise(() => {}));
      conQuery(<QuitarAddOnDialog client={flow()} addOn={pagoEnFlow} onClose={jest.fn()} />);
      motivo();
      fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
      await screen.findByRole("button", { name: "Guardando…" });
      expect(screen.getByLabelText("Motivo")).toBeDisabled();
    });

    it("la cortesía en Flow y el add-on de una manual no llevan esa explicación", () => {
      const cortesia = { code: "ia", name: "Asistente IA", amount: 0, endDate: null, manual: true };
      const { unmount } = conQuery(<QuitarAddOnDialog client={flow()} addOn={cortesia} onClose={jest.fn()} />);
      expect(screen.queryByText(NOTA_FLOW)).not.toBeInTheDocument();
      unmount();
      conQuery(<QuitarAddOnDialog client={client()} addOn={pagoEnFlow} onClose={jest.fn()} />);
      expect(screen.queryByText(NOTA_FLOW)).not.toBeInTheDocument();
    });
  });

  it("sePuedeQuitar: cortesías, pagos de una manual y pagos de Flow; en Mercado Pago solo cortesías", () => {
    const pago = { code: "ia", name: "Asistente IA", amount: 30, endDate: null, manual: false };
    const cortesia = { ...pago, amount: 0, manual: true };
    expect(sePuedeQuitar(pago, client({ gateway: "FLOW", autoRenewal: true }))).toBe(true);
    expect(sePuedeQuitar(pago, client({ gateway: "MANUAL" }))).toBe(true);
    expect(sePuedeQuitar(pago, client({ gateway: "MERCADOPAGO" }))).toBe(false);
    expect(sePuedeQuitar(cortesia, client({ gateway: "MERCADOPAGO" }))).toBe(true);
    expect(sePuedeQuitar(pago, client({ gateway: "FLOW", subscriptionId: null }))).toBe(false);
    expect(sePuedeQuitar({ ...pago, code: "" }, client({ gateway: "FLOW", autoRenewal: true }))).toBe(false);
  });
});
