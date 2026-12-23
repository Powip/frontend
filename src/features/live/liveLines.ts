import type { LiveProduct } from "./types";

/**
 * Catálogo del cliente: varias tallas (o colores) de un mismo producto en un solo «Separar». Cada línea es una
 * variante con su cantidad; las reglas de stock y de «Máximo por cliente» se calculan aquí para que la tarjeta no
 * deje armar algo que el servidor va a rechazar. El servidor igual las valida en cada apartado.
 */
export interface SeparateLine {
  product: LiveProduct;
  quantity: number;
}

/** Tope de unidades cuando el producto no tiene «Máximo por cliente». */
const NO_LIMIT = 10000;

export const linesUnits = (lines: readonly SeparateLine[]) => lines.reduce((total, line) => total + line.quantity, 0);

export const linesPrice = (lines: readonly SeparateLine[]) =>
  lines.reduce((total, line) => total + line.product.livePrice * line.quantity, 0);

const unitsOf = (lines: readonly SeparateLine[], variantId: string) =>
  lines.find((line) => line.product.variantId === variantId)?.quantity ?? 0;

/** Suma una variante a la lista; si ya estaba, junta las cantidades (2 S + 1 S = 3 S). */
export function addLine(lines: readonly SeparateLine[], product: LiveProduct, quantity: number): SeparateLine[] {
  if (quantity < 1) return [...lines];
  if (!lines.some((line) => line.product.variantId === product.variantId)) return [...lines, { product, quantity }];
  return lines.map((line) => (line.product.variantId === product.variantId ? { product, quantity: line.quantity + quantity } : line));
}

export const removeLine = (lines: readonly SeparateLine[], variantId: string): SeparateLine[] =>
  lines.filter((line) => line.product.variantId !== variantId);

/**
 * Cuántas unidades más se pueden sumar de `product` sabiendo lo que ya está en la lista: el stock es de cada
 * variante, el «Máximo por cliente» y el tope de prendas por cliente se reparten entre todas las líneas.
 */
export function lineMaximum(product: LiveProduct, lines: readonly SeparateLine[], maxCart: number): number {
  const total = linesUnits(lines);
  const limit = product.remainingLimit ?? product.maxPerCustomer ?? NO_LIMIT;
  return Math.max(0, Math.min(product.availableStock - unitsOf(lines, product.variantId), limit - total, maxCart - total));
}

/** Lo que se va a separar: la lista más la variante que está elegida ahora (si es válida), juntando repetidas. */
export function itemsToSeparate(lines: readonly SeparateLine[], current: SeparateLine | null): SeparateLine[] {
  return current ? addLine(lines, current.product, current.quantity) : [...lines];
}

/** Aviso al cliente de lo que quedó separado: «✓ Separado: 2 × Blusa (S) · 1 × Blusa (M)». */
export function separatedNotice(lines: readonly SeparateLine[]): string {
  const parts = lines.map((line) => `${line.quantity} × ${line.product.name}${line.product.variantLabel ? ` (${line.product.variantLabel})` : ""}`);
  return `✓ Separado: ${parts.join(" · ")}`;
}
