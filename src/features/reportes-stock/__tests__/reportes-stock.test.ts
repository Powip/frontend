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
    expect((hoja as unknown as { sheetProtection?: object }).sheetProtection).toMatchObject({
      sheet: true,
    });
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

describe("nombres reales de Verach (Shopify) y aprobados", () => {
  const parte = (n: string, a?: Record<string, unknown>, sku?: string) => {
    const p = parseProducto(n, a, sku);
    return [p.raiz, p.modelo, p.largo, p.color, p.talla];
  };
  const attrs = { Color: "Celeste oscuro", Talla: "40", Tiro: "Regular" };

  it("nombre de Shopify del inventario: corte y modelo al derecho, sin guion", () => {
    expect(parte("Lucía – Flare Jeans", attrs)).toEqual([
      "FLARE",
      "LUCIA",
      "",
      "CELESTE OSCURO",
      "40",
    ]);
    expect(parte("Talys – Flare Jeans", attrs)[0]).toBe("FLARE");
    expect(parte("Kelsie – Jeans Recto", attrs).slice(0, 2)).toEqual(["RECTO", "KELSIE"]);
    expect(parte("Melsie – Skinny Jeans", attrs).slice(0, 2)).toEqual(["SKINNY", "MELSIE"]);
    expect(parte("Ale – Wide Leg / Palazzo Jeans", attrs).slice(0, 2)).toEqual(["WIDE LEG", "ALE"]);
    expect(parte("Emma – Wide Leg Jeans", attrs).slice(0, 2)).toEqual(["WIDE LEG", "EMMA"]);
  });
  it("nombres aprobados por la clienta dan lo mismo", () => {
    expect(parte("FLARE LUCIA LP-A", attrs)).toEqual([
      "FLARE",
      "LUCIA",
      "A",
      "CELESTE OSCURO",
      "40",
    ]);
    expect(parte("FLARE TALYS LP-B").slice(0, 3)).toEqual(["FLARE", "TALYS", "B"]);
    expect(parte("RECTO KELSIE LP-A").slice(0, 3)).toEqual(["RECTO", "KELSIE", "A"]);
    expect(parte("SKINNY MELSIE LP-B").slice(0, 3)).toEqual(["SKINNY", "MELSIE", "B"]);
    expect(parte("WIDE LEG ALE LP-B").slice(0, 3)).toEqual(["WIDE LEG", "ALE", "B"]);
    expect(parte("WIDE LEG EMA LP-A").slice(0, 3)).toEqual(["WIDE LEG", "EMA", "A"]);
    expect(parte("FLARE LUCIA (A) AZUL 34")).toEqual(["FLARE", "LUCIA", "A", "AZUL", "34"]);
  });
  it("EMMA y EMA siguen siendo modelos distintos", () => {
    expect(parte("Emma – Wide Leg Jeans")[1]).not.toBe(parte("WIDE LEG EMA LP-A")[1]);
  });
  it("modelo Shopify y aprobado suman en el mismo modelo", () => {
    const a = parseProducto("Lucía – Flare Jeans", attrs);
    const b = parseProducto("FLARE LUCIA LP-A", attrs);
    expect(a.modeloCompleto).toBe(b.modeloCompleto);
  });
  it("conserva la Ñ", () => {
    expect(parseProducto("Ñusta – Flare Jeans").modelo).toBe("ÑUSTA");
    expect(parseProducto("FLARE PEÑA LP-A").modelo).toBe("PEÑA");
  });
  it("opcion1/opcion2 solo en nombres de Shopify con guion", () => {
    const opc = { opcion1: "Celeste oscuro", opcion2: "40", opcion3: "Regular" };
    expect(parte("Lucía – Flare Jeans", opc)).toEqual([
      "FLARE",
      "LUCIA",
      "",
      "CELESTE OSCURO",
      "40",
    ]);
    expect(parte("Polo Aura", opc)[3]).toBe("");
  });
  it("nombre de venta con la variante pegada y el tiro afuera", () => {
    expect(
      parte("Lucía – Flare Jeans - Celeste focalizado / 34 / Regular", undefined, "FL/B/CF34"),
    ).toEqual(["FLARE", "LUCIA", "B", "CELESTE FOCALIZADO", "34"]);
    expect(parte("Ale – Wide Leg / Palazzo Jeans - Moka vintage / 34", undefined, "S/SKU")).toEqual(
      ["WIDE LEG", "ALE", "", "MOKA VINTAGE", "34"],
    );
    expect(
      parte("Kelsie – Jeans Recto - Azulino focalizado / 34 / Regular", undefined, "RK/B/AZF34"),
    ).toEqual(["RECTO", "KELSIE", "B", "AZULINO FOCALIZADO", "34"]);
    expect(
      parte("Kelsie – Jeans Recto - Negro / 34 / Regular", undefined, "VJ-KEL-NEGRO-34-R"),
    ).toEqual(["RECTO", "KELSIE", "", "NEGRO", "34"]);
  });
  it("con atributos, los atributos mandan sobre la variante pegada", () => {
    expect(
      parte(
        "Lucía – Flare Jeans - Celeste / 34 / Regular",
        { Color: "Azul", Talla: "36" },
        "FL/A/A36",
      ),
    ).toEqual(["FLARE", "LUCIA", "A", "AZUL", "36"]);
  });
  it("guion sin corte conocido no se da vuelta ni deja el guion suelto", () => {
    const p = parseProducto("Mia – Camisa Lino", { Color: "Rojo", Talla: "M" });
    expect(p.raiz).toBe("MIA");
    expect(p.modelo).toBe("CAMISA LINO");
  });
  it("abreviatura del corte: WIDE LEG → WL como en el Excel de las vendedoras", () => {
    expect(["FLARE", "RECTO", "SKINNY", "WIDE LEG"].map(abreviarCorte)).toEqual([
      "FL",
      "RE",
      "SK",
      "WL",
    ]);
  });
  it("ventas: lo viejo (Shopify) y lo nuevo (aprobado) suman en un solo modelo", () => {
    const lineas = lineasVendidas([
      {
        status: "CONFIRMADO",
        items: [
          {
            sku: "FL/B/CF34",
            productName: "Lucía – Flare Jeans - Celeste / 34 / Regular",
            quantity: 2,
            subtotal: 200,
          },
          { sku: "X", productName: "FLARE LUCIA LP-B CELESTE 36", quantity: 1, subtotal: 100 },
        ],
      },
    ]);
    expect(rankingModelos(lineas)).toEqual([
      expect.objectContaining({ clave: "FLARE LUCIA", unidades: 3 }),
    ]);
    expect(rankingLargos(lineas)).toEqual([
      expect.objectContaining({ clave: "LP-B", unidades: 3 }),
    ]);
  });
  it("largo de pierna: fila «Sin largo en el nombre» al final y % sobre todas las unidades", () => {
    const ped = [
      {
        status: "CONFIRMADO",
        items: [
          { productName: "FLARE LUCIA LP-B AZUL 26", quantity: 4, subtotal: 400 },
          {
            productName: "Ale – Wide Leg / Palazzo Jeans - Moka vintage / 34",
            sku: "S/SKU",
            quantity: 17,
            subtotal: 1700,
          },
        ],
      },
    ];
    const filas = rankingLargos(lineasVendidas(ped));
    expect(filas.map((f) => [f.clave, f.unidades, f.porcentaje])).toEqual([
      ["LP-B", 4, 19],
      ["Sin largo en el nombre", 17, 81],
    ]);
    expect(filas[1].sinDato).toBe(true);
    // aunque tenga más unidades va última; el monto se suma
    expect(filas[1].monto).toBe(1700);
    // Excel: misma fila en la hoja «Largo de pierna»
    const libro = construirLibroVentas(ExcelJS, lineasVendidas(ped), true);
    const hoja = libro.getWorksheet("Largo de pierna");
    expect(hoja?.getRow(3).getCell(1).value).toBe("Sin largo en el nombre");
    expect(hoja?.getRow(3).getCell(2).value).toBe(17);
  });
  it("largo de pierna: si ninguna línea tiene largo no hay filas (queda el mensaje vacío)", () => {
    const ped = [
      {
        status: "CONFIRMADO",
        items: [{ productName: "Camiseta Básica", quantity: 3, subtotal: 30 }],
      },
    ];
    expect(rankingLargos(lineasVendidas(ped))).toEqual([]);
  });
  it("Excel de ventas sin montos no trae la columna Monto", () => {
    const lineas = lineasVendidas(pedidos);
    const libro = construirLibroVentas(ExcelJS, lineas, false);
    for (const hoja of libro.worksheets) {
      const encabezados = (hoja.getRow(1).values as unknown[]).filter(Boolean);
      expect(encabezados).not.toContain("Monto");
    }
    expect(
      construirLibroVentas(ExcelJS, lineas).getWorksheet("Modelos")?.getRow(1).values,
    ).toContain("Monto");
  });
});

describe("nombres aprobados en Shopify: color y talla (12 nombres)", () => {
  const MODELOS: Array<[string, string, string]> = [
    ["FLARE LUCIA", "FLARE", "LUCIA"],
    ["FLARE TALYS", "FLARE", "TALYS"],
    ["RECTO KELSIE", "RECTO", "KELSIE"],
    ["SKINNY MELSIE", "SKINNY", "MELSIE"],
    ["WIDE LEG ALE", "WIDE LEG", "ALE"],
    ["WIDE LEG EMA", "WIDE LEG", "EMA"],
  ];
  const CASOS = MODELOS.flatMap(([base, raiz, modelo]) =>
    (["A", "B"] as const).map((lp) => ({ nombre: `${base} LP-${lp}`, raiz, modelo, lp })),
  );
  const salida: string[] = [];
  const dato = (n: string, a?: Record<string, unknown>) => {
    const p = parseProducto(n, a);
    return [p.raiz, p.modelo, p.largo, p.color, p.talla];
  };

  it.each(CASOS)("venta $nombre: « - Color / talla / Regular» y sin tiro", (c) => {
    const esperado = [c.raiz, c.modelo, c.lp, "CELESTE FOCALIZADO", "34"];
    expect(dato(`${c.nombre} - Celeste focalizado / 34 / Regular`)).toEqual(esperado);
    expect(dato(`${c.nombre} - Celeste focalizado / 34`)).toEqual(esperado);
    salida.push(
      `venta   ${c.nombre} - Celeste focalizado / 34 / Regular => ${esperado.join(" | ")}`,
    );
  });

  it.each(CASOS)("inventario $nombre: atributos Color/Talla/Tiro y opcion1/2/3", (c) => {
    const esperado = [c.raiz, c.modelo, c.lp, "CELESTE FOCALIZADO", "34"];
    expect(dato(c.nombre, { Color: "Celeste focalizado", Talla: "34", Tiro: "Regular" })).toEqual(
      esperado,
    );
    expect(
      dato(c.nombre, { opcion1: "Celeste focalizado", opcion2: "34", opcion3: "Regular" }),
    ).toEqual(esperado);
    salida.push(`inventario ${c.nombre} {opcion1/2/3} => ${esperado.join(" | ")}`);
  });

  it("casos del reporte de la coordinadora", () => {
    expect(dato("FLARE LUCIA LP-A - Celeste focalizado / 34 / Regular").slice(3)).toEqual([
      "CELESTE FOCALIZADO",
      "34",
    ]);
    expect(dato("WIDE LEG EMA LP-B - Azul / 38 / Regular").slice(3)).toEqual(["AZUL", "38"]);
    expect(dato("WIDE LEG ALE LP-A - Verde olivo vintage / 34").slice(3)).toEqual([
      "VERDE OLIVO VINTAGE",
      "34",
    ]);
    expect(
      dato("RECTO KELSIE LP-A", { opcion1: "Celeste oscuro", opcion2: "40", opcion3: "Regular" }),
    ).toEqual(["RECTO", "KELSIE", "A", "CELESTE OSCURO", "40"]);
  });

  it("no cambia lo que ya funcionaba", () => {
    expect(dato("FLARE LUCIA LP-A AZUL 26")).toEqual(["FLARE", "LUCIA", "A", "AZUL", "26"]);
    expect(dato("FLARE LUCIA (A) AZUL 34")).toEqual(["FLARE", "LUCIA", "A", "AZUL", "34"]);
    expect(dato("Polo Aura · Blanco · M").slice(3)).toEqual(["BLANCO", "M"]);
    expect(dato("FLARE LUCIA LP-A", { Color: "Negro", Talla: "28" }).slice(3)).toEqual([
      "NEGRO",
      "28",
    ]);
  });

  it("ventas de punta a punta: nombre viejo y nuevo suman en un modelo y en un color", () => {
    const lineas = lineasVendidas([
      {
        status: "CONFIRMADO",
        items: [
          {
            sku: "V1",
            productName: "Lucía – Flare Jeans - Celeste focalizado / 34 / Regular",
            quantity: 2,
            subtotal: 200,
          },
          {
            sku: "V2",
            productName: "FLARE LUCIA LP-B - Celeste focalizado / 36 / Regular",
            quantity: 3,
            subtotal: 300,
          },
        ],
      },
    ]);
    const modelos = rankingModelos(lineas);
    expect(modelos).toHaveLength(1);
    expect(modelos[0]).toMatchObject({ clave: "FLARE LUCIA", unidades: 5, monto: 500 });
    const colores = rankingColoresDeModelo(lineas, "FLARE LUCIA");
    expect(colores).toHaveLength(1);
    expect(colores[0]).toMatchObject({ clave: "CELESTE FOCALIZADO", unidades: 5 });
    salida.push(`modelos: ${JSON.stringify(modelos)}`, `colores: ${JSON.stringify(colores)}`);
  });

  afterAll(() => {
    process.stdout.write(`\n${salida.join("\n")}\n`);
  });
});
