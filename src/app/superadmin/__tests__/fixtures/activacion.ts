/**
 * Fixtures de la Activación (`GET /subscriptions/admin/onboarding`, FEAT-37 T5-3) para las pruebas del superadmin. Datos
 * inventados con la forma del contrato: el panel solo pinta lo que llega (pasos, estado, días y alertas).
 */
import type {
  AdminOnboarding,
  AdminOnboardingDetail,
  EstadoActivacion,
  FilaActivacion,
  PasoActivacion,
  UmbralesActivacion,
} from "@/lib/superadmin/types";

export const paso = (status: PasoActivacion["status"], code: string, text: string, date: string | null = null): PasoActivacion => ({
  status,
  code,
  text,
  date,
});

export const UMBRALES: UmbralesActivacion = {
  noPayment: 4,
  noCompany: 1,
  noIntegration: 7,
  noTraining: 7,
  tooLong: 14,
  window: 30,
  trainingMaxDaysBack: 60,
};

/** Un uuid inventado con el número al final. */
export const uid = (n: number) => `0a0a0a0a-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Por defecto: pagó, entró, tiene Shopify y le falta la capacitación (estado TRAINING, con su alerta). */
export function filaActivacion(over: Partial<FilaActivacion> = {}): FilaActivacion {
  return {
    userId: uid(1),
    name: "Ana Prueba",
    email: "ana@ejemplo.test",
    phoneNumber: "999000111",
    companyId: uid(101),
    companyName: "Tienda Uno",
    clientState: "PAYING",
    plan: "Basic",
    gateway: "MANUAL",
    acquisitionChannel: "OTHER",
    entryDate: "2026-12-01",
    days: 9,
    paidOn: "2026-12-01",
    state: "TRAINING",
    steps: {
      payment: paso("DONE", "PAID", "pagó el 01-12", "2026-12-01"),
      account: paso("DONE", "SIGNED_IN", "entró el 02-12", "2026-12-02"),
      integration: paso("DONE", "CONNECTED", "Shopify", null),
      training: paso("PENDING", "PENDING", "sin capacitación"),
    },
    missing: ["TRAINING"],
    alerts: [{ code: "NO_TRAINING", text: "sin capacitación a los 9 días del pago" }],
    responsible: null,
    training: null,
    integrationWaiver: null,
    activated: null,
    discarded: null,
    ...over,
  };
}

const CERO: Record<EstadoActivacion, number> = {
  PAYMENT: 0,
  ACCOUNT: 0,
  INTEGRATION: 0,
  TRAINING: 0,
  READY: 0,
  ACTIVE: 0,
  DISCARDED: 0,
  LEGACY: 0,
  OLD_UNPAID: 0,
};

/** La cola con estas filas; `counts` y `outOfTime` salen de ellas salvo que se pasen. */
export function colaActivacion(rows: FilaActivacion[], over: Partial<AdminOnboarding> = {}): AdminOnboarding {
  const counts = { ...CERO };
  rows.forEach((r) => (counts[r.state] += 1));
  return {
    generatedAt: "2026-12-10T15:00:00Z",
    today: "2026-12-10",
    since: "2026-12-01",
    windowDays: 30,
    sources: { subscriptions: "OK", companies: "OK", users: "OK", onboardingUsers: "OK", integrations: "OK", sunat: "OK" },
    thresholds: UMBRALES,
    counts,
    outOfTime: rows.filter((r) => r.alerts.length > 0).length,
    rows,
    ...over,
  };
}

export function detalleActivacion(row: FilaActivacion, over: Partial<AdminOnboardingDetail> = {}): AdminOnboardingDetail {
  return {
    generatedAt: "2026-12-10T15:00:00Z",
    today: "2026-12-10",
    since: "2026-12-01",
    sources: { subscriptions: "OK", companies: "OK", users: "OK", onboardingUsers: "OK", integrations: "OK", sunat: "OK" },
    thresholds: UMBRALES,
    row,
    ...over,
  };
}
