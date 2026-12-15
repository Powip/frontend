/**
 * Tests: la operación de 30 días de la empresa en el Perfil 360 (FEAT-37 T5-4, tanda-5-diseno §6; T6-2a: cada bloque es su
 * propia pieza, en su pestaña) — pinta lo que manda ms-ventas (GMV, pedidos, ticket, tasas, COD, couriers, top SKU) y
 * ms-sunat por el BFF (por tipo y estado, aceptado en soles y en dólares por separado, últimos 10). Tasa null = «—» con su
 * «?»; cada fuente que falla muestra su franja con Reintentar y no tapa a la otra. Cada prueba pinta las piezas que mira.
 * Datos inventados: empresas, SKU y comprobantes no existen.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ComprobantesEmpresa } from "@/lib/server/plataforma";
import type { CompanyProfile } from "@/lib/superadmin/types";
import {
  ComprobantesSunat,
  PerfilCod,
  PerfilCouriers,
  PerfilPedidos,
  PerfilSkus,
  PerfilVentas,
} from "../_components/OperacionFicha";

const consulta = <T,>(data: T | undefined, over: Record<string, unknown> = {}) => ({
  data,
  isPending: data === undefined,
  isError: false,
  isFetching: false,
  error: null,
  refetch: jest.fn(),
  ...over,
});
const falla = (status: number, mensaje?: string) =>
  consulta(undefined, { isPending: false, isError: true, error: { response: { status, data: mensaje ? { error: mensaje } : undefined } } });

const mockHooks: { perfil: ReturnType<typeof consulta>; comprobantes: ReturnType<typeof consulta> } = {
  perfil: consulta(undefined),
  comprobantes: consulta(undefined),
};
const mockLlamadas = jest.fn();
jest.mock("@/hooks/useSuperadminData", () => ({
  useCompanyProfile: (companyId: string | null) => {
    mockLlamadas("perfil", companyId);
    return mockHooks.perfil;
  },
  useComprobantesEmpresa: (companyId: string | null) => {
    mockLlamadas("comprobantes", companyId);
    return mockHooks.comprobantes;
  },
}));

const EMPRESA = "0a0a0a0a-1111-4222-8333-444444444444";

const PERFIL: CompanyProfile = {
  companyId: EMPRESA,
  generatedAt: "2026-12-10T15:00:00.000Z",
  window: { from: "2026-11-11", to: "2026-12-10", days: 30 },
  gmv: 4600,
  orders: 80,
  ticket: 57.5,
  perDay: 2.67,
  delivered: 30,
  rejected: 10,
  inTransit: 25,
  deliveryRate: 0.75,
  returnRate: 0.25,
  cod: { inTransit: 1500, deliveredUnpaid: 80, advances: 50, days: 60 },
  couriers: [
    { key: "olva", label: "Olva Courier", orders: 30, delivered: 20, rejected: 10, deliveryRate: 0.6667 },
    { key: null, label: "Sin courier", orders: 1, delivered: 0, rejected: 0, deliveryRate: null },
  ],
  topSkus: [
    { sku: "SKU-POLO-M", name: "Polo de prueba", units: 50, amount: 2500 },
    { sku: "SKU-GORRA", name: null, units: 3, amount: 90 },
  ],
  skusSold: 13,
};

const tipo = (t: string, nombre: string, over: Partial<ComprobantesEmpresa["porTipo"][number]> = {}) => ({
  tipo: t,
  nombre,
  emitidos: 0,
  aceptados: 0,
  pendientes: 0,
  rechazados: 0,
  anulados: 0,
  montoAceptado: t === "09" ? null : 0,
  montoAceptadoUsd: t === "09" ? null : 0,
  ...over,
});

const COMPROBANTES: ComprobantesEmpresa = {
  companyId: EMPRESA,
  from: "2026-11-11",
  to: "2026-12-10",
  days: 30,
  porTipo: [
    tipo("01", "Factura", { emitidos: 8, aceptados: 4, pendientes: 2, rechazados: 1, anulados: 1, montoAceptado: 364.5, montoAceptadoUsd: 50 }),
    tipo("03", "Boleta", { emitidos: 3, aceptados: 3, montoAceptado: 120 }),
    tipo("07", "Nota de crédito"),
    tipo("08", "Nota de débito"),
    tipo("09", "Guía de remisión", { emitidos: 5, aceptados: 2, pendientes: 2, rechazados: 1 }),
  ],
  totales: { emitidos: 16, aceptados: 9, pendientes: 4, rechazados: 2, anulados: 1, montoAceptadoNeto: 484.5, montoAceptadoNetoUsd: 50 },
  ultimos: [
    { serieNumero: "F001-00000012", tipo: "01", monto: 118, moneda: "PEN", estado: "aceptado", fecha: "2026-12-10" },
    { serieNumero: "F001-00000011", tipo: "01", monto: 50, moneda: "USD", estado: "rechazado", fecha: "2026-12-09" },
    { serieNumero: "T001-00000004", tipo: "09", monto: null, moneda: null, estado: "pendiente", fecha: "2026-12-08" },
  ],
};

type Pieza = ComponentType<{ companyId: string }>;
let contenedor: HTMLElement;
/** Pinta las piezas que mira cada prueba, una debajo de la otra. */
const pintar = (...piezas: Pieza[]) => {
  contenedor = render(
    <TooltipProvider>
      {piezas.map((Pieza, i) => (
        <Pieza key={i} companyId={EMPRESA} />
      ))}
    </TooltipProvider>,
  ).container;
};

/** Lo que se pintó (las piezas de la prueba). */
const seccion = () => contenedor;
const dato = (label: string) => (within(seccion()).getByText(label).closest("div") as HTMLElement).querySelector("dd") as HTMLElement;

async function textoDelTip(boton: HTMLElement): Promise<string> {
  fireEvent.focus(boton);
  return (await screen.findByRole("tooltip")).textContent ?? "";
}

beforeEach(() => {
  jest.clearAllMocks();
  mockHooks.perfil = consulta(PERFIL);
  mockHooks.comprobantes = consulta({ ok: true, data: COMPROBANTES });
});

describe("ventas (ms-ventas)", () => {
  it("pide las dos fuentes para la empresa de la ficha y dice la ventana", () => {
    pintar(PerfilVentas, ComprobantesSunat);
    expect(mockLlamadas).toHaveBeenCalledWith("perfil", EMPRESA);
    expect(mockLlamadas).toHaveBeenCalledWith("comprobantes", EMPRESA);
    expect(within(seccion()).getByText("del 11-11-2026 al 10-12-2026")).toBeInTheDocument();
  });

  it("GMV, pedidos por día, ticket, terminados y tasas, tal como llegan", () => {
    pintar(PerfilVentas, PerfilPedidos);
    expect(dato("GMV")).toHaveTextContent("S/ 4,600");
    expect(dato("Pedidos")).toHaveTextContent("80 · 2.67 por día");
    expect(dato("Ticket")).toHaveTextContent("S/ 57.50");
    expect(dato("Terminados y en camino")).toHaveTextContent("30 entregados · 10 rechazados · 25 en camino");
    expect(dato("Tasa de entrega")).toHaveTextContent("75.0 %");
    expect(dato("Tasa de devolución")).toHaveTextContent("25.0 %");
  });

  it("el «?» del ticket aclara que es bruto y no el neto del panel del cliente", async () => {
    pintar(PerfilVentas);
    const texto = await textoDelTip(within(seccion()).getByRole("button", { name: "Qué significa Ticket" }));
    expect(texto).toContain("GMV ÷ pedidos");
    expect(texto).toContain("No coincide con el ticket neto del panel del cliente");
  });

  it("tasa null = «—» con el «?» «sin pedidos terminados», nunca 0 %", async () => {
    mockHooks.perfil = consulta({ ...PERFIL, delivered: 0, rejected: 0, deliveryRate: null, returnRate: null, ticket: null, orders: 0 });
    pintar(PerfilVentas, PerfilPedidos);
    expect(dato("Tasa de entrega")).toHaveTextContent(/^—\?$/);
    expect(dato("Tasa de devolución")).toHaveTextContent(/^—\?$/);
    expect(dato("Ticket")).toHaveTextContent("—");
    expect(within(seccion()).queryByText("0.0 %")).not.toBeInTheDocument();
    const texto = await textoDelTip(within(dato("Tasa de entrega")).getByRole("button"));
    expect(texto).toContain("Sin pedidos terminados");
  });

  it("COD: en tránsito en grande y entregado sin cobrar y adelantos como líneas chicas, con su ventana de 60 días", () => {
    pintar(PerfilCod);
    const cod = within(seccion()).getByRole("group", { name: "Contra entrega" });
    expect(within(cod).getByText("COD en tránsito (60 días)")).toBeInTheDocument();
    expect(within(cod).getByText("S/ 1,500.00")).toHaveClass("text-xl");
    expect(within(cod).getByText("Entregado sin cobrar S/ 80.00")).toBeInTheDocument();
    expect(within(cod).getByText("Adelantos S/ 50.00")).toBeInTheDocument();
  });

  it("couriers con su tasa; el que no tiene terminados dice «—» con su «?»", () => {
    pintar(PerfilCouriers);
    const lista = within(seccion()).getByRole("list", { name: "Couriers de la empresa" });
    const items = within(lista).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Olva Courier30 pedidos · entrega 66.7 %");
    expect(items[1]).toHaveTextContent("Sin courier1 pedido · entrega —");
    expect(within(items[1]).getByRole("button", { name: "Qué significa Entrega de Sin courier sin dato" })).toBeInTheDocument();
  });

  it("top SKU con unidades y monto, y cuántos SKU se vendieron; sin nombre, «—»", () => {
    pintar(PerfilSkus);
    expect(within(seccion()).getByText("Top SKU · 13 SKU vendidos")).toBeInTheDocument();
    const tabla = within(seccion()).getByRole("table", { name: "Productos más vendidos" });
    const filas = within(tabla).getAllByRole("row").slice(1);
    expect(filas.map((f) => within(f).getAllByRole("cell").map((c) => c.textContent))).toEqual([
      ["SKU-POLO-M", "Polo de prueba", "50", "S/ 2,500"],
      ["SKU-GORRA", "—", "3", "S/ 90"],
    ]);
  });

  it("sin envíos ni ventas lo dice en vez de una tabla vacía", () => {
    mockHooks.perfil = consulta({ ...PERFIL, couriers: [], topSkus: [], skusSold: 0 });
    pintar(PerfilCouriers, PerfilSkus);
    expect(within(seccion()).getByText("Sin envíos en la ventana.")).toBeInTheDocument();
    expect(within(seccion()).getByText("Sin productos vendidos en la ventana.")).toBeInTheDocument();
    expect(within(seccion()).queryByRole("table", { name: "Productos más vendidos" })).not.toBeInTheDocument();
  });
});

describe("comprobantes SUNAT (BFF)", () => {
  it("una fila por tipo con movimiento, con cada estado; la guía sin monto dice «—»", () => {
    pintar(ComprobantesSunat);
    const tabla = within(seccion()).getByRole("table", { name: "Comprobantes por tipo y estado" });
    const filas = within(tabla).getAllByRole("row").slice(1);
    expect(filas.map((f) => f.textContent)).toEqual([
      "Factura84211S/ 364.50US$ 50.00",
      "Boleta33000S/ 120.00",
      "Guía de remisión52210—",
    ]);
  });

  it("el aceptado neto va en soles y en dólares por separado, sin mezclarlos", () => {
    pintar(ComprobantesSunat);
    const neto = dato("Aceptado neto");
    expect(neto).toHaveTextContent("S/ 484.50US$ 50.00");
    expect(within(neto).getByText("S/ 484.50")).toBeInTheDocument();
    expect(within(neto).getByText("US$ 50.00")).toBeInTheDocument();
  });

  it("los últimos comprobantes con su tipo, fecha, monto en su moneda y estado", () => {
    pintar(ComprobantesSunat);
    const lista = within(seccion()).getByRole("list", { name: "Últimos comprobantes" });
    expect(within(lista).getAllByRole("listitem").map((l) => l.textContent)).toEqual([
      "F001-00000012 · Factura · 10-12-2026S/ 118.00aceptado",
      "F001-00000011 · Factura · 09-12-2026US$ 50.00rechazado",
      "T001-00000004 · Guía de remisión · 08-12-2026—pendiente",
    ]);
  });

  it("sin comprobantes en la ventana lo dice", () => {
    mockHooks.comprobantes = consulta({
      ok: true,
      data: {
        ...COMPROBANTES,
        porTipo: COMPROBANTES.porTipo.map((f) => tipo(f.tipo, f.nombre)),
        totales: { emitidos: 0, aceptados: 0, pendientes: 0, rechazados: 0, anulados: 0, montoAceptadoNeto: 0, montoAceptadoNetoUsd: 0 },
        ultimos: [],
      },
    });
    pintar(ComprobantesSunat);
    expect(within(seccion()).getByText("Sin comprobantes en los últimos 30 días.")).toBeInTheDocument();
  });
});

describe("cada fuente cae sola", () => {
  it("ms-sunat no respondió (ok:false): franja con Reintentar y las ventas se ven", () => {
    const refetch = jest.fn();
    mockHooks.comprobantes = consulta({ ok: false }, { refetch });
    pintar(PerfilVentas, ComprobantesSunat);
    const franja = within(seccion()).getByRole("alert");
    expect(franja).toHaveTextContent("No se pudo leer los comprobantes de SUNAT.");
    fireEvent.click(within(franja).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    expect(dato("GMV")).toHaveTextContent("S/ 4,600");
  });

  it("la ruta del BFF con 503 dice lo que contestó el servidor, con Reintentar", () => {
    mockHooks.comprobantes = falla(503, "No se pudo validar la sesión: ms-auth no responde");
    pintar(PerfilVentas, ComprobantesSunat);
    expect(within(seccion()).getByRole("alert")).toHaveTextContent(
      "No se pudo leer los comprobantes de SUNAT: No se pudo validar la sesión: ms-auth no responde.",
    );
  });

  it("ms-ventas caído: franja con Reintentar y los comprobantes se ven", () => {
    const refetch = jest.fn();
    mockHooks.perfil = { ...falla(500), refetch };
    pintar(PerfilVentas, ComprobantesSunat);
    const franja = within(seccion()).getByRole("alert");
    expect(franja).toHaveTextContent("No se pudo leer las ventas de la empresa.");
    fireEvent.click(within(franja).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    expect(within(seccion()).getByRole("table", { name: "Comprobantes por tipo y estado" })).toBeInTheDocument();
    expect(within(seccion()).queryByText(/^del /)).not.toBeInTheDocument();
  });

  it("el error de ms-ventas no se copia a la pantalla (su cuerpo dice «Internal Server Error», no un texto para el panel)", () => {
    mockHooks.perfil = falla(500, "Internal Server Error");
    pintar(PerfilVentas, ComprobantesSunat);
    expect(within(seccion()).getByRole("alert")).toHaveTextContent(/^No se pudo leer las ventas de la empresa\.Reintentar$/);
  });

  it("sin permiso (403) lo dice y no ofrece reintentar", () => {
    mockHooks.perfil = falla(403);
    pintar(PerfilVentas, ComprobantesSunat);
    expect(within(seccion()).getByRole("alert")).toHaveTextContent("Tu cuenta no tiene permiso para ver las ventas de la empresa.");
    expect(within(seccion()).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("mientras cargan, cada una lo dice por su lado", () => {
    mockHooks.perfil = consulta(undefined);
    mockHooks.comprobantes = consulta(undefined);
    pintar(PerfilVentas, ComprobantesSunat);
    expect(within(seccion()).getByText("Cargando las ventas…")).toBeInTheDocument();
    expect(within(seccion()).getByText("Cargando los comprobantes…")).toBeInTheDocument();
  });
});
