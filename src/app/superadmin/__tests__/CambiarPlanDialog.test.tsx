/**
 * Tests: «Cambiar plan» y «Deshacer cambio» del superadmin (FEAT-37 E3). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AdminClient, PlanPreview } from "@/lib/superadmin/types";
import { fetchPlans } from "@/services/onboardingService";
import { cambiarPlan, deshacerCambioDePlan, previsualizarPlan } from "@/services/superadminActions";
import { CambiarPlanDialog, DeshacerCambioDePlanDialog, textoSugerencia } from "../_components/acciones/CambiarPlanDialog";

jest.mock("@/services/superadminActions", () => ({
  previsualizarPlan: jest.fn(),
  cambiarPlan: jest.fn(),
  deshacerCambioDePlan: jest.fn(),
}));
jest.mock("@/services/onboardingService", () => ({ fetchPlans: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockPreview = previsualizarPlan as jest.Mock;
const mockCambiar = cambiarPlan as jest.Mock;
const mockDeshacer = deshacerCambioDePlan as jest.Mock;

const NOW = new Date("2026-12-10T15:00:00Z");

const PLANES = [
  { id: "p1", name: "Basic", price: 99, durationInDays: 30 },
  { id: "p2", name: "Medium", price: 199, durationInDays: 30 },
  { id: "p3", name: "Pro", price: 299, durationInDays: 30 },
  { id: "p4", name: "Basic anual", price: 990, durationInDays: 365 },
];

const client = (over: Partial<AdminClient> = {}): AdminClient => ({
  userId: "u1",
  state: "PAYING",
  chargeInProgress: false,
  access: "OK",
  plan: "Basic",
  gateway: "FLOW",
  startDate: "2026-11-13",
  endDate: "2026-12-12",
  autoRenewal: true,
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
  durationDays: 30,
  acquisitionChannel: null,
  acquisitionPartnerCode: null,
  cancelRequestedAt: null,
  cancelReason: null,
  canUndoCancel: false,
  ...over,
});

const SUBE: PlanPreview = { kind: "UP", chargeToday: 66.67, currency: "PEN", effectiveOn: "2027-01-11", nextTotal: 199 };
const BAJA: PlanPreview = { kind: "DOWN", chargeToday: null, currency: "PEN", effectiveOn: "2027-01-11", nextTotal: 99 };
const MANUAL: PlanPreview = { kind: "MANUAL", chargeToday: null, currency: "PEN", effectiveOn: "2026-12-10", nextTotal: 199 };
const PROGRAMADA: PlanPreview = { kind: "SCHEDULED", chargeToday: null, currency: "PEN", effectiveOn: "2026-12-21", nextTotal: 199 };

const RESPUESTA = { subscription: { id: "s1", plan: "Medium" }, payment: null };

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

beforeEach(() => {
  mockPreview.mockReset();
  mockCambiar.mockReset();
  mockDeshacer.mockReset();
  (fetchPlans as jest.Mock).mockReset().mockResolvedValue(PLANES);
});

const pintar = (c: AdminClient = client(), onClose = jest.fn()) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CambiarPlanDialog client={c} onClose={onClose} now={NOW} />
    </QueryClientProvider>,
  );
  return onClose;
};

const confirmar = () => screen.getByRole("button", { name: "Confirmar" });
const noHayConfirmar = () => expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();

/** Elige el plan nuevo y espera a que la lista haya cargado. */
async function elegirPlan(planId: string) {
  await screen.findByRole("option", { name: /Medium/ });
  fireEvent.change(screen.getByLabelText("Plan nuevo"), { target: { value: planId } });
}

const escribirMotivo = (texto = "Lo pidió el cliente") => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: texto } });

describe("lista de planes", () => {
  it("ofrece solo los planes del mismo ciclo y sin el actual", async () => {
    pintar();
    await screen.findByRole("option", { name: /Medium/ });
    const opciones = within(screen.getByLabelText("Plan nuevo")).getAllByRole("option").map((o) => o.textContent);
    expect(opciones).toEqual([expect.stringMatching(/^Elegí un plan/), "Medium · S/ 199.00", "Pro · S/ 299.00"]);
  });

  it("un cliente anual ve solo planes anuales", async () => {
    pintar(client({ plan: "Pro anual", durationDays: 365 }));
    await screen.findByRole("option", { name: /Basic anual/ });
    expect(screen.queryByRole("option", { name: /Medium/ })).not.toBeInTheDocument();
  });

  it("sin planes para elegir lo dice", async () => {
    (fetchPlans as jest.Mock).mockResolvedValue([PLANES[0]]);
    pintar();
    expect(await screen.findByText("No hay otros planes del mismo ciclo para elegir.")).toBeInTheDocument();
  });

  it("si la lista no carga avisa", async () => {
    (fetchPlans as jest.Mock).mockRejectedValue(new Error("Network Error"));
    pintar();
    expect(await screen.findByText("No se pudo cargar la lista de planes.", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
  });
});

describe("en Flow", () => {
  it("subirEnFlowMuestraLoQueCobraHoy", async () => {
    mockPreview.mockResolvedValue(SUBE);
    mockCambiar.mockResolvedValue(RESPUESTA);
    const onClose = pintar();
    expect(confirmar()).toBeDisabled();
    await elegirPlan("p2");
    expect(mockPreview).toHaveBeenCalledWith("s1", "p2");
    expect(
      await screen.findByText("Flow le cobra S/ 66.67 a la tarjeta hoy. Desde el 11-01-2027 paga S/ 199.00 por mes"),
    ).toBeInTheDocument();
    // En Flow la diferencia la cobra Flow: no hay campos para anotarla a mano.
    expect(screen.queryByLabelText("Diferencia cobrada (S/)")).not.toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
    escribirMotivo();
    expect(confirmar()).toBeEnabled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockCambiar).toHaveBeenCalledWith("s1", { requestId: expect.any(String), planId: "p2", reason: "Lo pidió el cliente" });
    expect(mockCambiar.mock.calls[0][1]).not.toHaveProperty("difference");
  });

  it("bajarEnFlowMuestraDesdeCuando", async () => {
    mockPreview.mockResolvedValue(BAJA);
    mockCambiar.mockResolvedValue(RESPUESTA);
    const onClose = pintar(client({ plan: "Pro" }));
    await elegirPlan("p1");
    expect(await screen.findByText("Rige desde el 11-01-2027. Hasta ahí sigue con el plan actual")).toBeInTheDocument();
    escribirMotivo("Pidió bajar");
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockCambiar).toHaveBeenCalledWith("s1", { requestId: expect.any(String), planId: "p1", reason: "Pidió bajar" });
  });

  it("un plan anual dice «por año», no «por mes»", async () => {
    mockPreview.mockResolvedValue({ kind: "UP", chargeToday: 120.5, currency: "PEN", effectiveOn: "2027-12-10", nextTotal: 990 });
    mockCambiar.mockResolvedValue(RESPUESTA);
    pintar(client({ plan: "Pro anual", durationDays: 365 }));
    await screen.findByRole("option", { name: /Basic anual/ });
    fireEvent.change(screen.getByLabelText("Plan nuevo"), { target: { value: "p4" } });
    expect(
      await screen.findByText("Flow le cobra S/ 120.50 a la tarjeta hoy. Desde el 10-12-2027 paga S/ 990.00 por año"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/por mes/)).not.toBeInTheDocument();
    escribirMotivo();
    fireEvent.click(confirmar());
    await waitFor(() => expect(mockCambiar).toHaveBeenCalledWith("s1", expect.objectContaining({ planId: "p4" })));
  });

  it("un ciclo de 364 días sigue diciendo «por mes»", async () => {
    (fetchPlans as jest.Mock).mockResolvedValue([
      { id: "q1", name: "Corto", price: 50, durationInDays: 364 },
      { id: "q2", name: "Corto Plus", price: 80, durationInDays: 364 },
    ]);
    mockPreview.mockResolvedValue(SUBE);
    pintar(client({ plan: "Corto", durationDays: 364 }));
    await screen.findByRole("option", { name: /Corto Plus/ });
    fireEvent.change(screen.getByLabelText("Plan nuevo"), { target: { value: "q2" } });
    expect(await screen.findByText(/paga S\/ 199.00 por mes$/)).toBeInTheDocument();
  });

  it("un preview con un tipo que no conoce se trata como fallido y no deja confirmar", async () => {
    mockPreview.mockResolvedValue({ kind: "ALGO_NUEVO", chargeToday: 10, currency: "PEN", effectiveOn: "2027-01-11", nextTotal: 199 });
    pintar();
    await elegirPlan("p2");
    expect(await screen.findByText("No se pudo calcular lo que cobra Flow. Probá de nuevo")).toBeInTheDocument();
    escribirMotivo();
    expect(confirmar()).toBeDisabled();
    fireEvent.click(confirmar());
    expect(mockCambiar).not.toHaveBeenCalled();
  });

  it("una subida a la que le falta el importe (campo ausente) tampoco se confirma", async () => {
    mockPreview.mockResolvedValue({ kind: "UP", currency: "PEN", effectiveOn: "2027-01-11", nextTotal: 199 });
    pintar();
    await elegirPlan("p2");
    expect(await screen.findByText("No se pudo calcular lo que cobra Flow. Probá de nuevo")).toBeInTheDocument();
    escribirMotivo();
    expect(confirmar()).toBeDisabled();
  });

  it("mientras guarda bloquea los campos, para que una falla no deje valores cambiados bajo el mismo requestId", async () => {
    mockPreview.mockResolvedValue(SUBE);
    mockCambiar.mockReturnValue(new Promise(() => {}));
    pintar();
    await elegirPlan("p2");
    await screen.findByText(/Flow le cobra/);
    escribirMotivo();
    expect(screen.getByLabelText("Plan nuevo")).toBeEnabled();
    fireEvent.click(confirmar());
    await screen.findByRole("button", { name: "Guardando…" });
    expect(screen.getByLabelText("Plan nuevo")).toBeDisabled();
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
  });

  it("la suscripción programada se reemplaza: lo dice con la fecha del primer cobro", async () => {
    mockPreview.mockResolvedValue(PROGRAMADA);
    pintar(client({ gateway: "MANUAL", scheduled: { plan: "Basic", startDate: "2026-12-21", amount: 99 } }));
    await elegirPlan("p2");
    expect(
      await screen.findByText("Se reemplaza la suscripción programada: el primer cobro de Flow es el 21-12-2026 por S/ 199.00"),
    ).toBeInTheDocument();
    // La programada no es una manual con diferencia: no hay campos para anotarla.
    expect(screen.queryByLabelText("Diferencia cobrada (S/)")).not.toBeInTheDocument();
  });

  it("mientras calcula no deja confirmar", async () => {
    mockPreview.mockReturnValue(new Promise(() => {}));
    pintar();
    await elegirPlan("p2");
    expect(await screen.findByText("Calculando lo que cobra Flow…")).toBeInTheDocument();
    escribirMotivo();
    expect(confirmar()).toBeDisabled();
    expect(mockCambiar).not.toHaveBeenCalled();
  });

  it("previewFallidoNoDejaConfirmar", async () => {
    mockPreview.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(SUBE);
    pintar();
    await elegirPlan("p2");
    expect(await screen.findByText("No se pudo calcular lo que cobra Flow. Probá de nuevo")).toBeInTheDocument();
    escribirMotivo();
    expect(confirmar()).toBeDisabled();
    fireEvent.click(confirmar());
    expect(mockCambiar).not.toHaveBeenCalled();

    // «Reintentar» pide el cálculo de nuevo; recién con el importe a la vista se puede confirmar.
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(/Flow le cobra S\/ 66.67 a la tarjeta hoy/)).toBeInTheDocument();
    expect(confirmar()).toBeEnabled();
  });

  it("previewConTimeout: si el cálculo se corta por el tope de tiempo, dice que se pruebe de nuevo y deja reintentar", async () => {
    // axios corta con ECONNABORTED y sin respuesta: es una falla sin respuesta clara, no un rechazo del backend.
    const timeout = Object.assign(new Error("timeout of 20000ms exceeded"), { isAxiosError: true, code: "ECONNABORTED" });
    mockPreview.mockRejectedValueOnce(timeout).mockResolvedValueOnce(SUBE);
    pintar();
    await elegirPlan("p2");
    expect(await screen.findByText(/No se pudo calcular lo que cobra Flow. Probá de nuevo/)).toBeInTheDocument();
    expect(screen.queryByText("Calculando lo que cobra Flow…")).not.toBeInTheDocument();
    escribirMotivo();
    expect(confirmar()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(/Flow le cobra S\/ 66.67 a la tarjeta hoy/)).toBeInTheDocument();
    expect(confirmar()).toBeEnabled();
  });

  it("un 502 de Flow en el preview tampoco deja confirmar", async () => {
    mockPreview.mockRejectedValue(errorHttp(502, { code: "FLOW_ERROR", error: "Flow respondió mal" }));
    pintar();
    await elegirPlan("p2");
    expect(await screen.findByText("No se pudo calcular lo que cobra Flow. Probá de nuevo")).toBeInTheDocument();
    escribirMotivo();
    expect(confirmar()).toBeDisabled();
  });

  it("una suscripción programada a la que le falta el importe del primer cobro tampoco se confirma", async () => {
    mockPreview.mockResolvedValue({ ...PROGRAMADA, nextTotal: null });
    pintar(client({ gateway: "MANUAL", scheduled: { plan: "Basic", startDate: "2026-12-21", amount: 99 } }));
    await elegirPlan("p2");
    expect(await screen.findByText("No se pudo calcular lo que cobra Flow. Probá de nuevo")).toBeInTheDocument();
    expect(screen.queryByText(/Se reemplaza la suscripción programada/)).not.toBeInTheDocument();
    escribirMotivo();
    expect(confirmar()).toBeDisabled();
  });

  it("un preview de subida sin importe no se confirma", async () => {
    mockPreview.mockResolvedValue({ ...SUBE, chargeToday: null });
    pintar();
    await elegirPlan("p2");
    expect(await screen.findByText("No se pudo calcular lo que cobra Flow. Probá de nuevo")).toBeInTheDocument();
    escribirMotivo();
    expect(confirmar()).toBeDisabled();
  });

  it("un rechazo con código se explica con su texto, sin «Probá de nuevo» genérico", async () => {
    mockPreview.mockRejectedValue(errorHttp(409, { code: "SAME_PLAN", error: "same" }));
    pintar();
    await elegirPlan("p2");
    expect(await screen.findByText("Ya está en ese plan: elegí otro.")).toBeInTheDocument();
    expect(screen.queryByText(/No se pudo calcular/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    escribirMotivo();
    expect(confirmar()).toBeDisabled();
  });

  it("al cambiar de plan no se confirma con el importe del anterior", async () => {
    let soltar: (p: PlanPreview) => void = () => {};
    mockPreview.mockImplementation((_id: string, planId: string) =>
      planId === "p2" ? Promise.resolve(SUBE) : new Promise<PlanPreview>((res) => (soltar = res)),
    );
    pintar();
    await elegirPlan("p2");
    await screen.findByText(/Flow le cobra S\/ 66.67/);
    escribirMotivo();
    expect(confirmar()).toBeEnabled();

    fireEvent.change(screen.getByLabelText("Plan nuevo"), { target: { value: "p3" } });
    await waitFor(() => expect(mockPreview).toHaveBeenCalledWith("s1", "p3"));
    expect(screen.queryByText(/Flow le cobra S\/ 66.67/)).not.toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
    soltar({ ...SUBE, chargeToday: 133.33, nextTotal: 299 });
    expect(await screen.findByText(/Flow le cobra S\/ 133.33/)).toBeInTheDocument();
    expect(confirmar()).toBeEnabled();
  });

  it("el motivo es obligatorio", async () => {
    mockPreview.mockResolvedValue(SUBE);
    pintar();
    await elegirPlan("p2");
    await screen.findByText(/Flow le cobra/);
    escribirMotivo("   ");
    expect(confirmar()).toBeDisabled();
  });
});

describe("reintentos y respuestas de Flow", () => {
  it("reintentoUsaElMismoRequestId", async () => {
    mockPreview.mockResolvedValue(SUBE);
    mockCambiar.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(RESPUESTA);
    const onClose = pintar();
    await elegirPlan("p2");
    await screen.findByText(/Flow le cobra/);
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
    // Con datos distintos y el mismo requestId el backend devolvería lo de antes: se bloquea todo.
    expect(screen.getByLabelText("Plan nuevo")).toBeDisabled();
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
    // El importe sigue a la vista y no se vuelve a calcular.
    expect(screen.getByText(/Flow le cobra S\/ 66.67/)).toBeInTheDocument();
    expect(mockPreview).toHaveBeenCalledTimes(1);

    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockCambiar).toHaveBeenCalledTimes(2);
    expect(mockCambiar.mock.calls[1][1]).toEqual(mockCambiar.mock.calls[0][1]);
    expect(mockCambiar.mock.calls[0][1].requestId).toEqual(expect.any(String));
  });

  it("si la ficha se refresca con el plan ya cambiado, el plan elegido sigue en el selector", async () => {
    mockPreview.mockResolvedValue(SUBE);
    mockCambiar.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(RESPUESTA);
    const queryClient = new QueryClient();
    const dialogo = (c: AdminClient) => (
      <QueryClientProvider client={queryClient}>
        <CambiarPlanDialog client={c} onClose={jest.fn()} now={NOW} />
      </QueryClientProvider>
    );
    const { rerender } = render(dialogo(client()));
    await elegirPlan("p2");
    await screen.findByText(/Flow le cobra/);
    escribirMotivo();
    fireEvent.click(confirmar());
    await screen.findByRole("alert");

    // El primer intento sí había llegado: la ficha ya muestra el plan nuevo.
    rerender(dialogo(client({ plan: "Medium" })));
    expect(screen.getByLabelText("Plan nuevo")).toHaveValue("p2");
    expect(screen.getByText(/Flow le cobra S\/ 66.67/)).toBeInTheDocument();
    expect(mockPreview).toHaveBeenCalledTimes(1);
    fireEvent.click(confirmar());
    await waitFor(() => expect(mockCambiar).toHaveBeenCalledTimes(2));
    expect(mockCambiar.mock.calls[1][1]).toEqual(mockCambiar.mock.calls[0][1]);
  });

  it("un 502 de Flow al confirmar también se reintenta con el mismo requestId", async () => {
    mockPreview.mockResolvedValue(SUBE);
    mockCambiar
      .mockRejectedValueOnce(errorHttp(502, { code: "FLOW_ERROR", error: "Flow respondió mal" }))
      .mockResolvedValueOnce(RESPUESTA);
    const onClose = pintar();
    await elegirPlan("p2");
    await screen.findByText(/Flow le cobra/);
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow no respondió bien");
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockCambiar.mock.calls[1][1].requestId).toBe(mockCambiar.mock.calls[0][1].requestId);
  });

  it("FLOW_REVIEW_NEEDED muestra los ids de Flow y ya no ofrece confirmar", async () => {
    mockPreview.mockResolvedValue(SUBE);
    mockCambiar.mockRejectedValue(
      errorHttp(409, { code: "FLOW_REVIEW_NEEDED", error: "revisar", details: { subscriptionId: "s1", subscriptionFlowId: "sub_flow_77", toPlan: "Medium" } }),
    );
    pintar();
    await elegirPlan("p2");
    await screen.findByText(/Flow le cobra/);
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow pudo haber aplicado el cambio");
    expect(screen.getByText(/sub_flow_77/)).toBeInTheDocument();
    noHayConfirmar();
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeEnabled();
    expect(mockCambiar).toHaveBeenCalledTimes(1);
  });

  it("después de PENDING_INVOICE no vuelve a ofrecer confirmar en el mismo diálogo", async () => {
    mockPreview.mockResolvedValue(SUBE);
    mockCambiar.mockRejectedValue(errorHttp(409, { code: "PENDING_INVOICE", error: "pendiente" }));
    pintar();
    await elegirPlan("p2");
    await screen.findByText(/Flow le cobra/);
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow tiene un cobro pendiente");
    expect(screen.getByRole("alert")).toHaveTextContent("cerrá esta ventana y volvé a abrirla");
    noHayConfirmar();
    expect(mockCambiar).toHaveBeenCalledTimes(1);
  });

  it("un rechazo claro deja corregir y volver a confirmar", async () => {
    mockPreview.mockResolvedValue(SUBE);
    mockCambiar.mockRejectedValueOnce(errorHttp(422, { code: "PLAN_NOT_AVAILABLE", error: "no" })).mockResolvedValueOnce(RESPUESTA);
    const onClose = pintar();
    await elegirPlan("p2");
    await screen.findByText(/Flow le cobra/);
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Ese plan no está disponible para este cliente");
    expect(screen.getByLabelText("Plan nuevo")).toBeEnabled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe("en una manual", () => {
  const llenarDiferencia = (monto: string, fecha: string, medio: string) => {
    fireEvent.change(screen.getByLabelText("Diferencia cobrada (S/)"), { target: { value: monto } });
    fireEvent.change(screen.getByLabelText("Fecha del cobro"), { target: { value: fecha } });
    fireEvent.change(screen.getByLabelText("Medio"), { target: { value: medio } });
  };

  async function pintarManual() {
    mockPreview.mockResolvedValue(MANUAL);
    mockCambiar.mockResolvedValue(RESPUESTA);
    const onClose = pintar(client({ gateway: "MANUAL", autoRenewal: false }));
    await elegirPlan("p2");
    expect(await screen.findByText("Rige en el acto. Si cobraste la diferencia, anotala abajo")).toBeInTheDocument();
    return onClose;
  }

  it("sin diferencia, cambia el plan sin mandar ninguna", async () => {
    const onClose = await pintarManual();
    escribirMotivo();
    expect(confirmar()).toBeEnabled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockCambiar).toHaveBeenCalledWith("s1", { requestId: expect.any(String), planId: "p2", reason: "Lo pidió el cliente" });
    expect(mockCambiar.mock.calls[0][1]).not.toHaveProperty("difference");
  });

  it("manualGuardaLaDiferencia", async () => {
    const onClose = await pintarManual();
    llenarDiferencia("50.5", "2026-12-10", "YAPE");
    fireEvent.change(screen.getByLabelText("N.° de operación (opcional)"), { target: { value: " 884211 " } });
    escribirMotivo();
    expect(confirmar()).toBeEnabled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockCambiar).toHaveBeenCalledWith("s1", {
      requestId: expect.any(String),
      planId: "p2",
      difference: { amount: 50.5, paidOn: "2026-12-10", method: "YAPE", operation: "884211" },
      reason: "Lo pidió el cliente",
    });
  });

  it("la operación es opcional", async () => {
    await pintarManual();
    llenarDiferencia("50", "2026-12-09", "TRANSFERENCIA");
    escribirMotivo();
    fireEvent.click(confirmar());
    await waitFor(() => expect(mockCambiar).toHaveBeenCalled());
    expect(mockCambiar.mock.calls[0][1].difference).toEqual({ amount: 50, paidOn: "2026-12-09", method: "TRANSFERENCIA", operation: null });
  });

  it("los medios son los de «Registrar pago»", async () => {
    await pintarManual();
    const medios = within(screen.getByLabelText("Medio")).getAllByRole("option").map((o) => o.textContent);
    expect(medios).toEqual(["Elegí un medio", "Yape", "Plin", "Transferencia", "Efectivo", "Otro"]);
    expect(screen.getByLabelText("Medio")).toHaveValue("");
  });

  it("con un campo de la diferencia, los otros tres pasan a ser obligatorios", async () => {
    await pintarManual();
    escribirMotivo();
    fireEvent.change(screen.getByLabelText("Diferencia cobrada (S/)"), { target: { value: "50" } });
    expect(confirmar()).toBeDisabled();
    expect(screen.getByText(/faltan el monto, la fecha y el medio/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Fecha del cobro"), { target: { value: "2026-12-10" } });
    expect(confirmar()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Medio"), { target: { value: "PLIN" } });
    expect(confirmar()).toBeEnabled();
    // Vaciar un campo lo vuelve a trabar: no se manda una diferencia a medias.
    fireEvent.change(screen.getByLabelText("Diferencia cobrada (S/)"), { target: { value: "" } });
    expect(confirmar()).toBeDisabled();
  });

  it("solo la operación también obliga a completar el resto", async () => {
    await pintarManual();
    escribirMotivo();
    fireEvent.change(screen.getByLabelText("N.° de operación (opcional)"), { target: { value: "884211" } });
    expect(confirmar()).toBeDisabled();
  });

  it("un monto inválido no pasa", async () => {
    await pintarManual();
    escribirMotivo();
    llenarDiferencia("0", "2026-12-10", "YAPE");
    expect(confirmar()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Diferencia cobrada (S/)"), { target: { value: "12.345" } });
    expect(confirmar()).toBeDisabled();
  });

  it("una fecha futura no pasa (hoy en Lima)", async () => {
    await pintarManual();
    escribirMotivo();
    // 2026-12-10 15:00 UTC es 10:00 en Lima: hoy es el 10.
    llenarDiferencia("50", "2026-12-11", "YAPE");
    expect(screen.getByLabelText("Fecha del cobro")).toHaveAttribute("max", "2026-12-10");
    expect(screen.getByText("La fecha del cobro no puede ser futura.")).toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Fecha del cobro"), { target: { value: "2026-12-10" } });
    expect(confirmar()).toBeEnabled();
  });

  it("mientras guarda también bloquea los campos de la diferencia", async () => {
    mockPreview.mockResolvedValue(MANUAL);
    mockCambiar.mockReturnValue(new Promise(() => {}));
    pintar(client({ gateway: "MANUAL" }));
    await elegirPlan("p2");
    await screen.findByText(/Rige en el acto/);
    llenarDiferencia("50", "2026-12-10", "YAPE");
    escribirMotivo();
    fireEvent.click(confirmar());
    await screen.findByRole("button", { name: "Guardando…" });
    for (const campo of ["Diferencia cobrada (S/)", "Fecha del cobro", "Medio", "N.° de operación (opcional)"]) {
      expect(screen.getByLabelText(campo)).toBeDisabled();
    }
  });

  describe("diferencia sugerida (T5-3)", () => {
    const CON_SUGERENCIA: PlanPreview = { ...MANUAL, suggestedDifference: 40, daysLeft: 12, durationDays: 30 };

    it("muestra la sugerencia del backend y «Usar la sugerencia» la pasa al monto, que sigue editable", async () => {
      mockPreview.mockResolvedValue(CON_SUGERENCIA);
      mockCambiar.mockResolvedValue(RESPUESTA);
      const onClose = pintar(client({ gateway: "MANUAL" }));
      await elegirPlan("p2");
      expect(await screen.findByText(/^Diferencia sugerida: S\/ 40[.,]00 \(le quedan 12 de 30 días\)$/)).toBeInTheDocument();
      // No se precarga sola: sin tocar nada, el cambio va sin diferencia.
      expect(screen.getByLabelText("Diferencia cobrada (S/)")).toHaveValue("");
      fireEvent.click(screen.getByRole("button", { name: "Usar la sugerencia" }));
      expect(screen.getByLabelText("Diferencia cobrada (S/)")).toHaveValue("40");
      fireEvent.change(screen.getByLabelText("Diferencia cobrada (S/)"), { target: { value: "35" } });
      fireEvent.change(screen.getByLabelText("Fecha del cobro"), { target: { value: "2026-12-10" } });
      fireEvent.change(screen.getByLabelText("Medio"), { target: { value: "YAPE" } });
      escribirMotivo();
      fireEvent.click(confirmar());
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(mockCambiar.mock.calls[0][1].difference).toEqual({ amount: 35, paidOn: "2026-12-10", method: "YAPE", operation: null });
    });

    it("sin sugerencia (bajada o sin días) lo dice y no ofrece el botón", async () => {
      mockPreview.mockResolvedValue({ ...MANUAL, suggestedDifference: null, daysLeft: 0, durationDays: 30 });
      pintar(client({ gateway: "MANUAL" }));
      await elegirPlan("p2");
      expect(await screen.findByText("Sin diferencia que sugerir: es una bajada o ya no le quedan días del plan actual.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Usar la sugerencia" })).not.toBeInTheDocument();
    });

    it("un backend sin el dato no muestra nada de más", async () => {
      await pintarManual();
      expect(screen.queryByText(/Diferencia sugerida/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Sin diferencia que sugerir/)).not.toBeInTheDocument();
    });

    it("textoSugerencia usa lo que manda el backend tal cual", () => {
      expect(textoSugerencia({ ...MANUAL, suggestedDifference: 120, daysLeft: 200, durationDays: 365 })).toMatch(
        /^Diferencia sugerida: S\/ 120[.,]00 \(le quedan 200 de 365 días\)$/,
      );
      expect(textoSugerencia({ ...MANUAL, suggestedDifference: 5, daysLeft: 1, durationDays: null })).toMatch(/\(le quedan 1 día\)$/);
      expect(textoSugerencia({ ...MANUAL, suggestedDifference: 5 })).toMatch(/^Diferencia sugerida: S\/ 5[.,]00$/);
      expect(textoSugerencia({ ...MANUAL, suggestedDifference: 0 })).toBeNull();
      expect(textoSugerencia(SUBE)).toBeNull();
    });
  });

  it("si el backend rechaza la fecha, muestra su texto", async () => {
    mockPreview.mockResolvedValue(MANUAL);
    mockCambiar.mockRejectedValue(errorHttp(422, { code: "PAID_ON_OUT_OF_RANGE", error: "fuera" }));
    pintar(client({ gateway: "MANUAL" }));
    await elegirPlan("p2");
    await screen.findByText(/Rige en el acto/);
    llenarDiferencia("50", "2026-01-01", "YAPE");
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("La fecha del pago no puede ser futura ni de hace más de 60 días.");
  });
});

describe("Deshacer cambio", () => {
  const conBajada = (over: Partial<AdminClient> = {}) => client({ pendingPlan: "Basic", plan: "Medium", nextChargeDate: "2027-01-11", ...over });

  const pintarDeshacer = (c: AdminClient = conBajada(), onClose = jest.fn()) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DeshacerCambioDePlanDialog client={c} onClose={onClose} />
      </QueryClientProvider>,
    );
    return onClose;
  };

  it("pide motivo y deshace la bajada", async () => {
    mockDeshacer.mockResolvedValue(RESPUESTA);
    const onClose = pintarDeshacer();
    expect(screen.getByText("Baja a Basic el 11-01-2027")).toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
    escribirMotivo("Se arrepintió");
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockDeshacer).toHaveBeenCalledWith("s1", { requestId: expect.any(String), reason: "Se arrepintió" });
  });

  it("mientras guarda bloquea el motivo", async () => {
    mockDeshacer.mockReturnValue(new Promise(() => {}));
    pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    await screen.findByRole("button", { name: "Guardando…" });
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
  });

  it("sin fecha dice «en la próxima renovación»", () => {
    pintarDeshacer(conBajada({ nextChargeDate: null }));
    expect(screen.getByText("Baja a Basic en la próxima renovación")).toBeInTheDocument();
  });

  it("un 409 sin cambio pendiente se explica y no se reintenta solo", async () => {
    mockDeshacer.mockRejectedValue(errorHttp(409, { code: "NO_PENDING_CHANGE", error: "no" }));
    pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No hay un cambio de plan programado");
    expect(mockDeshacer).toHaveBeenCalledTimes(1);
  });

  it("FLOW_REVIEW_NEEDED muestra los ids y no ofrece confirmar", async () => {
    mockDeshacer.mockRejectedValue(
      errorHttp(409, { code: "FLOW_REVIEW_NEEDED", error: "revisar", details: { subscriptionId: "s1", subscriptionFlowId: "sub_flow_77" } }),
    );
    pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByText(/sub_flow_77/)).toBeInTheDocument();
    noHayConfirmar();
  });

  it("después de una falla sin respuesta reintenta con el mismo requestId", async () => {
    mockDeshacer.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(RESPUESTA);
    const onClose = pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockDeshacer.mock.calls[1][1].requestId).toBe(mockDeshacer.mock.calls[0][1].requestId);
  });
});
