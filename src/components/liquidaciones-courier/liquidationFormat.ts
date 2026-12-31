import type {
  ChargeKind,
  ChargeType,
  CodSubtype,
  CourierCostKind,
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
/** Día de Lima (YYYY-MM-DD) de un ISO UTC. */
export function limaDay(iso: string): string {
  return new Date(Date.parse(iso) - 5 * 3600_000).toISOString().slice(0, 10);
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

// Colores y textos de liqui.html (tipo A naranja, B celeste, C violeta).
export const CHARGE_TYPE_INFO: Record<
  ChargeType,
  { label: string; short: string; icon: string; description: string; tag: string; selected: string }
> = {
  A: {
    label: "Tipo A — Courier cobra",
    short: "Courier cobra",
    icon: "🚛",
    description: "El courier cobra al cliente y rinde al negocio.",
    tag: "bg-[#fff7ed] text-[#c2410c] dark:bg-orange-500/15 dark:text-orange-300",
    selected: "border-[#c2410c] bg-[#fff7ed] dark:border-orange-400 dark:bg-orange-500/10",
  },
  B: {
    label: "Tipo B — Cliente al negocio",
    short: "Negocio cobra",
    icon: "💳",
    description: "Cliente paga al negocio. Negocio paga el flete al courier.",
    tag: "bg-[#e0f2fe] text-[#0369a1] dark:bg-sky-500/15 dark:text-sky-300",
    selected: "border-[#0369a1] bg-[#eff6ff] dark:border-sky-400 dark:bg-sky-500/10",
  },
  C: {
    label: "Tipo C — Prepagado",
    short: "Prepagado",
    icon: "📋",
    description: "Negocio pagó el envío al registrar.",
    tag: "bg-[#f3e8ff] text-[#6b21a8] dark:bg-violet-500/15 dark:text-violet-300",
    selected: "border-[#7c3aed] bg-[#f5f3ff] dark:border-violet-400 dark:bg-violet-500/10",
  },
};
export const COD_SUBTYPE_LABEL: Record<CodSubtype, string> = {
  todo: "Cobra todo (producto + envío)",
  envio: "Solo el envío (cliente pagó producto al negocio)",
  nada: "No cobra nada (solo custodia)",
};

// Píldoras de liqui.html (.pv .pp .pa .pl .pprc .pm).
export const STATUS_INFO: Record<LiquidationStatus, { label: string; pill: string }> = {
  vencido: { label: "Vencido", pill: "bg-[#fee2e2] text-[#dc2626] dark:bg-red-500/15 dark:text-red-300" },
  en_agencia: { label: "En agencia", pill: "bg-[#dbeafe] text-[#1e40af] dark:bg-blue-500/15 dark:text-blue-300" },
  pendiente: { label: "Pendiente", pill: "bg-[#fff7ed] text-[#c2410c] dark:bg-orange-500/15 dark:text-orange-300" },
  pago_parcial: { label: "Pago parcial", pill: "bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300" },
  liquidado: { label: "Liquidado", pill: "bg-[#dcfce7] text-[#15803d] dark:bg-emerald-500/15 dark:text-emerald-300" },
  sin_cod: { label: "Sin COD", pill: "bg-[#f3e8ff] text-[#6b21a8] dark:bg-violet-500/15 dark:text-violet-300" },
  incobrable: { label: "Incobrable", pill: "bg-zinc-200 text-zinc-700 dark:bg-zinc-500/20 dark:text-zinc-300" },
};

export const SCORE_INFO: Record<CourierScore, { label: string; badge: string }> = {
  ok: { label: "⭐ Confiable", badge: "bg-[#dcfce7] text-[#15803d] dark:bg-emerald-500/15 dark:text-emerald-300" },
  var: { label: "⚠ Variable", badge: "bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300" },
  bad: { label: "🔴 Problemático", badge: "bg-[#fee2e2] text-[#dc2626] dark:bg-red-500/15 dark:text-red-300" },
};

/** Etiqueta y colores de cada pedido en el modal (liqui.html: tarjeta de color según el estado). */
export const BUCKET_INFO: Record<OrderBucket, { label: string; tag: string; row: string }> = {
  entregado: {
    label: "✓ Entregado",
    tag: "bg-[#dcfce7] text-[#15803d] dark:bg-emerald-500/15 dark:text-emerald-300",
    row: "border-[#bbf7d0] bg-[#f0fdf4] dark:border-emerald-500/30 dark:bg-emerald-500/10",
  },
  en_agencia: {
    label: "En agencia",
    tag: "bg-[#dbeafe] text-[#1e40af] dark:bg-blue-500/15 dark:text-blue-300",
    row: "border-[#bfdbfe] bg-[#eff6ff] dark:border-blue-500/30 dark:bg-blue-500/10",
  },
  en_envio: {
    label: "⚡ En envío",
    tag: "bg-[#fed7aa] text-[#c2410c] dark:bg-orange-500/15 dark:text-orange-300",
    row: "border-[#fed7aa] bg-[#fff7ed] dark:border-orange-500/30 dark:bg-orange-500/10",
  },
  fallido: {
    label: "⚠ Rechazado",
    tag: "bg-[#fef3c7] text-[#d97706] dark:bg-amber-500/15 dark:text-amber-300",
    row: "border-[#fde68a] bg-[#fffbeb] dark:border-amber-500/30 dark:bg-amber-500/10",
  },
  reasignado: {
    label: "🔄 Reasignado",
    tag: "bg-[#ede9fe] text-[#6d28d9] dark:bg-violet-500/15 dark:text-violet-300",
    row: "border-[#ddd6fe] bg-[#f5f3ff] dark:border-violet-500/30 dark:bg-violet-500/10",
  },
  retorno: {
    label: "Retornando",
    tag: "bg-[#fee2e2] text-[#dc2626] dark:bg-red-500/15 dark:text-red-300",
    row: "border-[#fca5a5] bg-[#fff5f5] dark:border-red-500/30 dark:bg-red-500/10",
  },
  anulado: { label: "Anulado", tag: "bg-zinc-100 text-zinc-600 dark:bg-zinc-500/15 dark:text-zinc-300", row: "border-border bg-card" },
  otra_guia: { label: "En otra guía", tag: "bg-zinc-100 text-zinc-600 dark:bg-zinc-500/15 dark:text-zinc-300", row: "border-dashed border-border bg-muted/30 opacity-70" },
  pendiente: { label: "Por despachar", tag: "bg-zinc-100 text-zinc-600 dark:bg-zinc-500/15 dark:text-zinc-300", row: "border-border bg-card" },
};
/** Etiqueta del pedido: uno que ya volvió al almacén no sigue «Retornando». */
export function orderBucketInfo(o: Pick<LiquidationOrder, "bucket" | "returnStatus">) {
  const info = BUCKET_INFO[o.bucket];
  return o.bucket === "retorno" && o.returnStatus === "DEVUELTO" ? { ...info, label: "Devuelto" } : info;
}

// ───────────── FEAT-39 T5: costo de envío por pedido ─────────────

export const failedAttemptsLabel = (n: number) => `${n} ${n === 1 ? "intento fallido" : "intentos fallidos"}`;
/** Pedido rechazado (también el original de un reasignado y el que vuelve): no cobra ni el envío. */
export function isRejectedOrder(o: Pick<LiquidationOrder, "bucket">): boolean {
  return o.bucket === "fallido" || o.bucket === "reasignado" || o.bucket === "retorno";
}
export const COURIER_COST_KIND_INFO: Record<CourierCostKind, { label: string; tag: string }> = {
  real: { label: "real", tag: "bg-[#dcfce7] text-[#15803d] dark:bg-emerald-500/15 dark:text-emerald-300" },
  estimado: { label: "estimado", tag: "bg-zinc-100 text-zinc-600 dark:bg-zinc-500/15 dark:text-zinc-300" },
  sin_tarifa: { label: "sin tarifa", tag: "bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300" },
};
/** Dónde se editó el costo (R8). */
export const COST_ORIGIN_LABEL: Record<string, string> = {
  LIQUIDACION: "en Liquidaciones",
  GUIA: "al generar la guía",
  PAGO: "al registrar el pago",
};
const COST_FIELD_LABEL: Record<string, string> = {
  estimatedCost: "Costo estimado",
  realCost: "Costo real",
  operatorCost: "Costo de operador",
  extraCost: "Fallidas y retorno",
};
export function costFieldLabel(field: string): string {
  if (COST_FIELD_LABEL[field]) return COST_FIELD_LABEL[field];
  if (/real/i.test(field)) return "Costo real";
  if (/estimat|estimad/i.test(field)) return "Costo estimado";
  return "Costo";
}
export interface CostHistoryRow {
  field: string;
  oldValue: number | null;
  newValue: number | null;
  source: string | null;
  oldSource?: string | null;
  actorId: string | null;
  origin: string;
  createdAt: string;
}
export interface CostHistoryGroup {
  key: string;
  actorId: string | null;
  origin: string;
  createdAt: string;
  lines: string[];
}
const moneyOrDash = (value: number | null | undefined) => (value === null || value === undefined ? "—" : soles(value));
/**
 * Historial del costo (R8): ms-ventas guarda una fila por campo que cambia y otra para la fuente, todas con la misma hora.
 * Se agrupan por cambio (hora, quién, dónde); la fuente se funde con el monto. Un estimado en 0 con la fuente pasando de
 * MANUAL a nada es borrar lo escrito a mano: «vuelve al calculado».
 */
export function costHistoryGroups(rows: CostHistoryRow[]): CostHistoryGroup[] {
  const groups = new Map<string, CostHistoryRow[]>();
  for (const row of rows) {
    const key = `${row.createdAt}|${row.actorId ?? ""}|${row.origin}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.entries()].map(([key, list]) => {
    const sourceRow = list.find((r) => r.field === "source");
    const amounts = list.filter((r) => r.field !== "source");
    const reset = !!sourceRow && sourceRow.oldSource === "MANUAL" && !sourceRow.source;
    const lines = amounts.map((r) =>
      r.field === "estimatedCost" && reset && !r.newValue
        ? `${costFieldLabel(r.field)}: ${moneyOrDash(r.oldValue)} → vuelve al calculado`
        : `${costFieldLabel(r.field)}: ${moneyOrDash(r.oldValue)} → ${moneyOrDash(r.newValue)}`,
    );
    const resetShown = reset && amounts.some((r) => r.field === "estimatedCost");
    if (sourceRow && !resetShown) {
      const text = `Fuente: ${sourceRow.oldSource || "—"} → ${sourceRow.source || "—"}`;
      const at = amounts.findIndex((r) => r.field === "estimatedCost" || r.field === "realCost");
      if (at >= 0) lines[at] = `${lines[at]} · ${text}`;
      else lines.push(text);
    }
    const first = list[0];
    return { key, actorId: first.actorId, origin: first.origin, createdAt: first.createdAt, lines };
  });
}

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
// liqui.html: celeste = a cuentas del negocio, ámbar = al courier.
const TO_BUSINESS = "bg-[#e0f2fe] text-[#0369a1] dark:bg-sky-500/15 dark:text-sky-300";
const TO_COURIER = "bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300";
export const METHOD_BADGE: Record<PaymentMethod, string> = {
  yape_negocio: TO_BUSINESS,
  plin_negocio: TO_BUSINESS,
  transferencia_negocio: TO_BUSINESS,
  deposito_negocio: TO_BUSINESS,
  efectivo_oficina: TO_BUSINESS,
  yape_courier: TO_COURIER,
  efectivo_courier: TO_COURIER,
  transferencia_courier: TO_COURIER,
};
export const BUSINESS_METHODS: PaymentMethod[] = ["yape_negocio", "plin_negocio", "transferencia_negocio", "deposito_negocio", "efectivo_oficina"];
export const COURIER_METHODS: PaymentMethod[] = ["yape_courier", "efectivo_courier", "transferencia_courier"];

export const PAYMENT_STATUS_INFO: Record<PaymentStatus, { label: string; badge: string; card: string; amount: string }> = {
  APROBADO: {
    label: "✓ Aprobado",
    badge: "bg-[#dcfce7] text-[#15803d] dark:bg-emerald-500/15 dark:text-emerald-300",
    card: "border-[#bbf7d0] bg-[#f0fdf4] dark:border-emerald-500/30 dark:bg-emerald-500/10",
    amount: "text-[#15803d] dark:text-emerald-400",
  },
  PENDIENTE: {
    label: "⏳ Por aprobar",
    badge: "bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300",
    card: "border-[#fde68a] bg-[#fffbeb] dark:border-amber-500/30 dark:bg-amber-500/10",
    amount: "text-[#d97706] dark:text-amber-400",
  },
  RECHAZADO: {
    label: "✕ Rechazado",
    badge: "bg-[#fee2e2] text-[#dc2626] dark:bg-red-500/15 dark:text-red-300",
    card: "border-border bg-muted/40 opacity-70",
    amount: "text-muted-foreground line-through",
  },
  ANULADO: {
    label: "Anulado",
    badge: "bg-zinc-200 text-zinc-600 dark:bg-zinc-500/20 dark:text-zinc-300",
    card: "border-border bg-muted/40 opacity-70",
    amount: "text-muted-foreground line-through",
  },
};
export const CHARGE_KIND_LABEL: Record<ChargeKind, string> = {
  almacenaje: "Almacenaje",
  penalidad: "Penalidad",
  descuento: "Descuento",
  otro: "Otro cargo",
};

/** Quién le paga a quién en esta guía (spec §11.2). null = tipo C (no hay pago). */
type DirectionInput = Pick<GuideLiquidation, "chargeType" | "neto" | "saldo">;
/** Hacia dónde va el dinero que la guía espera por su neto: el courier rinde o el negocio paga el flete. */
export function netDirection(g: Pick<GuideLiquidation, "chargeType" | "neto">): "courier" | "negocio" | null {
  if (g.chargeType === "C") return null;
  return g.chargeType === "B" || g.neto < 0 ? "negocio" : "courier";
}
/** Dirección del próximo pago: la del saldo (una diferencia de más se devuelve) y, saldada, la del neto. */
export function paymentDirection(g: DirectionInput): "courier" | "negocio" | null {
  const cents = toCents(g.saldo);
  if (g.chargeType !== "C" && cents !== 0) return cents > 0 ? "courier" : "negocio";
  return netDirection(g);
}
/** Se rindió (o se pagó de flete) más de lo que correspondía: el saldo quedó al revés del neto. */
export function isOverpaid(g: DirectionInput): boolean {
  return g.chargeType !== "C" && toCents(g.saldo) !== 0 && paymentDirection(g) !== netDirection(g);
}
export function methodsFor(g: DirectionInput): PaymentMethod[] {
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
  red: "bg-[#fee2e2] text-[#dc2626] dark:bg-red-500/15 dark:text-red-300",
  amber: "bg-[#fef3c7] text-[#d97706] dark:bg-amber-500/15 dark:text-amber-300",
  blue: "bg-[#dbeafe] text-[#1e40af] dark:bg-blue-500/15 dark:text-blue-300",
  green: "bg-[#dcfce7] text-[#15803d] dark:bg-emerald-500/15 dark:text-emerald-300",
  muted: "text-muted-foreground/70",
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

/** Una guía del pago conjunto: si el courier rinde (cobro) o el negocio paga flete, y cuánto falta. */
export type NetBatchGuide = Pick<GuideLiquidation, "guideId" | "dispatchDate" | "createdAt" | "chargeType" | "neto" | "saldo" | "pendingPayments">;
export interface NetBatchPlan {
  /** Lo que el courier debe rendir por sus guías (suma de saldos «del courier»). */
  collections: number;
  /** Lo que el negocio le debe al courier de flete (suma de saldos «del negocio»). */
  freight: number;
  /** Cobros menos fletes: signo = hacia dónde va el dinero. */
  net: number;
  /** A quién le toca mover plata: el courier rinde, el negocio paga, o nadie (neto 0 / sin guías). */
  direction: "courier" | "negocio" | null;
  /** Hay guías en las dos direcciones: los fletes se descuentan de los cobros. */
  mixed: boolean;
  /** Lo máximo que se puede pagar de neto (valor absoluto). */
  maxTotal: number;
  allocations: Array<{ guideId: string; amount: number; kind: "cobro" | "flete" }>;
  /** Lo que sobra si el total digitado pasa del neto pendiente. */
  leftover: number;
  /** Dinero que realmente se mueve con estas asignaciones (cero = todo se compensa). */
  cash: number;
}
/**
 * Pago conjunto NETO (cobros − fletes). Con guías en las dos direcciones, las de la dirección contraria al neto se
 * compensan completas y el total digitado (el dinero real) se suma a esa compensación para repartirse, de la más
 * vieja a la más nueva, entre las guías de la dirección del neto, sin pasar el saldo de ninguna.
 */
export function planNetBatch(total: number, guides: NetBatchGuide[]): NetBatchPlan {
  const kindOf = (g: NetBatchGuide) => (paymentDirection(g) === "negocio" ? "flete" : "cobro");
  const live = guides.filter((g) => toCents(payableAmount(g)) > 0);
  const sum = (list: NetBatchGuide[]) => fromCents(list.reduce((s, g) => s + toCents(payableAmount(g)), 0));
  const collectionGuides = live.filter((g) => paymentDirection(g) === "courier");
  const freightGuides = live.filter((g) => paymentDirection(g) === "negocio");
  const collections = sum(collectionGuides);
  const freight = sum(freightGuides);
  const mixed = collectionGuides.length > 0 && freightGuides.length > 0;
  const netCents = toCents(collections) - toCents(freight);
  const net = fromCents(netCents);
  const direction = netCents > 0 ? "courier" : netCents < 0 ? "negocio" : null;
  if (!mixed) {
    const plan = distributeBatch(total, live);
    const kind = collectionGuides.length ? "cobro" : "flete";
    return {
      collections, freight, net, direction: collectionGuides.length ? "courier" : freightGuides.length ? "negocio" : null, mixed,
      maxTotal: Math.abs(net),
      allocations: plan.allocations.map((a) => ({ ...a, kind })),
      leftover: plan.leftover,
      cash: fromCents(plan.allocations.reduce((s, a) => s + toCents(a.amount), 0)),
    };
  }
  // Las guías contrarias al neto se compensan completas; con neto 0 se compensan todas.
  const opposite = direction === "courier" ? freightGuides : direction === "negocio" ? collectionGuides : live;
  const same = direction === "courier" ? collectionGuides : direction === "negocio" ? freightGuides : [];
  const compensation = opposite.map((g) => ({ guideId: g.guideId, amount: payableAmount(g), kind: kindOf(g) as "cobro" | "flete" }));
  const budget = fromCents(toCents(total) + opposite.reduce((s, g) => s + toCents(payableAmount(g)), 0));
  const plan = same.length ? distributeBatch(budget, same) : { allocations: [], leftover: total > 0 ? total : 0 };
  const allocations = [...compensation, ...plan.allocations.map((a) => ({ ...a, kind: kindOf(guides.find((g) => g.guideId === a.guideId)!) as "cobro" | "flete" }))];
  const cents = (list: Array<{ amount: number }>) => list.reduce((s, a) => s + toCents(a.amount), 0);
  return {
    collections, freight, net, direction, mixed,
    maxTotal: Math.abs(net),
    allocations,
    leftover: plan.leftover,
    // Dinero real que se mueve: lo asignado a la dirección del neto menos lo que se compensa.
    cash: direction ? fromCents(Math.max(0, cents(plan.allocations) - cents(compensation))) : 0,
  };
}

export function orderPlace(o: Pick<LiquidationOrder, "district" | "province" | "department">): string {
  return [o.district, o.province && o.province !== o.district ? o.province : null].filter(Boolean).join(", ") || o.department || "—";
}

// ───────────── WhatsApp (spec §11.3, formato de liqui.html) ─────────────

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || "";
/** «Crema ACLARI ×1, Polo ×2» (máximo 3 líneas de producto). */
export function itemsLabel(items: Array<{ name: string | null; quantity: number }> | undefined): string {
  const list = (items ?? []).filter((i) => i.quantity > 0);
  if (!list.length) return "";
  const shown = list.slice(0, 3).map((i) => `${i.name ?? "Producto"} ×${i.quantity}`);
  return list.length > 3 ? `${shown.join(", ")} y ${list.length - 3} más` : shown.join(", ");
}
/** Courier de la agencia del pedido: Olva si tiene estado de Olva, si no Shalom (la que usa agencia hoy). */
export function agencyCarrier(o: Pick<LiquidationOrder, "olvaStatus">): string {
  return o.olvaStatus ? "Olva" : "Shalom";
}
/** «Shalom Chiclayo» sin repetir el courier si la agencia ya lo nombra. */
export function agencyPlace(o: Pick<LiquidationOrder, "agencyName" | "province" | "district" | "olvaStatus">): string {
  const carrier = agencyCarrier(o);
  const place = o.agencyName || o.province || o.district || "";
  if (!place) return carrier;
  return new RegExp(`^${carrier}\\b`, "i").test(place) ? place : `${carrier} ${place}`;
}

export function courierChargeMessage(c: Pick<CourierSummary, "courierName" | "overdueAmount" | "codPendiente" | "maxOverdueDays">, business: string) {
  const amount = c.overdueAmount > 0 ? c.overdueAmount : c.codPendiente;
  const late = c.maxOverdueDays > 0 ? ` Ya llevan ${plural(c.maxOverdueDays, "día", "días")} sin rendir este monto.` : "";
  return [
    `Hola equipo ${c.courierName} 👋`,
    "",
    "Tienen un saldo pendiente de rendición con nosotros:",
    "",
    `💰 Monto pendiente: ${soles(amount)}`,
    "📋 Detalles en el sistema Powip",
    "",
    `Por favor rindan el cobro a la brevedad.${late}`,
    "",
    `Gracias — ${business}`,
  ].join("\n");
}
/** Mensaje al courier de una guía sin saldo por rendir (en envío, o flete que paga el negocio). */
export function guideContactMessage(g: Pick<GuideLiquidation, "courierName" | "guideNumber" | "counts">, business: string) {
  return [
    `Hola equipo ${g.courierName} 👋`,
    "",
    `Les escribimos por la guía ${g.guideNumber} (${plural(g.counts.total, "pedido", "pedidos")}).`,
    ...(g.counts.en_envio > 0 ? ["", `¿Nos confirman el estado de ${plural(g.counts.en_envio, "pedido que sigue", "pedidos que siguen")} en envío?`] : []),
    "",
    `Gracias — ${business}`,
  ].join("\n");
}
/** «Op. 98765432» sin repetir el prefijo si ya lo escribieron. */
export const operationLabel = (reference: string) => (/^\s*op(\b|\d)/i.test(reference) ? reference : `Op. ${reference}`);
/** Lo que el courier todavía debe rendir de la guía, sin los pagos que esperan aprobación. */
export function courierOwed(g: Pick<GuideLiquidation, "chargeType" | "neto" | "saldo" | "pendingPayments" | "status">): number {
  return g.status !== "incobrable" && paymentDirection(g) === "courier" ? payableAmount(g) : 0;
}
export function guideChargeMessage(g: Pick<GuideLiquidation, "courierName" | "saldo" | "neto" | "pendingPayments" | "overdueDays" | "guideNumber" | "chargeType">, business: string) {
  const late = g.overdueDays > 0 ? ` Ya llevan ${plural(g.overdueDays, "día", "días")} sin rendir este monto.` : "";
  return [
    `Hola equipo ${g.courierName} 👋`,
    "",
    "Tienen un saldo pendiente de rendición con nosotros:",
    "",
    `💰 Monto pendiente: ${soles(payableAmount(g))}`,
    `📋 Guía ${g.guideNumber}`,
    "",
    `Por favor rindan el cobro a la brevedad.${late}`,
    "",
    `Gracias — ${business}`,
  ].join("\n");
}
export function agencyReminderMessage(
  o: Pick<
    LiquidationOrder,
    "customerName" | "orderNumber" | "agencyName" | "district" | "province" | "olvaStatus" | "agency" | "porCobrar" | "total" | "paidToBusiness" | "items"
  >,
  business: string,
) {
  // «Ya está pagado» solo si los pagos registrados cubren el total: en una guía prepagada sin pagos cargados no se afirma nada.
  const money =
    o.porCobrar > 0
      ? [`💰 A pagar al recoger: ${soles(o.porCobrar)}`]
      : toCents(o.total) - toCents(o.paidToBusiness) <= 0
        ? ["✅ Tu pedido ya está pagado"]
        : [];
  const products = itemsLabel(o.items);
  const left = o.agency?.daysLeft;
  const deadline = o.agency?.deadline
    ? `📅 Fecha límite: ${dayLabel(o.agency.deadline)}${left !== null && left !== undefined && left >= 0 ? ` (${plural(left, "día restante", "días restantes")})` : ""}`
    : null;
  return [
    `Hola ${firstName(o.customerName)} 👋`.replace("Hola  👋", "Hola 👋"),
    "",
    `Tu pedido ${o.orderNumber} está en la agencia ${agencyPlace(o)}.`,
    "",
    ...(products ? [`📦 Producto: ${products}`] : []),
    ...money,
    ...(deadline ? [deadline] : []),
    "",
    "Por favor recógelo antes de esa fecha. Si no lo retiras, el pedido regresa y se generan costos adicionales.",
    "",
    `¿Dudas? Escríbenos. — ${business}`,
  ].join("\n");
}
/**
 * El cliente ya le pagó al negocio lo que le tocaba (todo, o todo menos el envío si ese lo cobra el courier). Con la clave
 * la agencia entrega el paquete: antes de eso no se ofrece mandarla.
 */
export function pickupKeyReady(
  o: Pick<LiquidationOrder, "total" | "paidToBusiness" | "porCobrar">,
  g: Pick<GuideLiquidation, "chargeType" | "codSubtype">,
): boolean {
  const byCourier = g.chargeType === "A" && g.codSubtype === "envio" ? toCents(o.porCobrar) : 0;
  return toCents(o.total) - toCents(o.paidToBusiness) - byCourier <= 0;
}
export function pickupKeyMessage(
  o: Pick<LiquidationOrder, "customerName" | "orderNumber" | "agencyName" | "province" | "district" | "olvaStatus" | "shippingKey">,
  business: string,
) {
  return [
    `Hola ${firstName(o.customerName)} 👋`.replace("Hola  👋", "Hola 👋"),
    "",
    `Tu pedido ${o.orderNumber} está listo para recoger en ${agencyPlace(o)}.`,
    "",
    `🔑 Clave de recojo: ${o.shippingKey ?? "—"}`,
    "",
    `Sin esta clave ${agencyCarrier(o)} no entrega el paquete. — ${business}`,
  ].join("\n");
}
/** FEAT-43 C1 — para quien no ve la clave: el cliente la abre en su link de rastreo. El texto nunca lleva la clave. */
export function pickupKeyLinkMessage(o: Pick<LiquidationOrder, "customerName" | "orderNumber">, trackingUrl: string, business: string) {
  return [
    `Hola ${firstName(o.customerName)} 👋`.replace("Hola  👋", "Hola 👋"),
    "",
    `Aquí ves tu pedido ${o.orderNumber} y tu clave de recojo:`,
    trackingUrl,
    "",
    `Sin esa clave no te entregan el paquete. No compartas este link. — ${business}`,
  ].join("\n");
}
