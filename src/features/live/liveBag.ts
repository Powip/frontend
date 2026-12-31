import type { LiveBagPurchase, LiveBagView, LiveQuote } from "./types";

/** Punto 18: textos y cuentas de la bolsa que comparten el admin, el catálogo y el link del pedido. */

const LIMA_OFFSET_MS = 5 * 3600000;
/** Día calendario de Lima (sin horario de verano) como número de días. */
const limaDay = (value: string | number | Date) =>
  Math.floor((new Date(value).getTime() - LIMA_OFFSET_MS) / 86400000);

/** «12 ene» en hora de Lima. */
export function bagDate(iso: string): string {
  return new Date(new Date(iso).getTime() - LIMA_OFFSET_MS)
    .toLocaleDateString("es-PE", { day: "numeric", month: "short", timeZone: "UTC" })
    .replace(/\./g, "");
}

export type BagDeadlineTone = "late" | "soon" | "ok";
/** Cuándo se envía la bolsa si el cliente no la pide antes. */
export function bagDeadline(
  expiresAt: string,
  now: string | number | Date = Date.now(),
): { label: string; tone: BagDeadlineTone; days: number } {
  const days = limaDay(expiresAt) - limaDay(now);
  if (days < 0) return { label: "Se pasó del plazo · enviar", tone: "late", days };
  if (days === 0) return { label: "Se envía hoy", tone: "soon", days };
  if (days === 1) return { label: "Se envía mañana", tone: "soon", days };
  return { label: `Se envía en ${days} días`, tone: "ok", days };
}

/** Lo que se paga hoy: el adelanto o el total de la compra (sin bolsa, el total de siempre). */
export function bagPayNow(quote: Pick<LiveQuote, "total" | "bag">): number {
  return quote.bag ? quote.bag.payNow : quote.total;
}

/** «Adelanto 30% de S/ 100 · falta S/ 70 antes del envío»; null si hoy se paga todo. */
export function bagDepositLine(quote: Pick<LiveQuote, "total" | "bag">, money: (n: number) => string): string | null {
  const bag = quote.bag;
  if (!bag || bag.payMode !== "DEPOSIT") return null;
  return `Adelanto ${bag.depositPct}% de ${money(quote.total)} · falta ${money(bag.balance)} antes del envío`;
}

/** El cliente aún puede sumar compras o pedir el envío. */
export const bagIsOpen = (bag?: Pick<LiveBagView, "status"> | null) => bag?.status === "OPEN";
export const bagIsActive = (bag?: Pick<LiveBagView, "status"> | null) =>
  bag?.status === "OPEN" || bag?.status === "CLOSING";

/** Etiqueta corta de cómo pagó cada compra. */
export function bagPurchaseBadge(purchase: Pick<LiveBagPurchase, "payMode" | "payNow">): string {
  return purchase.payMode === "DEPOSIT" ? "Adelanto" : "Pago total";
}

/** Estado de pago de una compra, para el cliente. */
export function bagPaymentBadge(status: LiveBagPurchase["paymentStatus"]): { label: string; tone: "ok" | "wait" | "bad" } {
  if (status === "APPROVED") return { label: "Pagado", tone: "ok" };
  if (status === "REJECTED") return { label: "Rechazado", tone: "bad" };
  return { label: "Validando", tone: "wait" };
}

/** Badge de la bolsa en el catálogo: todo pagado, con saldo o validando. */
export function bagBadge(bag: Pick<LiveBagView, "due" | "review">): { label: string; tone: "ok" | "wait" | "due" } {
  if (bag.review > 0) return { label: "Validando", tone: "wait" };
  if (bag.due > 0) return { label: "Con saldo", tone: "due" };
  return { label: "Pagado", tone: "ok" };
}

export const bagPurchasesLabel = (count: number) => `${count} ${count === 1 ? "compra" : "compras"}`;
export const bagUnitsLabel = (units: number) => `${units} ${units === 1 ? "prenda" : "prendas"}`;

/** Texto del envío en los totales de la bolsa. */
export function bagShippingLine(bag: Pick<LiveBagView, "shipping">, money: (n: number) => string): string | null {
  if (bag.shipping.when === "CLOSING" && bag.shipping.amount > 0)
    return `Envío ${money(bag.shipping.amount)} al cerrar`;
  if (bag.shipping.when === "PAID") return "Envío pagado";
  return null;
}
