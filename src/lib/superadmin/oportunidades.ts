import type { CellValue, SheetColumn } from "@/lib/reports/excel";
import type { EstadoAddOn, InsightsAddOn, InsightsRow } from "./types";

// FEAT-37 T4-2 — el Excel `addons_por_negocio` de la pestaña «Oportunidades» (tanda-4-diseno §8.6). Desde T5-1 la red,
// las listas y las oportunidades llegan calculadas en `network` de `admin/insights`; acá solo queda pasar a filas de la
// hoja los pares (fila que paga × add-on a la venta) que manda el backend.

/** Un add-on de una fila que paga, ya resuelto: la fila de Clientes y su add-on de `row.addOns`. */
export interface ParAddOn {
  row: InsightsRow;
  item: InsightsAddOn;
}

export const COLUMNAS_EXCEL: SheetColumn[] = [
  { header: "Empresa", key: "empresa", width: 32 },
  { header: "Add-on", key: "addon", width: 26 },
  { header: "Contratado", key: "contratado", width: 12 },
  { header: "Cobro", key: "cobro", width: 12 },
  { header: "Lo usa", key: "loUsa", width: 10 },
  { header: "Uso real", key: "usoReal", width: 22 },
  { header: "Ingreso por mes", key: "ingreso", width: 16, numFmt: '"S/" #,##0.00' },
];

const COBRO: Partial<Record<EstadoAddOn, string>> = { CONTRATADO: "Cobrado", SIN_COBRAR: "Sin cobrar" };

/** Una fila por cliente que paga y por add-on que se muestra: lo que tiene, si se cobra y si lo usa. */
export function filasExcel(pares: ParAddOn[]): Array<Record<string, CellValue>> {
  return pares.map(({ row, item }) => ({
    empresa: row.name,
    addon: item.label,
    contratado: item.owned ? "Sí" : "No",
    cobro: COBRO[item.status] ?? "—",
    loUsa: item.usage === null ? "—" : item.usage > 0 ? "Sí" : "No",
    usoReal: item.usageText,
    ingreso: item.monthlyIncome,
  }));
}
