/**
 * Tests: «Registrar pago» de un cliente manual (FEAT-37 tanda 2). Datos inventados.
 * D5-6: el monto sugerido, la cobertura y el aviso de monto distinto vienen de la vista previa del backend (mockeada).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AdminClient, VistaPreviaPago } from "@/lib/superadmin/types";
import { previsualizarPago, registrarPago } from "@/services/superadminActions";
import { RegistrarPagoDialog } from "../_components/acciones/RegistrarPagoDialog";

jest.mock("@/services/superadminActions", () => ({ registrarPago: jest.fn(), previsualizarPago: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockRegistrar = registrarPago as jest.Mock;
const mockPrevia = previsualizarPago as jest.Mock;
const NOW = new Date("2026-12-10T15:00:00Z");

type CuerpoPrevia = { amount: number | null; paidOn: string; kind: "RENEWAL" | "EXTRA"; renew: boolean };

/** Lo que respondería el backend para una mensual que vence el 12-12 y cobra 99 (valores fijos, sin calcular). */
function previaFija(cuerpo: CuerpoPrevia, over: Partial<VistaPreviaPago> = {}): VistaPreviaPago {
  const extra = cuerpo.kind === "EXTRA";
  const distinto = !extra && cuerpo.amount !== null && cuerpo.amount !== 99;
  return {
    currency: "PEN",
    kind: cuerpo.kind,
    suggestedAmount: extra ? null : 99,
    coverage: cuerpo.renew && !extra ? { from: "2026-12-13", to: "2027-01-11" } : null,
    durationDays: 30,
    warnings: distinto
      ? [{ code: "AMOUNT_DIFFERS", message: "El próximo cobro es S/ 99. Se registra el monto que pongas.", blocking: false }]
      : [],
    ...over,
  };
}

/** Espera el monto sugerido: hasta que llega, «Confirmar» no se habilita. */
async function esperarSugerido(valor = "99") {
  await waitFor(() => expect(screen.getByLabelText("Monto (S/)")).toHaveValue(valor));
  await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled());
}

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

const RESPUESTA = {
  subscription: { id: "s1", userId: "u1", gateway: "MANUAL", status: "ACTIVE", plan: "Basic", startDate: "2026-12-13", endDate: "2027-01-11", autoRenewal: false },
  payment: { date: "2026-12-10T12:00:00", concept: "PLAN", amount: 99, status: "PAID", method: "YAPE" },
};

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

const pintar = (c: AdminClient = client(), onClose = jest.fn()) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RegistrarPagoDialog client={c} onClose={onClose} now={NOW} />
    </QueryClientProvider>,
  );
  return onClose;
};

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}` });
});

beforeEach(() => {
  mockRegistrar.mockReset();
  mockPrevia.mockReset();
  mockPrevia.mockImplementation((_id: string, cuerpo: CuerpoPrevia) => Promise.resolve(previaFija(cuerpo)));
});

it("muestra la cobertura y el monto sugerido de la vista previa, y el aviso de Flow", async () => {
  pintar();
  expect(await screen.findByText("Cubre del 13-12 al 11-01")).toBeInTheDocument();
  expect(
    screen.getByText("Verá el aviso de pasarse a Flow y se bloquea el día después del vencimiento si no se registra el pago"),
  ).toBeInTheDocument();
  await esperarSugerido();
  expect(screen.getByLabelText("Fecha del pago")).toHaveValue("2026-12-10");
  expect(screen.getByLabelText("Medio")).toHaveValue("YAPE");
  // Sin tocar el monto no se manda: el backend no compara.
  expect(mockPrevia).toHaveBeenCalledWith("s1", { amount: null, paidOn: "2026-12-10", kind: "RENEWAL", renew: true }, expect.anything());
});

it("mientras calcula dice «Calculando…» y no deja confirmar sin el monto", async () => {
  let responder: (v: VistaPreviaPago) => void = () => {};
  mockPrevia.mockImplementation(() => new Promise((ok) => (responder = ok)));
  pintar();
  expect(await screen.findByText("Calculando…")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  responder(previaFija({ amount: null, paidOn: "2026-12-10", kind: "RENEWAL", renew: true }));
  await esperarSugerido();
  expect(screen.queryByText("Calculando…")).not.toBeInTheDocument();
});

it("la cobertura de un plan anual sale con el año (la duración la informa el backend)", async () => {
  mockPrevia.mockImplementation((_id: string, cuerpo: CuerpoPrevia) =>
    Promise.resolve(previaFija(cuerpo, { coverage: { from: "2026-12-13", to: "2027-12-12" }, durationDays: 365, suggestedAmount: 990 })),
  );
  pintar(client({ durationDays: 365 }));
  expect(await screen.findByText("Cubre del 13-12-2026 al 12-12-2027")).toBeInTheDocument();
  await esperarSugerido("990");
});

it("sin renovar no cambia el período", async () => {
  pintar();
  await screen.findByText("Cubre del 13-12 al 11-01");
  fireEvent.click(screen.getByLabelText("Renovar el período"));
  await waitFor(() => expect(mockPrevia).toHaveBeenLastCalledWith("s1", expect.objectContaining({ renew: false }), expect.anything()));
  await waitFor(() => expect(screen.queryByText(/^Cubre del/)).not.toBeInTheDocument());
  expect(screen.getByText("Solo se registra el pago: el período no cambia.")).toBeInTheDocument();
});

it("monto distinto avisa sin bloquear (el aviso lo da el backend)", async () => {
  pintar();
  await esperarSugerido();
  // Se tipea de a un carácter: se pide una sola vez, con lo último (400 ms sin cambios).
  fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "80" } });
  expect(await screen.findByText("El próximo cobro es S/ 99. Se registra el monto que pongas.")).toBeInTheDocument();
  expect(mockPrevia).toHaveBeenLastCalledWith("s1", expect.objectContaining({ amount: 80 }), expect.anything());
  expect(mockPrevia).not.toHaveBeenCalledWith("s1", expect.objectContaining({ amount: 8 }), expect.anything());
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled();
});

it("un aviso que bloquea (el 422 que daría el registro) no deja confirmar", async () => {
  mockPrevia.mockImplementation((_id: string, cuerpo: CuerpoPrevia) =>
    Promise.resolve(
      previaFija(cuerpo, {
        warnings: [{ code: "PAID_ON_OUT_OF_RANGE", message: "La fecha del pago no puede ser futura ni de hace más de 60 días.", blocking: true }],
      }),
    ),
  );
  pintar();
  expect(await screen.findByText("La fecha del pago no puede ser futura ni de hace más de 60 días.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
});

it("si la vista previa falla, lo dice y se confirma igual con el monto escrito a mano", async () => {
  mockPrevia.mockRejectedValue(new Error("Network Error"));
  mockRegistrar.mockResolvedValue(RESPUESTA);
  const onClose = pintar();
  expect(await screen.findByText(/No hay vista previa/)).toBeInTheDocument();
  expect(screen.queryByText(/^Cubre del/)).not.toBeInTheDocument();
  expect(screen.getByLabelText("Monto (S/)")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "99" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(mockRegistrar.mock.calls[0][1]).toMatchObject({ amount: 99, renew: true, kind: "RENEWAL" });
});

it("«Reintentar» vuelve a pedir la vista previa", async () => {
  mockPrevia.mockRejectedValueOnce(new Error("Network Error"));
  pintar();
  fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
  expect(await screen.findByText("Cubre del 13-12 al 11-01")).toBeInTheDocument();
  expect(mockPrevia).toHaveBeenCalledTimes(2);
});

it("monto inválido o fecha futura no dejan confirmar", async () => {
  pintar();
  await esperarSugerido();
  fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "0" } });
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "99" } });
  fireEvent.change(screen.getByLabelText("Fecha del pago"), { target: { value: "2026-12-11" } });
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
});

it("confirmar deshabilita y no cierra mientras guarda", async () => {
  mockRegistrar.mockReturnValue(new Promise(() => {}));
  const onClose = pintar();
  await esperarSugerido();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  const guardando = await screen.findByRole("button", { name: "Guardando…" });
  expect(guardando).toBeDisabled();
  fireEvent.click(guardando);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  expect(mockRegistrar).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  expect(mockRegistrar).toHaveBeenCalledWith("s1", {
    requestId: expect.any(String),
    amount: 99,
    paidOn: "2026-12-10",
    method: "YAPE",
    operation: null,
    renew: true,
    kind: "RENEWAL",
  });
});

it("el reintento usa el mismo requestId", async () => {
  mockRegistrar.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(RESPUESTA);
  const onClose = pintar();
  await esperarSugerido();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo conectar. Probá de nuevo");
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  const [primera, segunda] = mockRegistrar.mock.calls;
  expect(segunda[1].requestId).toBe(primera[1].requestId);
});

it("con Flow cobrando no hay formulario ni vista previa", () => {
  pintar(client({ flowCharging: { subscriptionId: "s9", nextChargeDate: "2026-12-21" } }));
  expect(mockPrevia).not.toHaveBeenCalled();
  expect(screen.getByText("Flow le cobra el 21-12. No se registra a mano.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Monto (S/)")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Cerrar" }).length).toBeGreaterThan(0);
});

it("con una Shopify cobrando (cliente manual) no hay formulario y se nombra a Shopify", () => {
  pintar(client({ gateway: "MANUAL", flowCharging: { subscriptionId: "s9", nextChargeDate: "2026-12-21", gateway: "SHOPIFY" } }));
  expect(screen.getByText("Este cliente paga con Shopify.")).toBeInTheDocument();
  expect(screen.getByText("Shopify le cobra el 21-12. No se registra a mano.")).toBeInTheDocument();
  expect(screen.queryByText(/Flow/)).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Monto (S/)")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
});

it("con una Shopify cobrando sin fecha dice que le va a cobrar", () => {
  pintar(client({ flowCharging: { subscriptionId: "s9", nextChargeDate: null, gateway: "SHOPIFY" } }));
  expect(screen.getByText("Shopify le va a cobrar. No se registra a mano.")).toBeInTheDocument();
});

it("con una Flow cobrando, con o sin gateway en el cobro, se nombra a Flow", () => {
  pintar(client({ flowCharging: { subscriptionId: "s9", nextChargeDate: null, gateway: "FLOW" } }));
  expect(screen.getByText("Este cliente paga con Flow.")).toBeInTheDocument();
  expect(screen.getByText("Flow le va a cobrar. No se registra a mano.")).toBeInTheDocument();
  cleanup();
  pintar(client({ flowCharging: { subscriptionId: "s9", nextChargeDate: null } }));
  expect(screen.getByText("Este cliente paga con Flow.")).toBeInTheDocument();
});

it("un 409 con details.gateway SHOPIFY nombra a Shopify y no cierra", async () => {
  mockRegistrar.mockRejectedValueOnce(errorHttp(409, { code: "FLOW_CHARGING", details: { nextChargeDate: "2026-12-21", gateway: "SHOPIFY" } }));
  const onClose = pintar();
  await esperarSugerido();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Este cliente paga con Shopify: Shopify le cobra el 21-12. No se registra a mano.");
  expect(onClose).not.toHaveBeenCalled();
});

it("un 409 muestra el mensaje del backend y no cierra", async () => {
  mockRegistrar.mockRejectedValueOnce(errorHttp(409, { code: "FLOW_CHARGING", details: { nextChargeDate: "2026-12-21" } }));
  const onClose = pintar();
  await esperarSugerido();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Flow le cobra el 21-12");
  expect(onClose).not.toHaveBeenCalled();
});

it("después de una falla sin respuesta bloquea los campos y solo deja reintentar lo mismo", async () => {
  mockRegistrar.mockRejectedValueOnce(new Error("Network Error"));
  pintar();
  await esperarSugerido();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
  expect(screen.getByLabelText("Monto (S/)")).toBeDisabled();
  expect(screen.getByLabelText("Fecha del pago")).toBeDisabled();
  expect(screen.getByLabelText("Medio")).toBeDisabled();
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled();
});

it("un 5xx también bloquea los campos", async () => {
  mockRegistrar.mockRejectedValueOnce(errorHttp(504, {}));
  pintar();
  await esperarSugerido();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
  expect(screen.getByLabelText("Monto (S/)")).toBeDisabled();
});

it("después de un 409 los campos se pueden corregir", async () => {
  mockRegistrar.mockRejectedValueOnce(errorHttp(422, { code: "PAID_ON_OUT_OF_RANGE" }));
  pintar();
  await esperarSugerido();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).not.toHaveTextContent("No sabemos si se guardó");
  expect(screen.getByLabelText("Monto (S/)")).toBeEnabled();
});

describe("Renovación o pago extra (T5-3)", () => {
  const extra = () => fireEvent.click(screen.getByRole("radio", { name: "Pago extra" }));

  it("arranca en Renovación", () => {
    pintar();
    expect(screen.getByRole("radio", { name: "Renovación" })).toBeChecked();
    expect(screen.getByLabelText("Renovar el período")).toBeEnabled();
  });

  it("con Pago extra no se renueva: la casilla queda apagada y se explica que la fecha no se mueve", () => {
    pintar();
    extra();
    expect(screen.getByLabelText("Renovar el período")).not.toBeChecked();
    expect(screen.getByLabelText("Renovar el período")).toBeDisabled();
    expect(screen.getByText(/no renueva y la fecha de vencimiento no se mueve/)).toBeInTheDocument();
    expect(screen.queryByText(/^Cubre del/)).not.toBeInTheDocument();
    expect(screen.queryByText("Solo se registra el pago: el período no cambia.")).not.toBeInTheDocument();
  });

  it("el monto sugerido (el del próximo cobro) no sirve para un extra: se vacía y vuelve al cambiar", async () => {
    pintar();
    await esperarSugerido();
    extra();
    expect(screen.getByLabelText("Monto (S/)")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    await waitFor(() => expect(mockPrevia).toHaveBeenLastCalledWith("s1", expect.objectContaining({ kind: "EXTRA", renew: false }), expect.anything()));
    fireEvent.click(screen.getByRole("radio", { name: "Renovación" }));
    await esperarSugerido();
    // Uno escrito a mano no se toca.
    fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "40" } });
    extra();
    expect(screen.getByLabelText("Monto (S/)")).toHaveValue("40");
    await waitFor(() => expect(mockPrevia).toHaveBeenLastCalledWith("s1", expect.objectContaining({ kind: "EXTRA", amount: 40 }), expect.anything()));
    expect(screen.queryByText(/El próximo cobro es/)).not.toBeInTheDocument();
  });

  it("manda kind EXTRA y renew false", async () => {
    mockRegistrar.mockResolvedValue({ ...RESPUESTA, subscription: { ...RESPUESTA.subscription, endDate: "2026-12-12" } });
    const onClose = pintar();
    extra();
    fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockRegistrar).toHaveBeenCalledWith("s1", {
      requestId: expect.any(String),
      amount: 40,
      paidOn: "2026-12-10",
      method: "YAPE",
      operation: null,
      renew: false,
      kind: "EXTRA",
    });
  });

  it("si al volver a Renovación se había destildado «Renovar», se respeta", async () => {
    mockRegistrar.mockResolvedValue(RESPUESTA);
    const onClose = pintar();
    await esperarSugerido();
    fireEvent.click(screen.getByLabelText("Renovar el período"));
    extra();
    fireEvent.click(screen.getByRole("radio", { name: "Renovación" }));
    expect(screen.getByLabelText("Renovar el período")).not.toBeChecked();
    await esperarSugerido();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockRegistrar.mock.calls[0][1]).toMatchObject({ renew: false, kind: "RENEWAL" });
  });

  it("un 422 EXTRA_CANNOT_RENEW se explica", async () => {
    mockRegistrar.mockRejectedValue(errorHttp(422, { status: 422, code: "EXTRA_CANNOT_RENEW", error: "x" }));
    pintar();
    extra();
    fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Un pago extra no renueva el período");
  });
});
