/**
 * Tests: Unit Economics del superadmin (FEAT-37 T4-1) — los seis indicadores, los avisos de arriba, el desglose del
 * costo de servir, las tablas por plan y por canal y el mes en la URL. Datos inventados: los números son los del
 * ejemplo del backend (20 clientes, MRR 3060, CAC 700, LTV/CAC 3,3x).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { monthLabel } from "@/lib/superadmin/fechas";
import type { UnitEconomics, UnitEconomicsChannelRow } from "@/lib/superadmin/types";
import { TablaCacPorCanal, UnitEconomicsView } from "../_components/UnitEconomicsView";

let mockQuery = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => "/superadmin/unit-economics",
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));

let mockData: UnitEconomics;
const mockUseUnitEconomics = jest.fn();
jest.mock("@/hooks/useSuperadminData", () => ({
  useUnitEconomics: (mes: string | null) => mockUseUnitEconomics(mes),
}));

const canal = (channel: string, label: string, over: Partial<UnitEconomicsChannelRow> = {}): UnitEconomicsChannelRow => ({
  channel,
  label,
  investment: null,
  newCustomers: 0,
  cac: null,
  ltvToCac: null,
  ltvToCacInfinite: false,
  ...over,
});

const base: UnitEconomics = {
  month: "2026-12",
  current: false,
  availableMonths: ["2026-12", "2026-11", "2026-10"],
  payingCustomers: 20,
  mrr: 3060,
  arpu: 153,
  assumptionsMonth: "2026-12",
  assumptionsInherited: false,
  costToServe: {
    total: 26.59,
    infra: 8,
    gateway: 4.59,
    gatewayPct: 3,
    support: 12,
    courierOps: 1.4,
    courierOpsPerClient: 4,
    courierCustomers: 7,
    sunatOps: 0.6,
    sunatOpsPerClient: 3,
    sunatCustomers: 4,
    customers: 20,
    addOnsFromToday: false,
  },
  margin: 126.41,
  marginPct: 0.8262,
  extraRevenue: { ok: true, courierAgreements: 180, mercadoPagoCommission: 60, perClient: 12 },
  contribution: 138.41,
  churn: {
    rate: 0.06,
    months: [
      { month: "2026-09", lost: 1, base: 15 },
      { month: "2026-10", lost: 1, base: 17 },
      { month: "2026-11", lost: 1, base: 19 },
    ],
  },
  lifetimeMonths: 16.7,
  ltv: 2306.83,
  adSpendTotal: 4200,
  newCustomers: 6,
  cac: 700,
  ltvToCac: 3.3,
  ltvToCacInfinite: false,
  health: "HEALTHY",
  paybackMonths: 5.1,
  paybackNever: false,
  byPlan: [
    { plan: "Basic", customers: 12, mrr: 1188, arpu: 99, costToServe: 20.5, margin: 78.5, marginPct: 0.793, ltv: 1500 },
    { plan: "Medium", customers: 8, mrr: 1872, arpu: 234, costToServe: 35, margin: 199, marginPct: 0.8504, ltv: 3200 },
  ],
  byChannel: [
    canal("CANAL_A", "Canal A", { investment: 3200, newCustomers: 4, cac: 800, ltvToCac: 2.9 }),
    canal("CANAL_B", "Canal B", { investment: 1000, newCustomers: 1, cac: 1000, ltvToCac: 2.3 }),
  ],
  withoutChannel: canal("NONE", "Sin canal", { newCustomers: 1 }),
  blended: canal("BLENDED", "Blended", { investment: 4200, newCustomers: 6, cac: 700, ltvToCac: 3.3 }),
  newWithoutChannelUserIds: [],
};

const pintar = (over: Partial<UnitEconomics> = {}) => {
  mockData = { ...base, ...over };
  return render(
    <TooltipProvider>
      <UnitEconomicsView />
    </TooltipProvider>,
  );
};

const kpi = (nombre: string) => within(screen.getByRole("region", { name: nombre }));

beforeEach(() => {
  mockQuery = "";
  mockReplace.mockClear();
  mockUseUnitEconomics.mockReset();
  mockUseUnitEconomics.mockImplementation(() => ({
    data: mockData,
    isPending: false,
    isError: false,
    isFetching: false,
    error: null,
    refetch: jest.fn(),
  }));
});

it("muestraLosSeisIndicadores", () => {
  pintar();
  expect(kpi("CAC").getByText("S/ 700")).toBeInTheDocument();
  expect(kpi("CAC").getByText("por cliente nuevo")).toBeInTheDocument();
  expect(kpi("LTV").getByText(formatSolesDecimales(2306.83))).toBeInTheDocument();
  expect(kpi("LTV").getByText("vida 16,7 m")).toBeInTheDocument();
  expect(kpi("LTV / CAC").getByText("3,3x")).toBeInTheDocument();
  expect(kpi("LTV / CAC").getByText("Saludable (≥ 3x)")).toBeInTheDocument();
  expect(kpi("Payback").getByText("5,1 m")).toBeInTheDocument();
  expect(kpi("Payback").getByText("recuperás el CAC")).toBeInTheDocument();
  expect(kpi("ARPU").getByText("S/ 153")).toBeInTheDocument();
  expect(kpi("ARPU").getByText("ingreso por cliente/mes")).toBeInTheDocument();
  expect(kpi("Margen contrib.").getByText("82,6 %")).toBeInTheDocument();
  expect(kpi("Margen contrib.").getByText(`${formatSolesDecimales(126.41)}/cliente`)).toBeInTheDocument();
});

it("sinSupuestosMuestraCargalos", () => {
  pintar({
    assumptionsMonth: null,
    costToServe: { ...base.costToServe, total: null, infra: null, gateway: null, support: null, courierOps: null, sunatOps: null },
    margin: null,
    marginPct: null,
    contribution: null,
    lifetimeMonths: null,
    ltv: null,
    ltvToCac: null,
    health: null,
    paybackMonths: null,
  });
  expect(screen.getAllByText("Cargá los supuestos en Configuración").length).toBeGreaterThan(0);
  const enlace = screen.getAllByRole("link", { name: "Cargá los supuestos en Configuración" })[0];
  expect(enlace).toHaveAttribute("href", "/superadmin/configuracion?mes=2026-12");
  for (const nombre of ["CAC", "LTV", "LTV / CAC", "Payback", "Margen contrib."]) {
    expect(kpi(nombre).getByText("Cargá los supuestos en Configuración")).toBeInTheDocument();
  }
  expect(within(screen.getByRole("region", { name: "Economía por plan" })).getByText("Cargá los supuestos en Configuración")).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "CAC por canal" })).getByText("Cargá los supuestos en Configuración")).toBeInTheDocument();
  // El ARPU se muestra igual y ningún número que dependa de los supuestos queda a la vista.
  expect(kpi("ARPU").getByText("S/ 153")).toBeInTheDocument();
  expect(screen.queryByText("S/ 700")).not.toBeInTheDocument();
});

it("avisaSupuestosHeredados", () => {
  pintar({ assumptionsInherited: true, assumptionsMonth: "2026-10" });
  expect(screen.getByText(`Usa los supuestos de ${monthLabel("2026-10")}`)).toBeInTheDocument();
});

it("extraNoDisponible", () => {
  pintar({ extraRevenue: { ok: false, courierAgreements: null, mercadoPagoCommission: null, perClient: null } });
  expect(screen.getByText("Ingreso aparte del plan: no disponible")).toBeInTheDocument();
});

it("ratioInfinito", () => {
  pintar({ cac: 0, ltvToCac: null, ltvToCacInfinite: true });
  expect(kpi("LTV / CAC").getByText("∞")).toBeInTheDocument();
});

it("completarLlevaAClientesSinCanal", () => {
  pintar({ newWithoutChannelUserIds: ["u1", "u2"] });
  expect(screen.getByText("2 clientes nuevos de este mes no tienen canal")).toBeInTheDocument();
  const completar = screen.getByRole("link", { name: "Completar" });
  expect(completar).toHaveAttribute("href", expect.stringContaining("filtro=sin-canal"));
  expect(completar).toHaveAttribute("href", "/superadmin/clientes?filtro=sin-canal");
});

it("sinFotoPorPlan", () => {
  pintar({ byPlan: null });
  expect(within(screen.getByRole("region", { name: "Economía por plan" })).getByText("Sin foto de ese mes")).toBeInTheDocument();
});

it("cambiarMesActualizaLaUrl", () => {
  pintar();
  fireEvent.change(screen.getByLabelText("Mes"), { target: { value: "2026-11" } });
  expect(mockReplace).toHaveBeenCalledWith("/superadmin/unit-economics?mes=2026-11", { scroll: false });
});

describe("el mes y la URL", () => {
  it("sin mes en la URL pide el mes en curso y el selector muestra el mes de la respuesta", () => {
    pintar();
    expect(mockUseUnitEconomics).toHaveBeenCalledWith(null);
    expect(screen.getByLabelText("Mes")).toHaveValue("2026-12");
  });

  it("con ?mes= pide ese mes", () => {
    mockQuery = "mes=2026-11";
    pintar({ month: "2026-11" });
    expect(mockUseUnitEconomics).toHaveBeenCalledWith("2026-11");
  });

  it("un ?mes= que no es yyyy-MM pide el mes en curso", () => {
    mockQuery = "mes=basura";
    pintar();
    expect(mockUseUnitEconomics).toHaveBeenCalledWith(null);
  });

  it("cambiar de mes conserva los demás parámetros de la URL", () => {
    mockQuery = "otro=1&mes=2026-12";
    pintar();
    fireEvent.change(screen.getByLabelText("Mes"), { target: { value: "2026-10" } });
    expect(mockReplace).toHaveBeenCalledWith("/superadmin/unit-economics?otro=1&mes=2026-10", { scroll: false });
  });

  it("el mes en curso dice «(en curso)» en el selector y «Editar supuestos» lleva ese mes a Configuración", () => {
    pintar({ current: true });
    expect(screen.getByRole("option", { name: `${monthLabel("2026-12")} (en curso)` })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: monthLabel("2026-10") })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar supuestos →" })).toHaveAttribute("href", "/superadmin/configuracion?mes=2026-12");
  });
});

describe("avisos", () => {
  it("un mes cerrado con todo en orden no lleva avisos", () => {
    pintar();
    expect(screen.queryByText(/Mes en curso:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Usa los supuestos de/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Prorrateo con los add-ons de hoy/)).not.toBeInTheDocument();
    expect(screen.queryByText("Ingreso aparte del plan: no disponible")).not.toBeInTheDocument();
    expect(screen.queryByText(/no tienen canal/)).not.toBeInTheDocument();
  });

  it("el mes en curso avisa que sus números son del mes parcial", () => {
    pintar({ current: true });
    expect(screen.getByText("Mes en curso: nuevos, bajas e inversión son del mes parcial")).toBeInTheDocument();
  });

  it("sin foto del mes avisa que el prorrateo usa los add-ons de hoy", () => {
    pintar({ costToServe: { ...base.costToServe, addOnsFromToday: true } });
    expect(screen.getByText("Prorrateo con los add-ons de hoy: no hay foto de ese mes")).toBeInTheDocument();
  });

  it("un solo cliente sin canal va en singular", () => {
    pintar({ newWithoutChannelUserIds: ["u1"] });
    expect(screen.getByText("1 cliente nuevo de este mes no tiene canal")).toBeInTheDocument();
  });

  it("los avisos salen en el orden de la pantalla", () => {
    pintar({
      current: true,
      assumptionsInherited: true,
      assumptionsMonth: "2026-10",
      costToServe: { ...base.costToServe, addOnsFromToday: true },
      extraRevenue: { ok: false, courierAgreements: null, mercadoPagoCommission: null, perClient: null },
      newWithoutChannelUserIds: ["u1"],
    });
    const textos = [
      "Mes en curso: nuevos, bajas e inversión son del mes parcial",
      `Usa los supuestos de ${monthLabel("2026-10")}`,
      "Prorrateo con los add-ons de hoy: no hay foto de ese mes",
      "Ingreso aparte del plan: no disponible",
      "1 cliente nuevo de este mes no tiene canal",
    ];
    const nodos = textos.map((t) => screen.getByText(t));
    for (let i = 1; i < nodos.length; i += 1) {
      expect(nodos[i - 1].compareDocumentPosition(nodos[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});

describe("indicadores sin dato", () => {
  it("el payback que no se recupera lo dice con palabras", () => {
    pintar({ paybackNever: true, paybackMonths: null });
    expect(kpi("Payback").getByText("no se recupera")).toBeInTheDocument();
  });

  it("sinRatioNoHaySemaforo: con el LTV / CAC en «—» no se pinta la pastilla verde ni amarilla aunque llegue la salud", () => {
    for (const health of ["HEALTHY", "ACCEPTABLE"] as const) {
      const { unmount } = pintar({ ltvToCac: null, ltvToCacInfinite: false, health });
      expect(kpi("LTV / CAC").getByText("—")).toBeInTheDocument();
      expect(kpi("LTV / CAC").queryByText(/Saludable|Aceptable|En rojo/)).not.toBeInTheDocument();
      unmount();
    }
  });

  it("rojoSinRatio: con LTV negativo y CAC 0 el ratio es «—» pero el rojo se ve, con su propio texto", () => {
    pintar({ ltv: -120.5, cac: 0, ltvToCac: null, ltvToCacInfinite: false, health: "RED" });
    expect(kpi("LTV / CAC").getByText("—")).toBeInTheDocument();
    expect(kpi("LTV / CAC").getByText("En rojo (LTV negativo)")).toBeInTheDocument();
    expect(kpi("LTV / CAC").queryByText(/< 1,5x/)).not.toBeInTheDocument();
  });

  it("con el ratio a la vista la pastilla sigue (también el infinito y el rojo con ratio)", () => {
    pintar({ ltvToCac: null, ltvToCacInfinite: true, health: "HEALTHY" });
    expect(kpi("LTV / CAC").getByText("∞")).toBeInTheDocument();
    expect(kpi("LTV / CAC").getByText("Saludable (≥ 3x)")).toBeInTheDocument();
  });

  it("el rojo con un ratio negativo se pinta", () => {
    pintar({ ltvToCac: -0.4, health: "RED" });
    expect(kpi("LTV / CAC").getByText("-0,4x")).toBeInTheDocument();
    expect(kpi("LTV / CAC").getByText("En rojo (< 1,5x)")).toBeInTheDocument();
  });

  it("un null se muestra «—», nunca 0", () => {
    pintar({ cac: null, ltv: null, ltvToCac: null, health: null, paybackMonths: null, lifetimeMonths: null, margin: null, marginPct: null });
    expect(kpi("CAC").getByText("—")).toBeInTheDocument();
    expect(kpi("LTV").getByText("—")).toBeInTheDocument();
    expect(kpi("LTV / CAC").getByText("—")).toBeInTheDocument();
    expect(kpi("Payback").getByText("—")).toBeInTheDocument();
    expect(kpi("Margen contrib.").getByText("—")).toBeInTheDocument();
  });
});

describe("economía por cliente", () => {
  it("lista ARPU, costo de servir, margen con su porcentaje, ingreso aparte y contribución total", () => {
    pintar();
    const tarjeta = within(screen.getByRole("region", { name: "Economía por cliente (mensual)" }));
    expect(tarjeta.getByText("ARPU")).toBeInTheDocument();
    expect(tarjeta.getByText("S/ 153")).toBeInTheDocument();
    expect(tarjeta.getByText("− Costo de servir")).toBeInTheDocument();
    expect(tarjeta.getByText(`− ${formatSolesDecimales(26.59)}`)).toBeInTheDocument();
    expect(tarjeta.getByText("= Margen de contribución")).toBeInTheDocument();
    expect(tarjeta.getByText(`${formatSolesDecimales(126.41)} (82,6 %)`)).toBeInTheDocument();
    expect(tarjeta.getByText("+ Ingreso aparte del plan")).toBeInTheDocument();
    expect(tarjeta.getByText("+ S/ 12")).toBeInTheDocument();
    expect(tarjeta.getByText("= Contribución total")).toBeInTheDocument();
    expect(tarjeta.getByText(formatSolesDecimales(138.41))).toBeInTheDocument();
  });

  it("desgloseDelIngresoAparte: dice cuánto es de convenios con couriers y cuánto de la comisión de Mercado Pago", () => {
    pintar();
    const tarjeta = within(screen.getByRole("region", { name: "Economía por cliente (mensual)" }));
    expect(tarjeta.getByText("Convenios con couriers: S/ 180 · Comisión Mercado Pago: S/ 60 (totales del mes)")).toBeInTheDocument();
  });

  it("el desglose del ingreso aparte usa «—» donde falta el monto", () => {
    pintar({ extraRevenue: { ok: false, courierAgreements: null, mercadoPagoCommission: null, perClient: null } });
    const tarjeta = within(screen.getByRole("region", { name: "Economía por cliente (mensual)" }));
    expect(tarjeta.getByText("Convenios con couriers: — · Comisión Mercado Pago: — (totales del mes)")).toBeInTheDocument();
  });

  it("la nota nombra los meses del churn, la vida media y el LTV", () => {
    pintar();
    const tarjeta = within(screen.getByRole("region", { name: "Economía por cliente (mensual)" }));
    expect(
      tarjeta.getByText(
        `Churn mensual: 6,0 % (${monthLabel("2026-09")}: 1 de 15 · ${monthLabel("2026-10")}: 1 de 17 · ${monthLabel("2026-11")}: 1 de 19)`,
      ),
    ).toBeInTheDocument();
    expect(tarjeta.getByText("Vida media: 16,7 m")).toBeInTheDocument();
    expect(tarjeta.getByText(`LTV: ${formatSolesDecimales(2306.83)}`)).toBeInTheDocument();
  });

  it("un churn de 0 dice «sin bajas en 3 meses» y la vida media queda en «—»", () => {
    pintar({ churn: { rate: 0, months: base.churn.months }, lifetimeMonths: null, ltv: null, ltvToCac: null, health: null });
    const tarjeta = within(screen.getByRole("region", { name: "Economía por cliente (mensual)" }));
    expect(tarjeta.getByText("Churn mensual: sin bajas en 3 meses")).toBeInTheDocument();
    expect(tarjeta.getByText("Vida media: —")).toBeInTheDocument();
  });
});

describe("costo de servir, detallado", () => {
  it("muestra el total por cliente y cada componente con su base", () => {
    pintar();
    const tarjeta = within(screen.getByRole("region", { name: "Costo de servir, detallado" }));
    expect(tarjeta.getByText(`${formatSolesDecimales(26.59)} por cliente`)).toBeInTheDocument();
    const fila = (nombre: string) => tarjeta.getByText(nombre).closest("tr") as HTMLElement;
    expect(fila("Infraestructura")).toHaveTextContent("fijo");
    expect(fila("Pasarela (Flow 3 %)")).toHaveTextContent("% del cobro");
    expect(fila("Pasarela (Flow 3 %)")).toHaveTextContent(formatSolesDecimales(4.59));
    expect(fila("Soporte")).toHaveTextContent("equipo ÷ clientes");
    expect(fila("Operación Courier")).toHaveTextContent("prorrateo (7/20)");
    expect(fila("Operación SUNAT")).toHaveTextContent("prorrateo (4/20)");
    expect(fila("Total")).toHaveTextContent(formatSolesDecimales(26.59));
  });
});

describe("tablas", () => {
  it("economía por plan: una fila por plan con sus siete columnas", () => {
    pintar();
    const tabla = screen.getByRole("table", { name: "Economía por plan" });
    const cabeceras = within(tabla)
      .getAllByRole("columnheader")
      .map((c) => c.textContent?.replace(/[▲▼]/g, "").trim());
    expect(cabeceras).toEqual(["Plan", "Clientes", "ARPU", "Costo de servir", "Margen", "Margen %", "LTV"]);
    const basic = within(tabla).getByText("Basic").closest("tr") as HTMLElement;
    expect(basic).toHaveTextContent("12");
    expect(basic).toHaveTextContent("S/ 99");
    expect(basic).toHaveTextContent("79,3 %");
  });

  it("CAC por canal: los canales, después «Sin canal» y «Blended» en negrita", () => {
    pintar();
    const tabla = within(screen.getByRole("table", { name: "CAC por canal" }));
    const filas = tabla.getAllByRole("row").slice(1);
    expect(filas.map((f) => within(f).getAllByRole("cell")[0].textContent)).toEqual(["Canal A", "Canal B", "Sin canal", "Blended"]);
    expect(filas[2].className).toContain("font-bold");
    expect(filas[3].className).toContain("font-bold");
    expect(filas[0].className).not.toContain("font-bold");
    expect(filas[0]).toHaveTextContent("S/ 3,200");
    expect(filas[0]).toHaveTextContent("S/ 800");
    expect(filas[0]).toHaveTextContent("2,9x");
    // Sin inversión cargada no hay CAC: «—», no cero.
    expect(filas[2]).toHaveTextContent("—");
    expect(filas[3]).toHaveTextContent("3,3x");
  });

  it("un canal con inversión 0 y nuevos muestra «∞»", () => {
    pintar({ byChannel: [canal("CANAL_A", "Canal A", { investment: 0, newCustomers: 2, cac: 0, ltvToCac: null, ltvToCacInfinite: true })] });
    const tabla = within(screen.getByRole("table", { name: "CAC por canal" }));
    expect(tabla.getByText("Canal A").closest("tr")).toHaveTextContent("∞");
  });
});

// T6-2b (Adquisición): «Origen & CAC» reusa esta tabla suelta, sin la tarjeta ni el resto de la vista.
describe("TablaCacPorCanal", () => {
  it("es la tabla «CAC por canal» sola, con «Sin canal» y «Blended»", () => {
    render(<TablaCacPorCanal data={{ ...base }} />);
    const tabla = within(screen.getByRole("table", { name: "CAC por canal" }));
    expect(tabla.getAllByRole("row").slice(1).map((f) => within(f).getAllByRole("cell")[0].textContent)).toEqual([
      "Canal A",
      "Canal B",
      "Sin canal",
      "Blended",
    ]);
    expect(screen.queryByRole("region", { name: "CAC por canal" })).not.toBeInTheDocument();
  });

  it("sin supuestos del mes pide cargarlos en lugar de mostrar una tabla vacía", () => {
    render(<TablaCacPorCanal data={{ ...base, assumptionsMonth: null }} />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cargá los supuestos en Configuración" })).toHaveAttribute(
      "href",
      "/superadmin/configuracion?mes=2026-12",
    );
  });
});
