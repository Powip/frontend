/**
 * Tests: Clientes del superadmin — filtros con sus números, filtros desde la URL, búsqueda, exentas, ficha con pagos,
 * copiar contacto y uso caído. Datos inventados.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { buildAvisos, buildClientRows } from "@/lib/superadmin/model";
import { TEXTO_EN_RIESGO } from "@/lib/superadmin/senales";
import type { AdminClient, AdminClients, ChannelOption, PlatformUsage, UserSummary } from "@/lib/superadmin/types";
import { descargarTabla } from "@/lib/superadmin/excel";
import { ClienteFicha } from "../_components/ClienteFicha";
import { ClientesView } from "../_components/ClientesView";

let mockQuery = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => "/superadmin/clientes",
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", user: { email: "x" } } }) }));
jest.mock("@/services/companyService", () => ({ createCompany: jest.fn() }));
jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));

const NOW = new Date("2026-12-02T15:00:00Z");
const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });

const client = (userId: string, over: Partial<AdminClient> = {}): AdminClient => ({
  userId,
  state: "PAYING",
  chargeInProgress: false,
  access: "OK",
  plan: "Basic",
  gateway: "FLOW",
  startDate: "2026-11-25",
  endDate: "2026-12-24",
  autoRenewal: true,
  mrr: 99,
  planMrr: 99,
  addOnsMrr: 0,
  nextChargeDate: "2026-12-25",
  nextAmount: 99,
  pendingPlan: null,
  scheduled: null,
  addOns: [],
  extraRucs: [],
  firstPaymentAt: null,
  lastPaymentAt: null,
  lastPaymentAmount: null,
  paymentsCount: 1,
  totalPaid: 99,
  lastFailedAt: null,
  checkoutAttempts: 0,
  subscriptionId: null,
  flowCharging: null,
  acquisitionChannel: null,
  acquisitionPartnerCode: null,
  cancelRequestedAt: null,
  cancelReason: null,
  canUndoCancel: false,
  ...over,
});

const CANALES: ChannelOption[] = [
  { code: "META_ADS", label: "Meta Ads" },
  { code: "REFERRAL_PARTNER", label: "Referido / Partner" },
  { code: "OTHER", label: "Otro" },
];

const user = (id: string, over: Partial<UserSummary> = {}): UserSummary => ({
  id,
  name: `Nombre ${id}`,
  surname: "Prueba",
  email: `${id}@example.test`,
  phoneNumber: "900000000",
  companyId: null,
  roleName: "ADMINISTRADOR",
  status: true,
  createdAt: null,
  lastSignInAt: "2026-12-02T10:00:00Z",
  ...over,
});

const uso: PlatformUsage = {
  generatedAt: "",
  from: "2026-11-03",
  to: "2026-12-02",
  rows: [{ companyId: "c4", created: 448, leads: 0, worked: 0, workedPrev: 0, delivered: 0, deliveredAmount: 0, lastOrderAt: null, marketplaceOrders: 0, shalomOlvaGuides: 0 }],
};

const PLANES = [
  { id: "p1", name: "Basic", price: 99, durationInDays: 30 },
  { id: "p2", name: "Lite", price: 49, durationInDays: 30 },
  { id: "p3", name: "Pro", price: 199, durationInDays: 30 },
];

const mockHooks: Record<string, unknown> = {};
const mockPayments = jest.fn();
const PAGO_UNICO = [{ date: "2026-11-25T10:00:00", concept: "PLAN", amount: 99, status: "PAID", method: "flow" }];
let mockPagosFicha: unknown[] = PAGO_UNICO;

jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminClients: () => mockHooks.clients,
  usePlatformUsage: () => mockHooks.usage,
  useUsersSummary: () => mockHooks.users,
  useSuperadminCompanies: () => mockHooks.companies,
  useIntegraciones: () => mockHooks.integraciones,
  useAdminActions: () => ok([]),
  // Las tarjetas de add-ons de la ficha (T4-2) tienen su propia prueba: acá solo tienen que poder pintarse.
  useAdminOverview: () => mockHooks.overview,
  useSunatUsage: () => mockHooks.sunat,
  useOffers: () => ok([]),
  // Plan 13 R1: los precios de los planes para la regla «bajada de plan».
  usePlanes: () => mockHooks.planes,
  useClientPayments: (userId: string | null) => {
    mockPayments(userId);
    return ok(userId ? mockPagosFicha : []);
  },
}));

beforeEach(() => {
  mockQuery = "";
  mockReplace.mockClear();
  mockPayments.mockReset();
  mockPagosFicha = PAGO_UNICO;
  mockHooks.companies = ok([
    { id: "c1", name: "Empresa c1", userId: "u1", stores: [] },
    { id: "c2", name: "Empresa c2", userId: "u2", stores: [] },
    { id: "c3", name: "Empresa c3", userId: "u3", stores: [] },
    { id: "c4", name: "Empresa c4", userId: "u4", stores: [] },
  ]);
  mockHooks.clients = ok({
    generatedAt: "",
    today: "2026-12-02",
    accessDeadline: null,
    pilotCompanyIds: [],
    exemptCompanyIds: ["c3"],
    suspendedCompanyIds: [],
    accessOverrides: [],
    accessWithoutSubscription: null,
    acquisitionChannels: CANALES,
    clients: [
      client("u1"),
      client("u2", { state: "OVERDUE", mrr: 0 }),
      client("u3", { state: "LOST", mrr: 0 }),
      client("u9", { mrr: 129 }),
    ],
  });
  mockHooks.users = ok([user("u1"), user("u2"), user("u3"), user("u4", { lastSignInAt: "2026-05-01T10:00:00Z" }), user("u9")]);
  mockHooks.usage = ok(uso);
  // Plan 18 F2: el bloque de integraciones llega (la respuesta de la ruta del servidor) y nadie tiene nada conectado.
  mockHooks.integraciones = ok({ ok: true, data: [] });
  // Los comprobantes que emitió cada empresa en 30 días (ms-sunat): ninguna emitió.
  mockHooks.sunat = ok({ sunat: { ok: true, rows: [] } });
  // Plan 13 R1: el catálogo de planes con su precio y el de add-ons (vacío: ninguno se vende).
  mockHooks.planes = ok(PLANES);
  mockHooks.overview = ok({ addOnCatalog: [] });
});

const pintar = () =>
  render(
    <TooltipProvider>
      <ClientesView now={NOW} />
    </TooltipProvider>,
  );

const filas = () => within(screen.getByRole("table", { name: "Clientes" })).getAllByRole("row").slice(1);

it("cada filtro muestra cuántas filas tiene", () => {
  pintar();
  for (const nombre of ["Todos 5", "Pagan 2", "En mora 1", "Se fueron 1", "Sin plan 1", "Cortesía 0", "Sin empresa 1", "Sin canal 4"]) {
    expect(screen.getByRole("button", { name: nombre })).toBeInTheDocument();
  }
  expect(filas()).toHaveLength(5);
});

it("el filtro llega desde la URL", () => {
  mockQuery = "filtro=mora";
  pintar();
  expect(filas()).toHaveLength(1);
  expect(filas()[0]).toHaveTextContent("Empresa c2");
});

it("filtro Suspendidas: llega desde la URL (el enlace de «Qué atender hoy») y trae solo las suspendidas", () => {
  const actual = (mockHooks.clients as { data: AdminClients }).data;
  mockHooks.clients = ok({ ...actual, suspendedCompanyIds: ["c1", "c3"] });
  mockQuery = "filtro=suspendidas";
  pintar();
  expect(screen.getByRole("button", { name: "Suspendidas 2" })).toHaveAttribute("aria-pressed", "true");
  expect(filas()).toHaveLength(2);
  const texto = filas().map((f) => f.textContent).join("|");
  expect(texto).toContain("Empresa c1");
  expect(texto).toContain("Empresa c3");
  expect(texto).not.toContain("Empresa c2");
});

it("el chip Suspendidas filtra al hacer clic", () => {
  const actual = (mockHooks.clients as { data: AdminClients }).data;
  mockHooks.clients = ok({ ...actual, suspendedCompanyIds: ["c2"] });
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Suspendidas 1" }));
  expect(filas()).toHaveLength(1);
  expect(filas()[0]).toHaveTextContent("Empresa c2");
});

it("el enlace de exenciones por vencer abre Clientes con «Solo exentas» marcado", () => {
  mockQuery = "exentas=1";
  pintar();
  expect(screen.getByRole("checkbox", { name: "Solo exentas" })).toBeChecked();
  expect(filas()).toHaveLength(1);
  expect(filas()[0]).toHaveTextContent("Empresa c3");
});

const conClientes = (clients: AdminClient[]) => {
  const actual = (mockHooks.clients as { data: AdminClients }).data;
  mockHooks.clients = ok({ ...actual, clients });
};

it("filtroSinCanal", () => {
  conClientes([client("u1", { acquisitionChannel: "META_ADS" }), client("u2"), client("u9")]);
  mockQuery = "filtro=sin-canal";
  pintar();
  // u3 y u4 no tienen suscripción: sin renglón de cliente no hay canal que mostrar ni que pedir.
  expect(filas()).toHaveLength(2);
  expect(filas().map((f) => f.textContent).join("|")).toContain("Empresa c2");
  expect(filas().map((f) => f.textContent).join("|")).toContain("Nombre u9 Prueba");
  expect(screen.getByRole("button", { name: "Sin canal 2" })).toHaveAttribute("aria-pressed", "true");
});

it("el chip Sin canal deja afuera a quien nunca pagó", () => {
  conClientes([client("u1", { state: "NEVER_PAID", paymentsCount: 0 }), client("u2")]);
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Sin canal 1" }));
  expect(filas()).toHaveLength(1);
  expect(filas()[0]).toHaveTextContent("Empresa c2");
});

describe("menores de la tanda 1 (plan 13 M1)", () => {
  const encabezado = () => screen.getByRole("columnheader", { name: /S\/ por mes/ });

  it("1: escribir en la búsqueda o cambiar un filtro conserva el orden de columna elegido", () => {
    pintar();
    fireEvent.click(within(encabezado()).getByRole("button"));
    expect(encabezado()).toHaveAttribute("aria-sort", "descending");
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), { target: { value: "e" } });
    expect(encabezado()).toHaveAttribute("aria-sort", "descending");
    fireEvent.click(screen.getByRole("button", { name: /^Pagan/ }));
    expect(encabezado()).toHaveAttribute("aria-sort", "descending");
    // El orden es el elegido: S/ 129 antes que S/ 99.
    expect(filas()[0]).toHaveTextContent("S/ 129");
  });
});

describe("«cargando» y no «sin datos» (plan 13 M1, menor 3)", () => {
  const pendiente = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
  const filaDe = (nombre: string) => filas().find((f) => f.textContent?.includes(nombre)) as HTMLElement;

  it("3: mientras cargan los usuarios, «Últ. ingreso» y «Uso» dicen «cargando»; si fallan, «sin datos»", () => {
    mockHooks.users = pendiente;
    mockQuery = "filtro=pagan";
    const r = render(
      <TooltipProvider>
        <ClientesView now={NOW} />
      </TooltipProvider>,
    );
    expect(filaDe("Empresa c1")).toHaveTextContent("cargando");
    expect(filaDe("Empresa c1")).not.toHaveTextContent("sin datos");
    r.unmount();
    mockHooks.users = { ...pendiente, isPending: false, isError: true, isFetching: false, error: { response: { status: 500 } } };
    pintar();
    expect(filaDe("Empresa c1")).toHaveTextContent("sin datos");
    expect(filaDe("Empresa c1")).not.toHaveTextContent("cargando");
  });

  it("3: mientras carga el uso, «Trabajados 30 d» y «Uso» dicen «cargando»", () => {
    mockHooks.usage = pendiente;
    mockQuery = "filtro=pagan";
    pintar();
    expect(filaDe("Empresa c1")).toHaveTextContent("cargando");
    expect(filaDe("Empresa c1")).not.toHaveTextContent("sin datos");
  });

  it("3: con los dos cargados no dice «cargando»", () => {
    mockQuery = "filtro=pagan";
    pintar();
    expect(filaDe("Empresa c1")).not.toHaveTextContent("cargando");
  });
});

describe("filtros que siguen la URL (plan 13 M1, menor 2)", () => {
  const vista = () => (
    <TooltipProvider>
      <ClientesView now={NOW} />
    </TooltipProvider>
  );
  const caja = () => screen.getByRole("searchbox", { name: "Buscar cliente" }) as HTMLInputElement;
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("2: escribir filtra al instante pero la URL se toca una sola vez, a los 300 ms de la última tecla", () => {
    render(vista());
    fireEvent.change(caja(), { target: { value: "e" } });
    fireEvent.change(caja(), { target: { value: "em" } });
    fireEvent.change(caja(), { target: { value: "emp" } });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(filas()).toHaveLength(4);
    act(() => void jest.advanceTimersByTime(299));
    expect(mockReplace).not.toHaveBeenCalled();
    act(() => void jest.advanceTimersByTime(1));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith("/superadmin/clientes?q=emp", { scroll: false });
  });

  it("2: un chip toca la URL en el acto y deja el resto de lo que ya tenía", () => {
    mockQuery = "uso=activa";
    render(vista());
    fireEvent.click(screen.getByRole("button", { name: /^En mora/ }));
    expect(mockReplace).toHaveBeenCalledWith("/superadmin/clientes?uso=activa&filtro=mora", { scroll: false });
  });

  it("2: atrás y adelante restauran el filtro y la búsqueda, y tocar la pestaña de la sección (URL limpia) los quita", () => {
    mockQuery = "filtro=mora";
    const r = render(vista());
    expect(filas()).toHaveLength(1);
    const navegar = (query: string) => {
      mockQuery = query;
      r.rerender(vista());
    };
    // Atrás: la URL vuelve sin filtro.
    navegar("");
    expect(filas()).toHaveLength(5);
    expect(screen.getByRole("button", { name: /^Todos/ })).toHaveAttribute("aria-pressed", "true");
    // Adelante: vuelve con filtro y búsqueda.
    navegar("filtro=pagan&q=u9&uso=activa&exentas=1");
    expect(screen.getByRole("button", { name: /^Pagan/ })).toHaveAttribute("aria-pressed", "true");
    expect(caja().value).toBe("u9");
    expect((screen.getByRole("combobox", { name: "Uso" }) as HTMLSelectElement).value).toBe("activa");
    expect(screen.getByRole("checkbox", { name: "Solo exentas" })).toBeChecked();
    // La pestaña de «Clientes» enlaza a /superadmin/clientes sin query.
    navegar("");
    expect(caja().value).toBe("");
    expect(screen.getByRole("checkbox", { name: "Solo exentas" })).not.toBeChecked();
    expect(filas()).toHaveLength(5);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("2: la URL que esta misma vista escribió no pisa lo que se siguió tecleando", () => {
    const r = render(vista());
    fireEvent.change(caja(), { target: { value: "a" } });
    act(() => void jest.advanceTimersByTime(300));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?q=a", { scroll: false });
    // Se sigue tecleando antes de que Next entregue la URL nueva.
    fireEvent.change(caja(), { target: { value: "ab" } });
    mockQuery = "q=a";
    r.rerender(vista());
    expect(caja().value).toBe("ab");
    act(() => void jest.advanceTimersByTime(300));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?q=ab", { scroll: false });
  });

  it("2: al salir de la ruta no queda una búsqueda pendiente que vuelva a navegar", () => {
    const r = render(vista());
    fireEvent.change(caja(), { target: { value: "emp" } });
    r.unmount();
    act(() => void jest.advanceTimersByTime(1000));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("2: los enlaces de «Qué atender hoy» siguen abriendo su filtro", () => {
    const chips: [string, RegExp][] = [
      ["en-riesgo", /^En riesgo/],
      ["sin-empresa", /^Sin empresa/],
      ["suspendidas", /^Suspendidas/],
    ];
    for (const [filtro, nombre] of chips) {
      mockQuery = `filtro=${filtro}`;
      const r = render(vista());
      expect(screen.getByRole("button", { name: nombre })).toHaveAttribute("aria-pressed", "true");
      r.unmount();
    }
    for (const [filtro, nombre] of [["baja-programada", "Baja programada"], ["renovacion-apagada", "Renovación apagada"]]) {
      mockQuery = `filtro=${filtro}`;
      const r = render(vista());
      expect(screen.getByRole("button", { name: `Quitar filtro ${nombre}` })).toBeInTheDocument();
      r.unmount();
    }
  });
});

it("filtra las cuentas que reciben pedidos y nadie entra", () => {
  mockQuery = "uso=recibe-sin-uso";
  pintar();
  expect(filas()).toHaveLength(1);
  expect(filas()[0]).toHaveTextContent("recibe 448");
});

it("busca por empresa y filtra solo exentas", () => {
  pintar();
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), { target: { value: "c1" } });
  expect(filas()).toHaveLength(1);
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), { target: { value: "" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Solo exentas" }));
  expect(filas()).toHaveLength(1);
  expect(filas()[0]).toHaveTextContent("Empresa c3");
});

it("la ficha se abre con los pagos del dueño y deja copiar el contacto", async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
  const ficha = screen.getByRole("dialog");
  expect(within(ficha).getByRole("heading", { name: "Empresa c1" })).toBeInTheDocument();
  expect(mockPayments).toHaveBeenLastCalledWith("u1");
  expect(within(ficha).getByText("Plan")).toBeInTheDocument();
  fireEvent.click(within(ficha).getByRole("button", { name: "Copiar contacto" }));
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("u1@example.test"));
});

it.each(["FLOW", "SHOPIFY"])("un cobro %s en curso se muestra como cobro automático, sin nombrar solo a Flow", (gateway) => {
  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) => (c.userId === "u1" ? { ...c, gateway, chargeInProgress: true } : c)),
  });
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
  const ficha = screen.getByRole("dialog");

  expect(within(ficha).getByText("Cobro")).toBeInTheDocument();
  expect(within(ficha).getByText("en curso (cobro automático)")).toBeInTheDocument();
  expect(within(ficha).queryByText("en curso en Flow")).not.toBeInTheDocument();
});

it("la ficha abierta muestra el vencimiento nuevo sin cerrarse", () => {
  const vista = pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
  expect(within(screen.getByRole("dialog")).getByText(/24-12-2026/)).toBeInTheDocument();

  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) => (c.userId === "u1" ? { ...c, startDate: "2026-12-25", endDate: "2027-01-11" } : c)),
  });
  vista.rerender(
    <TooltipProvider>
      <ClientesView now={NOW} />
    </TooltipProvider>,
  );

  const ficha = screen.getByRole("dialog");
  expect(within(ficha).getByText(/11-01-2027/)).toBeInTheDocument();
});

it("la ficha ofrece las acciones según la pasarela", () => {
  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  const addOns = [
    { code: "ia", name: "Asistente IA", amount: 30, endDate: null, manual: false },
    { code: "web", name: "Tienda web", amount: 0, endDate: "2027-01-10", manual: true },
  ];
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) =>
      c.userId === "u1"
        ? { ...c, subscriptionId: "s1", addOns }
        : c.userId === "u2"
          ? { ...c, gateway: "MANUAL", subscriptionId: "s2", addOns }
          : c,
    ),
  });
  const vista = pintar();

  fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
  let ficha = screen.getByRole("dialog");
  // En Flow el add-on puede ser de cortesía o pago en Flow (E3): ya no es solo «Regalar».
  expect(within(ficha).getByRole("button", { name: "Agregar add-on" })).toBeInTheDocument();
  expect(within(ficha).getByRole("button", { name: "Cambiar plan" })).toBeInTheDocument();
  expect(within(ficha).queryByRole("button", { name: "Registrar pago" })).not.toBeInTheDocument();
  expect(within(ficha).queryByRole("button", { name: "Extender" })).not.toBeInTheDocument();
  // En Flow se quitan la cortesía y el pago en Flow (E3).
  expect(within(ficha).getAllByRole("button", { name: /^Quitar/ })).toHaveLength(2);
  expect(within(ficha).getByRole("button", { name: "Quitar Tienda web" })).toBeInTheDocument();
  expect(within(ficha).getByRole("button", { name: "Quitar Asistente IA" })).toBeInTheDocument();
  vista.unmount();

  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
  ficha = screen.getByRole("dialog");
  for (const nombre of ["Registrar pago", "Extender", "Cambiar plan", "Agregar add-on", "Quitar Asistente IA", "Quitar Tienda web"]) {
    expect(within(ficha).getByRole("button", { name: nombre })).toBeInTheDocument();
  }
});

it("una suscripción de otra pasarela no ofrece cambiar el plan y sigue regalando add-ons", () => {
  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) => (c.userId === "u1" ? { ...c, gateway: "MERCADOPAGO", subscriptionId: "s1" } : c)),
  });
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
  const ficha = screen.getByRole("dialog");
  expect(within(ficha).queryByRole("button", { name: "Cambiar plan" })).not.toBeInTheDocument();
  expect(within(ficha).getByRole("button", { name: "Regalar add-on" })).toBeInTheDocument();
});

it("con la suscripción ya terminada (estado «Se fue») la ficha no ofrece cambiar el plan", () => {
  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) => (c.userId === "u3" ? { ...c, subscriptionId: "s3" } : c)),
  });
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c3" }));
  const ficha = screen.getByRole("dialog");
  // Sigue pudiendo regalar add-ons: solo se esconde lo que el backend rechazaría con SUBSCRIPTION_ENDED.
  expect(within(ficha).getByRole("button", { name: "Agregar add-on" })).toBeInTheDocument();
  expect(within(ficha).queryByRole("button", { name: "Cambiar plan" })).not.toBeInTheDocument();
});

it("con la baja programada la ficha no ofrece cambiar el plan", () => {
  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  const baja = { cancelRequestedAt: "2026-12-01T10:00:00", cancelReason: "Se va", canUndoCancel: true };
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) =>
      c.userId === "u1"
        ? { ...c, subscriptionId: "s1", ...baja }
        : c.userId === "u2"
          ? { ...c, gateway: "MANUAL", subscriptionId: "s2", ...baja }
          : c,
    ),
  });
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
  expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Cambiar plan" })).not.toBeInTheDocument();
});

it("con una bajada de plan programada en Flow la ficha lo dice y deja deshacerla", () => {
  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) =>
      c.userId === "u1" ? { ...c, subscriptionId: "s1", pendingPlan: "Starter", nextChargeDate: "2026-12-25" } : c,
    ),
  });
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => "00000000-0000-4000-8000-000000000002" });
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
  const ficha = screen.getByRole("dialog");
  expect(within(ficha).getByText("Baja a Starter el 25-12-2026")).toBeInTheDocument();
  fireEvent.click(within(ficha).getByRole("button", { name: "Deshacer cambio" }));
  expect(screen.getByRole("heading", { name: "Deshacer cambio de plan" })).toBeInTheDocument();
});

it("sin fecha de cobro la bajada pendiente dice «en la próxima renovación»", () => {
  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) =>
      c.userId === "u1" ? { ...c, subscriptionId: "s1", pendingPlan: "Starter", nextChargeDate: null } : c,
    ),
  });
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
  expect(within(screen.getByRole("dialog")).getByText("Baja a Starter en la próxima renovación")).toBeInTheDocument();
});

it("una manual con plan pendiente muestra la línea pero no el botón de deshacer", () => {
  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) =>
      c.userId === "u2" ? { ...c, gateway: "MANUAL", subscriptionId: "s2", pendingPlan: "Starter", nextChargeDate: "2026-12-25" } : c,
    ),
  });
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
  const ficha = screen.getByRole("dialog");
  expect(within(ficha).getByText("Baja a Starter el 25-12-2026")).toBeInTheDocument();
  expect(within(ficha).queryByRole("button", { name: "Deshacer cambio" })).not.toBeInTheDocument();
});

it("los diálogos de la ficha toman el día en que se abren, no el de cuando se abrió Clientes", () => {
  const actual = (mockHooks.clients as { data: { clients: AdminClient[] } }).data;
  mockHooks.clients = ok({
    ...actual,
    clients: actual.clients.map((c) => (c.userId === "u2" ? { ...c, gateway: "MANUAL", subscriptionId: "s2" } : c)),
  });
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => "00000000-0000-4000-8000-000000000001" });
  // Solo se adelanta el reloj: los timers siguen siendo los reales.
  jest.useFakeTimers({
    doNotFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "queueMicrotask", "nextTick", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback", "performance", "hrtime"],
  });
  try {
    jest.setSystemTime(new Date("2026-12-09T15:00:00Z"));
    render(
      <TooltipProvider>
        <ClientesView />
      </TooltipProvider>,
    );
    jest.setSystemTime(new Date("2026-12-10T15:00:00Z"));
    fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Registrar pago" }));
    expect(screen.getByLabelText("Fecha del pago")).toHaveValue("2026-12-10");
  } finally {
    jest.useRealTimers();
  }
});

it("muestraElCanalYCambiar", () => {
  conClientes([
    client("u1", { acquisitionChannel: "REFERRAL_PARTNER", acquisitionPartnerCode: "PARTNER-1" }),
    client("u2", { acquisitionChannel: "META_ADS" }),
    client("u9"),
  ]);
  const vista = pintar();

  fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
  let ficha = screen.getByRole("dialog");
  expect(within(ficha).getByText("Canal de adquisición")).toBeInTheDocument();
  expect(within(ficha).getByText("Referido / Partner · código PARTNER-1")).toBeInTheDocument();
  fireEvent.click(within(ficha).getByRole("button", { name: "Cambiar" }));
  const dialogo = screen.getByRole("dialog", { name: "Canal de adquisición" });
  expect(within(dialogo).getByRole("radio", { name: "Referido / Partner" })).toBeChecked();
  expect(within(dialogo).getByLabelText("Código de partner (opcional)")).toHaveValue("PARTNER-1");
  fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog", { name: "Canal de adquisición" })).not.toBeInTheDocument();
  vista.unmount();

  // Un canal sin código de partner, y quien no tiene canal («Sin canal»).
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
  ficha = screen.getByRole("dialog");
  expect(within(ficha).getByText("Meta Ads")).toBeInTheDocument();
  expect(within(ficha).getByRole("button", { name: "Cambiar" })).toBeInTheDocument();
});

it("quien paga sin empresa y no tiene canal dice «Sin canal» y se puede cambiar", () => {
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Nombre u9 Prueba" }));
  const ficha = screen.getByRole("dialog");
  expect(within(ficha).getByText("Canal de adquisición").closest("div")).toHaveTextContent("Sin canal");
  expect(within(ficha).getByRole("button", { name: "Cambiar" })).toBeInTheDocument();
});

it("sinDuenoNoHayBoton", () => {
  const clients = (mockHooks.clients as { data: AdminClients }).data;
  const [row] = buildClientRows({
    companies: [{ id: "c1", name: "Empresa c1", userId: "u1", stores: [] }],
    clients,
    users: [],
    usage: null,
    now: NOW,
  });
  render(<ClienteFicha row={{ ...row, ownerId: null }} clients={clients} now={NOW} onOpenChange={jest.fn()} />);
  expect(screen.getByText("Canal de adquisición")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Cambiar" })).not.toBeInTheDocument();
});

it("la ficha se abre desde la URL", () => {
  mockQuery = "ficha=c2";
  pintar();
  expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Empresa c2" })).toBeInTheDocument();
});

it("sin el bloque de uso, el uso dice «sin datos» y nunca «Activa»", () => {
  mockHooks.usage = { data: undefined, isPending: false, isError: true, isFetching: false, error: { response: { status: 500 } }, refetch: jest.fn() };
  mockHooks.users = ok([user("u1", { lastSignInAt: "2026-10-01T10:00:00Z" })]);
  mockQuery = "filtro=pagan";
  pintar();
  const fila = filas().find((f) => f.textContent?.includes("Empresa c1"));
  expect(fila).toHaveTextContent("sin datos");
  expect(fila).not.toHaveTextContent("Activa");
  expect(screen.getByText(/No se pudo leer uso/)).toBeInTheDocument();
});

const caido = { data: undefined, isPending: false, isError: true, isFetching: false, error: { response: { status: 500 } }, refetch: jest.fn() };

it("sin suscripciones, los chips de estado no inventan un cero", () => {
  mockHooks.clients = caido;
  pintar();
  for (const nombre of ["Pagan —", "En mora —", "Se fueron —", "Sin plan —", "Cortesía —", "Sin empresa —", "Sin canal —", "Suspendidas —"]) {
    expect(screen.getByRole("button", { name: nombre })).toBeInTheDocument();
  }
});

it("sin empresas, «Sin empresa» y «Sin plan» no inventan un cero", () => {
  mockHooks.companies = caido;
  pintar();
  expect(screen.getByRole("button", { name: "Sin empresa —" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sin plan —" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Pagan 2" })).toBeInTheDocument();
});

it("el Excel pone el último ingreso con el día de Lima", () => {
  mockHooks.users = ok([user("u1", { lastSignInAt: "2026-12-02T01:30:00Z" }), user("u2"), user("u3"), user("u9")]);
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Excel" }));
  const filasExcel = (descargarTabla as jest.Mock).mock.calls.at(-1)[0].filas as { empresa: string; ingreso: string }[];
  expect(filasExcel.find((f) => f.empresa === "Empresa c1")?.ingreso).toBe("2026-12-01");
});

it("la lista se ve en páginas de 25 y la ficha muestra los pagos de a 10", () => {
  mockHooks.companies = ok(Array.from({ length: 30 }, (_, i) => ({ id: `e${i}`, name: `Empresa e${i}`, userId: `d${i}`, stores: [] })));
  mockPagosFicha = Array.from({ length: 12 }, (_, i) => ({ date: `2026-${String(i + 1).padStart(2, "0")}-05T10:00:00`, concept: "PLAN", amount: 99, status: "PAID", method: "flow" }));
  pintar();
  expect(filas()).toHaveLength(25);
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  expect(filas().length).toBeGreaterThan(0);
  expect(filas().length).toBeLessThan(25);
  fireEvent.click(screen.getByRole("button", { name: /Anterior/ }));
  fireEvent.click(screen.getByRole("button", { name: "Empresa e0" }));
  const pagos = within(screen.getByRole("dialog")).getByRole("table", { name: "Pagos del cliente" });
  expect(within(pagos).getAllByRole("row").slice(1)).toHaveLength(10);
  expect(within(screen.getByRole("dialog")).getByText("Mostrando 1 - 10 de 12 pagos")).toBeInTheDocument();
});

// FEAT-37 E3 (P3): baja, deshacer baja y cortar ahora desde la ficha.
describe("bajas desde la ficha", () => {
  const BAJA = { cancelRequestedAt: "2026-12-01T10:00:00", cancelReason: "Se va", canUndoCancel: true };
  const botonesDe = (nombre: string) => {
    fireEvent.click(screen.getByRole("button", { name: nombre }));
    return screen.getByRole("dialog");
  };

  it("fichaConBajaNoOfreceCobrarNiCambiar: en una manual deja deshacer y cortar, y dice hasta cuándo", () => {
    conClientes([client("u1", { gateway: "MANUAL", subscriptionId: "s1", ...BAJA }), client("u2")]);
    pintar();
    const ficha = botonesDe("Empresa c1");
    for (const nombre of ["Registrar pago", "Extender", "Cambiar plan", "Dar de baja"]) {
      expect(within(ficha).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
    }
    expect(within(ficha).getByText("Baja programada para el 24-12-2026 · Se va")).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Deshacer baja" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cortar ahora" })).toBeInTheDocument();
  });

  it("deshacerSoloEnManual: en Flow no hay botón y la ficha dice que Flow no lo permite", () => {
    conClientes([client("u1", { gateway: "FLOW", subscriptionId: "s1", ...BAJA, canUndoCancel: false }), client("u2")]);
    pintar();
    const ficha = botonesDe("Empresa c1");
    for (const nombre of ["Registrar pago", "Extender", "Cambiar plan", "Dar de baja", "Deshacer baja"]) {
      expect(within(ficha).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
    }
    expect(
      within(ficha).getByText("Flow no permite deshacer una baja: para volver, el cliente se pasa a Flow de nuevo"),
    ).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cortar ahora" })).toBeInTheDocument();
  });

  it("deshacerSoloEnManual: aunque el backend diga canUndoCancel, en Flow no se ofrece", () => {
    conClientes([client("u1", { gateway: "FLOW", subscriptionId: "s1", ...BAJA, canUndoCancel: true })]);
    pintar();
    expect(within(botonesDe("Empresa c1")).queryByRole("button", { name: "Deshacer baja" })).not.toBeInTheDocument();
  });

  it("deshacerSoloEnManual: una manual sin canUndoCancel no lo ofrece y no inventa el texto de Flow", () => {
    conClientes([client("u1", { gateway: "MANUAL", subscriptionId: "s1", ...BAJA, canUndoCancel: false })]);
    pintar();
    const ficha = botonesDe("Empresa c1");
    expect(within(ficha).queryByRole("button", { name: "Deshacer baja" })).not.toBeInTheDocument();
    expect(within(ficha).queryByText(/Flow no permite deshacer/)).not.toBeInTheDocument();
  });

  it("la baja sin motivo no deja un « · » colgado", () => {
    conClientes([client("u1", { gateway: "MANUAL", subscriptionId: "s1", ...BAJA, cancelReason: null })]);
    pintar();
    expect(within(botonesDe("Empresa c1")).getByText("Baja programada para el 24-12-2026")).toBeInTheDocument();
  });

  it("sin baja se ofrece «Dar de baja» y «Cortar ahora», en manual y en Flow", () => {
    conClientes([client("u1", { gateway: "FLOW", subscriptionId: "s1" }), client("u2", { gateway: "MANUAL", subscriptionId: "s2" })]);
    const vista = pintar();
    let ficha = botonesDe("Empresa c1");
    expect(within(ficha).getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cortar ahora" })).toBeInTheDocument();
    expect(within(ficha).queryByRole("button", { name: "Deshacer baja" })).not.toBeInTheDocument();
    expect(within(ficha).queryByText(/Baja programada para el/)).not.toBeInTheDocument();
    vista.unmount();
    pintar();
    ficha = botonesDe("Empresa c2");
    expect(within(ficha).getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cortar ahora" })).toBeInTheDocument();
  });

  it("otra pasarela, un cliente que ya se fue o sin suscripción no ofrecen dar de baja ni cortar", () => {
    conClientes([
      client("u1", { gateway: "MERCADOPAGO", subscriptionId: "s1" }),
      client("u3", { state: "LOST", subscriptionId: "s3", ...BAJA }),
    ]);
    const vista = pintar();
    for (const empresa of ["Empresa c1", "Empresa c3"]) {
      const ficha = botonesDe(empresa);
      for (const nombre of ["Dar de baja", "Cortar ahora", "Deshacer baja"]) {
        expect(within(ficha).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
      }
      vista.unmount();
      pintar();
    }
  });

  it("bajaTerminadaNoEsProgramada: una suscripción cortada o terminada sin haber pagado no ofrece nada de la baja ni cambiar plan", () => {
    // `cancelNowLocked` deja `cancelRequestedAt` lleno y, sin pagos, el estado es NEVER_PAID («Sin plan»), no LOST.
    conClientes([
      client("u1", { state: "NEVER_PAID", gateway: "MANUAL", subscriptionId: "s1", ...BAJA }),
      client("u2", { state: "NEVER_PAID", gateway: "FLOW", subscriptionId: "s2", ...BAJA, canUndoCancel: false }),
    ]);
    const vista = pintar();
    for (const empresa of ["Empresa c1", "Empresa c2"]) {
      const ficha = botonesDe(empresa);
      expect(within(ficha).queryByText(/Baja programada para el/)).not.toBeInTheDocument();
      expect(within(ficha).queryByText(/Flow no permite deshacer/)).not.toBeInTheDocument();
      for (const nombre of ["Cortar ahora", "Dar de baja", "Cambiar plan", "Deshacer baja"]) {
        expect(within(ficha).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
      }
      vista.unmount();
      pintar();
    }
  });

  it("quien se fue con la baja ya vigente no muestra la línea de baja programada", () => {
    conClientes([client("u3", { state: "LOST", subscriptionId: "s3", ...BAJA })]);
    pintar();
    expect(within(botonesDe("Empresa c3")).queryByText(/Baja programada para el/)).not.toBeInTheDocument();
  });

  it("con la baja programada no se ofrece agregar ni regalar add-ons, pero sí quitar los que tiene", () => {
    const addOns = [{ code: "web", name: "Tienda web", amount: 0, endDate: "2027-01-10", manual: true }];
    conClientes([
      client("u1", { gateway: "MANUAL", subscriptionId: "s1", addOns, ...BAJA }),
      client("u2", { gateway: "FLOW", subscriptionId: "s2", addOns, ...BAJA, canUndoCancel: false }),
    ]);
    const vista = pintar();
    for (const empresa of ["Empresa c1", "Empresa c2"]) {
      const ficha = botonesDe(empresa);
      expect(within(ficha).queryByRole("button", { name: "Agregar add-on" })).not.toBeInTheDocument();
      expect(within(ficha).queryByRole("button", { name: "Regalar add-on" })).not.toBeInTheDocument();
      expect(within(ficha).getByRole("button", { name: "Quitar Tienda web" })).toBeInTheDocument();
      vista.unmount();
      pintar();
    }
  });

  it("con la baja programada no se ofrece «Deshacer cambio» de la bajada de plan pendiente", () => {
    // El texto de la bajada pendiente se queda (es información); el botón no: con la baja programada no hay cambios de plan.
    conClientes([
      client("u1", { gateway: "FLOW", subscriptionId: "s1", pendingPlan: "Basic", ...BAJA, canUndoCancel: false }),
      client("u2", { gateway: "FLOW", subscriptionId: "s2", pendingPlan: "Basic" }),
    ]);
    const vista = pintar();
    let ficha = botonesDe("Empresa c1");
    expect(within(ficha).getByText(/Baja a Basic/)).toBeInTheDocument();
    expect(within(ficha).queryByRole("button", { name: "Deshacer cambio" })).not.toBeInTheDocument();
    vista.unmount();
    pintar();
    ficha = botonesDe("Empresa c2");
    expect(within(ficha).getByRole("button", { name: "Deshacer cambio" })).toBeInTheDocument();
  });

  it("sin baja programada «Agregar add-on» sigue ofreciéndose", () => {
    conClientes([client("u1", { gateway: "MANUAL", subscriptionId: "s1" })]);
    pintar();
    expect(within(botonesDe("Empresa c1")).getByRole("button", { name: "Agregar add-on" })).toBeInTheDocument();
  });

  it("sin fecha de fin no se ofrece dar de baja ni cortar ahora (el backend da NO_END_DATE)", () => {
    conClientes([
      client("u1", { gateway: "MANUAL", subscriptionId: "s1", endDate: null }),
      client("u2", { gateway: "FLOW", subscriptionId: "s2", endDate: null }),
    ]);
    const vista = pintar();
    for (const empresa of ["Empresa c1", "Empresa c2"]) {
      const ficha = botonesDe(empresa);
      expect(within(ficha).queryByRole("button", { name: "Dar de baja" })).not.toBeInTheDocument();
      expect(within(ficha).queryByRole("button", { name: "Cortar ahora" })).not.toBeInTheDocument();
      // El resto de las acciones sigue.
      expect(within(ficha).getByRole("button", { name: "Agregar add-on" })).toBeInTheDocument();
      vista.unmount();
      pintar();
    }
  });

  it("sin empresa no se puede cortar ahora (el backend pide la empresa), pero sí dar de baja", () => {
    conClientes([client("u9", { gateway: "MANUAL", subscriptionId: "s9" })]);
    pintar();
    const ficha = botonesDe("Nombre u9 Prueba");
    expect(within(ficha).getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
    expect(within(ficha).queryByRole("button", { name: "Cortar ahora" })).not.toBeInTheDocument();
  });

  it("los botones abren sus diálogos", () => {
    conClientes([
      client("u1", { gateway: "FLOW", subscriptionId: "s1" }),
      client("u2", { gateway: "MANUAL", subscriptionId: "s2", ...BAJA }),
    ]);
    const vista = pintar();
    let ficha = botonesDe("Empresa c1");
    fireEvent.click(within(ficha).getByRole("button", { name: "Dar de baja" }));
    expect(screen.getByRole("heading", { name: "Dar de baja" })).toBeInTheDocument();
    expect(screen.getByText(/Sigue con acceso hasta el 24-12-2026/)).toBeInTheDocument();
    vista.unmount();

    const otra = pintar();
    ficha = botonesDe("Empresa c2");
    fireEvent.click(within(ficha).getByRole("button", { name: "Deshacer baja" }));
    expect(screen.getByRole("heading", { name: "Deshacer baja" })).toBeInTheDocument();
    otra.unmount();

    pintar();
    ficha = botonesDe("Empresa c2");
    fireEvent.click(within(ficha).getByRole("button", { name: "Cortar ahora" }));
    expect(screen.getByRole("heading", { name: "Cortar ahora" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre de la empresa")).toBeInTheDocument();
  });

  it("un dueño con varias empresas elige cuál cortar, con los nombres de sus filas y su exención", () => {
    mockHooks.companies = ok([
      { id: "c1", name: "Empresa c1", userId: "u1", stores: [] },
      { id: "c5", name: "Empresa c5", userId: "u1", stores: [] },
      { id: "c2", name: "Empresa c2", userId: "u2", stores: [] },
    ]);
    const actual = (mockHooks.clients as { data: AdminClients }).data;
    mockHooks.clients = ok({ ...actual, exemptCompanyIds: ["c5"], clients: [client("u1", { gateway: "FLOW", subscriptionId: "s1" }), client("u2")] });
    pintar();
    const ficha = botonesDe("Empresa c1");
    fireEvent.click(within(ficha).getByRole("button", { name: "Cortar ahora" }));
    const dialogo = screen.getByRole("dialog", { name: "Cortar ahora" });
    const select = within(dialogo).getByLabelText("Empresa");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Elegí la empresa", "Empresa c1", "Empresa c5"]);
    expect(within(dialogo).queryByText(/está exenta/)).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: "c5" } });
    expect(within(dialogo).getByText(/está exenta/)).toBeInTheDocument();
  });

  it("una empresa exenta lo avisa al cortar", () => {
    conClientes([client("u3", { gateway: "FLOW", subscriptionId: "s3" })]);
    pintar();
    const ficha = botonesDe("Empresa c3");
    fireEvent.click(within(ficha).getByRole("button", { name: "Cortar ahora" }));
    expect(screen.getByText(/Esta empresa está exenta/)).toBeInTheDocument();
  });
});

// FEAT-37 E3: el aviso «bajas programadas en los próximos 7 días» abre Clientes con este filtro (solo por enlace).
describe("filtros de enlace", () => {
  const BAJA = { cancelRequestedAt: "2026-12-01T10:00:00", cancelReason: "Se va", canUndoCancel: false };

  it("bajaProgramadaFiltra: el enlace del aviso deja solo las filas con baja programada", () => {
    conClientes([
      client("u1", { ...BAJA }),
      client("u2", { gateway: "MANUAL", ...BAJA }),
      client("u3"),
      client("u4", { state: "NEVER_PAID", ...BAJA }), // cortada sin haber pagado: no es una baja programada
      client("u9", { mrr: 129 }),
    ]);
    mockQuery = "filtro=baja-programada";
    pintar();
    expect(filas()).toHaveLength(2);
    const texto = filas().map((f) => f.textContent).join("|");
    expect(texto).toContain("Empresa c1");
    expect(texto).toContain("Empresa c2");
    expect(texto).not.toContain("Empresa c3");
    expect(texto).not.toContain("Empresa c4");
    // Como el de «Renovación apagada», no es uno de los chips fijos: aparece con su cuenta y se quita con la ✕.
    expect(screen.getByRole("button", { name: "Quitar filtro Baja programada" })).toHaveTextContent("Baja programada 2");
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtro Baja programada" }));
    expect(filas()).toHaveLength(5);
  });

  it("renovacionApagadaSinBajas: el filtro «Renovación apagada» no trae las bajas de Flow", () => {
    conClientes([
      client("u1", { autoRenewal: false }),
      client("u2", { autoRenewal: false, ...BAJA }),
      client("u3"),
    ]);
    mockQuery = "filtro=renovacion-apagada";
    pintar();
    expect(filas()).toHaveLength(1);
    expect(filas()[0]).toHaveTextContent("Empresa c1");
    expect(screen.getByRole("button", { name: "Quitar filtro Renovación apagada" })).toHaveTextContent("Renovación apagada 1");
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Integraciones por empresa (plan 18 F2)
// ---------------------------------------------------------------------------------------------------------------

// Sin `grupo` salvo que se pida: así el grupo sale de la copia de la lista del corte (el respaldo del panel).
const integ = (companyId: string, conectadas: Array<[string, string | null, string?]>) => ({
  companyId,
  conectadas: conectadas.map(([codigo, ultimaActividad, grupo]) => ({ codigo, ultimaActividad, ...(grupo ? { grupo } : {}) })),
});

/**
 * c1: bloqueada con solo informativas · c2: bloqueada con Shopify · c3: exenta (por la lista de exentas) con Shopify ·
 * c4: sin plan (la regla le da BLOQUEADO) con EVA. Solo c2 y c4 están «conectadas y sin acceso».
 */
const conIntegraciones = () => {
  const actual = (mockHooks.clients as { data: AdminClients }).data;
  mockHooks.clients = ok({
    ...actual,
    accessDeadline: "2026-12-15",
    accessWithoutSubscription: "BLOQUEADO",
    clients: [
      client("u1", { access: "BLOQUEADO" }),
      client("u2", { state: "OVERDUE", mrr: 0, access: "BLOQUEADO" }),
      client("u3", { state: "LOST", mrr: 0, access: "BLOQUEADO" }),
      client("u9", { mrr: 129 }),
    ],
  });
  mockHooks.integraciones = ok({
    ok: true,
    data: [
      integ("c1", [["olva", null], ["shalom", null]]),
      integ("c2", [["shopify", "2026-11-30T15:00:00.000Z"], ["olva", "2026-12-02T12:00:00.000Z"], ["yavendio", null]]),
      integ("c3", [["shopify", "2026-12-01T15:00:00.000Z"]]),
      integ("c4", [["eva", null]]),
    ],
  });
};

const filaDe = (nombre: string) => filas().find((f) => f.textContent?.includes(nombre))!;
const celdaIntegraciones = (nombre: string) => within(filaDe(nombre)).getAllByRole("cell").at(-1)!;

it("filtroYColumna: la columna dice qué tiene conectado cada empresa y el filtro deja solo las conectadas sin acceso", () => {
  conIntegraciones();
  pintar();
  expect(screen.getByRole("columnheader", { name: /Integraciones/ })).toBeInTheDocument();
  expect(celdaIntegraciones("Empresa c1")).toHaveTextContent("Olva, Shalom");
  expect(celdaIntegraciones("Empresa c2")).toHaveTextContent("Shopify, Olva, YaVendió");
  expect(celdaIntegraciones("Empresa c3")).toHaveTextContent("Shopify");
  expect(celdaIntegraciones("Empresa c4")).toHaveTextContent("EVA");
  // Quien pagó sin empresa no tiene qué conectar: «—», no «Ninguna».
  expect(celdaIntegraciones("Nombre u9 Prueba")).toHaveTextContent("—");

  const chip = screen.getByRole("button", { name: "Conectada y sin acceso 2" });
  expect(chip).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(chip);
  expect(screen.getByRole("button", { name: "Conectada y sin acceso 2" })).toHaveAttribute("aria-pressed", "true");
  expect(filas()).toHaveLength(2);
  const texto = filas().map((f) => f.textContent).join("|");
  expect(texto).toContain("Empresa c2");
  expect(texto).toContain("Empresa c4");
  // c1 (solo informativas), c3 (exenta) y u9 (sin empresa) quedan afuera.
  expect(texto).not.toContain("Empresa c1");
  expect(texto).not.toContain("Empresa c3");
});

it("el filtro llega desde la URL (el enlace de «Qué atender hoy»)", () => {
  conIntegraciones();
  mockQuery = "filtro=conectada-sin-acceso";
  pintar();
  expect(screen.getByRole("button", { name: "Conectada y sin acceso 2" })).toHaveAttribute("aria-pressed", "true");
  expect(filas()).toHaveLength(2);
});

it("avisoLlevaAlFiltro: el enlace del aviso abre Clientes con el mismo número de empresas que dice el aviso", () => {
  conIntegraciones();
  const clients = (mockHooks.clients as { data: AdminClients }).data;
  const companies = (mockHooks.companies as { data: { id: string; name: string; userId: string; stores: [] }[] }).data;
  const integraciones = (mockHooks.integraciones as { data: { data: ReturnType<typeof integ>[] } }).data.data;
  const rows = buildClientRows({ companies, clients, users: [], usage: null, now: NOW, integraciones });
  const aviso = buildAvisos({ overview: null, clients, rows, users: [], companies, now: NOW }).find((a) => a.id === "conectadas-sin-acceso");
  expect(aviso?.texto).toBe("2 empresas sin acceso siguen conectadas (1 sincronizó Shopify en 7 días)");

  mockQuery = new URL(aviso!.href, "http://localhost").searchParams.toString();
  pintar();
  expect(filas()).toHaveLength(2);
  expect(screen.getByRole("button", { name: "Conectada y sin acceso 2" })).toHaveAttribute("aria-pressed", "true");
});

it("dinsidesSeVeComoDinsides: la columna y la ficha muestran el nombre, no el código, y no entra al corte", () => {
  conIntegraciones();
  mockHooks.integraciones = ok({ ok: true, data: [integ("c2", [["dinsides", null, "INFO"], ["shopify", null]])] });
  pintar();
  expect(celdaIntegraciones("Empresa c2")).toHaveTextContent("Dinsides, Shopify");
  expect(celdaIntegraciones("Empresa c2").textContent).not.toContain("dinsides");
  fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
  const titulo = within(screen.getByRole("dialog")).getByRole("heading", { name: "Integraciones" });
  const items = within(titulo.closest("section") as HTMLElement).getAllByRole("listitem");
  expect(items[0]).toHaveTextContent("Dinsides");
  expect(items[0]).toHaveTextContent("Informativa");
  expect(items[0].textContent).not.toContain("dinsides");
});

it("una empresa sin nada conectado dice «Ninguna», que no es lo mismo que «—» (sin dato)", () => {
  pintar(); // el bloque llegó y no lista a nadie
  expect(celdaIntegraciones("Empresa c1")).toHaveTextContent("Ninguna");
  expect(celdaIntegraciones("Nombre u9 Prueba")).toHaveTextContent("—");
  expect(screen.getByRole("button", { name: "Conectada y sin acceso 0" })).toBeInTheDocument();
});

describe.each([
  ["la consulta falla", () => ({ ...caido })],
  ["el servidor responde que no pudo leerlo", () => ok({ ok: false })],
])("bloqueCaidoNoTapaLosDemas: %s", (_caso, bloque) => {
  it("la columna dice «—», no hay filtro ni aviso de error engañoso, y el resto de Clientes sigue", () => {
    conIntegraciones();
    mockHooks.integraciones = bloque();
    pintar();
    for (const nombre of ["Empresa c1", "Empresa c2", "Empresa c3", "Empresa c4"]) {
      expect(celdaIntegraciones(nombre)).toHaveTextContent("—");
    }
    expect(screen.queryByRole("button", { name: /Conectada y sin acceso/ })).not.toBeInTheDocument();
    expect(screen.getByText(/No se pudo leer integraciones/)).toBeInTheDocument();
    // Lo demás funciona: chips con sus números, filtros, ficha.
    expect(screen.getByRole("button", { name: "Pagan 2" })).toBeInTheDocument();
    expect(filas()).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
    expect(within(screen.getByRole("dialog")).getByText("sin datos de integraciones")).toBeInTheDocument();
  });

  it("un enlace al filtro con el bloque caído no deja la tabla vacía: muestra todas las empresas", () => {
    conIntegraciones();
    mockHooks.integraciones = bloque();
    mockQuery = "filtro=conectada-sin-acceso";
    pintar();
    expect(filas()).toHaveLength(5);
  });
});

it("mientras el bloque de integraciones llega, la columna dice «…» y no hay error", () => {
  mockHooks.integraciones = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
  pintar();
  expect(celdaIntegraciones("Empresa c1")).toHaveTextContent("…");
  expect(screen.queryByText(/No se pudo leer integraciones/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Conectada y sin acceso/ })).not.toBeInTheDocument();
});

it("Reintentar vuelve a pedir las integraciones", () => {
  const refetch = jest.fn();
  mockHooks.integraciones = { ...caido, refetch };
  pintar();
  const aviso = screen.getByText(/No se pudo leer integraciones/).closest("li")!;
  fireEvent.click(within(aviso).getByRole("button", { name: "Reintentar" }));
  expect(refetch).toHaveBeenCalledTimes(1);
});

it("el Excel dice «Ninguna» igual que la pantalla cuando el servicio respondió sin nada, y «sin datos» sin empresa", () => {
  pintar(); // el bloque llegó y no lista a nadie
  fireEvent.click(screen.getByRole("button", { name: "Excel" }));
  const filasExcel = (descargarTabla as jest.Mock).mock.calls.at(-1)[0].filas as { empresa: string; integraciones: string }[];
  expect(filasExcel.find((f) => f.empresa === "Empresa c1")?.integraciones).toBe("Ninguna");
  expect(filasExcel.find((f) => f.empresa === "Nombre u9 Prueba")?.integraciones).toBe("sin datos");
});

it("el Excel lleva las integraciones de cada empresa", () => {
  conIntegraciones();
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Excel" }));
  const filasExcel = (descargarTabla as jest.Mock).mock.calls.at(-1)[0].filas as { empresa: string; integraciones: string }[];
  expect(filasExcel.find((f) => f.empresa === "Empresa c2")?.integraciones).toBe("Shopify, Olva, YaVendió");
  expect(filasExcel.find((f) => f.empresa === "Empresa c1")?.integraciones).toBe("Olva, Shalom");
});

describe("ficha: bloque Integraciones", () => {
  const seccionIntegraciones = () => {
    const titulo = within(screen.getByRole("dialog")).getByRole("heading", { name: "Integraciones" });
    return within(titulo.closest("section") as HTMLElement);
  };

  it("fichaMuestraCadaIntegracionConSuActividad: cada una con su última actividad y de qué grupo es", () => {
    conIntegraciones();
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
    const seccion = seccionIntegraciones();
    const items = seccion.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Shopify");
    expect(items[0]).toHaveTextContent("hace 2 días");
    expect(items[0]).toHaveTextContent("Entra en el corte");
    expect(items[1]).toHaveTextContent("Olva");
    expect(items[1]).toHaveTextContent("hace 3 h");
    expect(items[1]).toHaveTextContent("Informativa");
    // YaVendió no tiene una fecha de uso barata: se dice, no se inventa.
    expect(items[2]).toHaveTextContent("YaVendió");
    expect(items[2]).toHaveTextContent("sin dato");
    expect(items[2]).toHaveTextContent("Entra en el corte");
  });

  it("la ficha de una conectada y sin acceso lo dice; la de una con acceso o exenta no", () => {
    conIntegraciones();
    const vista = pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
    expect(seccionIntegraciones().getByText(/Conectada y sin acceso/)).toBeInTheDocument();
    vista.unmount();

    for (const nombre of ["Empresa c1", "Empresa c3"]) {
      const otra = pintar();
      fireEvent.click(screen.getByRole("button", { name: nombre }));
      expect(seccionIntegraciones().queryByText(/Conectada y sin acceso/)).not.toBeInTheDocument();
      otra.unmount();
    }
  });

  it("sin nada conectado lo dice", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
    expect(seccionIntegraciones().getByText("Ninguna integración conectada")).toBeInTheDocument();
  });

  it("quien pagó sin empresa no tiene el bloque", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nombre u9 Prueba" }));
    expect(within(screen.getByRole("dialog")).queryByRole("heading", { name: "Integraciones" })).not.toBeInTheDocument();
  });
});

describe("SUNAT como integración informativa (plan 18 F2, fix 1)", () => {
  const conSunat = (rows: { companyId: string; count: number }[]) => {
    conIntegraciones();
    mockHooks.sunat = ok({ sunat: { ok: true, rows } });
  };
  const seccionIntegraciones = () => {
    const titulo = within(screen.getByRole("dialog")).getByRole("heading", { name: "Integraciones" });
    return within(titulo.closest("section") as HTMLElement);
  };

  it("sunatEnLaColumnaYLaFicha: quien emitió comprobantes en 30 días lo muestra, como informativa y con el detalle", () => {
    conSunat([{ companyId: "c1", count: 12 }, { companyId: "c4", count: 0 }]);
    pintar();
    expect(celdaIntegraciones("Empresa c1")).toHaveTextContent("Olva, Shalom, SUNAT");
    // Con 0 emitidos no aparece.
    expect(celdaIntegraciones("Empresa c4")).not.toHaveTextContent("SUNAT");
    fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
    const items = seccionIntegraciones().getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[2]).toHaveTextContent("SUNAT");
    expect(items[2]).toHaveTextContent("Informativa");
    expect(items[2]).toHaveTextContent("12 comprobantes en 30 días");
  });

  it("SUNAT nunca cuenta como «conectada y sin acceso»: c1 (bloqueada, con SUNAT) no entra al filtro", () => {
    conSunat([{ companyId: "c1", count: 12 }]);
    mockQuery = "filtro=conectada-sin-acceso";
    pintar();
    expect(screen.getByRole("button", { name: "Conectada y sin acceso 2" })).toBeInTheDocument();
    expect(filas().map((f) => f.textContent).join("|")).not.toContain("Empresa c1");
  });

  it.each([
    ["la consulta falla", () => ({ ...caido })],
    ["ms-sunat no respondió (ok:false)", () => ok({ sunat: { ok: false } })],
  ])("sin los datos de SUNAT (%s) no se muestra en la columna y se dice que «En riesgo» cuenta sin esa regla", (_caso, bloque) => {
    conIntegraciones();
    mockHooks.sunat = bloque();
    pintar();
    expect(celdaIntegraciones("Empresa c1")).toHaveTextContent("Olva, Shalom");
    expect(celdaIntegraciones("Empresa c1")).not.toHaveTextContent("SUNAT");
    expect(screen.getByText("No se pudo leer comprobantes de SUNAT: el aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
    // La columna de integraciones no tiene nada que decir: su error es solo el de integraciones.
    expect(screen.queryByText(/No se pudo leer integraciones/)).not.toBeInTheDocument();
  });

  it("sin los datos de SUNAT (todavía no llega) no se muestra y no hay error", () => {
    conIntegraciones();
    mockHooks.sunat = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
    pintar();
    expect(celdaIntegraciones("Empresa c1")).toHaveTextContent("Olva, Shalom");
    expect(celdaIntegraciones("Empresa c1")).not.toHaveTextContent("SUNAT");
    expect(screen.queryByText(/SUNAT/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No se pudo leer/)).not.toBeInTheDocument();
  });
});

describe("el grupo que manda el servicio (plan 18 F2, fix 1)", () => {
  const seccionIntegraciones = () => {
    const titulo = within(screen.getByRole("dialog")).getByRole("heading", { name: "Integraciones" });
    return within(titulo.closest("section") as HTMLElement);
  };

  it("fichaUsaElGrupoDelBackend: CORTE marca «Entra en el corte» aunque el panel no conozca el código; INFO marca «Informativa» aunque esté en su lista", () => {
    conIntegraciones();
    mockHooks.integraciones = ok({
      ok: true,
      data: [
        integ("c2", [["integracion-nueva", null, "CORTE"], ["shopify", null, "INFO"], ["eva", null]]),
        integ("c1", [["shopify", null, "INFO"]]),
      ],
    });
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
    const items = seccionIntegraciones().getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("integracion-nueva");
    expect(items[0]).toHaveTextContent("Entra en el corte");
    expect(items[1]).toHaveTextContent("Shopify");
    expect(items[1]).toHaveTextContent("Informativa");
    // Sin grupo, la copia de la lista del corte decide.
    expect(items[2]).toHaveTextContent("EVA");
    expect(items[2]).toHaveTextContent("Entra en el corte");
  });

  it("el filtro usa el mismo grupo: c2 entra por el código nuevo y c1 (Shopify marcada INFO) no", () => {
    conIntegraciones();
    mockHooks.integraciones = ok({
      ok: true,
      data: [integ("c2", [["integracion-nueva", null, "CORTE"]]), integ("c1", [["shopify", null, "INFO"]])],
    });
    mockQuery = "filtro=conectada-sin-acceso";
    pintar();
    expect(screen.getByRole("button", { name: "Conectada y sin acceso 1" })).toBeInTheDocument();
    expect(filas()).toHaveLength(1);
    expect(filas()[0]).toHaveTextContent("Empresa c2");
  });
});

// Plan 13 R1: chip «En riesgo», filtros «En riesgo» y «Con oportunidad», columna «Señales» y los bloques de la ficha.
describe("señales de riesgo y oportunidades (plan 13 R1)", () => {
  const pendiente = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
  /** c1 paga con la renovación apagada y nadie entra hace 20 días; c2 está en cortesía y Activa; c3 (exenta) también es Activa. */
  const conSenales = (cambios: Partial<AdminClient> = {}) => {
    const actual = (mockHooks.clients as { data: AdminClients }).data;
    mockHooks.clients = ok({
      ...actual,
      clients: [
        client("u1", { autoRenewal: false, ...cambios }),
        client("u2", { state: "COURTESY", mrr: 0 }),
        client("u3", { state: "LOST", mrr: 0 }),
        client("u9", { mrr: 129 }),
      ],
    });
    mockHooks.users = ok([
      user("u1", { lastSignInAt: "2026-11-12T10:00:00Z" }),
      user("u2"),
      user("u3"),
      user("u4", { lastSignInAt: "2026-05-01T10:00:00Z" }),
      user("u9"),
    ]);
  };
  const celdaSenales = (nombre: string) => within(filaDe(nombre)).getAllByRole("cell")[2];
  const textoDelTip = async (boton: HTMLElement): Promise<string> => {
    fireEvent.focus(boton);
    return (await screen.findByRole("tooltip")).textContent ?? "";
  };

  it("filtrosChipYColumna: el chip «En riesgo», los dos filtros y la columna «Señales» salen con sus cuentas", () => {
    conSenales();
    pintar();
    expect(screen.getByRole("button", { name: "En riesgo 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Con oportunidad 2" })).toBeInTheDocument();

    // Chip solo en quien está en riesgo.
    expect(within(filaDe("Empresa c1")).getByRole("button", { name: "En riesgo" })).toBeInTheDocument();
    expect(within(filaDe("Empresa c2")).queryByRole("button", { name: "En riesgo" })).not.toBeInTheDocument();

    // Columna con la cantidad de reglas; sin señales, «—».
    expect(screen.getByRole("columnheader", { name: /Señales/ })).toBeInTheDocument();
    expect(celdaSenales("Empresa c1")).toHaveTextContent("2 de riesgo");
    expect(celdaSenales("Empresa c2")).toHaveTextContent("1 oportunidad");
    expect(celdaSenales("Empresa c3")).toHaveTextContent("1 oportunidad");
    expect(celdaSenales("Empresa c4")).toHaveTextContent("—");

    fireEvent.click(screen.getByRole("button", { name: "En riesgo 1" }));
    expect(filas()).toHaveLength(1);
    expect(filas()[0]).toHaveTextContent("Empresa c1");

    fireEvent.click(screen.getByRole("button", { name: "Con oportunidad 2" }));
    expect(filas().map((f) => f.textContent).join("|")).toContain("Empresa c2");
    expect(filas().map((f) => f.textContent).join("|")).toContain("Empresa c3");
    expect(filas()).toHaveLength(2);
  });

  it("el filtro llega desde la URL (el enlace de «Qué atender hoy»)", () => {
    conSenales();
    mockQuery = "filtro=en-riesgo";
    pintar();
    expect(screen.getByRole("button", { name: "En riesgo 1" })).toHaveAttribute("aria-pressed", "true");
    expect(filas()).toHaveLength(1);
    expect(filas()[0]).toHaveTextContent("Empresa c1");
  });

  it("las razones salen en el tooltip del chip y de la columna", async () => {
    conSenales();
    pintar();
    const chip = await textoDelTip(within(filaDe("Empresa c1")).getByRole("button", { name: "En riesgo" }));
    expect(chip).toContain("sin ingresos hace 20 días");
    expect(chip).toContain("renovación apagada en Flow");
  });

  it("el InfoTip de «En riesgo» dice los umbrales con las mismas constantes", async () => {
    pintar();
    const texto = await textoDelTip(screen.getByRole("button", { name: "Qué significa En riesgo" }));
    expect(texto).toContain(TEXTO_EN_RIESGO);
    expect(texto).toMatch(/14 días/);
    expect(texto).toMatch(/60 %/);
    expect(texto).toMatch(/20 pedidos/);
    // Dice en qué unidades cuenta el aviso del Resumen.
    expect(texto).toContain("MRR sin repetir dueños");
  });

  it("moraNoEsRiesgo: un cliente en mora con varias reglas no sale en riesgo", () => {
    conSenales();
    const actual = (mockHooks.clients as { data: AdminClients }).data;
    mockHooks.clients = ok({
      ...actual,
      clients: actual.clients.map((c) => (c.userId === "u1" ? { ...c, state: "OVERDUE" as const, lastFailedAt: "2026-11-30T10:00:00" } : c)),
    });
    pintar();
    expect(screen.getByRole("button", { name: "En riesgo 0" })).toBeInTheDocument();
    expect(within(filaDe("Empresa c1")).queryByRole("button", { name: "En riesgo" })).not.toBeInTheDocument();
  });

  it("sinDatoNoSeMarca: sin la lista de usuarios, «sin ingresos» no cuenta; las demás reglas siguen", () => {
    conSenales();
    mockHooks.users = caido;
    pintar();
    expect(screen.getByRole("button", { name: "En riesgo 1" })).toBeInTheDocument();
    expect(celdaSenales("Empresa c1")).toHaveTextContent("1 de riesgo");
  });

  it("sin las suscripciones la cuenta de los dos filtros dice «—» y no un cero inventado", () => {
    mockHooks.clients = caido;
    pintar();
    expect(screen.getByRole("button", { name: "En riesgo —" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Con oportunidad —" })).toBeInTheDocument();
  });

  it("mientras una fuente carga la cuenta de los dos filtros dice «…» y el filtro igual filtra", () => {
    conSenales();
    for (const fuente of ["planes", "users"] as const) {
      mockHooks[fuente] = pendiente;
      const vista = pintar();
      expect(screen.getByRole("button", { name: "En riesgo …" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Con oportunidad …" })).toBeInTheDocument();
      // No pone «…» en los demás filtros.
      expect(screen.getByRole("button", { name: "Pagan 2" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "En riesgo …" }));
      expect(screen.getByRole("button", { name: "En riesgo …" })).toHaveAttribute("aria-pressed", "true");
      // c1 sigue en riesgo por la renovación apagada, que no depende de la fuente que carga.
      expect(filas()).toHaveLength(1);
      expect(filas()[0]).toHaveTextContent("Empresa c1");
      vista.unmount();
      conSenales();
    }
  });

  it("al llegar la fuente la cuenta vuelve a ser un número", () => {
    conSenales();
    mockHooks.planes = pendiente;
    const vista = pintar();
    expect(screen.getByRole("button", { name: "En riesgo …" })).toBeInTheDocument();
    mockHooks.planes = ok(PLANES);
    vista.rerender(
      <TooltipProvider>
        <ClientesView now={NOW} />
      </TooltipProvider>,
    );
    expect(screen.getByRole("button", { name: "En riesgo 1" })).toBeInTheDocument();
  });

  it("la columna cuenta reglas, no señales: dos add-ons sin uso son «1 de riesgo» y el tooltip lista los dos", async () => {
    // Una cuenta de más de 30 días: antes, un add-on recién contratado no se mide.
    conSenales({ autoRenewal: true, firstPaymentAt: "2026-10-01T10:00:00" });
    const actual = (mockHooks.clients as { data: AdminClients }).data;
    const pagado = (code: string) => ({ code, name: code, amount: 49, endDate: null, manual: false });
    mockHooks.clients = ok({
      ...actual,
      clients: actual.clients.map((c) => (c.userId === "u1" ? { ...c, addOns: [pagado("courier"), pagado("sunat")] } : c)),
    });
    // Todos entraron hoy: la única regla de c1 es la de los add-ons.
    mockHooks.users = ok([user("u1"), user("u2"), user("u3"), user("u4"), user("u9")]);
    mockHooks.overview = ok({
      addOnCatalog: [
        { code: "courier", name: "Courier", monthlyAmount: 49, active: true },
        { code: "sunat", name: "Facturación electrónica", monthlyAmount: 39, active: true },
      ],
    });
    mockHooks.usage = ok({
      ...uso,
      rows: [...uso.rows, { companyId: "c1", created: 0, leads: 0, worked: 0, workedPrev: 0, delivered: 0, deliveredAmount: 0, lastOrderAt: null, marketplaceOrders: 0, shalomOlvaGuides: 0 }],
    });
    pintar();
    expect(celdaSenales("Empresa c1")).toHaveTextContent("1 de riesgo");
    const tip = await textoDelTip(within(celdaSenales("Empresa c1")).getByRole("button"));
    expect(tip).toContain("paga Courier (Shalom/Olva) y no lo usó en 30 días");
    expect(tip).toContain("paga Facturación Electrónica y no lo usó en 30 días");
    // El filtro cuenta la fila una sola vez.
    expect(screen.getByRole("button", { name: "En riesgo 1" })).toBeInTheDocument();
  });

  it("un cliente recién dado de alta que todavía no entró no está en riesgo: 13 días no, 14 sí", () => {
    const sinEntrar = (dias: number) => {
      conSenales({ autoRenewal: true });
      mockHooks.users = ok([
        user("u1", { lastSignInAt: null, createdAt: new Date(NOW.getTime() - dias * 86_400_000).toISOString() }),
        user("u2"),
        user("u3"),
        user("u4"),
        user("u9"),
      ]);
    };
    sinEntrar(13);
    let vista = pintar();
    expect(screen.getByRole("button", { name: "En riesgo 0" })).toBeInTheDocument();
    vista.unmount();
    sinEntrar(14);
    vista = pintar();
    expect(screen.getByRole("button", { name: "En riesgo 1" })).toBeInTheDocument();
  });

  describe("un solo modelo de carga (revisión final)", () => {
    it("con «En riesgo» activo y las señales cargando, la tabla vacía dice «Cargando señales…», no «Ningún cliente»", () => {
      // El catálogo de planes todavía no llegó: nadie está en riesgo todavía, pero todavía no se puede afirmar.
      mockHooks.planes = pendiente;
      mockQuery = "filtro=en-riesgo";
      const vista = pintar();
      expect(screen.getByText("Cargando señales…")).toBeInTheDocument();
      expect(screen.queryByText("Ningún cliente con estos filtros")).not.toBeInTheDocument();
      vista.unmount();

      // Con «Con oportunidad» pasa lo mismo (sin cortesías ni exentas, nadie es candidato todavía).
      const actual = (mockHooks.clients as { data: AdminClients }).data;
      mockHooks.clients = ok({ ...actual, exemptCompanyIds: [], clients: [client("u1")] });
      mockQuery = "filtro=con-oportunidad";
      const otra = pintar();
      expect(screen.getByText("Cargando señales…")).toBeInTheDocument();
      otra.unmount();

      // Cargado, la tabla vacía sí lo dice.
      mockHooks.planes = ok(PLANES);
      mockQuery = "filtro=en-riesgo";
      pintar();
      expect(screen.getByText("Ningún cliente con estos filtros")).toBeInTheDocument();
      expect(screen.queryByText("Cargando señales…")).not.toBeInTheDocument();
    });

    it("un filtro que no sale de las señales conserva su mensaje aunque las señales carguen", () => {
      mockHooks.planes = pendiente;
      mockQuery = "filtro=cortesia";
      pintar();
      expect(screen.getByText("Ningún cliente con estos filtros")).toBeInTheDocument();
      expect(screen.queryByText("Cargando señales…")).not.toBeInTheDocument();
    });

    it("la celda «Señales» dice «…» si la fila no tiene ninguna regla cumplida y alguna todavía carga; cargado, «—»", () => {
      // Sin el catálogo de add-ons, la regla «Add-on sin cobrar» de quien paga está cargando.
      mockHooks.overview = pendiente;
      const vista = pintar();
      expect(celdaSenales("Empresa c1")).toHaveTextContent("…");
      expect(celdaSenales("Empresa c1")).not.toHaveTextContent("—");
      // Quien no paga no tiene reglas pendientes: «—».
      expect(celdaSenales("Empresa c4")).toHaveTextContent("—");
      vista.unmount();

      mockHooks.overview = ok({ addOnCatalog: [] });
      pintar();
      expect(celdaSenales("Empresa c1")).toHaveTextContent("—");
    });

    it("la celda «Señales» muestra lo que ya se cumplió aunque otra regla siga cargando", () => {
      conSenales();
      mockHooks.overview = pendiente;
      pintar();
      expect(celdaSenales("Empresa c1")).toHaveTextContent("2 de riesgo");
      expect(celdaSenales("Empresa c1")).not.toHaveTextContent("…");
    });

    it("Excel se deshabilita mientras carga alguna de las fuentes que exporta, con su tooltip; al llegar se habilita", () => {
      (descargarTabla as jest.Mock).mockClear();
      for (const fuente of ["users", "usage", "integraciones", "sunat"] as const) {
        mockHooks[fuente] = pendiente;
        const vista = pintar();
        const boton = screen.getByRole("button", { name: "Excel" });
        expect(boton).toBeDisabled();
        expect(boton).toHaveAttribute("title", "Esperá a que termine de cargar");
        fireEvent.click(boton);
        expect(descargarTabla).not.toHaveBeenCalled();
        vista.unmount();
        // Se restablece lo que se pisó.
        if (fuente === "users") mockHooks.users = ok([user("u1")]);
        if (fuente === "usage") mockHooks.usage = ok(uso);
        if (fuente === "integraciones") mockHooks.integraciones = ok({ ok: true, data: [] });
        if (fuente === "sunat") mockHooks.sunat = ok({ sunat: { ok: true, rows: [] } });
      }
      pintar();
      const boton = screen.getByRole("button", { name: "Excel" });
      expect(boton).toBeEnabled();
      expect(boton).not.toHaveAttribute("title");
      fireEvent.click(boton);
      expect(descargarTabla).toHaveBeenCalledTimes(1);
    });

    it("una fuente caída no deja el Excel esperando: se exporta con «sin datos»", () => {
      mockHooks.users = caido;
      mockHooks.usage = caido;
      pintar();
      expect(screen.getByRole("button", { name: "Excel" })).toBeEnabled();
    });
  });

  describe("datos parciales: se dice qué regla falta (revisión final)", () => {
    const lista = () => screen.getByText(/No se pudo leer/).closest("ul") as HTMLElement;

    it.each([
      ["planes", "precios de los planes"],
      ["overview", "catálogo de add-ons"],
    ] as const)("si cae «%s», se dice y cuenta sin esa regla; no es una columna «sin datos» y se puede reintentar", (fuente, nombre) => {
      conSenales();
      const bloque = { ...caido, refetch: jest.fn() };
      mockHooks[fuente] = bloque;
      pintar();
      expect(screen.getByText(`No se pudo leer ${nombre}: el aviso de riesgo cuenta sin esa regla.`)).toBeInTheDocument();
      expect(screen.queryByText(/esas columnas dicen/)).not.toBeInTheDocument();
      // Lo que no depende de la fuente caída sigue contando.
      expect(screen.getByRole("button", { name: "En riesgo 1" })).toBeInTheDocument();
      fireEvent.click(within(lista()).getByRole("button", { name: "Reintentar" }));
      expect(bloque.refetch).toHaveBeenCalledTimes(1);
    });

    it("si cae «usuarios» (que ya alimentaba columnas), se agrega que el aviso de riesgo cuenta sin esa regla", () => {
      conSenales();
      mockHooks.users = caido;
      pintar();
      expect(screen.getByText("No se pudo leer usuarios: esas columnas dicen «sin datos».")).toBeInTheDocument();
      expect(screen.getByText("El aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
    });

    it("si cae el uso, lo mismo; las fuentes que ya no fallan no escriben nada", () => {
      mockHooks.usage = caido;
      pintar();
      expect(screen.getByText("No se pudo leer uso: esas columnas dicen «sin datos».")).toBeInTheDocument();
      expect(screen.getByText("El aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
    });

    it("sin ninguna caída no se escribe ninguna nota", () => {
      pintar();
      expect(screen.queryByText(/cuenta sin esa regla/)).not.toBeInTheDocument();
      expect(screen.queryByText(/No se pudo leer/)).not.toBeInTheDocument();
    });

    it("sin permiso para leer las fuentes de riesgo se dice sin ofrecer reintentar", () => {
      mockHooks.planes = { ...caido, error: { response: { status: 403 } } };
      pintar();
      expect(screen.getByText("Tu cuenta no tiene permiso para ver precios de los planes: el aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    });
  });

  describe("ficha", () => {
    const abrir = (nombre: string) => {
      pintar();
      fireEvent.click(screen.getByRole("button", { name: nombre }));
      return within(screen.getByRole("dialog"));
    };
    const bloque = (ficha: ReturnType<typeof within>, titulo: string) =>
      ficha.getByRole("heading", { name: titulo }).closest("section") as HTMLElement;

    it("«Señales» dice cada regla con su dato; «Oportunidades» solo si alguna regla aplica", () => {
      conSenales();
      const ficha = abrir("Empresa c1");
      const items = within(bloque(ficha, "Señales")).getAllByRole("listitem");
      expect(items[0]).toHaveTextContent("Nadie de la empresa entró en 14 días · sin ingresos hace 20 días");
      // El dato que repite la regla no se escribe dos veces.
      expect(items[1].textContent).toContain("Renovación apagada en Flow");
      expect(items[1].textContent).not.toContain("·");
      // Un cliente que paga y no tiene ningún add-on sin cobrar tiene la regla pero ninguna oportunidad.
      expect(within(bloque(ficha, "Oportunidades")).getByText("Sin oportunidades por ahora")).toBeInTheDocument();
    });

    it("una cortesía Activa tiene «Oportunidades» con su dato y no tiene «Señales» (el riesgo es solo de quien paga)", () => {
      conSenales();
      const ficha = abrir("Empresa c2");
      expect(ficha.queryByRole("heading", { name: "Señales" })).not.toBeInTheDocument();
      expect(within(bloque(ficha, "Oportunidades")).getByRole("listitem")).toHaveTextContent(
        "En cortesía o exenta, con uso Activo · en cortesía y Activa · candidata a pagar",
      );
    });

    it("un cliente que paga y no cumple ninguna regla lo dice", () => {
      const ficha = abrir("Empresa c1");
      expect(within(bloque(ficha, "Señales")).getByText("Sin señales de riesgo")).toBeInTheDocument();
    });

    it("un cliente en mora (Empresa c2 en la base) no tiene bloque «Señales» ni «Oportunidades»", () => {
      const ficha = abrir("Empresa c2");
      expect(ficha.queryByRole("heading", { name: "Señales" })).not.toBeInTheDocument();
      expect(ficha.queryByRole("heading", { name: "Oportunidades" })).not.toBeInTheDocument();
    });

    it("una regla sin datos dice «sin datos» y mientras carga dice «cargando»", () => {
      // c1 tiene una bajada de plan pendiente a un plan que el catálogo no trae.
      conSenales({ pendingPlan: "Plan que no figura" });
      let vista = pintar();
      fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
      expect(within(bloque(within(screen.getByRole("dialog")), "Señales")).getByText("Bajada de plan programada · sin datos")).toBeInTheDocument();
      vista.unmount();

      mockHooks.planes = pendiente;
      vista = pintar();
      fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
      expect(within(bloque(within(screen.getByRole("dialog")), "Señales")).getByText("Bajada de plan programada · cargando")).toBeInTheDocument();
    });

    it("sin la lista de usuarios, «sin ingresos» queda «sin datos» y no cuenta", () => {
      conSenales();
      mockHooks.users = caido;
      const ficha = abrir("Empresa c1");
      const senales = within(bloque(ficha, "Señales"));
      expect(senales.getByText("Nadie de la empresa entró en 14 días · sin datos")).toBeInTheDocument();
      expect(senales.queryByText(/sin ingresos hace/)).not.toBeInTheDocument();
    });

    it("una bajada de plan a uno más barato aparece con su dato", () => {
      conSenales({ pendingPlan: "Lite", plan: "Basic", nextChargeDate: "2026-12-25" });
      const ficha = abrir("Empresa c1");
      expect(within(bloque(ficha, "Señales")).getByText(/baja a Lite el 25-12/)).toBeInTheDocument();
    });

    it("una bajada de plan a uno MÁS CARO no aparece: ni la regla en la ficha, ni una señal más en la columna", () => {
      conSenales({ pendingPlan: "Pro", plan: "Basic", nextChargeDate: "2026-12-25" });
      const ficha = abrir("Empresa c1");
      expect(ficha.queryByText(/baja a Pro/)).not.toBeInTheDocument();
      expect(ficha.queryByText(/Bajada de plan programada/)).not.toBeInTheDocument();
      // Siguen las dos de siempre (sin ingresos y renovación apagada).
      expect(within(bloque(ficha, "Señales")).getAllByRole("listitem")).toHaveLength(2);
    });

    it("sinUsuariosDeLaEmpresa: sin ningún usuario en la lista, solo «sin ingresos» dice «sin datos»", () => {
      conSenales();
      mockHooks.users = ok([]);
      const ficha = abrir("Empresa c1");
      const items = within(bloque(ficha, "Señales")).getAllByRole("listitem");
      expect(items.map((i) => i.textContent)).toEqual([
        "○Nadie de la empresa entró en 14 días · sin datos",
        "●Renovación apagada en Flow",
      ]);
    });
  });
});
