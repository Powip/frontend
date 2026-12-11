/**
 * Tests: Ingresos del superadmin — proyección (total = cobrado + automático, manual y renovación apagada aparte),
 * cómo se cobra cada vencimiento, tabla mensual y Excel. Datos inventados.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { descargarTabla } from "@/lib/superadmin/excel";
import type { AdminOverview } from "@/lib/superadmin/types";
import { IngresosView } from "../_components/IngresosView";

let mockQuery = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => "/superadmin/ingresos",
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));
jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn().mockResolvedValue(undefined) }));
// La sección de integraciones tiene sus propios tests (IngresosIntegraciones.test.tsx).
jest.mock("../_components/IngresosIntegraciones", () => ({ IngresosIntegraciones: () => null }));

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });

const mes = (month: string, over: Partial<AdminOverview["months"][number]> = {}) => ({
  month,
  collectedPlan: 0,
  collectedOther: 0,
  customers: 0,
  newCustomers: 0,
  newAmount: 0,
  renewed: 0,
  renewedAmount: 0,
  returned: 0,
  returnedAmount: 0,
  lost: 0,
  lostAmount: 0,
  failed: 0,
  failedAmount: 0,
  closingMrr: 0,
  closingCustomers: 0,
  openingMrr: 0,
  newMrr: 0,
  returnedMrr: 0,
  expansionMrr: 0,
  expansionCount: 0,
  contractionMrr: 0,
  contractionCount: 0,
  churnMrr: 0,
  nrr: null,
  unbilledChange: null,
  ...over,
});

const overview: AdminOverview = {
  generatedAt: "2026-12-02T15:00:00Z",
  today: "2026-12-02",
  mrr: { total: 2917, plans: 2231, addOns: 656, extraRuc: 30 },
  payingCustomers: 19,
  payingByGateway: [
    { gateway: "FLOW", customers: 16, mrr: 2504 },
    { gateway: "MANUAL", customers: 3, mrr: 413 },
  ],
  byPlan: [{ plan: "Basic", customers: 10, mrr: 990 }],
  overdue: { customers: 1, amount: 129 },
  comparable: { today: 2887, previousClose: 2887 },
  collected: { month: "2026-12", plan: 15, proration: 0, extraRuc: 0, total: 15 },
  projection: { collected: 15, automatic: 2315, manualToCollect: 413, renewalOff: 159, total: 2330 },
  expiring: [
    { userId: "u1", subscriptionId: "s1", plan: "Basic", gateway: "MANUAL", endDate: "2026-12-05", amount: 99, autoRenewal: false, scheduled: false },
    { userId: "u2", subscriptionId: "s2", plan: "Medium", gateway: "MANUAL", endDate: "2026-12-06", amount: 159, autoRenewal: false, scheduled: true },
    { userId: "u3", subscriptionId: "s3", plan: "Basic", gateway: "FLOW", endDate: "2026-12-07", amount: 99, autoRenewal: true, scheduled: false },
  ],
  months: [
    mes("2026-10", { newCustomers: 17, newAmount: 2680, closingMrr: 2680, closingCustomers: 17 }),
    mes("2026-11", { newCustomers: 9, newAmount: 1337, renewed: 10, lost: 5, lostAmount: 934, closingMrr: 2887, closingCustomers: 19 }),
    mes("2026-12", { collectedPlan: 15, closingMrr: 2887, closingCustomers: 19 }),
  ],
  goals: { mrr: 15000, customers: 100 },
  byAddOn: [],
  addOnCatalog: [],
  arr: 35004,
  nrr3m: 0.9313,
};

let mockClientes: unknown[] = [];
let mockCohortes: Record<string, unknown> = ok({ generatedAt: "", today: "2026-12-02", months: 12, cohorts: [] });
const cargandoT5 = () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() });
let mockFacturas: Record<string, unknown> = cargandoT5();
let mockAvisos: Record<string, unknown> = cargandoT5();

jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminOverview: () => ok(overview),
  useAdminClients: () =>
    ok({ generatedAt: "", today: "2026-12-02", accessDeadline: null, pilotCompanyIds: [], exemptCompanyIds: [], suspendedCompanyIds: [], accessOverrides: [], accessWithoutSubscription: null, clients: mockClientes }),
  useSuperadminCompanies: () =>
    ok([
      { id: "c1", name: "Empresa uno", userId: "u1" },
      { id: "c2", name: "Empresa dos", userId: "u2" },
      { id: "c3", name: "Empresa tres", userId: "u3" },
    ]),
  useUsersSummary: () => ok([]),
  useAdminCohorts: () => mockCohortes,
  // T5-5: el contenido de facturas y cobranza se prueba en IngresosCobranza.test.tsx; acá, dónde van y a qué ficha llevan.
  useFacturas: () => mockFacturas,
  useAvisosDeHoy: () => mockAvisos,
}));

beforeEach(() => {
  mockQuery = "";
  (descargarTabla as jest.Mock).mockClear();
  mockCohortes = ok({ generatedAt: "", today: "2026-12-02", months: 12, cohorts: [] });
  mockFacturas = cargandoT5();
  mockAvisos = cargandoT5();
});

const pintar = () =>
  render(
    <TooltipProvider>
      <IngresosView />
    </TooltipProvider>,
  );

it("la proyección suma cobrado y automático, y deja aparte lo manual y lo apagado", () => {
  pintar();
  const proyeccion = screen.getByRole("region", { name: "Proyección de diciembre" });
  expect(within(proyeccion).getByText("S/ 15")).toBeInTheDocument();
  expect(within(proyeccion).getByText("S/ 2,315")).toBeInTheDocument();
  expect(within(proyeccion).getByText("S/ 2,330")).toBeInTheDocument();
  expect(within(proyeccion).getByText("S/ 413")).toBeInTheDocument();
  expect(within(proyeccion).getByText("S/ 159")).toBeInTheDocument();
});

it("los textos de lo automático nombran a Flow y a Shopify; RUC extra sigue siendo de Flow", () => {
  pintar();
  const proyeccion = screen.getByRole("region", { name: "Proyección de diciembre" });
  expect(within(proyeccion).getByText("Lo cobrado más lo que Flow y Shopify cobran solos en lo que queda del mes")).toBeInTheDocument();
  expect(within(proyeccion).getByText("+ Cobros automáticos de Flow y Shopify")).toBeInTheDocument();
  expect(within(proyeccion).queryByText("+ Cobros automáticos de Flow")).not.toBeInTheDocument();
  // El RUC extra es una suscripción propia en Flow: no cambia.
  expect(within(screen.getByRole("region", { name: "RUC extra" })).getByText("con suscripción propia en Flow")).toBeInTheDocument();
});

it("dice cómo se cobra cada vencimiento", () => {
  pintar();
  const tabla = screen.getByRole("table", { name: "Vencimientos de los próximos 30 días" });
  const fila = (empresa: string) => within(tabla).getByText(empresa).closest("tr") as HTMLElement;
  expect(fila("Empresa uno")).toHaveTextContent("A mano");
  expect(fila("Empresa dos")).toHaveTextContent("Programada");
  expect(fila("Empresa tres")).toHaveTextContent("Se cobra solo");
});

it("vencimientos: SHOPIFY con renovación dice «Lo cobra Shopify»; sin renovación, «Renovación apagada en Shopify»", () => {
  const originales = overview.expiring;
  overview.expiring = [
    { ...originales[2], userId: "u1", subscriptionId: "s1", gateway: "SHOPIFY", autoRenewal: true },
    { ...originales[2], userId: "u2", subscriptionId: "s2", gateway: "SHOPIFY", autoRenewal: false },
    { ...originales[2], userId: "u3", subscriptionId: "s3", gateway: "FLOW", autoRenewal: false },
  ];
  try {
    pintar();
    const tabla = screen.getByRole("table", { name: "Vencimientos de los próximos 30 días" });
    const fila = (empresa: string) => within(tabla).getByText(empresa).closest("tr") as HTMLElement;
    expect(fila("Empresa uno")).toHaveTextContent("Shopify");
    expect(fila("Empresa uno")).toHaveTextContent("Lo cobra Shopify");
    expect(fila("Empresa dos")).toHaveTextContent("Renovación apagada en Shopify");
    // Flow no cambia.
    expect(fila("Empresa tres")).toHaveTextContent("Renovación apagada");
    expect(fila("Empresa tres")).not.toHaveTextContent("Shopify");
  } finally {
    overview.expiring = originales;
  }
});

it("vencimientos no ofrece registrar pago a quien cobra Shopify", () => {
  const originales = overview.expiring;
  overview.expiring = [{ ...originales[2], userId: "u1", subscriptionId: "s1", gateway: "SHOPIFY", autoRenewal: true }];
  mockClientes = [{ userId: "u1", gateway: "SHOPIFY", subscriptionId: "s-u1" }];
  try {
    pintar();
    expect(screen.queryByRole("button", { name: "Registrar pago" })).not.toBeInTheDocument();
  } finally {
    overview.expiring = originales;
    mockClientes = [];
  }
});

it("con una fila SHOPIFY en payingByGateway se ve la nota del tipo de cambio; sin SHOPIFY, no", () => {
  const originales = overview.payingByGateway;
  const NOTA = "Shopify cobra en dólares: acá se muestra en soles a S/ 3.471 por US$.";
  try {
    pintar();
    expect(screen.queryByText(NOTA)).not.toBeInTheDocument();
    cleanup();

    overview.payingByGateway = [...originales, { gateway: "SHOPIFY", customers: 2, mrr: 381 }];
    pintar();
    const tabla = screen.getByRole("table", { name: "MRR por pasarela" });
    const fila = within(tabla).getByText("Shopify").closest("tr") as HTMLElement;
    expect(fila).toHaveTextContent("2");
    expect(fila).toHaveTextContent("S/ 381");
    expect(within(screen.getByRole("region", { name: "Por pasarela" })).getByText(NOTA)).toBeInTheDocument();
  } finally {
    overview.payingByGateway = originales;
  }
});

it("vencimientos ofrece registrar pago solo a los manuales sin programar", () => {
  mockClientes = ["u1", "u2", "u3"].map((userId) => ({ userId, gateway: userId === "u3" ? "FLOW" : "MANUAL", subscriptionId: `s-${userId}` }));
  pintar();
  const tabla = screen.getByRole("table", { name: "Vencimientos de los próximos 30 días" });
  const fila = (empresa: string) => within(tabla).getByText(empresa).closest("tr") as HTMLElement;
  expect(within(fila("Empresa uno")).getByRole("button", { name: "Registrar pago" })).toBeInTheDocument();
  expect(within(fila("Empresa dos")).queryByRole("button", { name: "Registrar pago" })).not.toBeInTheDocument();
  expect(within(fila("Empresa tres")).queryByRole("button", { name: "Registrar pago" })).not.toBeInTheDocument();
  mockClientes = [];
});

it("la tabla mensual muestra el movimiento de noviembre", () => {
  pintar();
  const tabla = screen.getByRole("table", { name: "Movimiento por mes" });
  const noviembre = within(tabla).getByText("noviembre 2026").closest("tr") as HTMLElement;
  expect(within(noviembre).getByText("9 · S/ 1,337")).toBeInTheDocument();
  expect(within(noviembre).getByText("5 · S/ 934")).toBeInTheDocument();
  expect(within(tabla).getByText("diciembre 2026 (en curso)")).toBeInTheDocument();
});

it("exporta los vencimientos a Excel", () => {
  pintar();
  const seccion = screen.getByRole("region", { name: "Vencimientos" });
  fireEvent.click(within(seccion).getByRole("button", { name: "Excel" }));
  expect(descargarTabla).toHaveBeenCalledWith(expect.objectContaining({ hoja: "Vencimientos" }));
  expect((descargarTabla as jest.Mock).mock.calls[0][0].filas).toHaveLength(3);
});

it("los vencimientos se ven de a 10 y el Excel lleva todos", () => {
  const originales = overview.expiring;
  overview.expiring = Array.from({ length: 12 }, (_, i) => ({ ...originales[2], userId: `v${i}`, subscriptionId: `sv${i}` }));
  try {
    pintar();
    const tabla = screen.getByRole("table", { name: "Vencimientos de los próximos 30 días" });
    expect(within(tabla).getAllByRole("row").slice(1)).toHaveLength(10);
    expect(screen.getByText("Mostrando 1 - 10 de 12 vencimientos")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("region", { name: "Vencimientos" })).getByRole("button", { name: "Excel" }));
    expect((descargarTabla as jest.Mock).mock.calls.at(-1)[0].filas).toHaveLength(12);
  } finally {
    overview.expiring = originales;
  }
});

describe("vencimientos a 7 días (plan 13 M1, menores 4 y 5)", () => {
  const afuera = { userId: "u4", subscriptionId: "s4", plan: "Basic", gateway: "FLOW" as const, endDate: "2026-12-20", amount: 99, autoRenewal: true, scheduled: false };
  const conVencimientoLejano = (fn: () => void) => {
    const originales = overview.expiring;
    overview.expiring = [...originales, afuera];
    try {
      fn();
    } finally {
      overview.expiring = originales;
    }
  };

  it("4: con ?dias=7 la tabla muestra solo lo que vence en 7 días, y el Excel lo mismo", () =>
    conVencimientoLejano(() => {
      mockQuery = "dias=7";
      pintar();
      const tabla = screen.getByRole("table", { name: "Vencimientos de los próximos 7 días" });
      expect(within(tabla).getAllByRole("row").slice(1)).toHaveLength(3);
      expect(within(tabla).queryByText("Usuario u4")).not.toBeInTheDocument();
      const seccion = screen.getByRole("region", { name: "Vencimientos" });
      expect(within(seccion).getByText(/Próximos 7 días/)).toBeInTheDocument();
      fireEvent.click(within(seccion).getByRole("button", { name: "Excel" }));
      const llamada = (descargarTabla as jest.Mock).mock.calls.at(-1)[0];
      expect(llamada.filas).toHaveLength(3);
      expect(llamada.filtros).toContainEqual(["Días", "7"]);
    }));

  it("4: sin el parámetro son los 30 días de siempre", () =>
    conVencimientoLejano(() => {
      pintar();
      const tabla = screen.getByRole("table", { name: "Vencimientos de los próximos 30 días" });
      expect(within(tabla).getAllByRole("row").slice(1)).toHaveLength(4);
    }));

  it("4: quien tiene la baja programada no está en los 7 días (igual que en el aviso), pero sí en los 30", () => {
    mockClientes = [{ userId: "u3", state: "PAYING", gateway: "FLOW", subscriptionId: "s3", cancelRequestedAt: "2026-12-01T10:00:00" }];
    try {
      mockQuery = "dias=7";
      const vista = pintar();
      const tabla = () => screen.getByRole("table", { name: /Vencimientos de los próximos/ });
      expect(within(tabla()).getAllByRole("row").slice(1)).toHaveLength(2);
      expect(within(tabla()).queryByText("Empresa tres")).not.toBeInTheDocument();
      vista.unmount();
      mockQuery = "";
      pintar();
      expect(within(tabla()).getByText("Empresa tres")).toBeInTheDocument();
    } finally {
      mockClientes = [];
    }
  });

  it("4: los botones «7 días» y «30 días» cambian la tabla", () =>
    conVencimientoLejano(() => {
      pintar();
      const seccion = screen.getByRole("region", { name: "Vencimientos" });
      fireEvent.click(within(seccion).getByRole("button", { name: "7 días" }));
      expect(within(seccion).getAllByRole("row").slice(1)).toHaveLength(3);
      expect(within(seccion).getByRole("button", { name: "7 días" })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(within(seccion).getByRole("button", { name: "30 días" }));
      expect(within(seccion).getAllByRole("row").slice(1)).toHaveLength(4);
    }));

  it("7: al tocar «7 días» o «30 días» la URL conserva el ancla #vencimientos", () => {
    mockReplace.mockClear();
    window.location.hash = "#vencimientos";
    try {
      pintar();
      const seccion = screen.getByRole("region", { name: "Vencimientos" });
      fireEvent.click(within(seccion).getByRole("button", { name: "7 días" }));
      expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/ingresos?dias=7#vencimientos", { scroll: false });
    } finally {
      window.location.hash = "";
    }
  });

  it("5: «En mora» dice «1 cliente» en singular y «2 clientes» en plural", () => {
    pintar();
    expect(screen.getByText("1 cliente · S/ 129")).toBeInTheDocument();
    cleanup();
    const original = overview.overdue;
    overview.overdue = { customers: 2, amount: 258 };
    try {
      pintar();
      expect(screen.getByText("2 clientes · S/ 258")).toBeInTheDocument();
    } finally {
      overview.overdue = original;
    }
  });
});

describe("T5-2: ARR, NRR, cascada y cohortes", () => {
  it("ARR y NRR (3 meses) van junto al MRR, con lo que manda el backend y la fórmula en el «?»", async () => {
    pintar();
    const arr = screen.getByRole("region", { name: "ARR" });
    expect(within(arr).getByText("S/ 35,004")).toBeInTheDocument();
    const nrr = screen.getByRole("region", { name: "NRR (3 meses)" });
    expect(within(nrr).getByText("93.1 %")).toBeInTheDocument();
    expect(within(nrr).getByText("promedio de los 3 últimos meses cerrados")).toBeInTheDocument();
    const kpis = [screen.getByRole("region", { name: "MRR" }), arr, nrr, screen.getByRole("region", { name: "Planes" })];
    for (let i = 1; i < kpis.length; i += 1) {
      expect(kpis[i - 1].compareDocumentPosition(kpis[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    fireEvent.focus(within(nrr).getByRole("button", { name: "Qué significa NRR (3 meses)" }));
    expect((await screen.findByRole("tooltip")).textContent).toContain("(MRR al inicio + subas − bajadas de plan − bajas) ÷ MRR al inicio");
  });

  it("NRR null se ve «—» y dice por qué", () => {
    const original = overview.nrr3m;
    overview.nrr3m = null;
    try {
      pintar();
      const nrr = screen.getByRole("region", { name: "NRR (3 meses)" });
      expect(within(nrr).getByText("—")).toBeInTheDocument();
      expect(within(nrr).getByText("sin meses cerrados con MRR al inicio")).toBeInTheDocument();
    } finally {
      overview.nrr3m = original;
    }
  });

  it("la cascada va antes de «Movimiento mensual», que sigue igual", () => {
    pintar();
    const cascada = screen.getByRole("region", { name: "Cascada del MRR" });
    const movimiento = screen.getByRole("region", { name: "Movimiento mensual" });
    expect(cascada.compareDocumentPosition(movimiento) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(movimiento).getByRole("columnheader", { name: /Bajas \(por mes\)/ })).toBeInTheDocument();
  });

  it("si caen las cohortes, su tarjeta lo dice con Reintentar y el resto de Ingresos se ve", () => {
    const refetch = jest.fn();
    mockCohortes = { data: undefined, isPending: false, isError: true, isFetching: false, error: { response: { status: 500 } }, refetch };
    pintar();
    const cohortes = screen.getByRole("region", { name: "Cohortes" });
    expect(within(cohortes).getByText("No se pudo leer las cohortes")).toBeInTheDocument();
    fireEvent.click(within(cohortes).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Cascada del MRR" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "ARR" })).toBeInTheDocument();
  });
});

describe("T5-5: facturas y cobranza", () => {
  const factura = (id: string, userId: string, companyId: string | null) => ({
    id,
    number: `PW-${id}`,
    userId,
    companyId,
    gateway: "MANUAL",
    kind: "PLAN",
    dueOn: "2026-11-30",
    total: 99,
    taxableBase: 83.9,
    igv: 15.1,
    status: "PENDING",
    state: "OVERDUE",
    stateText: "Vencida",
    daysOverdue: 2,
  });

  it("van después de «En mora», que no cambia, y llevan a la ficha de la empresa del dueño", () => {
    mockFacturas = ok({
      today: "2026-12-02",
      enabled: true,
      totals: { currency: "PEN", receivable: 198, receivableCount: 2, overdue: 99, overdueCount: 1 },
      data: [factura("000001", "u2", null), factura("000002", "u9", null)],
      meta: { page: 1, page_size: 10, total: 2 },
    });
    mockAvisos = ok({
      today: "2026-12-02",
      mode: "OFF",
      pilot: { all: false, companies: 0 },
      sources: { companies: "OK", users: "OK" },
      counts: { total: 0 },
      data: [],
    });
    pintar();
    const mora = screen.getByRole("region", { name: "En mora" });
    expect(within(mora).getByText("1 cliente · S/ 129")).toBeInTheDocument();
    const enMoraHoy = screen.getByRole("region", { name: "En mora (hoy)" });
    expect(enMoraHoy).toHaveTextContent("S/ 129.00");
    const vencidas = screen.getByRole("region", { name: "Facturas vencidas de la red" });
    const cobranza = screen.getByRole("region", { name: "Cobranza de hoy" });
    const cohortes = screen.getByRole("region", { name: "Cohortes" });
    expect(mora.compareDocumentPosition(enMoraHoy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(vencidas.compareDocumentPosition(cobranza) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cobranza.compareDocumentPosition(cohortes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // u2 tiene empresa (c2): su ficha es la de la empresa. u9 no tiene ninguna: la suya, `user:u9`.
    expect(within(vencidas).getByRole("link", { name: "Empresa dos" })).toHaveAttribute("href", "/superadmin/clientes?ficha=c2");
    expect(within(vencidas).getByRole("link", { name: "Usuario u9" })).toHaveAttribute("href", `/superadmin/clientes?ficha=${encodeURIComponent("user:u9")}`);
  });

  it("si caen las facturas y la cobranza, el resto de Ingresos se ve", () => {
    const caida = { data: undefined, isPending: false, isError: true, isFetching: false, error: { response: { status: 500 } }, refetch: jest.fn() };
    mockFacturas = caida;
    mockAvisos = caida;
    pintar();
    expect(screen.getByText("No se pudo leer las facturas SaaS.")).toBeInTheDocument();
    expect(screen.getByText("No se pudo leer la cobranza de hoy.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "En mora" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Cascada del MRR" })).toBeInTheDocument();
  });
});
