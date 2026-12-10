/**
 * Tests: diálogo del alta completa del superadmin (FEAT-37 E2, F3). Cinco líneas (cuenta, plan, empresa, almacén,
 * link) con cuatro pasos que comparten un requestId y se pueden reintentar. Datos inventados.
 * D5-6: montos, período y «ya habría vencido» vienen de la vista previa del backend (mockeada con una tabla fija).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import type { AdminAction, AvisoAlta, ChannelOption, CuentaEncontrada, VistaPreviaAlta, VistaPreviaAltaBody } from "@/lib/superadmin/types";
import { fetchAddOns, fetchPlans } from "@/services/onboardingService";
import {
  asegurarDueño,
  buscarCuentas,
  crearEmpresaAlta,
  crearSuscripcionManual,
  getAuthActions,
  invitar,
  previsualizarAlta,
} from "@/services/superadminAlta";
import { AltaDialog } from "../_components/acciones/AltaDialog";
import { StepUpProvider } from "../_components/acciones/StepUpDialog";
import { tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import { pedirTokenDePaso } from "@/services/superadminSeguridad";

jest.mock("@/services/superadminAlta", () => ({
  buscarCuentas: jest.fn(),
  asegurarDueño: jest.fn(),
  crearSuscripcionManual: jest.fn(),
  crearEmpresaAlta: jest.fn(),
  invitar: jest.fn(),
  getAuthActions: jest.fn(),
  previsualizarAlta: jest.fn(),
}));
jest.mock("@/services/onboardingService", () => ({ fetchPlans: jest.fn(), fetchAddOns: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/superadminSeguridad", () => ({ pedirTokenDePaso: jest.fn() }));

const CANALES: ChannelOption[] = [
  { code: "META_ADS", label: "Meta Ads" },
  { code: "GOOGLE_LANDING", label: "Google / Landing" },
  { code: "REFERRAL_PARTNER", label: "Referido / Partner" },
  { code: "OTHER", label: "Otro" },
];
let mockCanales: ChannelOption[] = CANALES;
let mockClientes: { userId: string; state: string }[] = [];
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminClients: () => ({ data: { acquisitionChannels: mockCanales, clients: mockClientes } }),
}));

const mockBuscar = buscarCuentas as jest.Mock;
const mockCuenta = asegurarDueño as jest.Mock;
const mockPlan = crearSuscripcionManual as jest.Mock;
const mockEmpresa = crearEmpresaAlta as jest.Mock;
const mockInvitar = invitar as jest.Mock;
const mockHistorial = getAuthActions as jest.Mock;
const mockPrevia = previsualizarAlta as jest.Mock;

const NOW = new Date("2026-12-10T15:00:00Z");

const PLANES = [
  { id: "p-basic", name: "Basic", price: 99, durationInDays: 30 },
  { id: "p-anual", name: "Basic anual", price: 990, durationInDays: 365 },
];
const ADDONS = [
  { id: "a-1", code: "COURIER", name: "Courier", amount: 30, annualAmount: 300, currency: "PEN", active: true },
  { id: "a-2", code: "VIEJO", name: "Add-on apagado", amount: 10, currency: "PEN", active: false },
];

/** Fin del período con pago según el plan y el inicio: lo calcula el backend; acá es una tabla fija. */
const FIN_CON_PAGO: Record<string, string> = {
  "p-basic|2026-12-10": "2027-01-09",
  "p-anual|2026-12-10": "2027-12-10",
  "p-basic|2026-10-25": "2026-11-24",
  "p-basic|2026-11-10": "2026-12-10",
};
const HOY = "2026-12-10";

/** Respuesta fija de la vista previa del alta (Basic 99 / anual 990; Courier 30 / anual 300 de catálogo). */
function previaAlta(cuerpo: VistaPreviaAltaBody): VistaPreviaAlta {
  const anual = cuerpo.planId === "p-anual";
  const planAmount = anual ? 990 : 99;
  const addOns = cuerpo.addOns.map((a) => {
    const catalogAmount = anual ? 300 : 30;
    return { code: a.code, name: "Courier", amount: a.amount ?? catalogAmount, catalogAmount };
  });
  const total = planAmount + addOns.reduce((suma, a) => suma + a.amount, 0);
  const start = cuerpo.startDate ?? HOY;
  const conPago = cuerpo.payment !== null;
  const end = conPago ? (FIN_CON_PAGO[`${cuerpo.planId}|${start}`] ?? null) : cuerpo.courtesyUntil;
  const warnings: AvisoAlta[] = [];
  if (conPago && end && end < HOY) {
    warnings.push({ code: "END_DATE_OUT_OF_RANGE", message: "El plan ya habría vencido: elegí una fecha de inicio más reciente.", blocking: true });
  }
  if (!conPago && !cuerpo.courtesyUntil) {
    warnings.push({ code: "COURTESY_REQUIRED", message: "Sin pago, indicá hasta cuándo es la cortesía y el motivo.", blocking: true });
  }
  for (const a of cuerpo.addOns) {
    if (anual && a.amount !== null && a.amount < 180) {
      warnings.push({ code: "ADDON_AMOUNT_LOOKS_MONTHLY", addOnCode: a.code, message: `Vista previa: Courier con S/ ${a.amount} parece mensual.`, blocking: false });
    }
  }
  return {
    currency: "PEN",
    plan: anual ? "Basic anual" : "Basic",
    durationDays: anual ? 365 : 30,
    annual: anual,
    planAmount,
    addOns,
    total,
    perMonth: anual ? Math.round((total / 12) * 100) / 100 : total,
    courtesy: !conPago,
    period: { start, end },
    warnings,
  };
}

const CUENTA_NUEVA = { userId: "u-1", created: true, role: "ADMINISTRADOR" };
const PLAN_OK = {
  subscription: { id: "s-1", userId: "u-1", gateway: "MANUAL", status: "ACTIVE", plan: "Basic", startDate: "2026-12-10", endDate: "2027-01-09", autoRenewal: false },
  payment: { date: "2026-12-10T12:00:00", concept: "PLAN", amount: 99, status: "PAID", method: "YAPE" },
};
const EMPRESA_OK = { id: "c-1", name: "Tienda de prueba", store_id: "t-1", ownerSync: "ok", warehouse: "ok" };
const LINK_OK = { sentTo: "ana@ejemplo.test", expiresAt: "2026-12-13T15:00:00Z" };

const encontrada = (over: Partial<CuentaEncontrada> = {}): CuentaEncontrada => ({
  id: "u-9",
  name: "Eva",
  surname: "Prueba",
  email: "eva@ejemplo.test",
  roleName: "USUARIO",
  companyId: null,
  createdAt: "2026-12-01T10:00:00Z",
  active: true,
  ...over,
});

const accion = (action: string, targetUserId: string): AdminAction => ({
  id: `${action}-${targetUserId}`,
  createdAt: "2026-12-09T15:00:00Z",
  actorUserId: "admin-1",
  action,
  targetUserId,
  companyId: null,
  subscriptionId: null,
  reason: null,
  detail: null,
  source: "usuarios",
});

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
  mockCanales = CANALES;
  mockClientes = [];
  [mockBuscar, mockCuenta, mockPlan, mockEmpresa, mockInvitar, mockHistorial, mockPrevia].forEach((m) => m.mockReset());
  mockPrevia.mockImplementation((_userId: string | null, cuerpo: VistaPreviaAltaBody) => Promise.resolve(previaAlta(cuerpo)));
  (toast.success as jest.Mock).mockClear();
  (fetchPlans as jest.Mock).mockReset().mockResolvedValue(PLANES);
  (fetchAddOns as jest.Mock).mockReset().mockResolvedValue(ADDONS);
  mockBuscar.mockResolvedValue([]);
  mockCuenta.mockResolvedValue(CUENTA_NUEVA);
  mockPlan.mockResolvedValue(PLAN_OK);
  mockEmpresa.mockResolvedValue(EMPRESA_OK);
  mockInvitar.mockResolvedValue(LINK_OK);
  mockHistorial.mockResolvedValue([]);
});

type Props = Partial<Parameters<typeof AltaDialog>[0]>;

function pintar(props: Props = {}, { conPasoExtra = false } = {}) {
  const onClose = jest.fn();
  const onAbrirFicha = jest.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = jest.spyOn(queryClient, "invalidateQueries");
  const dialogo = <AltaDialog origen={{ tipo: "nueva" }} onClose={onClose} onAbrirFicha={onAbrirFicha} now={NOW} {...props} />;
  render(
    <QueryClientProvider client={queryClient}>{conPasoExtra ? <StepUpProvider>{dialogo}</StepUpProvider> : dialogo}</QueryClientProvider>,
  );
  return { onClose, onAbrirFicha, invalidar };
}

const escribir = (label: string, valor: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: valor } });
const boton = (name: string) => screen.getByRole("button", { name });

/** Los clics que disparan llamadas van dentro de `act` para que las respuestas ya resueltas no avisen de más. */
const pulsar = (nombre: string) =>
  act(async () => {
    fireEvent.click(boton(nombre));
  });

async function buscar(q: string) {
  escribir("Buscar cuenta", q);
  await pulsar("Buscar");
}

function llenarCuentaNueva() {
  escribir("Correo", "ana@ejemplo.test");
  escribir("Nombre", "Ana");
  escribir("Apellido", "Prueba");
  escribir("Documento (DNI o RUC)", "12345678");
  escribir("Teléfono", "999111222");
}

async function llenarPlan(canal: string | null = "Meta Ads") {
  await screen.findByRole("option", { name: /^Basic · / });
  escribir("Plan", "p-basic");
  if (canal) fireEvent.click(screen.getByRole("radio", { name: canal }));
  // El monto sugerido llega con la vista previa del backend.
  await waitFor(() => expect(screen.getByLabelText("Monto del pago (S/)")).toHaveValue("99"));
}

function llenarEmpresa() {
  escribir("Nombre de la empresa", "Tienda de prueba");
  escribir("Dirección de facturación", "Av. Ejemplo 123");
  escribir("Teléfono de la empresa", "999000111");
  escribir("Correo de facturación", "facturas@ejemplo.test");
}

/** Cuenta nueva: busca (sin coincidencias) y llena los tres bloques, sin tocar «Dar de alta». */
async function formularioCompleto(canal: string | null = "Meta Ads") {
  await buscar("ana@ejemplo.test");
  await screen.findByLabelText("Correo");
  llenarCuentaNueva();
  await llenarPlan(canal);
  llenarEmpresa();
}

/** Espera a que el botón se habilite (la vista previa puede estar recalculando) y lo pulsa. */
async function pulsarHabilitado(nombre: string) {
  await waitFor(() => expect(boton(nombre)).toBeEnabled());
  await pulsar(nombre);
}

const darDeAlta = () => pulsarHabilitado("Dar de alta");

describe("alta nueva", () => {
  it("altaNuevaLlamaLosPasosEnOrdenConElMismoRequestId", async () => {
    const { onAbrirFicha, onClose, invalidar } = pintar();
    await formularioCompleto();
    await darDeAlta();

    expect(await screen.findByRole("button", { name: "Abrir ficha" })).toBeInTheDocument();
    expect(mockCuenta.mock.invocationCallOrder[0]).toBeLessThan(mockPlan.mock.invocationCallOrder[0]);
    expect(mockPlan.mock.invocationCallOrder[0]).toBeLessThan(mockEmpresa.mock.invocationCallOrder[0]);
    expect(mockEmpresa.mock.invocationCallOrder[0]).toBeLessThan(mockInvitar.mock.invocationCallOrder[0]);

    const requestId = mockCuenta.mock.calls[0][0].requestId;
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(mockCuenta).toHaveBeenCalledWith({
      requestId,
      email: "ana@ejemplo.test",
      firstName: "Ana",
      lastName: "Prueba",
      document: "12345678",
      phone: "999111222",
    });
    expect(mockPlan).toHaveBeenCalledWith("u-1", {
      requestId,
      planId: "p-basic",
      startDate: "2026-12-10",
      addOns: [],
      payment: { amount: 99, paidOn: "2026-12-10", method: "YAPE", operation: null },
      courtesyUntil: null,
      reason: null,
      acquisition: { channel: "META_ADS", partnerCode: null },
    });
    expect(mockEmpresa).toHaveBeenCalledWith({
      userId: "u-1",
      name: "Tienda de prueba",
      ruc: null,
      billingAddress: "Av. Ejemplo 123",
      phone: "999000111",
      billingEmail: "facturas@ejemplo.test",
    });
    // Cuenta nueva: el link va por defecto, con el mismo requestId.
    expect(mockInvitar).toHaveBeenCalledWith("u-1", { requestId });

    expect(toast.success).toHaveBeenCalledWith("Cliente dado de alta");
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ["superadmin"] });
    fireEvent.click(boton("Abrir ficha"));
    expect(onAbrirFicha).toHaveBeenCalledWith({ userId: "u-1", companyId: "c-1" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("muestra la cobertura del plan (de la vista previa) y el aviso de los clientes manuales", async () => {
    pintar();
    await formularioCompleto();
    expect(await screen.findByText("Cubre del 10-12 al 09-01")).toBeInTheDocument();
    expect(
      screen.getByText("Verá el aviso de pasarse a Flow y se bloquea el día después del vencimiento si no se registra el pago"),
    ).toBeInTheDocument();
    // El monto sugerido es el total del backend: plan más los add-ons tildados.
    expect(screen.getByLabelText("Monto del pago (S/)")).toHaveValue("99");
    expect(mockPrevia).toHaveBeenLastCalledWith(
      null,
      { planId: "p-basic", startDate: "2026-12-10", addOns: [], payment: { paidOn: "2026-12-10" }, courtesyUntil: null },
      expect.anything(),
    );
    // Nunca se pide con el cuerpo de antes de elegir el plan.
    expect(mockPrevia.mock.calls.every(([, cuerpo]) => cuerpo.planId === "p-basic")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Courier" }));
    // Vacío = el de catálogo del ciclo: lo dice el backend.
    expect(screen.getByLabelText("Monto pactado de Courier (S/)")).toHaveValue("");
    expect(await screen.findByText(/^catálogo S\/ 30[.,]00$/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Monto del pago (S/)")).toHaveValue("129"));
    expect(mockPrevia).toHaveBeenLastCalledWith(null, expect.objectContaining({ addOns: [{ code: "COURIER", amount: null }] }), expect.anything());
  });

  it("mientras calcula dice «Calculando…» y no deja dar de alta sin el monto", async () => {
    pintar();
    await formularioCompleto();
    mockPrevia.mockImplementation(() => new Promise(() => {}));
    escribir("Inicio", "2026-12-09");
    expect(await screen.findByText("Calculando…")).toBeInTheDocument();
    expect(boton("Dar de alta")).toBeDisabled();
  });

  it("si la vista previa falla, lo dice y se da de alta igual con el monto escrito a mano", async () => {
    mockPrevia.mockRejectedValue(new Error("Network Error"));
    pintar();
    await buscar("ana@ejemplo.test");
    await screen.findByLabelText("Correo");
    llenarCuentaNueva();
    await screen.findByRole("option", { name: /^Basic · / });
    escribir("Plan", "p-basic");
    fireEvent.click(screen.getByRole("radio", { name: "Meta Ads" }));
    llenarEmpresa();
    expect(await screen.findByText(/No hay vista previa/)).toBeInTheDocument();
    expect(screen.queryByText(/^Cubre del/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Monto del pago (S/)")).toHaveValue("");
    escribir("Monto del pago (S/)", "99");
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockPlan.mock.calls[0][1]).toMatchObject({ payment: { amount: 99 } });
  });

  it("ofrece los planes mensuales y los anuales (T5-3), y solo los add-ons activos", async () => {
    pintar();
    await formularioCompleto();
    const planes = within(screen.getByLabelText("Plan")).getAllByRole("option");
    expect(planes.map((o) => o.textContent)).toEqual([
      "Elegí un plan",
      expect.stringMatching(/^Basic · S\/ 99[.,]00$/),
      expect.stringMatching(/^Basic anual · S\/ 990[.,]00 por año$/),
    ]);
    expect(screen.queryByRole("checkbox", { name: "Add-on apagado" })).not.toBeInTheDocument();
  });

  describe("alta anual (T5-3)", () => {
    const AVISO_ANUAL = /^Plan anual: el plan y los add-ons se cobran por año\. El monto del pago es el del año entero/;

    it("con un plan anual el add-on vacío vale el anual de catálogo (lo dice el backend) y los textos dicen «por año»", async () => {
      pintar();
      await formularioCompleto();
      escribir("Plan", "p-anual");
      expect(screen.getByText(AVISO_ANUAL)).toBeInTheDocument();
      expect(await screen.findByText("Cubre del 10-12-2026 al 10-12-2027")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("checkbox", { name: "Courier" }));
      expect(screen.getByLabelText("Monto pactado por año de Courier (S/)")).toHaveValue("");
      expect(await screen.findByText(/^catálogo S\/ 300[.,]00$/)).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText("Monto del pago del año (S/)")).toHaveValue("1290"));
      // El total y su equivalente por mes, del backend.
      expect(screen.getByText(/del año entero \(S\/ 1,?290[.,]00, S\/ 107[.,]50 por mes\)\.$/)).toBeInTheDocument();
      await darDeAlta();
      await screen.findByRole("button", { name: "Abrir ficha" });
      expect(mockPlan).toHaveBeenCalledWith(
        "u-1",
        expect.objectContaining({ planId: "p-anual", addOns: [{ code: "COURIER", amount: null }], payment: expect.objectContaining({ amount: 1290 }) }),
      );
    });

    it("cambiar de mensual a anual: el vacío sigue el catálogo del ciclo; uno escrito a mano no se toca", async () => {
      pintar();
      await formularioCompleto();
      fireEvent.click(screen.getByRole("checkbox", { name: "Courier" }));
      expect(await screen.findByText(/^catálogo S\/ 30[.,]00$/)).toBeInTheDocument();
      escribir("Plan", "p-anual");
      expect(await screen.findByText(/^catálogo S\/ 300[.,]00$/)).toBeInTheDocument();
      expect(screen.getByLabelText("Monto pactado por año de Courier (S/)")).toHaveValue("");
      escribir("Monto pactado por año de Courier (S/)", "250");
      escribir("Plan", "p-basic");
      expect(screen.getByLabelText("Monto pactado de Courier (S/)")).toHaveValue("250");
      expect(screen.queryByText(AVISO_ANUAL)).not.toBeInTheDocument();
    });

    it("un aviso de la vista previa que no bloquea (monto que parece mensual) se ve antes de dar de alta", async () => {
      pintar();
      await formularioCompleto();
      escribir("Plan", "p-anual");
      fireEvent.click(screen.getByRole("checkbox", { name: "Courier" }));
      escribir("Monto pactado por año de Courier (S/)", "30");
      expect(await screen.findByText("Vista previa: Courier con S/ 30 parece mensual.")).toBeInTheDocument();
      await waitFor(() => expect(boton("Dar de alta")).toBeEnabled());
    });

    it("los avisos del backend se muestran sin frenar el alta", async () => {
      mockPlan.mockResolvedValue({
        ...PLAN_OK,
        warnings: [
          {
            code: "ADDON_AMOUNT_LOOKS_MONTHLY",
            addOnCode: "COURIER",
            amount: 30,
            expectedAnnual: 300,
            message: "El monto de Courier (S/ 30) parece mensual: en un plan anual se esperaba cerca de S/ 300.",
          },
        ],
      });
      pintar();
      await formularioCompleto();
      escribir("Plan", "p-anual");
      fireEvent.click(screen.getByRole("checkbox", { name: "Courier" }));
      escribir("Monto pactado por año de Courier (S/)", "30");
      // Con el monto escrito, el del pago sigue siendo el total del backend: se espera que llegue.
      await waitFor(() => expect(screen.getByLabelText("Monto del pago del año (S/)")).toHaveValue("1020"));
      await darDeAlta();
      expect(await screen.findByRole("button", { name: "Abrir ficha" })).toBeInTheDocument();
      expect(screen.getByText("El monto de Courier (S/ 30) parece mensual: en un plan anual se esperaba cerca de S/ 300.")).toBeInTheDocument();
      expect(mockEmpresa).toHaveBeenCalled();
      expect(mockInvitar).toHaveBeenCalled();
    });

    it("sin avisos no se muestra nada de más", async () => {
      pintar();
      await formularioCompleto();
      await darDeAlta();
      await screen.findByRole("button", { name: "Abrir ficha" });
      expect(screen.queryByText(/parece mensual/)).not.toBeInTheDocument();
      expect(screen.queryByText(AVISO_ANUAL)).not.toBeInTheDocument();
    });
  });

  it("manda los add-ons tildados con su monto pactado", async () => {
    pintar();
    await formularioCompleto();
    fireEvent.click(screen.getByRole("checkbox", { name: "Courier" }));
    escribir("Monto pactado de Courier (S/)", "25");
    await waitFor(() => expect(screen.getByLabelText("Monto del pago (S/)")).toHaveValue("124"));
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockPlan.mock.calls[0][1]).toMatchObject({
      addOns: [{ code: "COURIER", amount: 25 }],
      payment: { amount: 124 },
    });
  });

  it("una cortesía pide hasta cuándo y el motivo, y no manda pago", async () => {
    pintar();
    await formularioCompleto();
    fireEvent.click(screen.getByRole("radio", { name: "Cortesía" }));
    expect(screen.queryByLabelText("Monto del pago (S/)")).not.toBeInTheDocument();
    expect(boton("Dar de alta")).toBeDisabled();
    escribir("Cortesía hasta", "2027-01-05");
    expect(boton("Dar de alta")).toBeDisabled();
    escribir("Motivo", "Prueba de un mes");
    expect(boton("Dar de alta")).toBeEnabled();
    expect(await screen.findByText("Cubre del 10-12 al 05-01")).toBeInTheDocument();
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockPlan.mock.calls[0][1]).toMatchObject({
      payment: null,
      courtesyUntil: "2027-01-05",
      reason: "Prueba de un mes",
    });
  });

  it("no deja dar de alta una cortesía de más de 92 días", async () => {
    pintar();
    await formularioCompleto();
    fireEvent.click(screen.getByRole("radio", { name: "Cortesía" }));
    escribir("Motivo", "Prueba");
    escribir("Cortesía hasta", "2027-03-20");
    expect(boton("Dar de alta")).toBeDisabled();
    expect(screen.getByText("La cortesía puede ser de hoy a 92 días.")).toBeInTheDocument();
  });

  it("planYaVencidoConPagoNoDejaDarDeAlta: el inicio más la duración del plan no puede caer antes de hoy", async () => {
    pintar();
    await formularioCompleto();
    // Plan de 30 días que empezó hace 46 días: terminó el 24-11 y el backend lo rechazaría. La vista previa lo avisa
    // con el mismo código y texto que el 422 (`blocking`).
    escribir("Inicio", "2026-10-25");
    expect(await screen.findByText("Cubre del 25-10 al 24-11")).toBeInTheDocument();
    expect(screen.getByText("El plan ya habría vencido: elegí una fecha de inicio más reciente.")).toBeInTheDocument();
    expect(boton("Dar de alta")).toBeDisabled();
    // El borde: si termina hoy, todavía vale.
    escribir("Inicio", "2026-11-10");
    expect(await screen.findByText("Cubre del 10-11 al 10-12")).toBeInTheDocument();
    expect(screen.queryByText(/El plan ya habría vencido/)).not.toBeInTheDocument();
    await waitFor(() => expect(boton("Dar de alta")).toBeEnabled());
  });

  it("una cortesía con inicio antiguo no es un plan vencido: lo decide su fecha de fin", async () => {
    pintar();
    await formularioCompleto();
    escribir("Inicio", "2026-10-25");
    expect(boton("Dar de alta")).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Cortesía" }));
    escribir("Cortesía hasta", "2027-01-05");
    escribir("Motivo", "Prueba de un mes");
    expect(await screen.findByText("Cubre del 25-10 al 05-01")).toBeInTheDocument();
    expect(screen.queryByText(/El plan ya habría vencido/)).not.toBeInTheDocument();
    expect(boton("Dar de alta")).toBeEnabled();
  });

  it("END_DATE_OUT_OF_RANGE del backend, con pago, dice que el plan ya habría vencido", async () => {
    pintar();
    mockPlan.mockRejectedValueOnce(errorHttp(422, { code: "END_DATE_OUT_OF_RANGE", message: "texto del backend" }));
    await formularioCompleto();
    await darDeAlta();
    expect(await screen.findByText("El plan ya habría vencido: elegí una fecha de inicio más reciente.")).toBeInTheDocument();
    expect(screen.queryByText(/La cortesía no puede vencer/)).not.toBeInTheDocument();
    expect(mockEmpresa).not.toHaveBeenCalled();
  });

  it("END_DATE_OUT_OF_RANGE del backend, con cortesía, habla de la cortesía", async () => {
    pintar();
    mockPlan.mockRejectedValueOnce(errorHttp(422, { code: "END_DATE_OUT_OF_RANGE", message: "texto del backend" }));
    await formularioCompleto();
    fireEvent.click(screen.getByRole("radio", { name: "Cortesía" }));
    escribir("Cortesía hasta", "2027-01-05");
    escribir("Motivo", "Prueba de un mes");
    await darDeAlta();
    expect(await screen.findByText("La cortesía no puede vencer antes de hoy ni más de 92 días después de hoy.")).toBeInTheDocument();
    expect(screen.queryByText(/El plan ya habría vencido/)).not.toBeInTheDocument();
  });

  it("pideElCanalYLoMandaEnElPasoPlan", async () => {
    pintar();
    await formularioCompleto(null);
    // Todo lleno menos «¿Por dónde llegó?»: no se puede dar de alta.
    expect(boton("Dar de alta")).toBeDisabled();
    expect(screen.getAllByRole("radio", { name: /Meta Ads|Google \/ Landing|Referido \/ Partner|Otro/ })).toHaveLength(4);
    fireEvent.click(screen.getByRole("radio", { name: "Referido / Partner" }));
    expect(boton("Dar de alta")).toBeEnabled();
    escribir("Código de partner (opcional)", " ALIADO-1 ");
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockPlan.mock.calls[0][1].acquisition).toEqual({ channel: "REFERRAL_PARTNER", partnerCode: "ALIADO-1" });
  });

  it("el código de partner solo se manda con Referido / Partner", async () => {
    pintar();
    await formularioCompleto(null);
    fireEvent.click(screen.getByRole("radio", { name: "Referido / Partner" }));
    escribir("Código de partner (opcional)", "ALIADO-1");
    fireEvent.click(screen.getByRole("radio", { name: "Otro" }));
    expect(screen.queryByLabelText("Código de partner (opcional)")).not.toBeInTheDocument();
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockPlan.mock.calls[0][1].acquisition).toEqual({ channel: "OTHER", partnerCode: null });
  });

  it("sin la lista de canales avisa y no deja dar de alta", async () => {
    mockCanales = [];
    pintar();
    await formularioCompleto(null);
    expect(screen.getByText(/No llegó la lista de canales/)).toBeInTheDocument();
    expect(boton("Dar de alta")).toBeDisabled();
  });

  it("el RUC de la empresa es opcional y, si está, viaja", async () => {
    pintar();
    await formularioCompleto();
    escribir("RUC (opcional)", " 20123456789 ");
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockEmpresa.mock.calls[0][0].ruc).toBe("20123456789");
  });

  it("el teléfono y el correo de facturación arrancan con los de la cuenta", async () => {
    pintar();
    await buscar("ana@ejemplo.test");
    await screen.findByLabelText("Correo");
    llenarCuentaNueva();
    expect(screen.getByLabelText("Teléfono de la empresa")).toHaveValue("999111222");
    expect(screen.getByLabelText("Correo de facturación")).toHaveValue("ana@ejemplo.test");
  });

  it("el prefill del CRM llena la búsqueda y los datos", async () => {
    pintar({ prefill: { email: "lead@ejemplo.test", nombre: "Lia", telefono: "999222333", empresa: "Tienda de prueba" } });
    expect(screen.getByLabelText("Buscar cuenta")).toHaveValue("lead@ejemplo.test");
    await pulsar("Buscar");
    await screen.findByLabelText("Correo");
    expect(screen.getByLabelText("Correo")).toHaveValue("lead@ejemplo.test");
    expect(screen.getByLabelText("Nombre")).toHaveValue("Lia");
    expect(screen.getByLabelText("Teléfono")).toHaveValue("999222333");
    expect(screen.getByLabelText("Nombre de la empresa")).toHaveValue("Tienda de prueba");
  });
});

describe("buscar la cuenta", () => {
  it("cuentaConEmpresaOfreceAbrirFicha", async () => {
    const { onAbrirFicha } = pintar();
    mockBuscar.mockResolvedValue([encontrada({ id: "u-7", companyId: "c-7" })]);
    await buscar("eva@ejemplo.test");
    expect(await screen.findByText("Ya es cliente")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usar esta cuenta" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Plan")).not.toBeInTheDocument();
    fireEvent.click(boton("Abrir ficha"));
    expect(onAbrirFicha).toHaveBeenCalledWith({ userId: "u-7", companyId: "c-7" });
    expect(mockCuenta).not.toHaveBeenCalled();
  });

  it.each(["PAYING", "OVERDUE", "COURTESY"])(
    "cuentaSinEmpresaQueYaTienePlan (%s) no ofrece usarla y manda a Altas",
    async (state) => {
      mockClientes = [{ userId: "u-9", state }];
      pintar();
      mockBuscar.mockResolvedValue([encontrada()]);
      await buscar("eva@ejemplo.test");
      expect(await screen.findByText("Ya tiene plan: creale la empresa desde Altas")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Usar esta cuenta" })).not.toBeInTheDocument();
    },
  );

  it.each(["LOST", "NEVER_PAID"])("una cuenta sin empresa con estado %s sí se puede usar", async (state) => {
    mockClientes = [{ userId: "u-9", state }];
    pintar();
    mockBuscar.mockResolvedValue([encontrada()]);
    await buscar("eva@ejemplo.test");
    expect(await screen.findByRole("button", { name: "Usar esta cuenta" })).toBeInTheDocument();
    expect(screen.queryByText(/Ya tiene plan/)).not.toBeInTheDocument();
  });

  it("el plan de otra persona no cuenta", async () => {
    mockClientes = [{ userId: "u-otro", state: "PAYING" }];
    pintar();
    mockBuscar.mockResolvedValue([encontrada()]);
    await buscar("eva@ejemplo.test");
    expect(await screen.findByRole("button", { name: "Usar esta cuenta" })).toBeInTheDocument();
  });

  it("una cuenta desactivada no se puede usar", async () => {
    pintar();
    mockBuscar.mockResolvedValue([encontrada({ active: false })]);
    await buscar("eva@ejemplo.test");
    expect(await screen.findByText("Cuenta desactivada: reactivala en Usuarios")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usar esta cuenta" })).not.toBeInTheDocument();
  });

  it("con menos de 3 caracteres no busca", () => {
    pintar();
    escribir("Buscar cuenta", "ab");
    expect(boton("Buscar")).toBeDisabled();
    expect(mockBuscar).not.toHaveBeenCalled();
  });

  it("un error de la búsqueda se muestra y deja buscar de nuevo", async () => {
    pintar();
    mockBuscar.mockRejectedValueOnce(errorHttp(400, { code: "QUERY_TOO_SHORT" }));
    await buscar("abc");
    expect(await screen.findByRole("alert")).toHaveTextContent("Escribí al menos 3 caracteres para buscar");
    expect(boton("Buscar")).toBeEnabled();
  });

  it("con coincidencias que no son la persona se puede crear una cuenta nueva", async () => {
    pintar();
    mockBuscar.mockResolvedValue([encontrada({ companyId: "c-7" })]);
    await buscar("999111222");
    await screen.findByText("Ya es cliente");
    fireEvent.click(boton("Crear una cuenta nueva"));
    expect(await screen.findByLabelText("Correo")).toBeInTheDocument();
  });

  it("cuentaExistenteUsaExistingUserIdYNoMandaLinkSinTildar", async () => {
    pintar();
    mockBuscar.mockResolvedValue([encontrada()]);
    mockCuenta.mockResolvedValue({ userId: "u-9", created: false, role: "ADMINISTRADOR" });
    await buscar("eva@ejemplo.test");
    fireEvent.click(await screen.findByRole("button", { name: "Usar esta cuenta" }));
    // Su correo y su clave no cambian: no hay campos de cuenta.
    expect(screen.queryByLabelText("Correo")).not.toBeInTheDocument();
    expect(screen.getByText(/conserva su correo y su clave/)).toBeInTheDocument();
    await llenarPlan();
    llenarEmpresa();
    const link = screen.getByRole("checkbox", { name: "Mandar link para crear la contraseña" });
    await waitFor(() => expect(boton("Dar de alta")).toBeEnabled());
    expect(link).not.toBeChecked();
    await darDeAlta();

    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockCuenta).toHaveBeenCalledWith({ requestId: expect.any(String), existingUserId: "u-9" });
    expect(mockPlan.mock.calls[0][0]).toBe("u-9");
    expect(mockEmpresa.mock.calls[0][0].userId).toBe("u-9");
    expect(mockInvitar).not.toHaveBeenCalled();
    expect(screen.getByText("no se mandó el link")).toBeInTheDocument();
  });

  it("a una cuenta que ya existía se le manda el link si se tilda", async () => {
    pintar();
    mockBuscar.mockResolvedValue([encontrada()]);
    mockCuenta.mockResolvedValue({ userId: "u-9", created: false, role: "ADMINISTRADOR" });
    await buscar("eva@ejemplo.test");
    fireEvent.click(await screen.findByRole("button", { name: "Usar esta cuenta" }));
    await llenarPlan();
    llenarEmpresa();
    await waitFor(() => expect(boton("Dar de alta")).toBeEnabled());
    fireEvent.click(screen.getByRole("checkbox", { name: "Mandar link para crear la contraseña" }));
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).toHaveBeenCalledWith("u-9", { requestId: mockCuenta.mock.calls[0][0].requestId });
  });

  it("un rol protegido lo decide el backend: el paso queda en ✗ con su mensaje", async () => {
    pintar();
    mockBuscar.mockResolvedValue([encontrada({ roleName: "SUPERADMIN" })]);
    mockCuenta.mockRejectedValue(errorHttp(409, { code: "PROTECTED_ROLE", message: "rol protegido" }));
    await buscar("eva@ejemplo.test");
    fireEvent.click(await screen.findByRole("button", { name: "Usar esta cuenta" }));
    await llenarPlan();
    llenarEmpresa();
    await waitFor(() => expect(boton("Dar de alta")).toBeEnabled());
    await darDeAlta();
    expect(await screen.findByText("Esa cuenta tiene un rol que no se cambia desde el alta")).toBeInTheDocument();
    expect(mockPlan).not.toHaveBeenCalled();
  });

  it("si el correo ya existía, se cambia a esa cuenta y el paso se reintenta con el mismo requestId", async () => {
    pintar();
    mockCuenta.mockRejectedValueOnce(errorHttp(409, { code: "EMAIL_IN_USE", details: { userId: "u-9", hasCompany: false } }));
    await formularioCompleto();
    await darDeAlta();
    expect(await screen.findByText(/sin empresa todavía: buscala y usala como cuenta existente/)).toBeInTheDocument();

    mockBuscar.mockResolvedValue([encontrada()]);
    mockCuenta.mockResolvedValue({ userId: "u-9", created: false, role: "ADMINISTRADOR" });
    fireEvent.click(boton("Buscar otra cuenta"));
    await buscar("ana@ejemplo.test");
    fireEvent.click(await screen.findByRole("button", { name: "Usar esta cuenta" }));
    await pulsarHabilitado("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockCuenta).toHaveBeenCalledTimes(2);
    expect(mockCuenta.mock.calls[1][0]).toEqual({ requestId: mockCuenta.mock.calls[0][0].requestId, existingUserId: "u-9" });
    expect(mockPlan.mock.calls[0][0]).toBe("u-9");
  });

  it("después de crear la cuenta ya no se puede cambiar de cuenta", async () => {
    pintar();
    mockPlan.mockRejectedValueOnce(errorHttp(422, { code: "ANNUAL_NOT_SUPPORTED" }));
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Reintentar" });
    expect(screen.queryByRole("button", { name: "Buscar otra cuenta" })).not.toBeInTheDocument();
  });

  it("se puede volver a buscar antes de empezar", async () => {
    pintar();
    mockBuscar.mockResolvedValue([encontrada()]);
    await buscar("eva@ejemplo.test");
    fireEvent.click(await screen.findByRole("button", { name: "Usar esta cuenta" }));
    fireEvent.click(boton("Buscar otra cuenta"));
    expect(screen.getByLabelText("Buscar cuenta")).toBeInTheDocument();
    expect(screen.queryByLabelText("Plan")).not.toBeInTheDocument();
  });
});

describe("pasos y reintentos", () => {
  it("almacenFallidoMarcaElPaso3YReintentarSoloRepiteDesdeAhi", async () => {
    pintar();
    mockEmpresa.mockResolvedValueOnce({ ...EMPRESA_OK, warehouse: "failed" });
    await formularioCompleto();
    await darDeAlta();

    // La empresa quedó creada, pero el almacén falló: ✗ en el paso 3 y el link espera.
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.getByText("La empresa quedó creada, pero no se pudo crear el almacén")).toBeInTheDocument();
    const lineas = within(screen.getByRole("list", { name: "Pasos del alta" })).getAllByRole("listitem");
    expect(within(lineas[2]).getByRole("img", { name: "Falló" })).toBeInTheDocument(); // empresa
    expect(within(lineas[3]).getByRole("img", { name: "Falló" })).toBeInTheDocument(); // almacén
    expect(within(lineas[1]).getByRole("img", { name: "Hecho" })).toBeInTheDocument(); // plan
    expect(within(lineas[4]).getByRole("img", { name: "Pendiente" })).toBeInTheDocument(); // link
    expect(mockInvitar).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Abrir ficha" })).not.toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();

    await pulsarHabilitado("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockCuenta).toHaveBeenCalledTimes(1);
    expect(mockPlan).toHaveBeenCalledTimes(1);
    expect(mockEmpresa).toHaveBeenCalledTimes(2);
    expect(mockInvitar).toHaveBeenCalledTimes(1);
    expect(mockInvitar.mock.calls[0][1].requestId).toBe(mockCuenta.mock.calls[0][0].requestId);
    expect(toast.success).toHaveBeenCalledWith("Cliente dado de alta");
  });

  it("con la empresa ya guardada y un paso pendiente, sus campos no se pueden editar", async () => {
    pintar();
    mockEmpresa.mockResolvedValueOnce({ ...EMPRESA_OK, warehouse: "failed" });
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Reintentar" });
    // El backend recupera la empresa por su dueño e ignora el cuerpo: lo que se cambie no se guardaría.
    for (const etiqueta of [
      "Nombre de la empresa",
      "RUC (opcional)",
      "Dirección de facturación",
      "Teléfono de la empresa",
      "Correo de facturación",
    ]) {
      expect(screen.getByLabelText(etiqueta)).toBeDisabled();
    }
  });

  it("el dueño sin vincular también deja el paso 3 en ✗", async () => {
    pintar();
    mockEmpresa.mockResolvedValueOnce({ ...EMPRESA_OK, ownerSync: "failed" });
    await formularioCompleto();
    await darDeAlta();
    expect(await screen.findByText("La empresa quedó creada, pero no se pudo vincular al dueño")).toBeInTheDocument();
    expect(boton("Reintentar")).toBeInTheDocument();
  });

  it("un paso que falla frena el resto y Reintentar usa el mismo requestId", async () => {
    pintar();
    mockPlan.mockRejectedValueOnce(errorHttp(409, { code: "ALREADY_HAS_PLAN", details: { gateway: "FLOW" } }));
    await formularioCompleto();
    await darDeAlta();
    expect(await screen.findByText("Este cliente ya tiene un plan con Flow: no se puede dar de alta otro")).toBeInTheDocument();
    expect(mockEmpresa).not.toHaveBeenCalled();
    expect(mockInvitar).not.toHaveBeenCalled();

    await pulsarHabilitado("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockCuenta).toHaveBeenCalledTimes(1);
    expect(mockPlan).toHaveBeenCalledTimes(2);
    expect(mockPlan.mock.calls[1][1].requestId).toBe(mockPlan.mock.calls[0][1].requestId);
  });

  it("un paso que salió bien bloquea sus campos y los que faltan se pueden corregir", async () => {
    pintar();
    mockPlan.mockRejectedValueOnce(errorHttp(422, { code: "PAID_ON_OUT_OF_RANGE" }));
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Reintentar" });

    // La cuenta ya se creó: repetir con el mismo requestId devolvería lo viejo.
    for (const etiqueta of ["Correo", "Nombre", "Apellido", "Documento (DNI o RUC)", "Teléfono"]) {
      expect(screen.getByLabelText(etiqueta)).toBeDisabled();
    }
    // El plan falló con una respuesta clara: se corrige y se reintenta.
    expect(screen.getByLabelText("Monto del pago (S/)")).toBeEnabled();
    expect(screen.getByLabelText("Nombre de la empresa")).toBeEnabled();
    escribir("Monto del pago (S/)", "120");
    await pulsarHabilitado("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockPlan.mock.calls[1][1].payment.amount).toBe(120);
    // Con todo hecho, nada se puede editar.
    expect(screen.getByLabelText("Monto del pago (S/)")).toBeDisabled();
    expect(screen.getByLabelText("Nombre de la empresa")).toBeDisabled();
  });

  it("Reintentar espera a que lo que falta esté completo", async () => {
    pintar();
    mockEmpresa.mockRejectedValueOnce(errorHttp(400, { code: "VALIDATION_ERROR" }));
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Reintentar" });
    escribir("Nombre de la empresa", "");
    expect(boton("Reintentar")).toBeDisabled();
    escribir("Nombre de la empresa", "Tienda de prueba 2");
    await pulsarHabilitado("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockEmpresa.mock.calls[1][0].name).toBe("Tienda de prueba 2");
  });

  it("una falla sin respuesta clara bloquea los campos de ese paso y avisa", async () => {
    pintar();
    mockPlan.mockRejectedValueOnce(new Error("Network Error"));
    await formularioCompleto();
    await darDeAlta();
    expect(await screen.findByText(/No sabemos si se guardó/)).toBeInTheDocument();
    expect(screen.getByLabelText("Monto del pago (S/)")).toBeDisabled();
    expect(screen.getByLabelText("Plan")).toBeDisabled();
    // Lo que no se intentó todavía se puede cambiar.
    expect(screen.getByLabelText("Nombre de la empresa")).toBeEnabled();
    await pulsarHabilitado("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockPlan.mock.calls[1][1].requestId).toBe(mockPlan.mock.calls[0][1].requestId);
  });

  it("si no se manda el link, la última línea queda salteada y el alta termina", async () => {
    pintar();
    await formularioCompleto();
    fireEvent.click(screen.getByRole("checkbox", { name: "Mandar link para crear la contraseña" }));
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).not.toHaveBeenCalled();
    expect(screen.getByText("no se mandó el link")).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Cliente dado de alta");
  });

  it("si el correo del link no sale, es un ✗ normal y se reintenta con el mismo requestId", async () => {
    pintar();
    mockInvitar.mockRejectedValueOnce(errorHttp(502, { code: "EMAIL_SEND_FAILED", message: "smtp" }));
    await formularioCompleto();
    await darDeAlta();
    expect(await screen.findByText("No se pudo mandar el correo. Probá de nuevo")).toBeInTheDocument();
    expect(screen.queryByText(/No sabemos si se guardó/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abrir ficha" })).not.toBeInTheDocument();

    await pulsarHabilitado("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).toHaveBeenCalledTimes(2);
    expect(mockInvitar.mock.calls[1][1].requestId).toBe(mockInvitar.mock.calls[0][1].requestId);
    expect(mockCuenta).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Enviado a ana@ejemplo.test")).toBeInTheDocument();
  });

  it("noSeCierraMientrasCorre", async () => {
    mockCuenta.mockReturnValue(new Promise(() => {}));
    const { onClose } = pintar();
    await formularioCompleto();
    await darDeAlta();
    expect(await screen.findByLabelText("En curso")).toBeInTheDocument();
    expect(boton("Cerrar")).toBeDisabled();
    fireEvent.click(boton("Cerrar"));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    // Un segundo clic no repite el paso.
    expect(mockCuenta).toHaveBeenCalledTimes(1);
  });

  it("al terminar con un paso en ✗ se puede cerrar", async () => {
    mockPlan.mockRejectedValueOnce(errorHttp(422, { code: "ANNUAL_NOT_SUPPORTED" }));
    const { onClose } = pintar();
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Reintentar" });
    fireEvent.click(boton("Cerrar"));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("onAltaCompleta", () => {
  it("avisa una sola vez, con la cuenta y la empresa, cuando todas las líneas terminan", async () => {
    const onAltaCompleta = jest.fn();
    pintar({ onAltaCompleta });
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(onAltaCompleta).toHaveBeenCalledTimes(1);
    expect(onAltaCompleta).toHaveBeenCalledWith({ userId: "u-1", companyId: "c-1" });
    expect(onAltaCompleta.mock.invocationCallOrder[0]).toBeGreaterThan(mockInvitar.mock.invocationCallOrder[0]);
  });

  it("con el link salteado también avisa", async () => {
    const onAltaCompleta = jest.fn();
    pintar({ onAltaCompleta });
    await formularioCompleto();
    fireEvent.click(screen.getByRole("checkbox", { name: "Mandar link para crear la contraseña" }));
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).not.toHaveBeenCalled();
    expect(onAltaCompleta).toHaveBeenCalledTimes(1);
    expect(onAltaCompleta).toHaveBeenCalledWith({ userId: "u-1", companyId: "c-1" });
  });

  it("con un paso en ✗ no avisa, y al reintentar con éxito avisa una sola vez", async () => {
    const onAltaCompleta = jest.fn();
    mockEmpresa.mockResolvedValueOnce({ ...EMPRESA_OK, warehouse: "failed" });
    pintar({ onAltaCompleta });
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Reintentar" });
    expect(onAltaCompleta).not.toHaveBeenCalled();

    await pulsarHabilitado("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(onAltaCompleta).toHaveBeenCalledTimes(1);
    expect(onAltaCompleta).toHaveBeenCalledWith({ userId: "u-1", companyId: "c-1" });
  });

  it("sin la función, el alta termina igual", async () => {
    pintar();
    await formularioCompleto();
    await darDeAlta();
    expect(await screen.findByRole("button", { name: "Abrir ficha" })).toBeInTheDocument();
  });
});

describe("desde la cola de Altas", () => {
  it("«Pagó sin empresa» arranca en la empresa y retoma el link pendiente", async () => {
    mockHistorial.mockResolvedValue([accion("OWNER_CREATED", "u-5")]);
    pintar({ origen: { tipo: "empresa", userId: "u-5" }, prefill: { empresa: "Tienda de prueba" } });
    expect(screen.queryByLabelText("Buscar cuenta")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Plan")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Nombre de la empresa")).toHaveValue("Tienda de prueba");
    escribir("Dirección de facturación", "Av. Ejemplo 123");
    escribir("Teléfono de la empresa", "999000111");
    escribir("Correo de facturación", "facturas@ejemplo.test");
    const link = screen.getByRole("checkbox", { name: "Mandar link para crear la contraseña" });
    await waitFor(() => expect(link).toBeChecked());
    await waitFor(() => expect(boton("Dar de alta")).toBeEnabled());
    await darDeAlta();

    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockCuenta).not.toHaveBeenCalled();
    expect(mockPlan).not.toHaveBeenCalled();
    expect(mockEmpresa).toHaveBeenCalledWith(expect.objectContaining({ userId: "u-5", name: "Tienda de prueba" }));
    expect(mockInvitar).toHaveBeenCalledWith("u-5", { requestId: expect.any(String) });
    expect(screen.getAllByText("ya tiene cuenta y plan")).toHaveLength(2);
  });

  it("«Registrado sin pagar» usa su cuenta con existingUserId y pide el plan", async () => {
    pintar({ origen: { tipo: "cuenta", userId: "u-3" }, prefill: { email: "eva@ejemplo.test" } });
    expect(screen.queryByLabelText("Buscar cuenta")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Correo")).not.toBeInTheDocument();
    expect(screen.getByText(/Se usa la cuenta ya registrada \(eva@ejemplo.test\)/)).toBeInTheDocument();
    mockCuenta.mockResolvedValue({ userId: "u-3", created: false, role: "ADMINISTRADOR" });
    await llenarPlan();
    llenarEmpresa();
    await waitFor(() => expect(boton("Dar de alta")).toBeEnabled());
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockCuenta).toHaveBeenCalledWith({ requestId: expect.any(String), existingUserId: "u-3" });
  });
});

describe("link por defecto", () => {
  const LINK = "Mandar link para crear la contraseña";

  /** Con todo lleno, «Dar de alta» se habilita recién cuando el historial ya llegó (o falló). */
  async function conElHistorialResuelto() {
    pintar({ origen: { tipo: "cuenta", userId: "u-3" } });
    await llenarPlan();
    llenarEmpresa();
    await waitFor(() => expect(boton("Dar de alta")).toBeEnabled());
    expect(mockHistorial).toHaveBeenCalledWith(expect.objectContaining({ userId: "u-3" }));
  }

  it("una cuenta nueva arranca con el link tildado", async () => {
    pintar();
    await buscar("ana@ejemplo.test");
    await screen.findByLabelText("Correo");
    expect(screen.getByRole("checkbox", { name: LINK })).toBeChecked();
  });

  it("un alta cortada después de crear la cuenta, sin link mandado, arranca tildado", async () => {
    mockHistorial.mockResolvedValue([accion("OWNER_CREATED", "u-3")]);
    await conElHistorialResuelto();
    expect(screen.getByRole("checkbox", { name: LINK })).toBeChecked();
  });

  it("si el link ya se mandó no arranca tildado", async () => {
    mockHistorial.mockResolvedValue([accion("OWNER_CREATED", "u-3"), accion("INVITE_SENT", "u-3")]);
    await conElHistorialResuelto();
    expect(screen.getByRole("checkbox", { name: LINK })).not.toBeChecked();
  });

  it("si el historial falla, sigue la regla de la cuenta: no tildado salvo que se haya creado acá", async () => {
    mockHistorial.mockRejectedValue(errorHttp(500, {}));
    await conElHistorialResuelto();
    expect(screen.getByRole("checkbox", { name: LINK })).not.toBeChecked();
    // El link queda destildado: lo dice, para que no parezca que no hacía falta.
    expect(screen.getByText("No se pudo leer el historial de la cuenta: revisá si hace falta mandar el link.")).toBeInTheDocument();
  });

  it("con el historial leído no avisa nada", async () => {
    mockHistorial.mockResolvedValue([]);
    await conElHistorialResuelto();
    expect(screen.queryByText(/No se pudo leer el historial/)).not.toBeInTheDocument();
  });

  it("una cuenta que se registró sola (sin OWNER_CREATED) no arranca tildada", async () => {
    mockHistorial.mockResolvedValue([]);
    await conElHistorialResuelto();
    expect(screen.getByRole("checkbox", { name: LINK })).not.toBeChecked();
  });

  it("elegir una cosa distinta a lo sugerido se respeta", async () => {
    mockHistorial.mockResolvedValue([accion("OWNER_CREATED", "u-3")]);
    mockCuenta.mockResolvedValue({ userId: "u-3", created: false, role: "ADMINISTRADOR" });
    await conElHistorialResuelto();
    fireEvent.click(screen.getByRole("checkbox", { name: LINK }));
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).not.toHaveBeenCalled();
  });
});

describe("el link se decide en su paso, con lo que dijo la cuenta", () => {
  const LINK = "Mandar link para crear la contraseña";
  const EXISTENTE = { userId: "u-7", created: false, role: "ADMINISTRADOR" };

  it("formularioNuevoConCreatedFalseNoMandaElLinkSinTildar", async () => {
    // El correo era de una cuenta sin empresa con el mismo documento: el backend la devuelve (created=false).
    mockCuenta.mockResolvedValue(EXISTENTE);
    pintar();
    await formularioCompleto();
    // Antes de crear la cuenta se supone nueva: arranca tildado.
    expect(screen.getByRole("checkbox", { name: LINK })).toBeChecked();
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).not.toHaveBeenCalled();
    expect(mockHistorial).toHaveBeenCalledWith(expect.objectContaining({ userId: "u-7" }));
    expect(screen.getByText("no se mandó el link")).toBeInTheDocument();
    // El checkbox muestra lo que se hizo.
    expect(screen.getByRole("checkbox", { name: LINK })).not.toBeChecked();
  });

  it("formularioNuevoConCreatedFalseYHistorialSinInviteLoManda", async () => {
    // Un alta anterior se cortó después de crear la cuenta y antes de mandar el link.
    mockCuenta.mockResolvedValue(EXISTENTE);
    mockHistorial.mockResolvedValue([accion("OWNER_CREATED", "u-7")]);
    pintar();
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).toHaveBeenCalledWith("u-7", { requestId: mockCuenta.mock.calls[0][0].requestId });
    expect(screen.getByRole("checkbox", { name: LINK })).toBeChecked();
  });

  it("historialCaidoNoMandaYLoDice", async () => {
    mockCuenta.mockResolvedValue(EXISTENTE);
    mockHistorial.mockRejectedValue(errorHttp(500, {}));
    pintar();
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).not.toHaveBeenCalled();
    // El paso queda salteado con el motivo, y la ficha es donde se manda.
    expect(screen.getByText("no se pudo leer el historial: mandalo desde la ficha")).toBeInTheDocument();
    expect(screen.queryByText("no se mandó el link")).not.toBeInTheDocument();
  });

  it("una cuenta creada en esta alta manda el link aunque el historial no se pueda leer", async () => {
    mockHistorial.mockRejectedValue(errorHttp(500, {}));
    pintar();
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Enviado a ana@ejemplo.test")).toBeInTheDocument();
  });

  it("lo que se eligió a mano manda sobre el historial", async () => {
    mockCuenta.mockResolvedValue(EXISTENTE);
    mockHistorial.mockResolvedValue([accion("OWNER_CREATED", "u-7")]);
    pintar();
    await formularioCompleto();
    fireEvent.click(screen.getByRole("checkbox", { name: LINK }));
    await darDeAlta();
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).not.toHaveBeenCalled();
    expect(screen.getByText("no se mandó el link")).toBeInTheDocument();
  });

  it("Reintentar del link vuelve a leer el historial antes de decidir", async () => {
    mockCuenta.mockResolvedValue(EXISTENTE);
    mockHistorial.mockResolvedValue([accion("OWNER_CREATED", "u-7")]);
    mockInvitar.mockRejectedValueOnce(errorHttp(502, { code: "EMAIL_SEND_FAILED", message: "smtp" }));
    pintar();
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("button", { name: "Reintentar" });
    const lecturas = mockHistorial.mock.calls.length;
    await pulsarHabilitado("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockInvitar).toHaveBeenCalledTimes(2);
    expect(mockHistorial.mock.calls.length).toBeGreaterThan(lecturas);
  });
});

describe("2FA de las acciones con dinero (T5-8)", () => {
  const PEDIDO = () => errorHttp(403, { status: 403, code: "STEP_UP_REQUIRED", error: "Confirmá con tu código" });
  const mockPedirToken = pedirTokenDePaso as jest.Mock;

  beforeEach(() => {
    tokenDePaso.limpiar();
    mockPedirToken.mockReset().mockResolvedValue({ stepUpToken: "tok-de-prueba", expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });
  });
  afterAll(() => tokenDePaso.limpiar());

  it("el paso del plan con 403 pide el código y repite ese paso con el mismo requestId; la cuenta no se repite", async () => {
    const tokens: (string | null)[] = [];
    mockPlan.mockImplementation(async () => {
      tokens.push(tokenDePaso.vigente());
      if (tokens.length === 1) throw PEDIDO();
      return PLAN_OK;
    });
    pintar({}, { conPasoExtra: true });
    await formularioCompleto();
    await darDeAlta();

    expect(await screen.findByRole("dialog", { name: "Confirmá con tu código" })).toBeInTheDocument();
    escribir("Código de 6 dígitos de la app", "123456");
    await pulsar("Confirmar");

    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(mockPedirToken).toHaveBeenCalledWith({ code: "123456" });
    expect(mockCuenta).toHaveBeenCalledTimes(1);
    expect(mockPlan).toHaveBeenCalledTimes(2);
    expect(mockPlan.mock.calls[1][1].requestId).toBe(mockPlan.mock.calls[0][1].requestId);
    expect(tokens).toEqual([null, "tok-de-prueba"]);
    expect(mockEmpresa).toHaveBeenCalledTimes(1);
  });

  it("si se cancela, el plan queda en ✗ con el texto de la 2FA y «Reintentar» lo vuelve a pedir", async () => {
    mockPlan.mockRejectedValueOnce(PEDIDO()).mockRejectedValueOnce(PEDIDO()).mockResolvedValueOnce(PLAN_OK);
    pintar({}, { conPasoExtra: true });
    await formularioCompleto();
    await darDeAlta();
    await screen.findByRole("dialog", { name: "Confirmá con tu código" });
    await pulsar("Cancelar");

    expect(await screen.findByText(/pide tu código de verificación en dos pasos/)).toBeInTheDocument();
    expect(mockEmpresa).not.toHaveBeenCalled();
    // Un 403 es una respuesta clara: el paso no queda bloqueado como dudoso.
    expect(screen.queryByText(/No sabemos si se guardó/)).not.toBeInTheDocument();

    await pulsar("Reintentar");
    await screen.findByRole("dialog", { name: "Confirmá con tu código" });
    escribir("Código de 6 dígitos de la app", "654321");
    await pulsar("Confirmar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    expect(new Set(mockPlan.mock.calls.map((c) => c[1].requestId)).size).toBe(1);
  });
});
