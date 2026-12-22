/** @jest-environment node */
import * as excel from "@/lib/reports/excel";
import { descargarCierre, descargarMovimientos } from "../codExcel";
import { cierre, movimientos } from "./fixtures";

const bajar = jest.spyOn(excel, "downloadWorkbook").mockResolvedValue(undefined as never);
const libro = async () => await bajar.mock.calls.at(-1)?.[0] as ReturnType<typeof excel.buildReportWorkbook>;
const textos = async () => {
  const salida: string[] = [];
  (await libro()).eachSheet((hoja) => hoja.eachRow((fila) => fila.eachCell((c) => salida.push(String(c.value)))));
  return salida;
};
const base = { periodo: "22/12/2026", tienda: "Todas", publicidad: 100, bruto: 600, neto: 500 };

describe("Excel de Gestión COD", () => {
  it("Movimientos trae el detalle, las asesoras y las tiendas", async () => {
    await descargarMovimientos({
      datos: movimientos(), periodo: "22/12/2026", tienda: "Todas",
      detalle: [{ numero: "ORD-1", tienda: "KUNCA", cliente: "Rosa", telefono: "953448082", ingresoAt: "2026-12-22T15:00:00.000Z", estado: "Confirmado", asesora: "Nicol", confirmadoPor: "Nicol", confirmadoAt: "2026-12-22T16:00:00.000Z", operacion: "enRuta", intentos: 1, productos: "1 × Casaca", upsell: 0, total: 150, pagado: 30 }],
    });
    expect((await libro()).worksheets.map((h) => h.name)).toEqual(["Filtros", "Detalle por pedido", "Por asesora", "Por tienda"]);
    expect(await textos()).toEqual(expect.arrayContaining(["ORD-1", "En ruta", "Anthuane Díaz", "KUNCA"]));
  });
  it("Cierre sin acceso a Finanzas no lleva costos, publicidad ni margen", async () => {
    await descargarCierre({ datos: cierre(), ...base });
    expect(await textos()).toEqual(expect.arrayContaining(["Costo de producto", "Margen neto", "Costo"]));
    await descargarCierre({ datos: cierre({ verCostos: false, costo: null }), ...base });
    expect((await textos()).join("|")).not.toMatch(/Costo|Margen|Publicidad/);
  });
});
