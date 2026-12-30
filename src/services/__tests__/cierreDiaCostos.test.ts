/** Costo de lo vendido en el Cierre del Día: promedio de Inventario, si no el costo escrito al crear, si no «sin costo». */
import axiosAuth from "@/lib/axiosAuth";
import { getCierreDiaClosingData } from "../cierreDiaProductosService";
import { getPedidosCC, getUpsellRecords } from "../atencionClienteService";
import { getVariantCosts } from "../purchasesService";
import { getInventoryRules } from "../warehousesService";
import { toEffectiveRecord } from "@/components/atencion-cliente/cc-v2/cierre-dia/cierreDiaUtils";
import type { CierreDiaRecord } from "@/interfaces/ICierreDia";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock("../atencionClienteService", () => ({ getPedidosCC: jest.fn(), getUpsellRecords: jest.fn() }));
jest.mock("../purchasesService", () => ({ getVariantCosts: jest.fn() }));
jest.mock("../warehousesService", () => ({ getInventoryRules: jest.fn() }));

const post = jest.mocked(axiosAuth.post);
const item = (id: string, subtotal: number, quantity = 1) => ({ productVariantId: id, productName: id, sku: id, quantity, subtotal: String(subtotal) });
const order = (items: ReturnType<typeof item>[], extra = {}) => ({
  id: "o1", orderNumber: "o1", commercialStage: "SALE", currency: "PEN", status: "ENTREGADO",
  grandTotal: String(items.reduce((sum, i) => sum + Number(i.subtotal), 0)),
  created_at: "2026-10-03T15:00:00Z", updated_at: "2026-10-03T15:00:00Z", items,
  commercialLead: { receivedAt: "2026-10-03T15:00:00Z", confirmedAt: "2026-10-03T15:00:00Z", confirmationBasis: "SELLER" },
  ...extra,
});
const averages = (values: Record<string, number>) =>
  jest.mocked(getVariantCosts).mockImplementation(async (ids) => ids.map((id) => ({ variantId: id, averageCost: values[id] ?? null })));
const catalog = (rows: Array<{ id: string; priceBase: string; priceVta: string }>) =>
  post.mockImplementation(async (_url, body) => ({ data: rows.filter((row) => (body as { ids: string[] }).ids.includes(row.id)) }));
const load = () => getCierreDiaClosingData("store", "2026-10-03T05:00:00Z", "2026-10-04T04:59:59.999Z");
const orders = (...list: ReturnType<typeof order>[]) => jest.mocked(getPedidosCC).mockResolvedValue({ data: list, totalPages: 1 } as never);

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getUpsellRecords).mockResolvedValue({ items: [] } as never);
  jest.mocked(getInventoryRules).mockResolvedValue({ igvAffected: true } as never);
  averages({});
  catalog([]);
});

it("el promedio (sin IGV) se compara con IGV, como el ingreso; el costo escrito va tal cual", async () => {
  orders(order([item("a", 236, 2), item("b", 79)]));
  averages({ a: 50 });
  catalog([{ id: "b", priceBase: "36.10", priceVta: "79.00" }]);
  const { rows, totals, byDay } = await load();
  expect(rows.find((row) => row.sku === "a")).toMatchObject({ costo: 118, margen: 118, pctMargen: 50 });
  expect(rows.find((row) => row.sku === "b")).toMatchObject({ costo: 36.1 });
  expect(totals.costo).toBeCloseTo(154.1);
  expect(byDay[0]).toMatchObject({ costo: 154.1, sinCosto: { productos: 0, ingreso: 0 } });
  // El catálogo solo se pide por lo que no tiene promedio, en una llamada.
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][1]).toMatchObject({ ids: ["b"] });
});

it("empresa no afecta al IGV: el promedio va sin sumarle nada", async () => {
  jest.mocked(getInventoryRules).mockResolvedValue({ igvAffected: false } as never);
  orders(order([item("a", 100)]));
  averages({ a: 50 });
  expect((await load()).rows[0]).toMatchObject({ costo: 50, margen: 50 });
});

it("sin promedio ni costo escrito creíble: «sin costo», sin margen, y los totales lo avisan", async () => {
  orders(order([item("a", 118), item("cero", 79), item("copiado", 50)]));
  averages({ a: 50 });
  catalog([{ id: "cero", priceBase: "0.00", priceVta: "79.00" }, { id: "copiado", priceBase: "50.00", priceVta: "50.00" }]);
  const { rows, totals, byDay } = await load();
  for (const sku of ["cero", "copiado"]) expect(rows.find((row) => row.sku === sku)).toMatchObject({ costo: null, margen: null, pctMargen: null });
  // El margen total sale solo de lo que tiene costo: 118 − 59 sobre 118, no sobre 247.
  expect(totals).toMatchObject({ ingreso: 247, costo: 59, margen: 59, pctMargen: 50, sinCosto: { productos: 2, ingreso: 129 } });
  expect(byDay[0]).toMatchObject({ costo: 59, sinCosto: { productos: 2, ingreso: 129 } });
});

it("si nada tiene costo, el total tampoco muestra margen", async () => {
  orders(order([item("cero", 79)]));
  expect((await load()).totals).toMatchObject({ costo: null, margen: null, pctMargen: null });
});

it("lo que no se vendió no necesita costo: no se cuenta como «sin costo»", async () => {
  orders(order([item("x", 79)], { status: "ANULADO" }));
  const { rows, totals } = await load();
  expect(rows[0]).toMatchObject({ costo: 0, margen: 0 });
  expect(totals.sinCosto).toEqual({ productos: 0, ingreso: 0 });
});

it("un rol que no lee promedios (403) sigue viendo el costo escrito", async () => {
  jest.mocked(getVariantCosts).mockRejectedValue({ response: { status: 403 } });
  orders(order([item("b", 79)]));
  catalog([{ id: "b", priceBase: "36.10", priceVta: "79.00" }]);
  expect((await load()).rows[0]).toMatchObject({ costo: 36.1 });
});

it("si falla la lectura de costos, el embudo sigue y todo queda «sin costo»: no se mezcla con otro dato", async () => {
  jest.mocked(getVariantCosts).mockRejectedValue({ response: { status: 503 } });
  orders(order([item("b", 79)]));
  catalog([{ id: "b", priceBase: "36.10", priceVta: "79.00" }]);
  const { rows, byDay } = await load();
  expect(rows[0].costo).toBeNull();
  expect(byDay[0]).toMatchObject({ entregado: 1, ingreso: 79, sinCosto: { productos: 1, ingreso: 79, noLeido: true } });
});

it("si falla solo el catálogo, conserva los promedios ya leídos y marca el resto como no leído", async () => {
  orders(order([item("a", 118), item("b", 79)]));
  averages({ a: 50 });
  post.mockRejectedValue(new Error("503"));
  const { rows, totals } = await load();
  expect(rows.find((row) => row.sku === "a")).toMatchObject({ costo: 59, margen: 59 });
  expect(rows.find((row) => row.sku === "b")).toMatchObject({ costo: null, margen: null });
  expect(totals).toMatchObject({ costo: 59, margen: 59, sinCosto: { productos: 1, ingreso: 79, noLeido: true } });
});

it("un promedio guardado en 0 es 0, no el costo escrito: no muestra margen y se avisa", async () => {
  orders(order([item("cero", 79), item("a", 118)]));
  averages({ cero: 0, a: 50 });
  catalog([{ id: "cero", priceBase: "36.10", priceVta: "79.00" }]);
  const { rows, totals, byDay } = await load();
  expect(rows.find((row) => row.sku === "cero")).toMatchObject({ costo: 0, margen: null, pctMargen: null });
  expect(totals).toMatchObject({ costo: 59, margen: 59, pctMargen: 50, sinCosto: { productos: 1, ingreso: 79 } });
  expect(totals.sinCosto?.noLeido).toBeUndefined();
  expect(byDay[0].sinCosto).toMatchObject({ productos: 1, ingreso: 79 });
  expect(post).not.toHaveBeenCalled();
});

it("si todo lo vendido tiene promedio 0, el total es 0 y sin margen", async () => {
  orders(order([item("cero", 79)]));
  averages({ cero: 0 });
  expect((await load()).totals).toMatchObject({ costo: 0, margen: null, pctMargen: null });
});

describe("toEffectiveRecord: aviso de costo incompleto", () => {
  const sinCosto = { productos: 1, ingreso: 79 };
  const funnel = { porConfirmar: 0, contactado: 0, noContesta: 0, confirmado: 1, despachado: 0, entregado: 0, anulado: 0 };
  const auto = { ...funnel, date: "2026-10-03", ingreso: 100, costo: 10, upsells: 0, pedidosIngresados: 1, sinCosto };
  const manual = { ...funnel, storeId: "s", date: "2026-10-03", ingreso: 100, costo: 10 } as CierreDiaRecord;

  it("lo lleva el día automático y el guardado con ese mismo costo; no el corregido a mano", () => {
    expect(toEffectiveRecord("s", auto.date, null, auto)?.sinCosto).toEqual(sinCosto);
    expect(toEffectiveRecord("s", auto.date, manual, auto)?.sinCosto).toEqual(sinCosto);
    expect(toEffectiveRecord("s", auto.date, { ...manual, costo: 45 }, auto)?.sinCosto).toBeUndefined();
  });
});
