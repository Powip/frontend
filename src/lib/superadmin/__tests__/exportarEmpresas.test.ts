/**
 * Tests: el Excel de Empresas (FEAT-37 T6-2a), sacado de `ClientesView` para que el Dashboard baje el mismo archivo. Pide
 * al servidor TODO lo filtrado (`page_size=all`) con los filtros recibidos y llama a `descargarTabla` con las columnas de
 * siempre; el teléfono de la empresa (si el dueño no tiene) sale de `GET /company`. Datos inventados.
 */
import { toast } from "sonner";
import type { AdminInsights, ParamsClientes } from "@/lib/superadmin/types";
import { descargarTabla } from "@/lib/superadmin/excel";
import { exportarEmpresas } from "@/lib/superadmin/exportarEmpresas";
import { getClientesPagina } from "@/services/superadminListas";
import { getSuperadminCompanies } from "@/services/superadminService";
import { clienteAdmin, conteos, fila, insights, usuario } from "@/app/superadmin/__tests__/fixtures/insights";

jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@/services/superadminListas", () => ({ getClientesPagina: jest.fn() }));
jest.mock("@/services/superadminService", () => ({ getSuperadminCompanies: jest.fn() }));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

const SIN_FILTROS: ParamsClientes = { page: 1, pageSize: "all", filtro: null, uso: null, exentas: false, q: "", sort: null, dir: "desc" };

/** Lo que devuelve el servidor con `page_size=all`: c1 con dueño sin teléfono, c2 en mora, u9 pagó sin empresa. */
function todo(): AdminInsights & { meta: { page: number; page_size: "all"; total: number } } {
  const datos = insights({
    rows: [
      fila("c1", { owner: usuario("u1", { companyId: "c1", phoneNumber: null }), client: clienteAdmin("u1") }),
      fila("c2", { owner: usuario("u2", { companyId: "c2" }), client: clienteAdmin("u2", { state: "OVERDUE", mrr: 0 }), state: "OVERDUE" }),
      fila("user:u9", { client: clienteAdmin("u9", { mrr: 129 }), state: "PAYING", paidWithoutCompany: true }),
    ],
    filterCounts: conteos(),
  });
  return { ...datos, meta: { page: 1, page_size: "all", total: 3 } };
}

const llamada = () => (descargarTabla as jest.Mock).mock.calls.at(-1)[0];
const filasExcel = () => llamada().filas as Record<string, unknown>[];

beforeEach(() => {
  (getClientesPagina as jest.Mock).mockReset().mockResolvedValue(todo());
  (getSuperadminCompanies as jest.Mock).mockReset().mockResolvedValue([{ id: "c1", name: "Empresa c1", phone: "011111111" }]);
  (descargarTabla as jest.Mock).mockClear();
  (toast.error as jest.Mock).mockClear();
});

describe("exportarEmpresas", () => {
  it("pide pageSize «all» con los filtros recibidos y nombra los filtros como la pantalla", async () => {
    await exportarEmpresas({ filtro: "pagan", uso: "fria", exentas: true, q: "kun", sort: "mrr", dir: "asc" });
    expect(getClientesPagina).toHaveBeenCalledWith({ ...SIN_FILTROS, filtro: "pagan", uso: "fria", exentas: true, q: "kun", sort: "mrr", dir: "asc" });
    expect(llamada().filtros).toEqual([
      ["Estado", "Activos"],
      ["Uso", "Fría"],
      ["Solo exentas", "Sí"],
      ["Búsqueda", "kun"],
    ]);
  });

  it("sin nada pide todo, sin filtros ni orden (el «Exportar» del Dashboard)", async () => {
    await exportarEmpresas({});
    expect(getClientesPagina).toHaveBeenCalledWith(SIN_FILTROS);
    expect(llamada().filtros).toEqual([
      ["Estado", "Todos"],
      ["Uso", "Todo uso"],
      ["Solo exentas", "No"],
      ["Búsqueda", "—"],
    ]);
  });

  it("un filtro de enlace se nombra como su chip («Baja programada»)", async () => {
    await exportarEmpresas({ filtro: "baja-programada" });
    expect(llamada().filtros).toContainEqual(["Estado", "Baja programada"]);
  });

  it("baja el mismo archivo de siempre: título, hoja y las 16 columnas de hoy", async () => {
    await exportarEmpresas({});
    expect(llamada().titulo).toBe("Superadmin - Clientes");
    expect(llamada().hoja).toBe("Clientes");
    expect((llamada().columnas as { header: string }[]).map((c) => c.header)).toEqual([
      "Empresa",
      "Dueño",
      "Correo",
      "Teléfono",
      "Estado",
      "Plan y add-ons",
      "S/ por mes",
      "Vence",
      "Pago",
      "Uso",
      "Último ingreso",
      "Creados 30 d",
      "Leads 30 d",
      "Trabajados 30 d",
      "Entregados 30 d",
      "Integraciones",
    ]);
    expect(filasExcel()).toHaveLength(3);
    expect(filasExcel().find((f) => f.empresa === "Empresa c2")).toEqual(
      expect.objectContaining({ estado: "En mora", plan: "Basic", mrr: 0, pago: "Flow", integraciones: "Ninguna" }),
    );
    expect(filasExcel().find((f) => f.empresa === "Nombre u9 Prueba")?.integraciones).toBe("sin datos");
  });

  it("con las empresas que ya tiene quien llama, el teléfono sale de ahí y no se piden otra vez", async () => {
    await exportarEmpresas({}, { empresas: [{ id: "c1", phone: "022222222" }] });
    expect(getSuperadminCompanies).not.toHaveBeenCalled();
    expect(filasExcel().find((f) => f.empresa === "Empresa c1")?.telefono).toBe("022222222");
  });

  it("sin ellas las pide a `GET /company`; si no llegan, exporta igual con el teléfono del dueño", async () => {
    await exportarEmpresas({});
    expect(getSuperadminCompanies).toHaveBeenCalledTimes(1);
    expect(filasExcel().find((f) => f.empresa === "Empresa c1")?.telefono).toBe("011111111");

    (getSuperadminCompanies as jest.Mock).mockRejectedValue({ response: { status: 503 } });
    await exportarEmpresas({});
    expect(filasExcel().find((f) => f.empresa === "Empresa c1")?.telefono).toBe("");
    expect(filasExcel().find((f) => f.empresa === "Empresa c2")?.telefono).toBe("900000000");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("si no se pudo traer la lista lo dice y no descarga nada", async () => {
    (getClientesPagina as jest.Mock).mockRejectedValue({ response: { status: 503 } });
    await expect(exportarEmpresas({})).resolves.toBeUndefined();
    expect(toast.error).toHaveBeenCalledWith("No se pudo armar el Excel de clientes");
    expect(descargarTabla).not.toHaveBeenCalled();
  });
});
