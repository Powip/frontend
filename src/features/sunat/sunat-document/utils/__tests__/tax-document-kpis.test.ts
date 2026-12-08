import type { TaxDocumentRow } from "../../types/tax-document-row";
import { expandPrepaymentRows } from "../prepayment-report";
import { computeTaxDocumentKpis, filterRowsByIssuerRuc } from "../tax-document-kpis";

const NOW = new Date("2026-11-15T15:00:00");
const A = "20111111111";
const B = "20222222222";

function row(
  id: string,
  document?: { ruc: string; status: string; total: number; createdAt?: string },
): TaxDocumentRow {
  return {
    sale: { id, grandTotal: document?.total ?? 50 },
    ...(document
      ? {
          taxDocument: {
            id: `doc-${id}`,
            rucIssuer: document.ruc,
            cdrStatus: document.status,
            createdAt: document.createdAt ?? "2026-11-15T10:00:00",
            taxDocumentPayload: { totals: { grandTotal: document.total } },
          },
        }
      : {}),
  } as unknown as TaxDocumentRow;
}

const rows = [
  row("1", { ruc: A, status: "ACCEPTED", total: 158 }),
  row("2", { ruc: B, status: "ACCEPTED", total: 122.1 }),
  row("3", { ruc: B, status: "REJECTED", total: 99 }),
  row("4", { ruc: B, status: "ACCEPTED", total: 40, createdAt: "2026-11-02T10:00:00" }),
  row("5"),
  row("6"),
];

describe("filterRowsByIssuerRuc", () => {
  it("sin RUC devuelve todas las filas", () => {
    expect(filterRowsByIssuerRuc(rows, undefined)).toHaveLength(6);
  });

  it("deja los comprobantes de ese RUC y las ventas aún sin comprobante", () => {
    const ids = filterRowsByIssuerRuc(rows, B).map((item) => item.sale.id);

    expect(ids).toEqual(["2", "3", "4", "5", "6"]);
  });

  it("con «Facturar con», una venta sin comprobante sólo aparece en el RUC que la factura", () => {
    const billingRucOf = (item: TaxDocumentRow) =>
      ({ "5": A, "6": B } as Record<string, string>)[item.sale.id];

    expect(filterRowsByIssuerRuc(rows, A, billingRucOf).map((item) => item.sale.id)).toEqual([
      "1",
      "5",
    ]);
    expect(filterRowsByIssuerRuc(rows, B, billingRucOf).map((item) => item.sale.id)).toEqual([
      "2",
      "3",
      "4",
      "6",
    ]);
  });

  it("una venta ya emitida se filtra por el RUC de su comprobante, no por «Facturar con»", () => {
    const billingRucOf = () => B;

    expect(filterRowsByIssuerRuc(rows, A, billingRucOf).map((item) => item.sale.id)).toEqual([
      "1",
    ]);
  });
});

describe("computeTaxDocumentKpis", () => {
  it("con todos los RUC suma todo", () => {
    expect(computeTaxDocumentKpis(rows, NOW)).toEqual({
      emitidosHoy: 2,
      pendientes: 2,
      rechazados: 1,
      facturadoMes: 158 + 122.1 + 40,
    });
  });

  it("con un RUC filtrado no mezcla lo facturado ni lo rechazado por otro RUC", () => {
    expect(computeTaxDocumentKpis(filterRowsByIssuerRuc(rows, A), NOW)).toEqual({
      emitidosHoy: 1,
      pendientes: 2,
      rechazados: 0,
      facturadoMes: 158,
    });
    expect(computeTaxDocumentKpis(filterRowsByIssuerRuc(rows, B), NOW)).toEqual({
      emitidosHoy: 1,
      pendientes: 2,
      rechazados: 1,
      facturadoMes: 122.1 + 40,
    });
  });
});

describe("anticipos y filtro por RUC", () => {
  const anticipo = (id: string, ruc: string, total: number, status = "ACCEPTED") => ({
    id,
    rucIssuer: ruc,
    cdrStatus: status,
    createdAt: "2026-11-10T10:00:00",
    taxDocumentPayload: { isPrepayment: true, totals: { grandTotal: total } },
  });
  const withAnticipos = (base: TaxDocumentRow, ...list: ReturnType<typeof anticipo>[]) =>
    ({ ...base, prepayments: list }) as unknown as TaxDocumentRow;
  const sales = [
    withAnticipos(row("solo-a"), anticipo("a1", A, 118)),
    withAnticipos(row("solo-b"), anticipo("b1", B, 80)),
    withAnticipos(row("rechazado-a"), anticipo("a2", A, 95, "REJECTED")),
    withAnticipos(
      row("final-a", { ruc: A, status: "ACCEPTED", total: 236 }),
      anticipo("a3", A, 118),
    ),
  ];
  const ids = (ruc?: string) => filterRowsByIssuerRuc(sales, ruc).map((item) => item.sale.id);

  it("no muestra ventas con anticipo vigente de otro RUC, y no pierde ninguna", () => {
    expect(ids(A)).toEqual(["solo-a", "rechazado-a", "final-a"]);
    // El rechazado de A no ata la venta: B todavía puede facturarla, sin ver ese anticipo.
    expect(ids(B)).toEqual(["solo-b", "rechazado-a"]);
    expect(filterRowsByIssuerRuc(sales, B)[1].prepayments).toEqual([]);
    expect(ids()).toHaveLength(4);
  });

  it("el total del mes de cada RUC suma solo sus anticipos y cuadra con «Todos»", () => {
    const total = (ruc?: string) => computeTaxDocumentKpis(sales, NOW, ruc).facturadoMes;

    expect(total(A)).toBe(118 + 236 + 118);
    expect(total(B)).toBe(80);
    expect(total(A) + total(B)).toBe(total());
  });

  it("cuenta el anticipo de un RUC aunque el comprobante final sea de otro", () => {
    const mixed = [
      withAnticipos(row("mixta", { ruc: B, status: "ACCEPTED", total: 50 }), anticipo("a4", A, 30)),
    ];

    expect(computeTaxDocumentKpis(mixed, NOW, A).facturadoMes).toBe(30);
    expect(computeTaxDocumentKpis(mixed, NOW, B).facturadoMes).toBe(50);
  });

  it("Reportes: cada anticipo expandido queda solo en su RUC", () => {
    const books = (ruc: string) =>
      filterRowsByIssuerRuc(expandPrepaymentRows(sales), ruc)
        .map((item) => item.taxDocument?.id)
        .filter(Boolean);

    expect(books(A)).toEqual(["a1", "a2", "a3", "doc-final-a"]);
    expect(books(B)).toEqual(["b1"]);
  });
});
