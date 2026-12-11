/**
 * Tests: operación de red en Integraciones del superadmin (FEAT-37 T5-6, tanda-5-diseno §7) — «COD de la red» (totales,
 * por empresa con el nombre de las filas de insights, por courier, y el «?» que lo separa del «COD pendiente» de
 * Liquidaciones) y «Señales de riesgo de la red» (una lista por regla con su motivo; F-1 apagada en una línea gris;
 * teléfonos tal como llegan). Cada tarjeta cae sola. Datos inventados: empresas, pedidos y teléfonos no existen.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { PlatformCod, PlatformFraud } from "@/lib/superadmin/types";
import { OperacionRed } from "../_components/OperacionRed";

const consulta = <T,>(data: T | undefined, over: Record<string, unknown> = {}) => ({
  data,
  isPending: data === undefined,
  isError: false,
  isFetching: false,
  error: null,
  refetch: jest.fn(),
  ...over,
});
const falla = (status: number) => consulta(undefined, { isPending: false, isError: true, error: { response: { status } } });

const mockHooks: Record<"cod" | "fraude" | "insights", ReturnType<typeof consulta>> = {
  cod: consulta(undefined),
  fraude: consulta(undefined),
  insights: consulta(undefined),
};
jest.mock("@/hooks/useSuperadminData", () => ({
  usePlatformCod: () => mockHooks.cod,
  usePlatformFraud: () => mockHooks.fraude,
  useAdminInsights: () => mockHooks.insights,
}));

const UNO = "0a0a0a0a-1111-4222-8333-444444444444";
const DOS = "0b0b0b0b-1111-4222-8333-444444444444";
const SIN_FILA = "0c0c0c0c-1111-4222-8333-444444444444";

const INSIGHTS = {
  rows: [
    { key: UNO, companyId: UNO, name: "Empresa Uno" },
    { key: DOS, companyId: DOS, name: "Empresa Dos" },
    { key: "user:u9", companyId: null, name: "Dueño sin empresa" },
  ],
};

const saldos = (over: Record<string, number> = {}) => ({
  inTransit: 0,
  inTransitOrders: 0,
  deliveredUnpaid: 0,
  deliveredUnpaidOrders: 0,
  deliveredUnpaidOver14d: 0,
  deliveredUnpaidOver14dOrders: 0,
  outstanding: 0,
  ...over,
});

const COD: PlatformCod = {
  generatedAt: "2026-12-10T15:00:00.000Z",
  window: { from: "2026-10-12", to: "2026-12-10", days: 60 },
  thresholds: { windowDays: 60, staleDays: 14, minBalance: 0.01 },
  totals: { inTransit: 150, deliveredUnpaid: 1079, deliveredUnpaidOver14d: 80, advances: 50 },
  companies: [
    { companyId: UNO, ...saldos({ deliveredUnpaid: 999, deliveredUnpaidOrders: 1, outstanding: 999 }), advances: 0, advanceOrders: 0 },
    {
      companyId: SIN_FILA,
      ...saldos({ inTransit: 150, inTransitOrders: 2, deliveredUnpaid: 80, deliveredUnpaidOrders: 1, deliveredUnpaidOver14d: 80, deliveredUnpaidOver14dOrders: 1, outstanding: 230 }),
      advances: 50,
      advanceOrders: 1,
    },
  ],
  couriers: [
    { key: "olva", label: "Olva Courier", ...saldos({ deliveredUnpaid: 999, deliveredUnpaidOrders: 1, outstanding: 999 }) },
    { key: null, label: "Sin courier", ...saldos({ inTransit: 150, inTransitOrders: 2, outstanding: 150 }) },
  ],
};

const THRESHOLDS = {
  companyWindowDays: 30,
  companyMinFinished: 30,
  companyDeliveryGapPoints: 20,
  companyMaxReturnRate: 0.4,
  shopifyWindowDays: 30,
  crossCompanyWindowDays: 90,
  crossCompanyMinRejections: 2,
  crossCompanyMinCompanies: 2,
  openOrdersWindowDays: 30,
};
const VENTANA = { from: "2026-11-11", to: "2026-12-10", days: 30 };
const MOTIVO_F2 =
  "Entrega 60 % de 30 pedidos terminados en 30 días, 35 puntos por debajo de la mediana de la red (95 %), y rechazo de 40 %. Puede ser fraude (pedidos falsos, motorizado) o una operación con problemas.";
const MOTIVO_F3 = "2 pedidos cancelados por Shopify como fraude en 30 días (S/ 151).";

const FRAUDE_APAGADA: PlatformFraud = {
  generatedAt: "2026-12-10T15:00:00.000Z",
  thresholds: THRESHOLDS,
  network: { medianDeliveryRate: 0.95, companiesMeasured: 5 },
  companyRejections: {
    window: VENTANA,
    rows: [{ rule: "F-2", companyId: UNO, finished: 30, delivered: 18, rejected: 12, deliveryRate: 0.6, returnRate: 0.4, gapPoints: 35, reason: MOTIVO_F2 }],
  },
  shopifyFraud: { window: VENTANA, rows: [{ rule: "F-3", companyId: DOS, orders: 2, amount: 151, lastAt: "2026-12-09T15:00:00.000Z", reason: MOTIVO_F3 }] },
  crossCompany: { enabled: false },
};

const FRAUDE_PRENDIDA: PlatformFraud = {
  ...FRAUDE_APAGADA,
  crossCompany: {
    enabled: true,
    window: { from: "2026-09-12", to: "2026-12-10", days: 90 },
    rows: [
      {
        rule: "F-1",
        maskedPhone: "*** *** 321",
        companies: 2,
        rejections: 2,
        deliveries: 2,
        lastRejectionAt: "2026-12-08T15:00:00.000Z",
        openOrdersCount: 3,
        openOrders: [
          { companyId: UNO, orderNumber: "ORD-PRUEBA-1", status: "PENDIENTE", createdAt: "2026-12-09T15:00:00.000Z" },
          { companyId: DOS, orderNumber: null, status: "CONFIRMADO", createdAt: "2026-12-07T15:00:00.000Z" },
        ],
        reason: "2 rechazos en 2 empresas en 90 días y 2 entregas; 3 pedidos abiertos hoy en la red.",
      },
    ],
  },
};

const pintar = () =>
  render(
    <TooltipProvider>
      <OperacionRed />
    </TooltipProvider>,
  );

const tarjeta = (nombre: string) => screen.getByRole("region", { name: nombre });
const celdas = (fila: HTMLElement) => within(fila).getAllByRole("cell").map((c) => c.textContent ?? "");
async function textoDelTip(boton: HTMLElement): Promise<string> {
  fireEvent.focus(boton);
  return (await screen.findByRole("tooltip")).textContent ?? "";
}

beforeEach(() => {
  jest.clearAllMocks();
  mockHooks.cod = consulta(COD);
  mockHooks.fraude = consulta(FRAUDE_APAGADA);
  mockHooks.insights = consulta(INSIGHTS);
});

describe("COD de la red", () => {
  it("los totales de la red: en tránsito en grande, entregado sin cobrar con lo de más de 14 días aparte, y adelantos", () => {
    pintar();
    const cod = tarjeta("COD de la red");
    expect(within(cod).getByText("Pedidos de los últimos 60 días (del 12-10-2026 al 10-12-2026)")).toBeInTheDocument();
    expect(within(cod).getByRole("group", { name: "En tránsito" })).toHaveTextContent("S/ 150.00");
    expect(within(cod).getByRole("group", { name: "Entregado sin cobrar" })).toHaveTextContent("S/ 1,079.00más de 14 días: S/ 80.00");
    expect(within(cod).getByRole("group", { name: "Adelantos pendientes" })).toHaveTextContent("S/ 50.00");
  });

  it("por empresa, con el nombre de las filas de insights y un enlace a su ficha; sin fila, el comienzo del id", () => {
    pintar();
    const tabla = screen.getByRole("table", { name: "COD por empresa" });
    const filas = within(tabla).getAllByRole("row").slice(1);
    expect(celdas(filas[0])).toEqual(["Empresa Uno", "S/ 0.00", "S/ 999.001 pedido", "S/ 0.00", "S/ 0.00", "S/ 999.00"]);
    expect(celdas(filas[1])).toEqual(["Empresa 0c0c0c0c", "S/ 150.002 pedidos", "S/ 80.001 pedido", "S/ 80.001 pedido", "S/ 50.001 pedido", "S/ 230.00"]);
    expect(within(filas[0]).getByRole("link", { name: "Empresa Uno" })).toHaveAttribute("href", `/superadmin/clientes?ficha=${UNO}`);
    expect(within(tabla).getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Empresa",
      "En tránsito",
      "Entregado sin cobrar",
      "Más de 14 días",
      "Adelantos",
      "COD sin cobrar",
    ]);
  });

  it("por courier, con «Sin courier» para los pedidos que no tienen", () => {
    pintar();
    const tabla = screen.getByRole("table", { name: "COD por courier" });
    const filas = within(tabla).getAllByRole("row").slice(1);
    expect(celdas(filas[0])).toEqual(["Olva Courier", "S/ 0.00", "S/ 999.001 pedido", "S/ 0.00", "S/ 999.00"]);
    expect(celdas(filas[1])).toEqual(["Sin courier", "S/ 150.002 pedidos", "S/ 0.00", "S/ 0.00", "S/ 150.00"]);
  });

  it("el «?» aclara que no es el «COD pendiente» de Liquidaciones, que descuenta la tarifa del courier", async () => {
    pintar();
    const texto = await textoDelTip(within(tarjeta("COD de la red")).getByRole("button", { name: "Qué significa COD de la red" }));
    expect(texto).toContain("No es el «COD pendiente» de Liquidaciones, que descuenta la tarifa del courier");
  });

  it("sin saldos en la red lo dice en cada tabla", () => {
    mockHooks.cod = consulta({ ...COD, companies: [], couriers: [] });
    pintar();
    expect(screen.getByText("Ninguna empresa tiene saldo contra entrega por cobrar")).toBeInTheDocument();
    expect(screen.getByText("Ningún courier tiene saldo contra entrega por cobrar")).toBeInTheDocument();
  });
});

describe("Señales de riesgo de la red", () => {
  it("una lista por regla con el nombre de la empresa y su motivo en una línea", () => {
    pintar();
    const riesgo = tarjeta("Señales de riesgo de la red");
    const f2 = within(riesgo).getByRole("list", { name: "Empresas con rechazo fuera de lo normal" });
    expect(within(f2).getByRole("listitem")).toHaveTextContent(`Empresa Uno · ${MOTIVO_F2}`);
    expect(within(f2).getByRole("link", { name: "Empresa Uno" })).toHaveAttribute("href", `/superadmin/clientes?ficha=${UNO}`);
    const f3 = within(riesgo).getByRole("list", { name: "Cancelados por fraude en Shopify" });
    expect(within(f3).getByRole("listitem")).toHaveTextContent(`Empresa Dos · ${MOTIVO_F3}`);
  });

  it("F-1 apagada: una línea gris que dice qué variable la prende, sin lista ni teléfonos", () => {
    pintar();
    const riesgo = tarjeta("Señales de riesgo de la red");
    const linea = within(riesgo).getByText("Comprador que rechaza en varias empresas: apagado (FRAUD_CROSS_COMPANY_ENABLED)");
    expect(linea).toHaveClass("text-pc-text-soft");
    expect(within(riesgo).queryByRole("list", { name: "Comprador que rechaza en varias empresas" })).not.toBeInTheDocument();
    expect(within(riesgo).queryByText(/\*\*\*/)).not.toBeInTheDocument();
  });

  it("F-1 prendida: el teléfono tal como llega (enmascarado), su motivo y los pedidos abiertos con su empresa", () => {
    mockHooks.fraude = consulta(FRAUDE_PRENDIDA);
    pintar();
    const riesgo = tarjeta("Señales de riesgo de la red");
    expect(within(riesgo).queryByText(/apagado \(FRAUD_CROSS_COMPANY_ENABLED\)/)).not.toBeInTheDocument();
    const f1 = within(riesgo).getByRole("list", { name: "Comprador que rechaza en varias empresas" });
    const item = within(f1).getByRole("listitem");
    expect(within(item).getByText("*** *** 321")).toBeInTheDocument();
    expect(item).toHaveTextContent("2 rechazos en 2 empresas en 90 días y 2 entregas; 3 pedidos abiertos hoy en la red.");
    expect(item).toHaveTextContent(
      "Abiertos: ORD-PRUEBA-1 (Empresa Uno, PENDIENTE, 09-12-2026) · sin número (Empresa Dos, CONFIRMADO, 07-12-2026) y 1 más",
    );
  });

  it("una regla sin casos lo dice con su ventana", () => {
    mockHooks.fraude = consulta({
      ...FRAUDE_PRENDIDA,
      companyRejections: { window: VENTANA, rows: [] },
      shopifyFraud: { window: VENTANA, rows: [] },
      crossCompany: { enabled: true, window: { from: "2026-09-12", to: "2026-12-10", days: 90 }, rows: [] },
    });
    pintar();
    const riesgo = tarjeta("Señales de riesgo de la red");
    expect(within(riesgo).getByText("Ninguna en los últimos 30 días.")).toBeInTheDocument();
    expect(within(riesgo).getByText("Ninguno en los últimos 30 días.")).toBeInTheDocument();
    expect(within(riesgo).getByText("Ninguno en los últimos 90 días.")).toBeInTheDocument();
  });

  it("el «?» de cada regla dice sus umbrales, con la mediana de la red", async () => {
    pintar();
    const riesgo = tarjeta("Señales de riesgo de la red");
    const texto = await textoDelTip(within(riesgo).getByRole("button", { name: "Qué significa Empresas con rechazo fuera de lo normal" }));
    expect(texto).toContain("30 o más pedidos terminados en 30 días");
    expect(texto).toContain("20 puntos o más por debajo de la mediana de la red (hoy 95.0 %, sobre 5 empresas medidas)");
    expect(texto).toContain("rechazo de 40 % o más");
  });
});

describe("cada tarjeta cae sola", () => {
  it("COD caído: su tarjeta dice «No se pudo leer» con Reintentar y las señales se ven", () => {
    const refetch = jest.fn();
    mockHooks.cod = { ...falla(500), refetch };
    pintar();
    const cod = tarjeta("COD de la red");
    expect(within(cod).getByText("No se pudo leer el COD de la red")).toBeInTheDocument();
    fireEvent.click(within(cod).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    expect(within(tarjeta("Señales de riesgo de la red")).getByRole("list", { name: "Cancelados por fraude en Shopify" })).toBeInTheDocument();
  });

  it("señales caídas: su tarjeta lo dice y el COD se ve; sin permiso no ofrece reintentar", () => {
    mockHooks.fraude = falla(403);
    pintar();
    expect(within(tarjeta("Señales de riesgo de la red")).getByText("Tu cuenta no tiene permiso para ver las señales de riesgo")).toBeInTheDocument();
    expect(within(tarjeta("Señales de riesgo de la red")).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(screen.getByRole("table", { name: "COD por empresa" })).toBeInTheDocument();
  });

  it("sin insights los nombres son el comienzo del id, con una franja y Reintentar; los números se ven igual", () => {
    const refetch = jest.fn();
    mockHooks.insights = { ...falla(500), refetch };
    pintar();
    const franja = screen.getByRole("alert");
    expect(franja).toHaveTextContent("No se pudo leer los nombres de las empresas");
    fireEvent.click(within(franja).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    const tabla = screen.getByRole("table", { name: "COD por empresa" });
    expect(within(tabla).getByRole("link", { name: "Empresa 0a0a0a0a" })).toBeInTheDocument();
    expect(within(tabla).getByText("S/ 999.00", { selector: ".font-bold" })).toBeInTheDocument();
  });

  it("mientras insights carga no hay franja: los nombres llegan después", () => {
    mockHooks.insights = consulta(undefined);
    pintar();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "COD por empresa" })).getByText("Empresa 0a0a0a0a")).toBeInTheDocument();
  });
});
