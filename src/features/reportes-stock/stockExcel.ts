import type ExcelJSType from "exceljs";
import type { StockVariantRow } from "@/components/inventory/stockView";
import { compareTalla, parseProducto } from "./parseProducto";

export interface FilaStock {
  codigo: string;
  /** Raíz abreviada (FLARE → FL), como la columna CORTE del Excel de las vendedoras. */
  corte: string;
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

/**
 * Abreviatura del corte como en el Excel de las vendedoras: FLARE → FL, RECTO → RE, SKINNY → SK,
 * WIDE LEG → WL (dos palabras: sus iniciales). Si ya es corta (hasta 3 letras) se queda igual.
 */
export function abreviarCorte(raiz: string): string {
  const limpia = raiz.trim().toLocaleUpperCase("es");
  const palabras = limpia.split(/\s+/).filter(Boolean);
  if (palabras.length > 1) return palabras.map((p) => p[0]).join("");
  return limpia.length <= 3 ? limpia : limpia.slice(0, 2);
}

/** Una fila por variante (suma los almacenes ya filtrados), con el nombre separado en columnas. */
export function filasStock(variantes: StockVariantRow[]): FilaStock[] {
  return variantes
    .map((variante) => {
      const item = variante.first;
      const partes = parseProducto(item.productName, item.attributes, item.companySku || item.sku);
      return {
        codigo: item.companySku || item.sku || "",
        corte: abreviarCorte(partes.raiz),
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

const COLUMNAS_BUSQUEDA = [
  "CORTE",
  "MODELO",
  "TIPO",
  "COLOR",
  "TALLA",
  "STOCK",
  "CÓDIGO",
  "PRECIO",
] as const;
const PRIMERA_FILA = 8; // la tabla empieza en la fila 8 (encabezados en la 7), como el ejemplo

const valorTalla = (talla: string): string | number =>
  /^\d+$/.test(talla) ? Number(talla) : talla;

/**
 * Hoja «Stock» con búsqueda arriba. Los datos viven en la hoja oculta «Datos» y la tabla de abajo
 * muestra, con fórmulas, solo las filas que cumplen lo escrito en la fila 3 (vacío = todo).
 * Texto: «empieza por» (igual que el filtro avanzado). TALLA: igual. STOCK: número o con operador (>0, <=5).
 */
function construirHojaBusqueda(libro: ExcelJSType.Workbook, filas: FilaStock[]): void {
  const n = filas.length;
  const ultima = n + 1; // última fila de «Datos» (la fila 1 es el cero del acumulado)
  const hoja = libro.addWorksheet("Stock", {
    views: [{ state: "frozen", ySplit: 7, xSplit: 0, showGridLines: false }],
  });
  const datos = libro.addWorksheet("Datos", { state: "hidden" });

  // --- Hoja Datos: una fila por variante + columnas de apoyo ---
  datos.getCell("K1").value = 0;
  const celdasDatos = filas.map((fila) => [
    fila.corte,
    fila.modelo,
    fila.largo,
    fila.color,
    valorTalla(fila.talla),
    fila.disponible,
    fila.codigo,
    fila.precio,
    fila.raiz,
  ]);
  celdasDatos.forEach((valores, i) => {
    const r = i + 2;
    valores.forEach((valor, c) => {
      datos.getCell(r, c + 1).value = valor;
    });
  });
  const criterio = (columna: string, datosColumna: string, r: number) =>
    `OR(Stock!$${columna}$3="",LEFT(${datosColumna}${r},LEN(Stock!$${columna}$3))=Stock!$${columna}$3&"")`;
  datos.getCell("M1").value = {
    formula: 'IF(M3=0,"=",LEFT(Stock!$G$3&"",M3))',
    result: "",
  };
  datos.getCell("M2").value = {
    formula: 'IFERROR(VALUE(MID(Stock!$G$3&"",M3+1,10)),"")',
    result: "",
  };
  datos.getCell("M3").value = {
    formula:
      'IF(OR(LEFT(Stock!$G$3&"",2)=">=",LEFT(Stock!$G$3&"",2)="<=",LEFT(Stock!$G$3&"",2)="<>"),2,IF(OR(LEFT(Stock!$G$3&"",1)=">",LEFT(Stock!$G$3&"",1)="<",LEFT(Stock!$G$3&"",1)="="),1,0))',
    result: 0,
  };
  let acumulado = 0;
  for (let r = 2; r <= ultima; r++) {
    acumulado += 1;
    datos.getCell(r, 10).value = {
      formula:
        `--AND(OR(Stock!$B$3="",LEFT(A${r},LEN(Stock!$B$3))=Stock!$B$3&"",LEFT(I${r},LEN(Stock!$B$3))=Stock!$B$3&""),` +
        `${criterio("C", "B", r)},${criterio("D", "C", r)},${criterio("E", "D", r)},` +
        `OR(Stock!$F$3="",E${r}&""=Stock!$F$3&""),` +
        `IF(OR($M$1="",$M$2=""),TRUE,CHOOSE(MATCH($M$1,{">=","<=","<>",">","<","="},0),F${r}>=$M$2,F${r}<=$M$2,F${r}<>$M$2,F${r}>$M$2,F${r}<$M$2,F${r}=$M$2)))`,
      result: 1,
    };
    datos.getCell(r, 11).value = { formula: `K${r - 1}+J${r}`, result: acumulado };
  }
  // Listas desplegables (se puede escribir otra cosa: filtra por «empieza por»).
  const listas: Array<[string, string[]]> = [
    ["O", [...new Set(filas.map((f) => f.corte))]],
    ["P", [...new Set(filas.map((f) => f.modelo))]],
    ["Q", [...new Set(filas.map((f) => f.largo))]],
    ["R", [...new Set(filas.map((f) => f.color))]],
    ["S", [...new Set(filas.map((f) => f.talla))].sort(compareTalla)],
  ];
  const rangoLista: Record<string, string> = {};
  for (const [columna, valores] of listas) {
    const limpios = valores.filter(Boolean).sort((a, b) => a.localeCompare(b, "es"));
    const ordenados = columna === "S" ? valores.filter(Boolean) : limpios;
    ordenados.forEach((valor, i) => {
      datos.getCell(`${columna}${i + 1}`).value = columna === "S" ? valorTalla(valor) : valor;
    });
    rangoLista[columna] = `Datos!$${columna}$1:$${columna}$${Math.max(ordenados.length, 1)}`;
  }

  // --- Hoja Stock: encabezados, búsqueda, tabla ---
  hoja.getColumn(1).hidden = true;
  const anchos = [12, 16, 8, 26, 9, 10, 20, 12];
  anchos.forEach((ancho, i) => {
    hoja.getColumn(i + 2).width = ancho;
  });
  hoja.getRow(2).height = 24;
  hoja.getRow(3).height = 26;
  const bordeFino = { style: "thin" as const, color: { argb: "FFC4B5FD" } };
  COLUMNAS_BUSQUEDA.slice(0, 6).forEach((titulo, i) => {
    const encabezado = hoja.getCell(2, i + 2);
    encabezado.value = titulo;
    encabezado.font = ENCABEZADO;
    encabezado.alignment = { horizontal: "center", vertical: "middle" };
    encabezado.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
    const entrada = hoja.getCell(3, i + 2);
    entrada.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF9C3" } };
    entrada.alignment = { horizontal: "center", vertical: "middle" };
    entrada.border = { top: bordeFino, left: bordeFino, bottom: bordeFino, right: bordeFino };
    const lista = rangoLista[["O", "P", "Q", "R", "S"][i]];
    if (lista)
      entrada.dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [lista],
        showErrorMessage: false,
      };
  });
  hoja.getCell("B1").value =
    "Escribe en las celdas amarillas para filtrar (se actualiza solo). Borra para ver todo.";
  hoja.getCell("B1").font = { italic: true, color: { argb: "FF6B7280" } };
  hoja.getCell("B4").value =
    "Texto: empieza por lo escrito (FL, LUCIA, AZUL). TALLA: exacta. STOCK: número o con signo (>0, <=5).";
  hoja.getCell("B4").font = { italic: true, size: 9, color: { argb: "FF6B7280" } };
  hoja.getCell("B5").value = {
    formula: `"Mostrando "&Datos!$K$${ultima}&" de ${n} variantes"`,
    result: `Mostrando ${n} de ${n} variantes`,
  };
  hoja.getCell("B5").font = { bold: true, color: { argb: AZUL } };

  COLUMNAS_BUSQUEDA.forEach((titulo, i) => {
    const encabezado = hoja.getCell(PRIMERA_FILA - 1, i + 2);
    encabezado.value = titulo;
    encabezado.font = ENCABEZADO;
    encabezado.alignment = { horizontal: "center", vertical: "middle" };
    encabezado.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  });
  const letrasDatos = ["A", "B", "C", "D", "E", "F", "G", "H"];
  const letrasHoja = ["B", "C", "D", "E", "F", "G", "H", "I"];
  filas.forEach((_, i) => {
    const r = PRIMERA_FILA + i;
    hoja.getCell(`A${r}`).value = {
      formula: `IF(ROWS(A$${PRIMERA_FILA}:A${r})>Datos!$K$${ultima},"",MATCH(ROWS(A$${PRIMERA_FILA}:A${r})-1,Datos!$K$1:$K$${ultima},1)+1)`,
      result: i + 2,
    };
    letrasDatos.forEach((letraDatos, c) => {
      const celda = hoja.getCell(`${letrasHoja[c]}${r}`);
      celda.value = {
        formula: `IF($A${r}="","",INDEX(Datos!${letraDatos}$1:${letraDatos}$${ultima},$A${r}))`,
        result: celdasDatos[i][c] as string | number,
      };
      celda.alignment = { horizontal: c === 3 || c === 6 ? "left" : "center" };
    });
    hoja.getCell(`I${r}`).numFmt = '"S/" #,##0.00';
  });
  if (n > 0)
    hoja.addConditionalFormatting({
      ref: `G${PRIMERA_FILA}:G${PRIMERA_FILA + n - 1}`,
      rules: [
        {
          type: "expression",
          formulae: [`AND(G${PRIMERA_FILA}<>"",G${PRIMERA_FILA}<=0)`],
          priority: 1,
          style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFEE2E2" } } },
        },
      ],
    });
  // Protección: solo se pueden escribir las celdas amarillas (B3:G3).
  // Sin contraseña (se quita desde Revisar > Desproteger hoja), pero no se puede
  // ordenar, filtrar, borrar filas ni pisar las fórmulas por accidente.
  for (let c = 2; c <= 7; c++) hoja.getCell(3, c).protection = { locked: false };
  // En ExcelJS true = permitido, false = prohibido.
  const proteccion = {
    objects: true,
    scenarios: true,
    sort: false,
    autoFilter: false,
    insertRows: false,
    insertColumns: false,
    deleteRows: false,
    deleteColumns: false,
    formatCells: false,
    selectLockedCells: true,
    selectUnlockedCells: true,
    formatColumns: true,
    formatRows: true,
  };
  // protect() arma el modelo al instante (la promesa solo se resuelve); no hace falta esperar.
  void hoja.protect("", proteccion);
  void datos.protect("", proteccion);
  libro.calcProperties = { fullCalcOnLoad: true };
}

/**
 * Libro de stock para las vendedoras.
 * Hoja «Stock»: mismas columnas y orden que el Excel de stock de las vendedoras
 * (CORTE, MODELO, TIPO, COLOR, TALLA, STOCK) más CÓDIGO y PRECIO al final.
 * La búsqueda está arriba (fila 3) y filtra al escribir con fórmulas: sin macros, Excel 2007 o más nuevo.
 * Hoja «Tallas por modelo»: una fila por modelo/largo/color y una columna por talla con lo disponible, para ofrecer otra opción.
 */
export function construirLibroStock(
  ExcelJS: typeof ExcelJSType,
  filas: FilaStock[],
): ExcelJSType.Workbook {
  const libro = new ExcelJS.Workbook();

  construirHojaBusqueda(libro, filas);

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
