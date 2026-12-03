/**
 * Tests: Superadmin > Ingresos por integraciones — convenios con couriers, pre-liquidación (vista previa, guardar,
 * liquidar con confirmación, Excel) y comisión de Mercado Pago (estimada para pagos antiguos). Datos inventados.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { descargarHojas } from "@/lib/superadmin/excel";
import type { ComisionesMp, CourierIntegrado, LiquidacionCourier, LiquidacionGuardada } from "@/lib/superadmin/integraciones";
import { esMontoConvenio, mensajeApi, mesDe, problemaPeriodo } from "@/lib/superadmin/integraciones";
import { IngresosIntegraciones } from "../_components/IngresosIntegraciones";

jest.mock("@/lib/superadmin/excel", () => ({ descargarHojas: jest.fn().mockResolvedValue(undefined) }));

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const mutacion = () => ({ mutate: jest.fn(), mutateAsync: jest.fn().mockResolvedValue({}), isPending: false });

const convenio = {
  id: "ag-1",
  courier: "MERCOURIER",
  amountPerDelivery: 0.5,
  startDate: "2026-11-01",
  active: true,
  notes: null,
  createdBy: "root@powip.test",
  updatedBy: null,
  createdAt: "2026-12-01T15:00:00Z",
  updatedAt: "2026-12-01T15:00:00Z",
};

let mockCouriers: CourierIntegrado[] = [];

const vistaPrevia: LiquidacionCourier = {
  courier: "MERCOURIER",
  courierName: "MERCourier",
  from: "2026-12-01",
  to: "2026-12-31",
  deliveries: 2,
  amount: 1,
  uncovered: 1,
  stores: [
    { key: "tienda:st-1", companyId: "c-1", companyName: "Empresa uno", storeId: "st-1", storeName: "Tienda uno", deliveries: 2, amount: 1 },
  ],
  orders: [
    { shipmentId: "s-1", trackingCode: "MERC-1", orderNumber: "ORD-1", deliveredDay: "2026-12-01", companyName: "Empresa uno", storeName: "Tienda uno", amount: 0.5 },
    { shipmentId: "s-2", trackingCode: "MERC-2", orderNumber: "ORD-2", deliveredDay: "2026-12-02", companyName: "Empresa uno", storeName: "Tienda uno", amount: 0.5 },
    { shipmentId: "s-3", trackingCode: "MERC-3", orderNumber: "ORD-3", deliveredDay: "2026-12-02", companyName: "Empresa uno", storeName: "Tienda uno", amount: null },
  ],
};

const guardada = (over: Partial<LiquidacionGuardada> = {}): LiquidacionGuardada => ({
  id: "set-1",
  courier: "MERCOURIER",
  from: "2026-11-01",
  to: "2026-11-30",
  status: "PRELIQUIDACION",
  deliveries: 2,
  amount: 1,
  detail: vistaPrevia,
  createdBy: "root@powip.test",
  createdAt: "2026-12-01T15:00:00Z",
  liquidatedBy: null,
  liquidatedAt: null,
  ...over,
});

let mockLiquidaciones: LiquidacionGuardada[] = [];

const comisiones: ComisionesMp = {
  from: "2026-12-01",
  to: "2026-12-31",
  percentNow: 0.5,
  payments: 2,
  charged: 237.8,
  commission: 1.18,
  estimated: 2,
  stores: [{ storeId: "st-1", storeName: "Tienda uno", companyId: "c-1", companyName: "Empresa uno", payments: 2, charged: 237.8, commission: 1.18 }],
  detail: [
    { paymentId: "p-1", approvedAt: "2026-12-01T15:00:00Z", status: "APPROVED", orderNumber: "ORD-1", companyName: "Empresa uno", storeName: "Tienda uno", charged: 118.9, refunded: 0, feePercent: 0.5, commission: 0.59, estimated: true },
    { paymentId: "p-2", approvedAt: "2026-12-02T15:00:00Z", status: "APPROVED", orderNumber: "ORD-2", companyName: "Empresa uno", storeName: "Tienda uno", charged: 118.9, refunded: 0, feePercent: 0.5, commission: 0.59, estimated: true },
  ],
};

const mockCrear = mutacion();
const mockEditar = mutacion();
const mockGuardar = mutacion();
const mockRecalcular = mutacion();
const mockLiquidar = mutacion();
const mockEliminar = mutacion();
const mockVista = jest.fn();
const mockMp = jest.fn();

jest.mock("@/hooks/useIngresosIntegraciones", () => ({
  useCouriersIntegrados: () => ok(mockCouriers),
  useLiquidacionCourier: (courier: string | null, periodo: unknown) => mockVista(courier, periodo),
  useLiquidaciones: () => ok(mockLiquidaciones),
  useComisionesMp: (periodo: unknown) => mockMp(periodo),
  useCrearConvenio: () => mockCrear,
  useEditarConvenio: () => mockEditar,
  useGuardarLiquidacion: () => mockGuardar,
  useRecalcularLiquidacion: () => mockRecalcular,
  useLiquidar: () => mockLiquidar,
  useEliminarLiquidacion: () => mockEliminar,
}));

const NOW = new Date("2026-12-03T15:00:00Z");
const pintar = () =>
  render(
    <TooltipProvider>
      <IngresosIntegraciones now={NOW} />
    </TooltipProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockCouriers = [{ code: "MERCOURIER", name: "MERCourier", agreements: [convenio] }];
  mockLiquidaciones = [guardada()];
  mockVista.mockReturnValue(ok(vistaPrevia));
  mockMp.mockReturnValue(ok(comisiones));
});

describe("Convenios con couriers", () => {
  it("lista el convenio con monto en céntimos y si está vigente hoy", () => {
    pintar();
    const tabla = screen.getByRole("table", { name: "Convenios con couriers" });
    expect(within(tabla).getByText("S/ 0.50")).toBeInTheDocument();
    expect(within(tabla).getByText("Vigente hoy")).toBeInTheDocument();
    expect(within(tabla).getByText("01-11-2026")).toBeInTheDocument();
  });

  it("crea un convenio nuevo con courier, monto y fecha", async () => {
    mockCouriers = [{ code: "MERCOURIER", name: "MERCourier", agreements: [] }];
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo convenio" }));
    fireEvent.change(screen.getByLabelText("Monto por pedido entregado"), { target: { value: "0,50" } });
    fireEvent.change(screen.getByLabelText("Vigente desde"), { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear convenio" }));
    await screen.findByRole("button", { name: "Nuevo convenio" });
    expect(mockCrear.mutateAsync).toHaveBeenCalledWith({ courier: "MERCOURIER", amountPerDelivery: 0.5, startDate: "2026-11-01", active: true, notes: undefined });
  });

  it("no deja guardar un monto con más de 2 decimales", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo convenio" }));
    fireEvent.change(screen.getByLabelText("Monto por pedido entregado"), { target: { value: "0.555" } });
    expect(screen.getByRole("alert")).toHaveTextContent("hasta 2 decimales");
    expect(screen.getByRole("button", { name: "Crear convenio" })).toBeDisabled();
  });

  it("edita un convenio sin cambiar el courier", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Editar convenio de MERCourier/ }));
    expect(screen.getByLabelText("Courier del convenio")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Monto por pedido entregado"), { target: { value: "0.60" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await screen.findByRole("button", { name: "Nuevo convenio" });
    expect(mockEditar.mutateAsync).toHaveBeenCalledWith({
      id: "ag-1",
      cambios: { amountPerDelivery: 0.6, startDate: "2026-11-01", active: true, notes: undefined },
    });
  });
});

describe("Pre-liquidación", () => {
  it("pide el mes en curso de Lima y muestra pedidos, monto y los que no tienen convenio", () => {
    pintar();
    expect(mockVista).toHaveBeenCalledWith("MERCOURIER", { from: "2026-12-01", to: "2026-12-31" });
    const kpi = (nombre: string) => screen.getByRole("region", { name: nombre });
    expect(kpi("Pedidos entregados")).toHaveTextContent("2");
    expect(kpi("Monto para Powip")).toHaveTextContent("S/ 1.00");
    expect(kpi("Sin convenio")).toHaveTextContent("1");
    expect(screen.getByText(/1 pedido entregado no tiene convenio vigente/)).toBeInTheDocument();
  });

  it("muestra el detalle de pedidos, con el que no tiene convenio marcado", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Ver los 3 pedidos" }));
    const tabla = screen.getByRole("table", { name: "Pedidos entregados" });
    expect(within(tabla).getByText("MERC-3")).toBeInTheDocument();
    expect(within(tabla).getByText("Sin convenio")).toBeInTheDocument();
  });

  it("guarda la pre-liquidación del courier y periodo elegidos", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Guardar pre-liquidación" }));
    expect(mockGuardar.mutate).toHaveBeenCalledWith({ courier: "MERCOURIER", periodo: { from: "2026-12-01", to: "2026-12-31" } });
  });

  it("no guarda una pre-liquidación sin pedidos", () => {
    mockVista.mockReturnValue(ok({ ...vistaPrevia, deliveries: 0, amount: 0, uncovered: 0, stores: [], orders: [] }));
    pintar();
    expect(screen.getByRole("button", { name: "Guardar pre-liquidación" })).toBeDisabled();
  });

  it("con un periodo al revés no pide nada y explica por qué", () => {
    pintar();
    fireEvent.change(screen.getByLabelText("Periodo desde"), { target: { value: "2027-01-10" } });
    expect(mockVista).toHaveBeenLastCalledWith(null, { from: "2027-01-10", to: "2026-12-31" });
    expect(screen.getAllByText("La fecha «desde» no puede ser posterior a «hasta».")).toHaveLength(2);
  });

  it("exporta la vista previa a Excel con hojas de tiendas y pedidos", () => {
    pintar();
    const tarjeta = screen.getByRole("region", { name: "Pre-liquidación por courier" });
    fireEvent.click(within(tarjeta).getAllByRole("button", { name: "Excel" })[0]);
    const llamada = (descargarHojas as jest.Mock).mock.calls[0][0];
    expect(llamada.hojas.map((h: { hoja: string }) => h.hoja)).toEqual(["Tiendas", "Pedidos"]);
    expect(llamada.hojas[0].filas).toEqual([{ empresa: "Empresa uno", tienda: "Tienda uno", pedidos: 2, monto: 1 }]);
    expect(llamada.hojas[1].filas[2]).toMatchObject({ guia: "MERC-3", monto: null, convenio: "Sin convenio" });
    expect(llamada.filtros).toContainEqual(["Estado", "Vista previa (sin guardar)"]);
  });
});

describe("Pre-liquidaciones guardadas", () => {
  it("liquida solo después de confirmar", () => {
    pintar();
    const tabla = screen.getByRole("table", { name: "Pre-liquidaciones guardadas" });
    expect(within(tabla).getByText("Pre-liquidación")).toBeInTheDocument();
    fireEvent.click(within(tabla).getByRole("button", { name: "Liquidar" }));
    expect(mockLiquidar.mutate).not.toHaveBeenCalled();
    fireEvent.click(within(tabla).getByRole("button", { name: "Sí, liquidar" }));
    expect(mockLiquidar.mutate).toHaveBeenCalledWith("set-1");
  });

  it("eliminar también pide confirmación y «No» la cancela", () => {
    pintar();
    const tabla = screen.getByRole("table", { name: "Pre-liquidaciones guardadas" });
    fireEvent.click(within(tabla).getByRole("button", { name: "Eliminar" }));
    fireEvent.click(within(tabla).getByRole("button", { name: "No" }));
    expect(mockEliminar.mutate).not.toHaveBeenCalled();
    expect(within(tabla).getByRole("button", { name: "Eliminar" })).toBeInTheDocument();
  });

  it("recalcula una pre-liquidación", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Recalcular" }));
    expect(mockRecalcular.mutate).toHaveBeenCalledWith("set-1");
  });

  it("una liquidada ya no se cambia: solo Excel, y dice quién la liquidó", () => {
    mockLiquidaciones = [guardada({ status: "LIQUIDADA", liquidatedBy: "root@powip.test", liquidatedAt: "2026-12-02T15:00:00Z" })];
    pintar();
    const tabla = screen.getByRole("table", { name: "Pre-liquidaciones guardadas" });
    expect(within(tabla).getByText("Liquidada")).toBeInTheDocument();
    expect(within(tabla).getByText("Liquidó root@powip.test el 02-12-2026")).toBeInTheDocument();
    expect(within(tabla).queryByRole("button", { name: "Liquidar" })).not.toBeInTheDocument();
    expect(within(tabla).queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
    expect(within(tabla).getByRole("button", { name: "Excel" })).toBeInTheDocument();
  });
});

describe("Comisión de Mercado Pago", () => {
  it("muestra pagos, cobrado y comisión, y explica las estimadas", () => {
    pintar();
    const tarjeta = screen.getByRole("region", { name: "Comisión de Mercado Pago" });
    expect(within(tarjeta).getByRole("region", { name: "Pagos aprobados" })).toHaveTextContent("2");
    expect(within(tarjeta).getByRole("region", { name: "Cobrado" })).toHaveTextContent("S/ 237.80");
    expect(within(tarjeta).getByRole("region", { name: "Comisión de Powip" })).toHaveTextContent("S/ 1.18");
    expect(within(tarjeta).getByText(/2 pagos son de antes de guardar la comisión/)).toBeInTheDocument();
  });

  it("exporta tiendas y pagos, marcando el cálculo estimado", () => {
    pintar();
    const tarjeta = screen.getByRole("region", { name: "Comisión de Mercado Pago" });
    fireEvent.click(within(tarjeta).getByRole("button", { name: "Excel" }));
    const llamada = (descargarHojas as jest.Mock).mock.calls[0][0];
    expect(llamada.hojas[0].filas).toEqual([{ empresa: "Empresa uno", tienda: "Tienda uno", pagos: 2, cobrado: 237.8, comision: 1.18 }]);
    expect(llamada.hojas[1].filas[0]).toMatchObject({ pago: "p-1", comision: 0.59, calculo: "Estimado" });
  });
});

describe("reglas de la sección", () => {
  it("mesDe da el primer y último día del mes", () => {
    expect(mesDe("2026-02-15")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(mesDe("2028-02-03")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("problemaPeriodo como ms-ventas", () => {
    expect(problemaPeriodo({ from: "2026-12-01", to: "2026-12-31" })).toBeNull();
    expect(problemaPeriodo({ from: "", to: "2026-12-31" })).toMatch("Elige");
    expect(problemaPeriodo({ from: "2025-01-01", to: "2026-12-31" })).toMatch("un año");
  });

  it("esMontoConvenio acepta coma o punto y hasta 2 decimales", () => {
    expect(esMontoConvenio("0,50")).toBe(true);
    expect(esMontoConvenio("0.5")).toBe(true);
    expect(esMontoConvenio("0.555")).toBe(false);
    expect(esMontoConvenio("-1")).toBe(false);
    expect(esMontoConvenio("1001")).toBe(false);
  });

  it("mensajeApi usa el mensaje de ms-ventas y traduce 403", () => {
    expect(mensajeApi({ response: { status: 409, data: { message: "Ya hay una pre-liquidación" } } })).toBe("Ya hay una pre-liquidación");
    expect(mensajeApi({ response: { status: 400, data: { message: ["uno", "dos"] } } })).toBe("uno dos");
    expect(mensajeApi({ response: { status: 403, data: {} } })).toMatch("permiso");
    expect(mensajeApi(new Error("red"))).toMatch("conectar");
  });
});
