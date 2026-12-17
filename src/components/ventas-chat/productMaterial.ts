import type { Material, Sheet } from "@/types/crmContent";
import type { MaterialKindAll } from "./ContentLib";

/**
 * Ficha de venta del producto en esa tienda (v16, capítulo 16): primero la de la
 * tienda; si no hay, la de «Todas las tiendas». Sin ficha no hay material.
 */
export function sheetForProduct(sheets: Sheet[], productId: string, storeId: string | null): Sheet | null {
  const id = productId.toLowerCase();
  const mine = sheets.filter((s) => (s.coreProductId ?? "").toLowerCase() === id);
  return mine.find((s) => storeId && s.storeId === storeId) ?? mine.find((s) => !s.storeId) ?? null;
}

const KIND_LABEL: Record<MaterialKindAll, [string, string]> = {
  photo: ["foto", "fotos"],
  video: ["video", "videos"],
  testimony: ["testimonio", "testimonios"],
  sizes: ["tabla de medidas", "tablas de medidas"],
  audio: ["audio", "audios"],
  pdf: ["PDF", "PDF"],
  link: ["enlace", "enlaces"],
};

/** «3 fotos · 1 video»: cuánto material hay de cada tipo, sin contar métodos de pago. */
export function materialSummary(items: Material[]): string {
  const counts = new Map<string, number>();
  for (const m of items) if (!m.payment) counts.set(m.kind, (counts.get(m.kind) ?? 0) + 1);
  const known = Object.keys(KIND_LABEL) as MaterialKindAll[];
  const other = [...counts.entries()].filter(([k]) => !(known as string[]).includes(k)).reduce((a, [, n]) => a + n, 0);
  const parts = known
    .filter((k) => counts.get(k))
    .map((k) => {
      const n = counts.get(k) ?? 0;
      return `${n} ${KIND_LABEL[k][n === 1 ? 0 : 1]}`;
    });
  if (other) parts.push(`${other} ${other === 1 ? "otro" : "otros"}`);
  return parts.join(" · ");
}

export function materialCount(sheet: Sheet | null): number {
  return sheet ? sheet.materials.filter((m) => !m.payment).length : 0;
}
