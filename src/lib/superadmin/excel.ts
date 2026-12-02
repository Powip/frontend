import { buildReportWorkbook, type CellValue, downloadWorkbook, type SheetColumn } from "@/lib/reports/excel";
import { hoyLima } from "./fechas";

// FEAT-37 — Excel de una tabla del superadmin: hoja «Filtros» con lo que se ve en pantalla y una hoja con las filas.

export async function descargarTabla({
  titulo,
  filtros,
  hoja,
  columnas,
  filas,
}: {
  titulo: string;
  filtros: Array<[string, string]>;
  hoja: string;
  columnas: SheetColumn[];
  filas: Array<Record<string, CellValue>>;
}): Promise<void> {
  const libro = buildReportWorkbook({
    title: titulo,
    filters: filtros,
    generatedAt: new Date(),
    sheets: [{ name: hoja, columns: columnas, rows: filas }],
  });
  await downloadWorkbook(libro, `${titulo}-${hoyLima()}`);
}
