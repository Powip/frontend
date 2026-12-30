import type { CierreDiaSinCosto } from "@/interfaces/ICierreDia";
import { formatCurrency } from "./cierreDiaUtils";

/** Avisa que en los días que se ven se vendió algo sin costo: el costo y el margen neto están incompletos. */
export function CcCierreDiaCostNotice({ records }: { records: Array<{ date: string; sinCosto?: CierreDiaSinCosto }> }) {
  const incomplete = records.filter((record) => record.sinCosto);
  if (incomplete.length === 0) return null;
  const sold = incomplete.reduce((sum, record) => sum + (record.sinCosto?.ingreso ?? 0), 0);
  return (
    <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
      Falta el costo de productos vendidos por {formatCurrency(sold)}. No está sumado en el costo, así que el margen real es menor
      que el que se muestra{incomplete.length > 1 ? ` (${incomplete.length} días)` : ""}. Regístralo en la ficha del producto.
    </p>
  );
}
