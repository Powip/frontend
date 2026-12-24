/** @jest-environment node */
import ExcelJS from "exceljs";
import type { StockVariantRow } from "@/components/inventory/stockView";
import { compareTalla, parseProducto } from "../parseProducto";
import { abreviarCorte, construirLibroStock, filasStock } from "../stockExcel";
import { construirLibroVentas } from "../ventasExcel";
import {
  detalleVentas,
  lineasVendidas,
  rankingColoresDeModelo,
  rankingLargos,
  rankingModelos,
  valoresDe,
} from "../ventasPorProducto";

const pedidos = [
  {
    status: "CONFIRMADO",
    items: [
      { sku: "A1", productName: "FLARE LUCIA LP-A AZUL 26", quantity: 3, subtotal: 300 },
      { sku: "A2", productName: "FLARE LUCIA LP-B AZUL 28", quantity: 1, subtotal: 110 },
      { sku: "A3", productName: "FLARE LUCIA LP-A NEGRO 26", quantity: 2, subtotal: 200 },
    ],
  },
  {
    status: "ENTREGADO",
    items: [
      { sku: "B1", productName: "RECTO MARTA LP-B AZUL CLARO 30", quantity: 4, subtotal: 400 },
      {
        sku: "G1",
        productName: "FLARE LUCIA LP-A AZUL 26",
        quantity: 1,
        subtotal: 0,
        isGift: true,
      },
    ],
  },
  {
    status: "ANULADO",
    items: [{ sku: "A1", productName: "FLARE LUCIA LP-A AZUL 26", quantity: 50, subtotal: 5000 }],
  },
];

describe("parseProducto", () => {
  it("separa «FLARE LUCIA LP-A AZUL 26»", () => {
    expect(parseProducto("FLARE LUCIA LP-A AZUL 26")).toEqual({
      raiz: "FLARE",
      modelo: "LUCIA",
      largo: "A",
      color: "AZUL",
      talla: "26",
      modeloCompleto: "FLARE LUCIA",
    });
  });
  it("acepta colores de dos palabras y minúsculas", () => {
    const p = parseProducto("recto marta lp-b azul claro 30");
    expect([p.raiz, p.modelo, p.largo, p.color, p.talla]).toEqual([
      "RECTO",
      "MARTA",
      "B",
      "AZUL CLARO",
      "30",
    ]);
  });
  it("usa color y talla de la variante cuando el nombre no los trae", () => {
    const p = parseProducto("FLARE LUCIA LP-A", { Color: "Negro", Talla: "28" });
    expect([p.color, p.talla, p.largo]).toEqual(["NEGRO", "28", "A"]);
  });
  it("los atributos mandan sobre el nombre y se ignora «Default Title»", () => {
    expect(parseProducto("FLARE LUCIA LP-A AZUL 26", { Color: "Rojo" }).color).toBe("ROJO");
    expect(parseProducto("FLARE LUCIA LP-A", { Title: "Default Title" }).color).toBe("");
  });
  it("sin largo no inventa columnas", () => {
    const p = parseProducto("POLO BASICO");
    expect([p.raiz, p.modelo, p.largo, p.color, p.talla]).toEqual(["POLO", "BASICO", "", "", ""]);
  });
  it("nombres de Shopify con separadores y atributo «Variante»", () => {
    const a = parseProducto("Polo Aura · Blanco · M");
    expect([a.modeloCompleto, a.color, a.talla]).toEqual(["POLO AURA", "BLANCO", "M"]);
    const b = parseProducto("Jean Slim Hombre Azul / 30");
    expect([b.modeloCompleto, b.talla]).toEqual(["JEAN SLIM HOMBRE AZUL", "30"]);
    const c = parseProducto("Casaca Rompevientos", { Variante: "Negro / L" });
    expect([c.modeloCompleto, c.color, c.talla]).toEqual(["CASACA ROMPEVIENTOS", "NEGRO", "L"]);
    const d = parseProducto("Jean Slim Hombre", { Variante: "Azul · 32" });
    expect([d.color, d.talla]).toEqual(["AZUL", "32"]);
  });

  it("ordena tallas en su orden natural", () => {
    expect(["M", "30", "26", "S", "XL", "28"].sort(compareTalla)).toEqual([
      "26",
      "28",
      "30",
      "S",
      "M",
      "XL",
    ]);
  });
});

describe("ventas por producto", () => {
  const lineas = lineasVendidas(pedidos);
  it("no cuenta anulados ni regalos", () => {
    expect(lineas.reduce((s, l) => s + l.unidades, 0)).toBe(10);
  });
  it("modelo más vendido primero", () => {
    expect(rankingModelos(lineas).map((f) => [f.clave, f.unidades])).toEqual([
      ["FLARE LUCIA", 6],
      ["RECTO MARTA", 4],
    ]);
    expect(rankingModelos(lineas)[0].porcentaje).toBeCloseTo(60);
  });
  it("largo de pierna más vendido", () => {
    expect(rankingLargos(lineas).map((f) => [f.clave, f.unidades])).toEqual([
      ["LP-B", 5],
      ["LP-A", 5],
    ]); // empate: gana el de mayor monto
  });
  it("colores de un modelo", () => {
    expect(
      rankingColoresDeModelo(lineas, "FLARE LUCIA").map((f) => [f.clave, f.unidades, f.monto]),
    ).toEqual([
      ["AZUL", 4, 410],
      ["NEGRO", 2, 200],
    ]);
  });
  it("detalle filtrable por columna", () => {
    expect(detalleVentas(lineas, { color: "AZUL", largo: "A" })).toHaveLength(1);
    expect(detalleVentas(lineas, { talla: "26" }).reduce((s, f) => s + f.unidades, 0)).toBe(5);
    expect(valoresDe(lineas, "talla")).toEqual(["26", "28", "30"]);
  });
});

const variante = (
  id: string,
  name: string,
  available: number,
  price = 100,
  sku = id,
): StockVariantRow => {
  const first = {
    variantId: id,
    inventoryItemId: id,
    productName: name,
    sku,
    companySku: sku,
    price,
    priceVta: price,
    availableStock: available,
    physicalStock: available + 1,
    reservedStock: 1,
    attributes: {},
    productId: "p",
    inventoryId: "i",
    inventoryName: "Principal",
    storeId: "s",
  };
  return {
    variantId: id,
    first,
    positions: [first],
    byInventory: new Map(),
    physical: available + 1,
    reserved: 1,
    available,
    minStock: 0,
    status: "normal",
  } as unknown as StockVariantRow;
};

describe("Excel de stock", () => {
  const filas = filasStock([
    variante("v3", "FLARE LUCIA LP-A AZUL 28", 0),
    variante("v1", "FLARE LUCIA LP-A AZUL 26", 7, 129.9, "FLU-A-AZ-26"),
    variante("v2", "FLARE LUCIA LP-B NEGRO 26", 2),
  ]);
  it("columnas separadas y ordenadas", () => {
    expect(filas[0]).toMatchObject({
      codigo: "FLU-A-AZ-26",
      raiz: "FLARE",
      modelo: "LUCIA",
      largo: "A",
      color: "AZUL",
      talla: "26",
      disponible: 7,
      precio: 129.9,
    });
    expect(filas.map((f) => f.talla)).toEqual(["26", "28", "26"]);
    expect(filas[0].corte).toBe("FL");
  });
  it("el libro tiene el formato del Excel de las vendedoras y matriz de tallas", async () => {
    const buffer = await construirLibroStock(ExcelJS, filas).xlsx.writeBuffer();
    const leido = new ExcelJS.Workbook();
    await leido.xlsx.load(buffer as ArrayBuffer);
    const hoja = leido.getWorksheet("Stock");
    if (!hoja) throw new Error("falta hoja Stock");
    expect(hoja.getRow(2).values).toEqual([
      undefined,
      undefined,
      "CORTE",
      "MODELO",
      "TIPO",
      "COLOR",
      "TALLA",
      "STOCK",
    ]);
    expect(hoja.getRow(7).values).toEqual([
      undefined,
      undefined,
      "CORTE",
      "MODELO",
      "TIPO",
      "COLOR",
      "TALLA",
      "STOCK",
      "CÓDIGO",
      "PRECIO",
    ]);
    expect(hoja.views[0]).toMatchObject({ state: "frozen", ySplit: 7 });
    expect(hoja.getCell("B8").value).toMatchObject({ result: "FL" });
    expect(hoja.getCell("H8").value).toMatchObject({ result: "FLU-A-AZ-26" });
    expect(hoja.getCell("I8").value).toMatchObject({ result: 129.9 });
    expect(hoja.getCell("B3").dataValidation).toBeTruthy();
    // protegida: no se ordena ni se pisan fórmulas; solo B3:G3 se escribe
    expect((hoja as unknown as { sheetProtection?: object }).sheetProtection).toMatchObject({ sheet: true });
    expect(hoja.autoFilter).toBeFalsy();
    expect(hoja.getCell("G3").protection).toMatchObject({ locked: false });
    expect(hoja.getCell("B8").protection?.locked).not.toBe(false);
    // sin macros: el libro se arma como .xlsx y la búsqueda son fórmulas
    expect(leido.getWorksheet("Datos")?.state).toBe("hidden");
    const matriz = leido.getWorksheet("Tallas por modelo");
    if (!matriz) throw new Error("falta hoja matriz");
    expect(matriz.getRow(1).values).toEqual([
      undefined,
      "Raíz",
      "Modelo",
      "Largo",
      "Color",
      "26",
      "28",
      "Total",
    ]);
    expect(matriz.getRow(2).getCell(5).value).toBe(7);
    expect(matriz.getRow(2).getCell(6).value).toBe(0);
  });
  it("abreviatura de la raíz", () => {
    expect([
      abreviarCorte("FLARE"),
      abreviarCorte("RE"),
      abreviarCorte("MOM"),
      abreviarCorte(""),
    ]).toEqual(["FL", "RE", "MOM", ""]);
  });
  it("el libro de ventas trae cuatro hojas", () => {
    expect(
      construirLibroVentas(ExcelJS, lineasVendidas(pedidos)).worksheets.map((h) => h.name),
    ).toEqual(["Modelos", "Largo de pierna", "Colores por modelo", "Detalle"]);
  });
});
