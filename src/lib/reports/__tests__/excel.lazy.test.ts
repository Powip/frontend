/**
 * @jest-environment node
 */
// ExcelJS pesa ~250 kB comprimido y solo hace falta al exportar: abrir un reporte no lo descarga.

const mockLoad = jest.fn();
jest.mock("exceljs", () => {
  mockLoad();
  return jest.requireActual("exceljs");
});

const SPEC = { title: "Prueba", filters: [["Almacén", "Central"]] as Array<[string, string]>, sheets: [{ name: "Datos", columns: [{ header: "SKU", key: "sku" }], rows: [{ sku: "A-1" }] }] };

it("abrir los reportes no descarga ExcelJS; armar el libro, sí", async () => {
  await Promise.all([
    import("../excel"), import("../stockReport"), import("../kardex"), import("../periodClose"), import("../purchasesReport"), import("../expiry"),
  ]);
  expect(mockLoad).not.toHaveBeenCalled();

  const { buildReportWorkbook } = await import("../excel");
  const workbook = await buildReportWorkbook(SPEC);
  expect(mockLoad).toHaveBeenCalledTimes(1);
  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Filtros", "Datos"]);
});

it("downloadWorkbook espera al libro y, si no se pudo armar, devuelve el error a la pantalla", async () => {
  const { downloadWorkbook } = await import("../excel");
  const failed = Promise.reject(new Error("Loading chunk 42 failed"));
  failed.catch(() => undefined);
  await expect(downloadWorkbook(failed, "reporte")).rejects.toThrow("Loading chunk 42 failed");
});
