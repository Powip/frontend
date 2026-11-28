import type {
  ChargeKind,
  ChargeType,
  CodSubtype,
  CourierScore,
  CourierSummary,
  GuideLiquidation,
  LiquidationOrder,
  LiquidationStatus,
  OrderBucket,
  PaymentMethod,
  PaymentStatus,
  WeekPoint,
} from "@/services/courierLiquidationsService";

// FEAT-36 v3 — etiquetas, colores y cálculos de presentación (puros, testeados).

const money = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const soles = (value: number) => `S/ ${money.format(Math.abs(value) < 0.005 ? 0 : value)}`;
export const signedSoles = (value: number) => (value < 0 ? `−${soles(-value)}` : soles(value));
export const negSoles = (value: number) => (value ? `−${soles(Math.abs(value))}` : "—");
export const toCents = (value: number) => Math.round(value * 100);
export const fromCents = (cents: number) => cents / 100;
export const amountText = (value: number) => (Math.round(value * 100) / 100).toFixed(2);

/** "2026-11-27" → "27/11/2026". */
export function dayLabel(day: string | null | undefined): string {
  if (!day) return "—";
  const [y, m, d] = day.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : day;
}
/** Fecha y hora en Lima de un ISO UTC. */
export function dateTimeLabel(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
/** Día de hoy en Lima (YYYY-MM-DD). */
export function limaToday(now = new Date()): string {
  return new Date(now.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
}
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const CHARGE_TYPE_INFO: Record<ChargeType, { label: string; short: string; description: string; tag: string }> = {
  A: {
    label: "Tipo A — Courier cobra",
    short: "Courier cobra",
    description: "El courier cobra el COD al cliente y le rinde al negocio (menos sus costos).",
    tag: "bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30",
  },
  B: {
    label: "Tipo B — Negocio cobra",
    short: "Negocio cobra",
    description: "El cliente le pagó al negocio (Yape, transferencia). El negocio le paga el flete al courier.",
    tag: "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
  },
  C: {
    label: "Tipo C — Prepagado",
    short: "Prepagado",
    description: "Flete pagado al registrar el envío (p. ej. Olva/Shalom prepago). No hay movimiento de dinero al liquidar.",
    tag: "bg-violet-100 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30",
  },
};
export const COD_SUBTYPE_LABEL: Record<CodSubtype, string> = {
  todo: "Cobra todo",
  envio: "Solo el envío",
  nada: "No cobra nada",
};

export const STATUS_INFO: Record<LiquidationStatus, { label: string; pill: string }> = {
  vencido: { label: "Vencido", pill: "bg-red-100 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30" },
  en_agencia: { label: "En agencia", pill: "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30" },
  pendiente: { label: "Pendiente", pill: "bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30" },
  pago_parcial: { label: "Pago parcial", pill: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30" },
  liquidado: { label: "Liquidado", pill: "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30" },
  sin_cod: { label: "Sin COD", pill: "bg-violet-100 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30" },
  incobrable: { label: "Incobrable", pill: "bg-zinc-200 text-zinc-700 border-zinc-300 dark:bg-zinc-500/20 dark:text-zinc-300 dark:border-zinc-500/40" },
};

export const SCORE_INFO: Record<CourierScore, { label: string; badge: string }> = {
  ok: { label: "⭐ Confiable", badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  var: { label: "⚠ Variable", badge: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" },
  bad: { label: "🔴 Problemático", badge: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300" },
};

export const BUCKET_INFO: Record<OrderBucket, { label: string; tag: string }> = {
  entregado: { label: "✓ Entregado", tag: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  en_agencia: { label: "🏪 En agencia", tag: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300" },
  en_envio: { label: "⚡ En envío", tag: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300" },
  fallido: { label: "⚠ Rechazado", tag: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" },
  reasignado: { label: "🔄 Reasignado", tag: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
  retorno: { label: "↩ Retorno", tag: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
  anulado: { label: "Anulado", tag: "bg-zinc-100 text-zinc-600 dark:bg-zinc-500/15 dark:text-zinc-300" },
  pendiente: { label: "Por despachar", tag: "bg-zinc-100 text-zinc-600 dark:bg-zinc-500/15 dark:text-zinc-300" },
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  yape_negocio: "Yape del negocio",
  plin_negocio: "Plin del negocio",
  transferencia_negocio: "Transferencia a cuenta del negocio",
  deposito_negocio: "Depósito en cuenta del negocio",
  efectivo_oficina: "Efectivo en oficina",
  yape_courier: "Yape del courier",
  efectivo_courier: "Efectivo al courier",
  transferencia_courier: "Transferencia al courier",
};
export const METHOD_BADGE: Record<PaymentMethod, string> = {
  yape_negocio: "bg-violet-100 text-violet-700",
  plin_negocio: "bg-cyan-100 text-cyan-700",
  transferencia_negocio: "bg-blue-100 text-blue-700",
  deposito_negocio: "bg-indigo-100 text-indigo-700",
  efectivo_oficina: "bg-emerald-100 text-emerald-700",
  yape_courier: "bg-violet-100 text-violet-700",
  efectivo_courier: "bg-emerald-100 text-emerald-700",
  transferencia_courier: "bg-blue-100 text-blue-700",
};
export const BUSINESS_METHODS: PaymentMethod[] = ["yape_negocio", "plin_negocio", "transferencia_negocio", "deposito_negocio", "efectivo_oficina"];
export const COURIER_METHODS: PaymentMethod[] = ["yape_courier", "efectivo_courier", "transferencia_courier"];

export const PAYMENT_STATUS_INFO: Record<PaymentStatus, { label: string; badge: string }> = {
  APROBADO: { label: "Aprobado", badge: "bg-emerald-100 text-emerald-700" },
  PENDIENTE: { label: "Por aprobar", badge: "bg-amber-100 text-amber-800" },
  RECHAZADO: { label: "Rechazado", badge: "bg-red-100 text-red-700" },
  ANULADO: { label: "Anulado", badge: "bg-zinc-200 text-zinc-600" },
};
export const CHARGE_KIND_LABEL: Record<ChargeKind, string> = {
  almacenaje: "Almacenaje",
  penalidad: "Penalidad",
  descuento: "Descuento",
  otro: "Otro cargo",
};

/** Quién le paga a quién en esta guía (spec §11.2). null = tipo C (no hay pago). */
export function paymentDirection(g: Pick<GuideLiquidation, "chargeType" | "neto">): "courier" | "negocio" | null {
  if (g.chargeType === "C") return null;
  if (g.chargeType === "B") return "negocio";
  return g.neto < 0 ? "negocio" : "courier";
}
export function methodsFor(g: Pick<GuideLiquidation, "chargeType" | "neto">): PaymentMethod[] {
  const direction = paymentDirection(g);
  return direction === "courier" ? BUSINESS_METHODS : direction === "negocio" ? COURIER_METHODS : [];
}
/** Saldo que todavía se puede registrar (sin contar los pagos por aprobar), en positivo. */
export function payableAmount(g: Pick<GuideLiquidation, "chargeType" | "neto" | "saldo" | "pendingPayments">): number {
  const direction = paymentDirection(g);
  if (!direction) return 0;
  const sign = direction === "courier" ? 1 : -1;
  return Math.max(0, fromCents(sign * toCents(g.saldo) - sign * toCents(g.pendingPayments)));
}

/** Texto de la columna Días (spec §10.1). */
export function daysBadge(g: GuideLiquidation): { text: string; tone: "red" | "amber" | "blue" | "muted" | "plain" } {
  if (g.status === "liquidado" || g.status === "sin_cod" || g.status === "incobrable") return { text: "—", tone: "muted" };
  if (g.counts.en_agencia > 0 && g.maxAgencyDays !== null) return { text: `${g.maxAgencyDays}d/30d`, tone: "blue" };
  if (g.daysSinceFirstDelivery === null) return { text: "—", tone: "muted" };
  const text = `${g.daysSinceFirstDelivery}d`;
  if (g.status === "vencido") return { text, tone: "red" };
  if (g.daysSinceFirstDelivery >= 3) return { text, tone: "amber" };
  return { text, tone: "plain" };
}
export const TONE_CLASS: Record<"red" | "amber" | "blue" | "muted" | "plain" | "green", string> = {
  red: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  blue: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  green: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  muted: "text-muted-foreground",
  plain: "bg-muted text-foreground",
};

/** Barra de días en agencia (spec §3.1): verde 0–13, ámbar 14–24, rojo 25+. */
export function agencyTone(days: number | null): "green" | "amber" | "red" {
  if (days === null || days < 14) return "green";
  if (days < 25) return "amber";
  return "red";
}

/** Rendimiento de rendición: verde ≤ 2 d, ámbar ≤ 4 d, rojo > 4 d (spec §9.1). */
export function renditionTone(avg: number | null): string {
  if (avg === null) return "text-muted-foreground";
  if (avg <= 2) return "text-emerald-600 dark:text-emerald-400";
  if (avg <= 4) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

export interface MiniBar {
  label: string;
  heightPx: number;
  paidPct: number;
  late: boolean;
  tooltip: string;
}
/** Mini gráfico de 8 semanas (spec §9.3): altura relativa al máximo, capa pagada encima de la deuda. */
export function miniChartBars(history: WeekPoint[], maxHeight = 36): MiniBar[] {
  const maxDue = Math.max(0, ...history.map((h) => h.due));
  return history.map((h) => {
    const heightPx = maxDue > 0 && h.due > 0 ? Math.max(3, Math.round((h.due / maxDue) * maxHeight)) : 2;
    const paidPct = h.due > 0 ? Math.min(100, Math.round((h.paid / h.due) * 100)) : 0;
    return {
      label: h.semana,
      heightPx,
      paidPct,
      late: h.due > 0 && h.paid + 0.005 < h.due,
      tooltip: `${h.semana}: S/${Math.round(h.paid)}/${Math.round(h.due)}`,
    };
  });
}

/**
 * Pago conjunto (D12): reparte un total entre guías del mismo courier, de la más vieja a la más nueva, sin pasarse del
 * saldo de cada una. Devuelve lo asignado y lo que sobra.
 */
export function distributeBatch(
  total: number,
  guides: Array<Pick<GuideLiquidation, "guideId" | "dispatchDate" | "createdAt" | "chargeType" | "neto" | "saldo" | "pendingPayments">>,
): { allocations: Array<{ guideId: string; amount: number }>; leftover: number } {
  let remaining = toCents(total);
  const ordered = [...guides].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const allocations: Array<{ guideId: string; amount: number }> = [];
  for (const g of ordered) {
    if (remaining <= 0) break;
    const cap = toCents(payableAmount(g));
    const take = Math.min(cap, remaining);
    if (take > 0) {
      allocations.push({ guideId: g.guideId, amount: fromCents(take) });
      remaining -= take;
    }
  }
  return { allocations, leftover: fromCents(Math.max(0, remaining)) };
}

export function orderPlace(o: Pick<LiquidationOrder, "district" | "province" | "department">): string {
  return [o.district, o.province && o.province !== o.district ? o.province : null].filter(Boolean).join(", ") || o.department || "—";
}

// ───────────── WhatsApp (spec §11.3) ─────────────

export function courierChargeMessage(c: Pick<CourierSummary, "courierName" | "overdueAmount" | "codPendiente" | "maxOverdueDays">, business: string) {
  const amount = c.overdueAmount > 0 ? c.overdueAmount : c.codPendiente;
  const days = c.maxOverdueDays > 0 ? ` desde hace ${c.maxOverdueDays} día${c.maxOverdueDays === 1 ? "" : "s"}` : "";
  return `Hola equipo ${c.courierName}. Tienen un saldo de ${soles(amount)} pendiente${days}. Por favor rindan el cobro a la brevedad. — ${business}`;
}
export function guideChargeMessage(g: Pick<GuideLiquidation, "courierName" | "saldo" | "overdueDays" | "guideNumber">, business: string) {
  const days = g.overdueDays > 0 ? ` desde hace ${g.overdueDays} día${g.overdueDays === 1 ? "" : "s"}` : "";
  return `Hola equipo ${g.courierName}. Tienen un saldo de ${soles(Math.abs(g.saldo))} pendiente${days} por la guía ${g.guideNumber}. Por favor rindan el cobro a la brevedad. — ${business}`;
}
export function agencyReminderMessage(o: Pick<LiquidationOrder, "customerName" | "orderNumber" | "agencyName" | "district" | "province" | "agency">, business: string) {
  const name = o.customerName?.split(" ")[0] || "";
  const place = o.agencyName || o.province || o.district || "";
  const deadline = o.agency?.deadline ? dayLabel(o.agency.deadline) : "pronto";
  return `Hola ${name}. Tu pedido ${o.orderNumber} en agencia${place ? ` ${place}` : ""} vence el ${deadline}. Recógelo antes de esa fecha. — ${business}`;
}
export function pickupKeyMessage(o: Pick<LiquidationOrder, "customerName" | "agencyName" | "province" | "district" | "shippingKey">, business: string) {
  const name = o.customerName?.split(" ")[0] || "";
  const place = o.agencyName || o.province || o.district || "";
  const where = !place ? "Shalom" : /^shalom\b/i.test(place) ? place : `Shalom ${place}`;
  return `Hola ${name}. Tu pedido está listo para recoger en ${where}. Tu clave de recojo es: ${o.shippingKey ?? "—"}. — ${business}`;
}
