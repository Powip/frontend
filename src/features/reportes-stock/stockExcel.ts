import type ExcelJSType from "exceljs";
import type { StockVariantRow } from "@/components/inventory/stockView";
import { compareTalla, parseProducto } from "./parseProducto";

export interface FilaStock {
  codigo: string;
  raiz: string;
  modelo: string;
  largo: string;
  color: string;
  talla: string;
  nombre: string;
  disponible: number;
  fisico: number;
  reservado: number;
  precio: number;
}

/** Una fila por variante (suma los almacenes ya filtrados), con el nombre separado en columnas. */
export function filasStock(variantes: StockVariantRow[]): FilaStock[] {
  return variantes
    .map((variante) => {
      const item = variante.first;
      const partes = parseProducto(item.productName, item.attributes);
      return {
        codigo: item.companySku || item.sku || "",
        raiz: partes.raiz,
        modelo: partes.modelo,
        largo: partes.largo,
        color: partes.color,
        talla: partes.talla,
        nombre: item.productName,
        disponible: variante.available,
        fisico: variante.physical,
        reservado: variante.reserved,
        precio: Number(item.priceVta ?? item.price ?? 0) || 0,
      };
    })
    .sort(
      (a, b) =>
        a.raiz.localeCompare(b.raiz, "es") ||
        a.modelo.localeCompare(b.modelo, "es") ||
        a.largo.localeCompare(b.largo, "es") ||
        a.color.localeCompare(b.color, "es") ||
        compareTalla(a.talla, b.talla) ||
        a.codigo.localeCompare(b.codigo, "es"),
    );
}

const AZUL = "FF4C2FB5"; // azul persa del brandbook
const ENCABEZADO = { bold: true, color: { argb: "FFFFFFFF" } } as const;

function estilarEncabezado(fila: ExcelJSType.Row) {
  fila.font = ENCABEZADO;
  fila.alignment = { horizontal: "center", vertical: "middle" };
  fila.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
}

/**
 * Libro de stock para las vendedoras.
 * Hoja «Stock»: una fila por variante, filtros en cada columna y encabezado fijo.
 * Hoja «Tallas por modelo»: una fila por modelo/largo/color y una columna por talla con lo disponible, para ofrecer otra opción.
 */
export function construirLibroStock(
  ExcelJS: typeof ExcelJSType,
  filas: FilaStock[],
): ExcelJSType.Workbook {
  const libro = new ExcelJS.Workbook();

  const hoja = libro.addWorksheet("Stock", { views: [{ state: "frozen", ySplit: 1 }] });
  hoja.columns = [
    { header: "Código", key: "codigo", width: 18 },
    { header: "Raíz", key: "raiz", width: 14 },
    { header: "Modelo", key: "modelo", width: 16 },
    { header: "Largo", key: "largo", width: 8 },
    { header: "Color", key: "color", width: 16 },
    { header: "Talla", key: "talla", width: 8 },
    { header: "Stock disponible", key: "disponible", width: 16 },
    { header: "Físico", key: "fisico", width: 10 },
    { header: "Reservado", key: "reservado", width: 12 },
    { header: "Precio", key: "precio", width: 12, style: { numFmt: '"S/" #,##0.00' } },
    { header: "Nombre completo", key: "nombre", width: 34 },
  ];
  estilarEncabezado(hoja.getRow(1));
  for (const fila of filas) hoja.addRow(fila);
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: hoja.columns.length } };
  // Talla como texto: «26» y «S» se filtran igual.
  hoja.getColumn("talla").alignment = { horizontal: "center" };
  hoja.getColumn("largo").alignment = { horizontal: "center" };

  const tallas = [...new Set(filas.map((fila) => fila.talla).filter(Boolean))].sort(compareTalla);
  const matriz = libro.addWorksheet("Tallas por modelo", {
    views: [{ state: "frozen", ySplit: 1, xSplit: 4 }],
  });
  matriz.columns = [
    { header: "Raíz", key: "raiz", width: 14 },
    { header: "Modelo", key: "modelo", width: 16 },
    { header: "Largo", key: "largo", width: 8 },
    { header: "Color", key: "color", width: 16 },
    ...tallas.map((talla) => ({ header: talla, key: `t_${talla}`, width: 7 })),
    { header: "Total", key: "total", width: 9 },
  ];
  estilarEncabezado(matriz.getRow(1));
  const grupos = new Map<string, { base: FilaStock; porTalla: Map<string, number> }>();
  for (const fila of filas) {
    const clave = [fila.raiz, fila.modelo, fila.largo, fila.color].join("|");
    const grupo = grupos.get(clave) ?? { base: fila, porTalla: new Map<string, number>() };
    grupo.porTalla.set(fila.talla, (grupo.porTalla.get(fila.talla) ?? 0) + fila.disponible);
    grupos.set(clave, grupo);
  }
  for (const { base, porTalla } of grupos.values()) {
    const valores: Record<string, string | number> = {
      raiz: base.raiz,
      modelo: base.modelo,
      largo: base.largo,
      color: base.color,
    };
    let total = 0;
    for (const talla of tallas) {
      const cantidad = porTalla.get(talla);
      if (cantidad !== undefined) {
        valores[`t_${talla}`] = cantidad;
        total += cantidad;
      }
    }
    valores.total = total;
    matriz.addRow(valores);
  }
  matriz.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: matriz.columns.length },
  };

  // Sin stock en rojo, para que se vea qué no ofrecer.
  const rojo = {
    type: "pattern" as const,
    pattern: "solid" as const,
    fgColor: { argb: "FFFEE2E2" },
  };
  hoja.eachRow((fila, numero) => {
    if (numero > 1 && Number(fila.getCell("disponible").value) <= 0)
      fila.getCell("disponible").fill = rojo;
  });
  matriz.eachRow((fila, numero) => {
    if (numero === 1) return;
    for (let columna = 5; columna < 5 + tallas.length; columna++) {
      const celda = fila.getCell(columna);
      if (typeof celda.value === "number" && celda.value <= 0) celda.fill = rojo;
    }
  });
  return libro;
}

export async function libroStockBuffer(filas: FilaStock[]): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import("exceljs");
  return (await construirLibroStock(ExcelJS, filas).xlsx.writeBuffer()) as ArrayBuffer;
}
