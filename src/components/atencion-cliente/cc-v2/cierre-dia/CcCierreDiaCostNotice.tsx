import type { CierreDiaSinCosto } from "@/interfaces/ICierreDia";
import { formatCurrency } from "./cierreDiaUtils";

/** Avisa que en los días que se ven se vendió algo sin costo (o con costo 0): el costo y el margen neto están incompletos. */
export function CcCierreDiaCostNotice({ records }: { records: Array<{ date: string; sinCosto?: CierreDiaSinCosto }> }) {
  const incomplete = records.filter((record) => record.sinCosto);
  if (incomplete.length === 0) return null;
  const sold = incomplete.reduce((sum, record) => sum + (record.sinCosto?.ingreso ?? 0), 0);
  const unread = incomplete.some((record) => record.sinCosto?.noLeido);
  return (
    <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
      {unread ? "No se pudieron leer los costos de" : "Falta el costo (o está en 0) de"} productos vendidos por {formatCurrency(sold)}. No está sumado en el costo, así que el margen real es menor
      que el que se muestra{incomplete.length > 1 ? ` (${incomplete.length} días)` : ""}. {unread
        ? "Vuelve a cargar la página en unos minutos; si sigue igual, tu rol no puede ver los costos."
        : "Regístralo en la ficha del producto. Si es un pack, su costo todavía no se calcula aquí."}
    </p>
  );
}
