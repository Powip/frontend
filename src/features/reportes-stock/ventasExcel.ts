import type ExcelJSType from "exceljs";
import { compareTalla } from "./parseProducto";
import {
  detalleVentas,
  type LineaVendida,
  rankingColoresDeModelo,
  rankingLargos,
  rankingModelos,
} from "./ventasPorProducto";

const AZUL = "FF4C2FB5";

function encabezado(fila: ExcelJSType.Row) {
  fila.font = { bold: true, color: { argb: "FFFFFFFF" } };
  fila.alignment = { horizontal: "center", vertical: "middle" };
  fila.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
}

/** Libro de ventas por producto: modelos, largos, colores por modelo y detalle filtrable por columna. */
export function construirLibroVentas(
  ExcelJS: typeof ExcelJSType,
  lineas: LineaVendida[],
  conMontos = true,
): ExcelJSType.Workbook {
  const libro = new ExcelJS.Workbook();
  const MONTO = '"S/" #,##0.00';
  const sinMonto = <T extends { key: string }>(columnas: T[]) =>
    conMontos ? columnas : columnas.filter((c) => c.key !== "monto");

  const ranking = (nombre: string, primera: string, filas: ReturnType<typeof rankingModelos>) => {
    const hoja = libro.addWorksheet(nombre, { views: [{ state: "frozen", ySplit: 1 }] });
    hoja.columns = sinMonto([
      { header: primera, key: "clave", width: 26 },
      { header: "Unidades", key: "unidades", width: 12 },
      { header: "Monto", key: "monto", width: 14, style: { numFmt: MONTO } },
      { header: "% de unidades", key: "porcentaje", width: 14, style: { numFmt: "0.0" } },
    ]);
    encabezado(hoja.getRow(1));
    for (const fila of filas) {
      const nueva = hoja.addRow(fila);
      if (fila.sinDato) nueva.font = { italic: true, color: { argb: "FF6B7280" } };
    }
    hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: conMontos ? 4 : 3 } };
  };
  ranking("Modelos", "Modelo", rankingModelos(lineas));
  ranking("Largo de pierna", "Largo", rankingLargos(lineas));

  const colores = libro.addWorksheet("Colores por modelo", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  colores.columns = sinMonto([
    { header: "Modelo", key: "modelo", width: 24 },
    { header: "Color", key: "color", width: 18 },
    { header: "Unidades", key: "unidades", width: 12 },
    { header: "Monto", key: "monto", width: 14, style: { numFmt: MONTO } },
    { header: "% del modelo", key: "porcentaje", width: 14, style: { numFmt: "0.0" } },
  ]);
  encabezado(colores.getRow(1));
  for (const modelo of rankingModelos(lineas)) {
    for (const fila of rankingColoresDeModelo(lineas, modelo.clave))
      colores.addRow({ modelo: modelo.clave, ...fila, color: fila.clave });
  }
  colores.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: conMontos ? 5 : 4 } };

  const detalle = libro.addWorksheet("Detalle", { views: [{ state: "frozen", ySplit: 1 }] });
  detalle.columns = sinMonto([
    { header: "Raíz", key: "raiz", width: 14 },
    { header: "Modelo", key: "modelo", width: 16 },
    { header: "Largo", key: "largo", width: 8 },
    { header: "Color", key: "color", width: 16 },
    { header: "Talla", key: "talla", width: 8 },
    { header: "Unidades", key: "unidades", width: 12 },
    { header: "Monto", key: "monto", width: 14, style: { numFmt: MONTO } },
  ]);
  encabezado(detalle.getRow(1));
  const ordenadas = detalleVentas(lineas).sort(
    (a, b) =>
      a.raiz.localeCompare(b.raiz, "es") ||
      a.modelo.localeCompare(b.modelo, "es") ||
      a.largo.localeCompare(b.largo, "es") ||
      a.color.localeCompare(b.color, "es") ||
      compareTalla(a.talla, b.talla),
  );
  for (const fila of ordenadas) detalle.addRow(fila);
  detalle.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: conMontos ? 7 : 6 } };
  return libro;
}

export async function libroVentasBuffer(
  lineas: LineaVendida[],
  conMontos = true,
): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import("exceljs");
  return (await construirLibroVentas(ExcelJS, lineas, conMontos).xlsx.writeBuffer()) as ArrayBuffer;
}
