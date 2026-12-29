import type { LiveCreatorPackMode, LiveCreatorPackState } from "./types";

/** Punto 17: reglas de «Mis packs» que la pantalla usa para avisar antes de enviar. El servidor las vuelve a validar. */
export const MIN_PACK_ITEMS = 2;
export const MAX_PACK_ITEMS = 10;

const cents = (amount: number) => Math.round(amount * 100);

/** Lo que suman los productos a precio live y el mínimo permitido (céntimos enteros; el mínimo se redondea hacia arriba). */
export function packTotals(lines: { livePrice: number; quantity: number }[], maxDiscountPct: number) {
  const total = lines.reduce((sum, line) => sum + cents(line.livePrice) * line.quantity, 0);
  const pct = Math.min(90, Math.max(0, Math.floor(maxDiscountPct)));
  return { liveTotal: total / 100, minPrice: Math.ceil((total * (100 - pct)) / 100) / 100 };
}

export const MODE_TEXT: Record<LiveCreatorPackMode, (pct: number) => string> = {
  negocio: () => "El negocio arma los packs; tú los vendes con tu link.",
  aprobacion: () => "Los packs que armes esperan la aprobación del negocio.",
  limites: (pct) => `Se publican solos si no bajan más de ${pct}% del precio live.`,
};

export const STATE_BADGE: Record<LiveCreatorPackState, { label: string; className: string }> = {
  PUBLISHED: { label: "● PUBLICADO", className: "bg-emerald-100 text-emerald-800" },
  PAUSED: { label: "● PAUSADO", className: "bg-slate-100 text-slate-600" },
  PENDING: { label: "● ESPERANDO APROBACIÓN", className: "bg-amber-100 text-amber-800" },
  REJECTED: { label: "● NO APROBADO", className: "bg-red-100 text-red-800" },
};

export interface PackForm {
  name: string;
  price: string;
  rows: { variantId: string; quantity: string }[];
}

/** Primer problema del formulario, en palabras de ella; `null` si se puede enviar. */
export function packFormError(
  form: PackForm,
  livePrices: ReadonlyMap<string, number>,
  mode: LiveCreatorPackMode,
  maxDiscountPct: number,
): string | null {
  if (form.name.trim().length < 2) return "Ponle un nombre al pack (mínimo 2 letras).";
  const chosen = form.rows.filter((row) => row.variantId);
  if (chosen.length < MIN_PACK_ITEMS) return "Elige al menos 2 productos para el pack.";
  if (chosen.length > MAX_PACK_ITEMS) return "Un pack lleva como máximo 10 productos.";
  if (new Set(chosen.map((row) => row.variantId)).size !== chosen.length)
    return "No repitas el mismo producto: sube su cantidad.";
  for (const row of chosen) {
    const qty = Number(row.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) return "Cada producto lleva de 1 a 99 unidades.";
  }
  const price = Number(form.price);
  if (!form.price.trim() || !Number.isFinite(price) || price <= 0) return "Escribe el precio total del pack.";
  if (price > 99999 || Math.abs(price * 100 - Math.round(price * 100)) > 1e-6)
    return "El precio tiene como máximo 2 decimales y no pasa de S/ 99999.";
  if (mode === "limites") {
    const { minPrice } = packTotals(
      chosen.map((row) => ({ livePrice: livePrices.get(row.variantId) ?? 0, quantity: Number(row.quantity) })),
      maxDiscountPct,
    );
    if (cents(price) < cents(minPrice))
      return `El precio mínimo para tus packs es S/ ${minPrice.toFixed(2)} (el negocio permite hasta ${maxDiscountPct}% bajo el precio live).`;
  }
  return null;
}
