import type { DinsidesPaymentMethod } from "@/services/dinsidesService";

/**
 * Cuánto cobra Dinsides al entregar una venta: lo que falta pagar más el envío si lo paga el cliente. Lo usan el
 * registro uno por uno y el masivo; ms-integrations vuelve a revisarlo (`COBRO_NO_COINCIDE`).
 */

/** Quién paga el envío. Vacío = todavía no se eligió, y así no se registra. */
export type ShippingPayer = "" | "comprador" | "tienda";

export interface DinsidesCharge {
  /** Lo que falta pagar de la venta. `null` = no se pudo calcular. */
  saldo: number | null;
  /** Envío que la venta ya tiene sumado en su total: no se cobra otra vez. */
  envioEnVenta: number;
  pagaEnvio: ShippingPayer;
  /** Envío que paga el cliente (S/). Vacío = la tarifa que dé Dinsides al revisar. */
  envio: string;
  metodoCobro: DinsidesPaymentMethod;
  montoCobro: string;
  /** Por qué se cobra algo distinto de lo que falta pagar. */
  motivo: string;
}

export const PAYER_MESSAGE = "Elige quién paga el envío.";
export const REASON_MESSAGE = "escribe el motivo";
export const NO_RATE_MESSAGE =
  "Dinsides no dio la tarifa de este distrito. Escribe cuánto paga el cliente por el envío.";
export const MAX_REASON = 200;

const cents = (value: number) => Math.round(value * 100);
const round = (value: number) => cents(value) / 100;
const amountOf = (value: string): number => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? round(amount) : 0;
};
const soles = (value: number) => `S/ ${value.toFixed(2)}`;

/** Cobro de una venta recién abierta: nunca «Ya pagado» y quién paga el envío solo si la venta lo dice. */
export function initialCharge(saldo: number | null, envioEnVenta = 0, fletePaga?: "negocio" | "cliente" | null): DinsidesCharge {
  const charge: DinsidesCharge = {
    saldo,
    envioEnVenta: envioEnVenta > 0 ? round(envioEnVenta) : 0,
    pagaEnvio: "",
    envio: "",
    metodoCobro: "efectivo",
    montoCobro: saldo ? String(saldo) : "",
    motivo: "",
  };
  // El envío ya está en el total de la venta: el cliente lo paga ahí.
  if (charge.envioEnVenta > 0) return editCharge(charge, { pagaEnvio: "comprador" });
  // FEAT-43 T2: lo que ya se definió en la venta; se puede cambiar acá.
  return fletePaga ? editCharge(charge, { pagaEnvio: fletePaga === "cliente" ? "comprador" : "tienda" }) : charge;
}

const shippingToCollect = (charge: DinsidesCharge): number =>
  charge.pagaEnvio === "comprador" ? amountOf(charge.envio) : 0;

/** Lo que Dinsides debería cobrar. `null` = no se sabe cuánto falta pagar. */
export const expectedCharge = (charge: DinsidesCharge): number | null =>
  charge.saldo === null ? null : round(charge.saldo + shippingToCollect(charge));

/** Falta la tarifa: sale al revisar, salvo que la persona la escriba. */
export const shippingUnknown = (charge: DinsidesCharge): boolean =>
  charge.pagaEnvio === "comprador" && charge.envioEnVenta === 0 && amountOf(charge.envio) === 0;

/** Lo que se cobra con los datos de ahora. */
export const collectedAmount = (charge: DinsidesCharge): number =>
  charge.metodoCobro === "no_cobrar" ? 0 : amountOf(charge.montoCobro);

/** No hay nada por cobrar: solo entonces se puede decir «Ya pagado». */
export const nothingToCollect = (charge: DinsidesCharge): boolean =>
  !!charge.pagaEnvio && !shippingUnknown(charge) && expectedCharge(charge) === 0;

/** Cambia el cobro. Si cambia quién paga el envío o su monto, el total se vuelve a calcular. */
export function editCharge<T extends DinsidesCharge>(charge: T, patch: Partial<DinsidesCharge>): T {
  const next: T = { ...charge, ...patch };
  if (patch.metodoCobro === "no_cobrar") return { ...next, montoCobro: "" };
  const recalculates =
    patch.pagaEnvio !== undefined ||
    patch.envio !== undefined ||
    (patch.metodoCobro !== undefined && charge.metodoCobro === "no_cobrar");
  if (!recalculates || patch.montoCobro !== undefined) return next;
  if (next.pagaEnvio !== "comprador") next.envio = "";
  const expected = expectedCharge(next);
  if (nothingToCollect(next)) return { ...next, metodoCobro: "no_cobrar", montoCobro: "" };
  // Se había quedado en «Ya pagado» porque no había nada por cobrar; ahora sí hay.
  if (nothingToCollect(charge) && next.metodoCobro === "no_cobrar") next.metodoCobro = "efectivo";
  if (next.metodoCobro === "no_cobrar" || expected === null) return next;
  return { ...next, montoCobro: expected > 0 ? String(expected) : "" };
}

/** Tarifa que dio Dinsides al revisar: completa el envío del cliente si la persona no escribió otro monto. */
export const withQuotedShipping = <T extends DinsidesCharge>(charge: T, price: number | null): T =>
  !shippingUnknown(charge) || price === null || price <= 0
    ? charge
    : chargeMismatch(charge) && charge.motivo.trim()
      ? { ...charge, envio: String(price) } // el monto lo decidió la persona, con su motivo
      : editCharge(charge, { envio: String(price) });

/** El cobro no es el que corresponde (sin contar el motivo). */
export function chargeMismatch(charge: DinsidesCharge): boolean {
  if (!charge.pagaEnvio) return false;
  const collected = collectedAmount(charge);
  const expected = expectedCharge(charge);
  if (expected === null) return collected === 0;
  return cents(collected) !== cents(expected);
}

/** Por qué todavía no se puede registrar con este cobro. `null` = está bien. */
export function chargeProblem(charge: DinsidesCharge): string | null {
  if (!charge.pagaEnvio) return PAYER_MESSAGE;
  // Solo se debe el envío y su tarifa sale al revisar.
  if (shippingUnknown(charge) && charge.saldo === 0 && charge.metodoCobro !== "no_cobrar" && !charge.montoCobro)
    return null;
  if (charge.metodoCobro !== "no_cobrar" && collectedAmount(charge) === 0)
    return "Se cobra al entregar, pero el monto es 0. Escribe el monto.";
  if (!chargeMismatch(charge) || charge.motivo.trim()) return null;
  const expected = expectedCharge(charge);
  if (expected === null)
    return `No sabemos si esta venta está pagada. Escribe el monto a cobrar o ${REASON_MESSAGE}.`;
  if (expected === 0) return `Esta venta no tiene nada por cobrar. Quita el cobro o ${REASON_MESSAGE}.`;
  return collectedAmount(charge) === 0
    ? `Faltan cobrar ${soles(expected)}. Cóbralos o ${REASON_MESSAGE}.`
    : `Hay que cobrar ${soles(expected)}. Corrige el monto o ${REASON_MESSAGE}.`;
}

/** Datos del cobro para ms-integrations. El motivo queda en Powip: no se manda a Dinsides. */
export function chargeInput(charge: DinsidesCharge) {
  const collected = collectedAmount(charge);
  const shipping = shippingToCollect(charge);
  return {
    // Al revisar un pedido pagado cuyo envío aún no tiene tarifa no hay monto que mandar.
    metodoCobro: collected > 0 ? charge.metodoCobro : ("no_cobrar" as DinsidesPaymentMethod),
    montoCobro: collected,
    ...(charge.pagaEnvio ? { pagaEnvio: charge.pagaEnvio } : {}),
    ...(shipping > 0 ? { cobroEnvio: shipping } : {}),
    ...(charge.motivo.trim() && chargeMismatch(charge) ? { motivoCobro: charge.motivo.trim() } : {}),
  };
}

/** Lo que se confirma antes de registrar: a quién se le cobra y qué envíos paga el negocio. */
export function chargeTotals<T extends DinsidesCharge>(
  rows: T[],
  priceOf: (row: T) => number | null,
) {
  const collect = rows.filter((row) => collectedAmount(row) > 0);
  const shopPays = rows.filter((row) => row.pagaEnvio === "tienda");
  const sum = (values: number[]) => round(values.reduce((total, value) => total + value, 0));
  return {
    collect,
    collectTotal: sum(collect.map(collectedAmount)),
    shopPays,
    shopPaysTotal: sum(shopPays.map((row) => priceOf(row) ?? 0)),
    shopPaysUnpriced: shopPays.some((row) => priceOf(row) === null),
    withReason: rows.filter((row) => chargeMismatch(row) && row.motivo.trim()),
  };
}

/** De dónde sale el monto: «Saldo S/ 80.00 + envío S/ 12.00». */
export function chargeDetail(charge: DinsidesCharge): string {
  const parts: string[] = [];
  if (charge.saldo === null) parts.push("Saldo sin confirmar");
  else if (charge.saldo > 0) parts.push(`Saldo ${soles(charge.saldo)}`);
  if (charge.pagaEnvio === "comprador") {
    if (charge.envioEnVenta > 0 && !amountOf(charge.envio))
      parts.push(`envío de ${soles(charge.envioEnVenta)} ya incluido en la venta`);
    else if (shippingUnknown(charge)) parts.push("envío: la tarifa sale al revisar");
    else parts.push(`envío ${soles(amountOf(charge.envio))}`);
  }
  if (!parts.length) return "Sin saldo";
  const text = parts.join(" + ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
