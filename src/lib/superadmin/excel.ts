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

/** Igual que descargarTabla, con varias hojas (p. ej. «Tiendas» y «Pedidos» de una pre-liquidación). */
export async function descargarHojas({
  titulo,
  filtros,
  hojas,
}: {
  titulo: string;
  filtros: Array<[string, string]>;
  hojas: Array<{ hoja: string; columnas: SheetColumn[]; filas: Array<Record<string, CellValue>> }>;
}): Promise<void> {
  const libro = buildReportWorkbook({
    title: titulo,
    filters: filtros,
    generatedAt: new Date(),
    sheets: hojas.map((h) => ({ name: h.hoja, columns: h.columnas, rows: h.filas })),
  });
  await downloadWorkbook(libro, `${titulo}-${hoyLima()}`);
}
