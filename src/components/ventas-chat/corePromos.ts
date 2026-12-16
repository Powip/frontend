/**
 * Promociones de Core en el chat (CRM v16, 17.2). Reglas puras, iguales a las de ms-crm
 * (`store-products/core-promos.rules.ts`): qué promo toca al carrito y qué precio se cobra.
 */
import type {
  CorePromo,
  PromoPriceRule,
  StoreProduct,
} from "@/types/crmStoreProducts";
import type { CartLine } from "./chatQuote";

export const CRM_PROMO_CHANNEL = "POWIP_CRM";

export const PROMOS_BANNER =
  "Se crean en Comercial › Packs y promociones (Core). Las que tienen el canal POWIP CRM las ve la vendedora en el panel del pedido y Pau las aplica al armar el pedido.";

export const PRICE_RULE_QUESTION =
  "Si hay precio de pauta y una promoción de Core a la vez";

export const PRICE_RULE_OPTIONS: Array<{
  value: PromoPriceRule;
  label: string;
}> = [
  { value: "menor", label: "Se usa el menor precio para el cliente" },
  { value: "promo", label: "Manda la promoción de Core" },
  { value: "pauta", label: "Manda el precio de pauta" },
];

/** Pie de la caja «Promos vigentes (Core)». */
export const PRICE_RULE_FOOTER: Record<PromoPriceRule, string> = {
  menor: "se usa el menor precio para el cliente",
  promo: "manda la promoción",
  pauta: "manda el precio de pauta",
};

const CHANNEL_LABELS: Record<string, string> = { POWIP_CRM: "POWIP CRM" };

/** «POWIP_CRM» → «POWIP CRM»; el resto tal cual, con espacios en vez de guiones bajos. */
export function channelLabel(code: string): string {
  return CHANNEL_LABELS[code] ?? code.replace(/_/g, " ");
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Precio a cobrar con pauta y promo a la vez, según la regla. Sin pauta, manda la promo. */
export function priceByRule(
  rule: PromoPriceRule,
  pauta: number | null,
  promo: number,
): { price: number; used: "promo" | "pauta" } {
  if (pauta === null || !(pauta > 0)) return { price: promo, used: "promo" };
  if (rule === "pauta") return { price: pauta, used: "pauta" };
  if (rule === "promo") return { price: promo, used: "promo" };
  return promo <= pauta
    ? { price: promo, used: "promo" }
    : { price: pauta, used: "pauta" };
}

/** Descuento de campaña sobre `base`. Null si el descuento no sirve. */
export function campaignPrice(
  base: number,
  type: string | null,
  value: number | null,
): number | null {
  if (!(base > 0) || value === null || !(value > 0)) return null;
  if (type === "PERCENT")
    return value < 100 ? round2(base * (1 - value / 100)) : null;
  if (type === "AMOUNT") return round2(Math.max(0, base - value));
  if (type === "FINAL") return round2(value);
  return null;
}

/** «En el chat» de la tabla: se aplica, terminada o sin canal. */
export function promoChatState(
  p: CorePromo,
  now = Date.now(),
): "applies" | "ended" | "no-channel" {
  if (!p.inCrm) return "no-channel";
  const end = p.endsAt ? new Date(p.endsAt).getTime() : null;
  return end !== null && end < now ? "ended" : "applies";
}

/** La línea entra en la promo: por variante, por producto o porque la promo es para todos. */
export function lineInPromo(p: CorePromo, line: CartLine): boolean {
  if (p.allProducts) return true;
  const v = line.productVariantId?.toLowerCase();
  if (v && p.variantIds.includes(v)) return true;
  const id = line.productId?.toLowerCase();
  return !!id && p.productIds.includes(id);
}

export interface PromoMatch {
  promo: CorePromo;
  /** Índices de las líneas del carrito que entran. */
  lines: number[];
  /** Unidades del carrito que entran (se suman entre variantes). */
  qty: number;
  /** Se puede aplicar: hay líneas y alcanza la cantidad mínima. */
  ready: boolean;
  /** Todas sus líneas ya la tienen aplicada. */
  applied: boolean;
}

/** Promos que la vendedora ve en el pedido: solo las del canal POWIP CRM que tocan al carrito. */
export function promoMatches(
  promos: CorePromo[],
  cart: CartLine[],
  now = Date.now(),
): PromoMatch[] {
  const out: PromoMatch[] = [];
  for (const promo of promos) {
    if (promoChatState(promo, now) !== "applies") continue;
    if (promo.type !== "VOLUME" && promo.type !== "CAMPAIGN") continue;
    const lines = cart
      .map((l, i) => (lineInPromo(promo, l) ? i : -1))
      .filter((i) => i >= 0);
    if (!lines.length) continue;
    const qty = lines.reduce((a, i) => a + (cart[i].quantity || 0), 0);
    const priceable = promo.type === "VOLUME" ? promo.unitPrice !== null : true;
    const ready =
      priceable && qty >= (promo.type === "VOLUME" ? (promo.minQty ?? 1) : 1);
    const applied = lines.every((i) => cart[i].promoId === promo.id);
    out.push({ promo, lines, qty, ready, applied });
  }
  return out;
}

/** Precio de promo para una línea; null si la promo no le da precio. */
export function promoUnitPrice(
  promo: CorePromo,
  line: CartLine,
): number | null {
  if (promo.type === "VOLUME") return promo.unitPrice;
  if (promo.type !== "CAMPAIGN") return null;
  const own = promo.productDiscounts.find(
    (d) => d.productId === line.productId?.toLowerCase(),
  );
  const type =
    own && own.discountValue !== null ? own.discountType : promo.discountType;
  const value =
    own && own.discountValue !== null ? own.discountValue : promo.discountValue;
  return campaignPrice(line.listPrice ?? line.unitPrice, type, value);
}

export interface ApplyResult {
  cart: CartLine[];
  /** Precio de promo por unidad (de la primera línea con precio). */
  unit: number | null;
  /** «promo» si al menos una línea quedó con el precio de la promo. */
  used: "promo" | "pauta";
}

/**
 * Aplica la promo a sus líneas: cada una queda con el precio que manda la regla
 * (pauta de «Productos en venta» contra el de la promo) y marcada con la promo.
 */
export function applyPromo(
  match: PromoMatch,
  cart: CartLine[],
  products: StoreProduct[],
  rule: PromoPriceRule,
): ApplyResult {
  const pautaOf = new Map(
    products.map((p) => [p.productId.toLowerCase(), p.pautaPrice]),
  );
  let unit: number | null = null;
  let used: "promo" | "pauta" = "pauta";
  const next = cart.map((line, i) => {
    if (!match.lines.includes(i)) return line;
    const promoPrice = promoUnitPrice(match.promo, line);
    if (promoPrice === null) return line;
    unit ??= promoPrice;
    const pauta = line.productId
      ? (pautaOf.get(line.productId.toLowerCase()) ?? null)
      : null;
    const r = priceByRule(rule, pauta, promoPrice);
    if (r.used === "promo") used = "promo";
    return {
      ...line,
      listPrice: line.listPrice ?? line.unitPrice,
      unitPrice: r.price,
      promoId: match.promo.id,
    };
  });
  return { cart: next, unit, used };
}

/** Si la cantidad baja del mínimo, la línea vuelve a su precio y pierde la promo. */
export function dropBrokenPromos(
  promos: CorePromo[],
  cart: CartLine[],
  now = Date.now(),
): CartLine[] {
  const marked = cart.some((l) => l.promoId);
  if (!marked) return cart;
  const ok = new Set(
    promoMatches(promos, cart, now)
      .filter((m) => m.ready)
      .map((m) => m.promo.id),
  );
  let changed = false;
  const next = cart.map((l) => {
    if (!l.promoId || ok.has(l.promoId)) return l;
    changed = true;
    const { promoId: _p, listPrice, ...rest } = l;
    return { ...rest, unitPrice: listPrice ?? l.unitPrice };
  });
  return changed ? next : cart;
}
