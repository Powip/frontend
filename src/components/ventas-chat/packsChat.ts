import type { PackView } from "@/services/packsService";
import type { CartLine } from "./chatQuote";

/**
 * CRM v16, capítulo 18.2: packs de Core en el panel del pedido del chat. Funciones puras
 * (la caja «Packs de {tienda}», la ventana «Tallas y colores» y la línea del carrito las usan).
 */

/** Elección de una prenda de un pack «a elegir» (ms-ventas `packChoice`). */
export interface PackChoiceEntry {
  slot: number;
  variantId: string;
  quantity: number;
}

/** Datos del pack que viajan con la línea del carrito. */
export interface CartPackInfo {
  packId: string;
  packType: "FIXED" | "CHOOSE";
  /** Prendas del pack (suma de cantidades). */
  units: number;
  /** Etiquetas de cada prenda en orden («M / Negro»); vacío si faltan las tallas. */
  picks: string[];
  /** Nombre de cada prenda en el mismo orden que `picks`. */
  garments: string[];
  /** Solo «a elegir»: la elección que se manda a Core. */
  packChoice?: PackChoiceEntry[];
  /** Pack «a elegir» agregado sin elegir tallas (desde el buscador normal). */
  missingPicks?: boolean;
}

/** Una fila de la ventana «Tallas y colores»: una por prenda («1 de 2», «2 de 2»). */
export interface PackUnitRow {
  key: string;
  slot: number;
  productId: string;
  productName: string;
  /** 1…of */
  index: number;
  of: number;
  /** Variante fija (pack FIXED): se muestra sin selector. */
  fixed: { variantId: string; label: string } | null;
  /** Variantes permitidas (pack CHOOSE). */
  options: Array<{ variantId: string; label: string }>;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function packTypeOfView(pack: Pick<PackView, "packType">): "FIXED" | "CHOOSE" {
  return pack.packType === "CHOOSE" ? "CHOOSE" : "FIXED";
}

/** «M / Negro» con los atributos de la variante; «Único» si no tiene. */
export function variantLabel(attributes: Record<string, string> | null | undefined): string {
  const values = Object.values(attributes ?? {})
    .map((v) => String(v ?? "").trim())
    .filter(Boolean);
  return values.length ? values.join(" / ") : "Único";
}

/** Productos del pack con su cantidad. */
export function packParts(pack: PackView): Array<{ productId: string; productName: string; quantity: number }> {
  const parts = packTypeOfView(pack) === "CHOOSE" ? (pack.choiceComponents ?? []) : pack.components;
  return parts.map((p) => ({
    productId: p.productId,
    productName: p.productName,
    quantity: Math.max(1, Math.trunc(num(p.quantity))),
  }));
}

export function packUnits(pack: PackView): number {
  return packParts(pack).reduce((sum, p) => sum + p.quantity, 0);
}

/** Ahorro frente a comprar por separado; 0 si no conviene o no se sabe. */
export function packSavings(pack: PackView): number {
  const total = num(pack.componentsTotal);
  const saving = Math.round((total - num(pack.price)) * 100) / 100;
  return total > 0 && saving > 0 ? saving : 0;
}

/**
 * Packs completos disponibles en el almacén del pedido. Sin dato del almacén se usa el total;
 * `null` si logística no respondió (no se bloquea, la cotización vuelve a revisar el stock).
 */
export function packAvailable(pack: PackView, inventoryId: string): number | null {
  if (!pack.available) return null;
  const here = pack.available.byWarehouse?.find((w) => w.inventoryId === inventoryId);
  return here ? num(here.available) : inventoryId ? 0 : num(pack.available.total);
}

/** Producto del carrito que el pack incluye (etiqueta «Incluye su producto»). */
export function packIncludes(pack: PackView, productIds: ReadonlySet<string>): boolean {
  return packParts(pack).some((p) => productIds.has(p.productId.toLowerCase()));
}

/**
 * Caja «Packs de {tienda}»: hasta 4 packs activos y prendidos para el chat; primero los que
 * incluyen un producto del carrito o del anuncio.
 */
export function packsForBox(
  packs: PackView[],
  hiddenPackIds: readonly string[],
  productIds: ReadonlySet<string>,
  max = 4,
): Array<{ pack: PackView; includes: boolean }> {
  const hidden = new Set(hiddenPackIds.map((id) => id.toLowerCase()));
  return packs
    .filter((p) => p.active && !hidden.has(p.id.toLowerCase()))
    .filter((p) => !p.approvalStatus || p.approvalStatus === "APPROVED")
    .map((pack) => ({ pack, includes: packIncludes(pack, productIds) }))
    .sort((a, b) => Number(b.includes) - Number(a.includes) || a.pack.name.localeCompare(b.pack.name))
    .slice(0, max);
}

/** Filas de la ventana: una por prenda. */
export function packUnitRows(pack: PackView): PackUnitRow[] {
  if (packTypeOfView(pack) === "CHOOSE") {
    return (pack.choiceComponents ?? []).flatMap((c) => {
      const of = Math.max(1, Math.trunc(num(c.quantity)));
      const options = c.variants
        .filter((v) => v.active !== false)
        .map((v) => ({ variantId: v.variantId, label: variantLabel(v.attributeValues) }));
      return Array.from({ length: of }, (_, i) => ({
        key: `${c.slot}:${i}`,
        slot: c.slot,
        productId: c.productId,
        productName: c.productName,
        index: i + 1,
        of,
        fixed: null,
        options,
      }));
    });
  }
  return pack.components.flatMap((c, slot) => {
    const of = Math.max(1, Math.trunc(num(c.quantity)));
    const fixed = { variantId: c.variantId, label: variantLabel(c.attributeValues) };
    return Array.from({ length: of }, (_, i) => ({
      key: `${slot}:${i}`,
      slot,
      productId: c.productId,
      productName: c.productName,
      index: i + 1,
      of,
      fixed,
      options: [],
    }));
  });
}

/** Variante elegida de cada fila (la fija o la del selector). */
export function rowVariant(row: PackUnitRow, picks: Record<string, string>): string | null {
  return row.fixed?.variantId ?? picks[row.key] ?? null;
}

/**
 * Valida la elección: todas las prendas elegidas y stock suficiente sumando lo pedido por
 * variante (dos chompas M/Negro necesitan 2). `stock`: disponible por variante en el almacén;
 * sin dato no se bloquea. `packs`: cuántos packs se piden.
 */
export function packPickError(
  rows: PackUnitRow[],
  picks: Record<string, string>,
  stock: ReadonlyMap<string, number | null>,
  packs = 1,
): string | null {
  if (rows.some((r) => !rowVariant(r, picks))) return "Elige la talla y el color de cada prenda.";
  const need = new Map<string, { count: number; row: PackUnitRow }>();
  for (const row of rows) {
    const id = rowVariant(row, picks)!;
    const prev = need.get(id);
    need.set(id, { count: (prev?.count ?? 0) + packs, row: prev?.row ?? row });
  }
  for (const [id, { count, row }] of need) {
    const have = stock.get(id);
    if (have !== null && have !== undefined && count > have) {
      const label = row.fixed?.label ?? row.options.find((o) => o.variantId === id)?.label ?? "";
      return `No hay stock suficiente de ${row.productName}${label ? ` ${label}` : ""}.`;
    }
  }
  return null;
}

/** Datos del pack para la línea del carrito con la elección hecha. */
export function packInfoOf(pack: PackView, rows: PackUnitRow[], picks: Record<string, string>): CartPackInfo {
  const type = packTypeOfView(pack);
  const labels = rows.map((r) => {
    const id = rowVariant(r, picks);
    return r.fixed?.label ?? r.options.find((o) => o.variantId === id)?.label ?? "";
  });
  const info: CartPackInfo = {
    packId: pack.id,
    packType: type,
    units: rows.length,
    picks: labels,
    garments: rows.map((r) => r.productName),
  };
  if (type === "CHOOSE") {
    const bySlot = new Map<string, PackChoiceEntry>();
    for (const row of rows) {
      const variantId = rowVariant(row, picks)!;
      const key = `${row.slot}|${variantId}`;
      const prev = bySlot.get(key);
      bySlot.set(key, { slot: row.slot, variantId, quantity: (prev?.quantity ?? 0) + 1 });
    }
    info.packChoice = [...bySlot.values()];
  }
  return info;
}

/** Texto de la línea: «Pack: M / Negro · M / Beige · Único / Gris». */
export function packLineVariant(info: CartPackInfo): string {
  return info.picks.length ? `Pack: ${info.picks.join(" · ")}` : "Pack";
}

/** Línea del carrito de un pack (un pack = 1 línea de venta con su precio). */
export function packCartLine(
  pack: PackView,
  info: CartPackInfo,
  available: number | null,
  quantity = 1,
): CartLine {
  return {
    productVariantId: pack.variantId,
    productId: pack.id,
    name: pack.name,
    variant: packLineVariant(info),
    sku: pack.sku ?? "",
    imageUrl: pack.imageUrl ?? undefined,
    unitPrice: num(pack.price),
    quantity,
    // Sin dato de logística no se bloquea aquí: Core revisa el stock de cada prenda.
    stock: available ?? Number.MAX_SAFE_INTEGER,
    pack: info,
  };
}

/**
 * Agrega o cambia el pack en el carrito: una línea por pack. Misma elección suma una unidad;
 * otra elección la reemplaza (la vendedora la cambió).
 */
export function upsertPackLine(cart: CartLine[], line: CartLine): CartLine[] {
  const existing = cart.find((l) => l.productVariantId === line.productVariantId);
  if (!existing) return [...cart, line];
  const same =
    !existing.pack?.missingPicks && (existing.pack?.picks ?? []).join("|") === (line.pack?.picks ?? []).join("|");
  return cart.map((l) =>
    l === existing ? { ...line, quantity: same ? l.quantity + 1 : Math.max(1, l.quantity) } : l,
  );
}

/**
 * Líneas que son packs pero se agregaron desde el buscador normal: se marcan como pack
 * («a elegir» sin tallas → «Faltan tallas y colores»). Devuelve el mismo carrito si no cambia nada.
 */
export function markPackLines(cart: CartLine[], packs: PackView[]): CartLine[] {
  const byVariant = new Map(packs.map((p) => [p.variantId.toLowerCase(), p]));
  let changed = false;
  const next = cart.map((l) => {
    if (l.pack) return l;
    const pack = byVariant.get(l.productVariantId.toLowerCase());
    if (!pack) return l;
    changed = true;
    const rows = packUnitRows(pack);
    if (packTypeOfView(pack) === "FIXED") {
      const info = packInfoOf(pack, rows, {});
      return { ...l, variant: packLineVariant(info), pack: info };
    }
    return {
      ...l,
      variant: "Pack",
      pack: {
        packId: pack.id,
        packType: "CHOOSE" as const,
        units: rows.length,
        picks: [],
        garments: rows.map((r) => r.productName),
        missingPicks: true,
      },
    };
  });
  return changed ? next : cart;
}

/** Primer pack del carrito sin tallas; el CRM no deja cerrar la venta así. */
export function packWithoutPicks(cart: CartLine[]): CartLine | null {
  return cart.find((l) => l.pack?.packType === "CHOOSE" && (l.pack.missingPicks || !l.pack.packChoice?.length)) ?? null;
}

/** «Disponible» de la tabla de packs: los almacenes de la tienda; sin almacén propio, el total. */
export function packAvailableInStore(pack: PackView, storeId: string | null): number | null {
  if (!pack.available) return null;
  const mine = (pack.available.byWarehouse ?? []).filter((w) => storeId && w.storeId === storeId);
  return mine.length ? mine.reduce((sum, w) => sum + num(w.available), 0) : num(pack.available.total);
}

/** «Contiene»: «2× Chompa Alpaca (M / Negro)» (la variante solo si es fija). */
export function packContents(pack: PackView): string[] {
  if (packTypeOfView(pack) === "CHOOSE") {
    return (pack.choiceComponents ?? []).map((c) => `${c.quantity}× ${c.productName}`);
  }
  return pack.components.map((c) => {
    const label = variantLabel(c.attributeValues);
    return `${c.quantity}× ${c.productName}${label !== "Único" ? ` (${label})` : ""}`;
  });
}

/** Indicadores de la pestaña Packs (18.1). */
export function packKpis(
  packs: PackView[],
  hiddenPackIds: readonly string[],
  storeId: string | null,
): { inChat: number; total: number; biggest: number; incomplete: number } {
  const hidden = new Set(hiddenPackIds.map((id) => id.toLowerCase()));
  const active = packs.filter((p) => p.active);
  return {
    inChat: active.filter((p) => !hidden.has(p.id.toLowerCase())).length,
    total: active.length,
    biggest: active.reduce((max, p) => Math.max(max, packUnits(p)), 0),
    incomplete: active.filter((p) => packAvailableInStore(p, storeId) === 0).length,
  };
}
