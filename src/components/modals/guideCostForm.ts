import type { CourierClass, GuideEstimate, GuideOrderEstimate, GuideSaleOrder } from "@/features/shipping/types";

/** Monto en soles escrito en un input: `null` = vacío; `"invalid"` = no es un monto ≥ 0 con hasta 2 decimales. */
export function parseSoles(text: string | undefined): number | null | "invalid" {
  const raw = (text ?? "").trim().replace(",", ".");
  if (!raw) return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(raw)) return "invalid";
  return Number(raw);
}

export const centsToInput = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : (cents / 100).toFixed(2));

/** Escrito a mano y no vacío (un input vaciado vuelve al estimado, que queda de placeholder). */
const isEdited = (edited: Record<string, string>, orderId: string) => orderId in edited && edited[orderId].trim() !== "";

export const estimateInput = (estimate: GuideOrderEstimate | undefined) => centsToInput(estimate?.status === "OK" ? estimate.cents : null);

/** Lo que se ve en el input de costo de un pedido: lo escrito a mano o, si no, el estimado de la ficha. */
export function costInputValue(edited: Record<string, string>, estimate: GuideOrderEstimate | undefined, orderId: string): string {
  return orderId in edited ? edited[orderId] : estimateInput(estimate);
}

/** Costo efectivo de un pedido en céntimos (escrito ?? estimado), o null si no hay. */
export function effectiveCostCents(edited: Record<string, string>, estimate: GuideOrderEstimate | undefined, orderId: string): number | null {
  if (isEdited(edited, orderId)) {
    const value = parseSoles(edited[orderId]);
    return typeof value === "number" ? Math.round(value * 100) : null;
  }
  return estimate?.status === "OK" ? estimate.cents : null;
}

/** Solo los costos editados (los demás los estima ms-courier con la ficha). Vacío = sin editar. */
export function editedCarrierCosts(edited: Record<string, string>, orderIds: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of orderIds) {
    if (!(id in edited)) continue;
    const value = parseSoles(edited[id]);
    if (typeof value === "number") out[id] = value;
  }
  return out;
}

export function invalidCostOrderIds(edited: Record<string, string>, orderIds: string[]): string[] {
  return orderIds.filter((id) => id in edited && parseSoles(edited[id]) === "invalid");
}

export interface GuideCostTotals {
  /** Lo cobrado al cliente por envío, de todos los pedidos. */
  chargedCents: number;
  /** Suma de los costos conocidos; null si ningún pedido tiene costo. */
  costCents: number | null;
  operatorCents: number;
  /**
   * Cobrado − costo − operador, solo de los pedidos con costo (lo mismo que suman las filas); null si ningún pedido
   * tiene costo. Con `missing > 0` es parcial.
   */
  marginCents: number | null;
  /** Pedidos sin costo (ni estimado ni escrito). */
  missing: number;
  /** FEAT-43 T2: fletes que el cliente le paga al courier en la agencia. No están en `costCents`. */
  clienteCents: number;
}

/**
 * Totales de la guía. Lo cobrado sale del estimado del courier y, si no hay (motorizado propio, otros o sin ficha), de
 * los datos de la venta (FEAT-39 T6, C2). El margen no cuenta lo cobrado de los pedidos sin costo: si no, un pedido que
 * el courier no atiende sumaría todo su cobro como ganancia.
 */
export function guideCostTotals(
  edited: Record<string, string>,
  selected: GuideEstimate["selected"],
  orderIds: string[],
  saleOrders?: readonly GuideSaleOrder[],
  pagos?: ReadonlyMap<string, { pagaEnAgencia: boolean; envioCents: number }>,
): GuideCostTotals {
  const byId = new Map((selected?.orders ?? []).map((o) => [o.orderId, o]));
  const saleById = new Map((saleOrders ?? []).map((o) => [o.orderId, o]));
  let chargedCents = 0;
  let costCents = 0;
  let operatorCents = 0;
  let marginCents = 0;
  let missing = 0;
  let clienteCents = 0;
  for (const id of orderIds) {
    const estimate = byId.get(id);
    const pago = pagos?.get(id);
    const charged = pago?.envioCents ?? estimate?.chargedCents ?? saleById.get(id)?.chargedCents ?? 0;
    const operator = estimate?.operatorCents ?? 0;
    chargedCents += charged;
    operatorCents += operator;
    const tarifa = effectiveCostCents(edited, estimate, id);
    if (pago?.pagaEnAgencia) clienteCents += tarifa ?? 0;
    const cost = pago?.pagaEnAgencia ? 0 : tarifa;
    if (cost === null) missing += 1;
    else {
      costCents += cost;
      marginCents += charged - cost - operator;
    }
  }
  const known = orderIds.length - missing;
  return {
    chargedCents,
    costCents: known > 0 ? costCents : null,
    operatorCents,
    marginCents: known > 0 ? marginCents : null,
    missing,
    clienteCents,
  };
}

const SOURCE_LABEL: Record<NonNullable<GuideOrderEstimate["source"]>, string> = {
  TARIFA: "Tarifa",
  API: "Precio de la agencia",
  VIAJE: "Parte del viaje",
};

/** Texto corto bajo el costo de un pedido: de dónde sale. */
export function costSourceText(edited: Record<string, string>, estimate: GuideOrderEstimate | undefined, orderId: string): string {
  if (isEdited(edited, orderId)) return "Escrito a mano";
  if (!estimate) return "Escribe el costo";
  if (estimate.status === "OK" && estimate.source) return `${SOURCE_LABEL[estimate.source]} · ${estimate.label}`;
  if (estimate.status === "NO_ATIENDE") return `${estimate.label}: escríbelo a mano`;
  if (estimate.status === "POR_VIAJE") return "Escribe el monto del viaje";
  return "Sin tarifa: escríbelo a mano o créala en Couriers & Tarifas";
}

export const soles = (cents: number) => `S/ ${(cents / 100).toFixed(2)}`;

// ── FEAT-39 T6 (6.7, 6.8) — courier de la venta, aviso de cambio y destino por pedido ─────────────────────────────

/** Valores del selector que no son un courier de la empresa. */
export const OWN_MOTO_VALUE = "MOTORIZADO_PROPIO";
export const OTHERS_VALUE = "OTROS";

/** Igual que `normalizeName` de ms-courier: sin tildes, minúsculas y espacios simples. */
export function normalizeCourierName(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** «Shalom — Trujillo Av. España» → «Trujillo Av. España»: la agencia de la venta sin el prefijo del courier. */
export function saleAgencyLabel(agency: string | null | undefined): string | null {
  const label = (agency ?? "").trim().replace(/^shalom\s*[—–-]\s*/i, "").trim();
  return label || null;
}

type SaleCourierRef = { courierId?: string | null; courier?: string | null };

/**
 * El courier que registró la venta si todos los pedidos tienen el mismo: por id y, si alguno no lo tiene, por nombre.
 * `mixed` = hay al menos dos couriers distintos; `none` = sin pedidos o alguno sin courier.
 */
export function ordersSaleCourier(
  orders: readonly SaleCourierRef[],
): { kind: "same"; courierId: string | null; name: string | null } | { kind: "mixed" } | { kind: "none" } {
  if (orders.length === 0) return { kind: "none" };
  const name = orders.map((o) => o.courier?.trim()).find(Boolean) ?? null;
  const firstId = orders[0].courierId;
  if (firstId && orders.every((o) => o.courierId === firstId)) return { kind: "same", courierId: firstId, name };
  const names = orders.map((o) => normalizeCourierName(o.courier));
  if (names[0] && names.every((n) => n === names[0])) return { kind: "same", courierId: null, name };
  const distinct = new Set(orders.map((o, i) => (o.courierId ? `id:${o.courierId}` : names[i] ? `name:${names[i]}` : "")).filter(Boolean));
  return distinct.size >= 2 ? { kind: "mixed" } : { kind: "none" };
}

/**
 * FEAT-39 T6 (6.7/6.8) — el courier se puede ofrecer (y precargar): es de la empresa, activo, no operador de almacén ni
 * marketplace. `coverage` null = el estimado no está y no se sabe la clase ni si está activo. Otros y Motorizado propio
 * siempre.
 */
export function courierOfferable(
  value: string,
  ctx: Pick<PreloadInput, "couriers" | "coverage" | "operatorIds">,
): boolean {
  if (value === OTHERS_VALUE || value === OWN_MOTO_VALUE) return true;
  const { couriers, coverage, operatorIds } = ctx;
  return (
    couriers.some((c) => c.id === value) &&
    !operatorIds.has(value) &&
    (coverage === null || (coverage.has(value) && coverage.get(value)!.courierClass !== "MARKETPLACE"))
  );
}

export interface PreloadInput {
  /** Couriers de la empresa (los del selector). */
  couriers: readonly { id: string; name: string }[];
  /** Cobertura del estimado (activos, sin operadores, con su clase); null = el estimado no está (no se sabe la clase). */
  coverage: ReadonlyMap<string, { courierClass: CourierClass }> | null;
  operatorIds: ReadonlySet<string>;
  /** C2: el courier de la venta según ms-courier (undefined = ms-courier anterior a T6). */
  saleCourier?: { courierId: string; name: string } | null;
  saleCouriersMixed?: boolean;
  defaultCourierId?: string | null;
  defaultCourierName?: string | null;
  orders: readonly SaleCourierRef[];
}

/**
 * FEAT-39 T6 (6.7) — courier a precargar en «Generar guía», en orden: el de la venta según ms-courier (C2) → las props
 * → el de los pedidos si todos coinciden. Precargar mal es peor que no precargar: solo un courier ofrecible (de la
 * empresa, activo, no operador de almacén ni marketplace) y nunca con pedidos de couriers distintos (`mixed`).
 */
export function preloadCourier(input: PreloadInput): { value: string | null; mixed: boolean } {
  const { couriers } = input;
  const offerable = (id: string) => courierOfferable(id, input);
  const byName = (raw: string | null | undefined): string | null => {
    const name = normalizeCourierName(raw);
    if (!name) return null;
    if (name === "otros") return OTHERS_VALUE;
    const matches = couriers.filter((c) => normalizeCourierName(c.name) === name);
    if (matches.length === 1) return offerable(matches[0].id) ? matches[0].id : null;
    if (matches.length === 0 && name === "motorizado propio") return OWN_MOTO_VALUE;
    return null;
  };
  const resolve = (id: string | null | undefined, name: string | null | undefined) => (id ? (offerable(id) ? id : null) : byName(name));

  const local = ordersSaleCourier(input.orders);
  if (input.saleCouriersMixed ?? local.kind === "mixed") return { value: null, mixed: true };
  const candidates: [string | null | undefined, string | null | undefined][] = [];
  if (input.saleCourier) candidates.push([input.saleCourier.courierId, input.saleCourier.name]);
  if (input.defaultCourierId || input.defaultCourierName) candidates.push([input.defaultCourierId, input.defaultCourierName]);
  if (local.kind === "same") candidates.push([local.courierId, local.name]);
  for (const [id, name] of candidates) {
    const value = resolve(id, name);
    if (value) return { value, mixed: false };
  }
  return { value: null, mixed: false };
}

/**
 * FEAT-39 T6 (6.7, §12 l.558) — aviso por pedido cuando el courier elegido no es el de la venta: el cobro al cliente no
 * cambia (ya se le comunicó); el costo se recalcula con el nuevo courier.
 */
export function courierChangeNotice(args: {
  saleCourierId: string | null;
  saleCourierName: string | null;
  /** Valor del selector: id del courier, OTROS o MOTORIZADO_PROPIO. */
  chosenValue: string;
  chosenName: string | null;
  chargedCents: number | null;
}): string | null {
  const saleName = args.saleCourierName?.trim() || null;
  if (!args.chosenValue || (!args.saleCourierId && !saleName)) return null;
  const chosenIsCourier = args.chosenValue !== OTHERS_VALUE && args.chosenValue !== OWN_MOTO_VALUE;
  const same =
    chosenIsCourier && args.saleCourierId
      ? args.saleCourierId === args.chosenValue
      : normalizeCourierName(saleName) === normalizeCourierName(args.chosenName);
  if (same) return null;
  const charge = args.chargedCents === null ? "el cobro al cliente no cambia" : `el cobro se mantiene en ${soles(args.chargedCents)}`;
  return `La venta registró ${saleName ?? "otro courier"}: ${charge}; el costo se recalcula con ${args.chosenName ?? "el courier elegido"}.`;
}

export type GuideDestination =
  | { kind: "agency"; label: string }
  | { kind: "missing-agency" }
  | { kind: "home"; label: string }
  | { kind: "unknown"; label: string };

/**
 * FEAT-39 T6 (6.8) — columna «Destino»: la agencia de la venta (de solo lectura, V6: se cambia en Shalom Pro); si el
 * courier entrega en agencia y el pedido no tiene, se elige en Shalom Pro; si no, a domicilio. Sin datos de la venta
 * (ms-courier anterior a T6 o caído), solo el distrito.
 */
export function guideDestination(
  sale: GuideSaleOrder | undefined,
  district: string,
  courierUsesAgency: boolean,
): GuideDestination {
  if (!sale) return { kind: "unknown", label: district };
  const agency = saleAgencyLabel(sale.agencyName);
  if (agency) return { kind: "agency", label: agency };
  if (courierUsesAgency) return { kind: "missing-agency" };
  const place = sale.district?.trim() || district;
  return { kind: "home", label: `${sale.deliveryType === "PUNTO_EXTERNO" ? "Recojo en agencia" : "A domicilio"} · ${place}` };
}
