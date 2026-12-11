/**
 * Datos inventados de facturas SaaS y recordatorios de cobro (FEAT-37 T5-5), con la forma de `AdminInvoiceDto` y
 * `AdminBillingReminderDto`. Nombres ficticios, dominios `.test` y teléfonos de prueba.
 */
import type { AdminFacturas, AvisoCobro, AvisosDeHoy, FacturaSaas, FacturasCliente, TotalesFacturas } from "@/lib/superadmin/types";

export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export function factura(over: Partial<FacturaSaas> = {}): FacturaSaas {
  return {
    id: uid(1),
    number: "PW-000123",
    subscriptionId: uid(50),
    userId: uid(60),
    companyId: null,
    gateway: "MANUAL",
    kind: "PLAN",
    periodStart: "2026-12-16",
    periodEnd: "2027-01-14",
    issuedOn: "2026-12-08",
    dueOn: "2026-12-15",
    currency: "PEN",
    expectedTotal: 99,
    total: 99,
    taxableBase: 83.9,
    igv: 15.1,
    igvRate: 0.18,
    pricesIncludeIgv: true,
    lines: [{ type: "PLAN", code: null, name: "Basic", amount: 99 }],
    status: "PENDING",
    state: "PENDING",
    stateText: "Pendiente",
    daysOverdue: null,
    paidAt: null,
    paymentId: null,
    method: null,
    operation: null,
    voucherUrl: null,
    voidReason: null,
    voidedAt: null,
    sunatStatus: null,
    sunatSeries: null,
    sunatNumber: null,
    createdAt: "2026-12-08T11:00:03Z",
    ...over,
  };
}

export const totales = (over: Partial<TotalesFacturas> = {}): TotalesFacturas => ({
  currency: "PEN",
  receivable: 288,
  receivableCount: 2,
  overdue: 99,
  overdueCount: 1,
  ...over,
});

export function facturasCliente(data: FacturaSaas[], over: Partial<FacturasCliente> = {}): FacturasCliente {
  return { today: "2026-12-10", enabled: true, totals: totales(), data, ...over };
}

export function facturasRed(data: FacturaSaas[], over: Partial<AdminFacturas> = {}): AdminFacturas {
  return { today: "2026-12-10", enabled: true, totals: totales(), data, meta: { page: 1, page_size: 10, total: data.length }, ...over };
}

/** El texto fijo de WhatsApp de un manual (el del backend): sin contacto ni datos de pago. */
export const TEXTO_WHATSAPP =
  "Hola Ana:\n\nTu plan Basic está pagado hasta el 13/12/2026. Para renovarlo, paga S/ 99.00.\n\nPara pagar o enviar el comprobante, responde a este mensaje.\n\nSi prefieres que se renueve solo, registra tu tarjeta o Yape en https://app.powip.test/pasate-a-flow\n\nEquipo Powip";

export function aviso(over: Partial<AvisoCobro> = {}): AvisoCobro {
  return {
    id: uid(100),
    subscriptionId: uid(50),
    userId: uid(60),
    companyId: uid(70),
    clientName: "Ana Prueba",
    companyName: "Tienda Uno",
    plan: "Basic",
    gateway: "MANUAL",
    cycleEnd: "2026-12-13",
    dueOn: "2026-12-10",
    daysFromEnd: -3,
    endText: "vence en 3 días",
    amount: 99,
    currency: "PEN",
    kind: "MANUAL_D_MINUS_3",
    kindText: "3 días antes",
    status: "PENDING",
    statusText: "Pendiente",
    skipReason: null,
    skipText: null,
    attempts: 0,
    lastError: null,
    sentAt: null,
    sentTo: null,
    dryRunAt: null,
    marked: null,
    invoiceId: uid(1),
    invoiceNumber: "PW-000123",
    phone: "999888777",
    whatsappDigits: "51999888777",
    whatsappText: TEXTO_WHATSAPP,
    delivery: "MANUAL_ONLY",
    ...over,
  };
}

export function avisosDeHoy(data: AvisoCobro[], over: Partial<AvisosDeHoy> = {}): AvisosDeHoy {
  const cuenta = (status: string) => data.filter((a) => a.status === status).length;
  return {
    today: "2026-12-10",
    mode: "OFF",
    pilot: { all: false, companies: 0 },
    sources: { companies: "OK", users: "OK" },
    counts: {
      total: data.length,
      pending: cuenta("PENDING"),
      failed: cuenta("FAILED"),
      marked: cuenta("MARKED"),
      sent: cuenta("SENT"),
      skipped: cuenta("SKIPPED"),
    },
    data,
    ...over,
  };
}
