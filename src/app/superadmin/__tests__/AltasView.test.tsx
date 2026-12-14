/**
 * Tests: pestaña «Altas» = cola de Activación (FEAT-37 T5-3). La vista pinta lo que manda `GET admin/onboarding` (pasos,
 * días, alertas y conteos): filtros por estado, «Fuera de plazo», «Activos antes del checklist», «Ver más viejos», el
 * nombre de la empresa desde insights si no llega, Excel, el bloque de la activación al costado y las altas a medias
 * («Crear empresa», «Dar de alta (paga por fuera)», «Dar de alta»). T6-2b: KPIs de la cola, franja «Puerta única», las
 * columnas del mockup, «Gestionar» y el stepper del cajón. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { descargarTabla } from "@/lib/superadmin/excel";
import type { AdminClient, AdminClients, AdminInsights, AdminOnboarding, ChannelOption, EstadoActivacion } from "@/lib/superadmin/types";
import { fetchAddOns, fetchPlans } from "@/services/onboardingService";
import {
  asegurarDueño,
  buscarCuentas,
  crearEmpresaAlta,
  crearSuscripcionManual,
  getAuthActions,
  invitar,
} from "@/services/superadminAlta";
import { AltasView, pasosDeActivacion } from "../_components/AltasView";
import { colaActivacion, detalleActivacion, filaActivacion, paso, uid } from "./fixtures/activacion";
import { fila as filaInsights, insights } from "./fixtures/insights";

jest.mock("@/services/superadminAlta", () => ({
  buscarCuentas: jest.fn(),
  asegurarDueño: jest.fn(),
  crearSuscripcionManual: jest.fn(),
  crearEmpresaAlta: jest.fn(),
  invitar: jest.fn(),
  getAuthActions: jest.fn(),
}));
jest.mock("@/services/onboardingService", () => ({ fetchPlans: jest.fn(), fetchAddOns: jest.fn() }));
jest.mock("@/services/superadminActivacion", () => ({ cambiarActivacion: jest.fn(), activar: jest.fn(), descartar: jest.fn() }));
jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockQuery = "";
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => "/superadmin/altas",
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

const CANALES: ChannelOption[] = [
  { code: "OTHER", label: "Otro" },
  { code: "META_ADS", label: "Meta Ads" },
];
const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const cargando = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
const caido = (refetch = jest.fn()) => ({ data: undefined, isPending: false, isError: true, isFetching: false, error: new Error("Network Error"), refetch });

const mockHooks: Record<string, unknown> = {};
/** Lo que devuelve cada consulta de la Activación, por estados pedidos («cola» = la de siempre). */
let mockConsultas: Record<string, unknown> = {};
const mockPedidos = jest.fn();
const mockInsightsActivo = jest.fn();
jest.mock("@/hooks/useSuperadminData", () => ({
  useActivacion: (estados: EstadoActivacion[] | null, activo = true) => {
    const clave = estados ? estados.join(",") : "cola";
    if (activo) mockPedidos(clave);
    return mockConsultas[clave] ?? { data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
  useActivacionDe: (userId: string) => mockHooks.detalle ?? ok(detalleActivacion(filaActivacion({ userId }))),
  useAdminInsights: (activo = true) => {
    mockInsightsActivo(activo);
    return activo ? mockHooks.insights : { ...cargando, isFetching: false };
  },
  useAdminClients: () => mockHooks.clients,
  useHabilitado: () => ({ auth: { user: { id: uid(900) } }, habilitado: true }),
  usePlatformAdmins: () => ok([]),
}));

const NOW = new Date("2026-12-10T15:00:00Z");

const clientes = (lista: AdminClient[] = []): AdminClients => ({
  generatedAt: "",
  today: "2026-12-10",
  accessDeadline: null,
  pilotCompanyIds: [],
  exemptCompanyIds: [],
  suspendedCompanyIds: [],
  accessOverrides: [],
  accessWithoutSubscription: null,
  acquisitionChannels: CANALES,
  clients: lista,
});

const PLANES = [{ id: "p-basic", name: "Basic", price: 99, durationInDays: 30 }];
const EMPRESA_OK = { id: uid(301), name: "Tienda de prueba", store_id: "t-1", ownerSync: "ok", warehouse: "ok" };

/** Sin empresa: el paso Cuenta dice «sin empresa» y no hay integración que mirar. */
const SIN_EMPRESA = {
  account: paso("PENDING", "NO_COMPANY", "sin empresa"),
  integration: paso("PENDING", "NO_COMPANY", "sin empresa"),
};

// La cola por defecto: una que pagó sin empresa (alta a medias), una registrada sin pagar con su alerta, una lista para
// activar y una en capacitación (fuera de plazo) cuyo nombre de empresa no llega.
const PAGO = filaActivacion({
  userId: uid(1),
  name: "Pablo Pago",
  email: "pablo@ejemplo.test",
  companyId: null,
  companyName: null,
  state: "ACCOUNT",
  steps: { ...filaActivacion().steps, ...SIN_EMPRESA },
  missing: ["ACCOUNT", "INTEGRATION", "TRAINING"],
  alerts: [{ code: "NO_COMPANY", text: "pagó hace 2 días y no tiene empresa" }],
  days: 2,
  entryDate: "2026-12-08",
});
const NUEVA = filaActivacion({
  userId: uid(2),
  name: "Nora Nueva",
  email: "nora@ejemplo.test",
  phoneNumber: "988777666",
  companyId: null,
  companyName: null,
  clientState: null,
  plan: null,
  gateway: null,
  paidOn: null,
  acquisitionChannel: "META_ADS",
  state: "PAYMENT",
  steps: {
    payment: paso("PENDING", "CHECKOUT_TRIED", "intentó pagar con Flow"),
    ...SIN_EMPRESA,
    training: paso("PENDING", "PENDING", "sin capacitación"),
  },
  missing: ["PAYMENT", "ACCOUNT", "INTEGRATION", "TRAINING"],
  alerts: [],
  days: 1,
  entryDate: "2026-12-09",
});
const LISTA = filaActivacion({
  userId: uid(3),
  name: "Lía Lista",
  companyId: uid(103),
  companyName: "Tienda Lista",
  state: "READY",
  steps: { ...filaActivacion().steps, training: paso("DONE", "DONE", "capacitación del 05-12", "2026-12-05") },
  missing: [],
  alerts: [],
  responsible: { userId: uid(901), name: "Zoe Torres", since: null },
  days: 7,
});
const SIN_NOMBRE = filaActivacion({ userId: uid(4), name: "Sara Sinnombre", companyId: uid(104), companyName: null, days: 9 });

const publicar = (rows = [PAGO, NUEVA, LISTA, SIN_NOMBRE], over: Partial<AdminOnboarding> = {}) => {
  mockConsultas.cola = ok(colaActivacion(rows, over));
};

let uuids = 0;
beforeAll(() => {
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

beforeEach(() => {
  mockQuery = "";
  [mockPush, mockReplace, mockPedidos, mockInsightsActivo, descargarTabla as jest.Mock, toast.success as jest.Mock, toast.error as jest.Mock].forEach(
    (m) => m.mockReset(),
  );
  [buscarCuentas, asegurarDueño, crearSuscripcionManual, crearEmpresaAlta, invitar, getAuthActions].forEach((m) =>
    (m as jest.Mock).mockReset(),
  );
  (fetchPlans as jest.Mock).mockReset().mockResolvedValue(PLANES);
  (fetchAddOns as jest.Mock).mockReset().mockResolvedValue([]);
  (buscarCuentas as jest.Mock).mockResolvedValue([]);
  (crearEmpresaAlta as jest.Mock).mockResolvedValue(EMPRESA_OK);
  (getAuthActions as jest.Mock).mockResolvedValue([]);
  mockConsultas = {};
  publicar();
  mockHooks.detalle = undefined;
  mockHooks.clients = ok(clientes());
  mockHooks.insights = ok(insights({ rows: [filaInsights(uid(104)), filaInsights(uid(103))] }) as AdminInsights);
  // `fila(uid(104))` se llama «Empresa <uid>»: el nombre que tiene que aparecer si el backend no lo manda.
});

function pintar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const vista = () => (
    <QueryClientProvider client={queryClient}>
      <AltasView now={NOW} />
    </QueryClientProvider>
  );
  const { rerender } = render(vista());
  return { refrescar: () => rerender(vista()) };
}

// `hidden`: con un diálogo abierto, Radix esconde el resto de la página para los lectores de pantalla.
const tabla = () => screen.getByRole("table", { name: /^Activación · /, hidden: true });
const filas = () => within(tabla()).getAllByRole("row", { hidden: true }).slice(1);
const filaDe = (texto: string) => filas().find((r) => within(r).queryByText(texto))!;
const chips = () => screen.getByRole("group", { name: "Filtrar la Activación" });
const pulsar = (nombre: string | RegExp, dentro: HTMLElement = document.body) =>
  act(async () => {
    fireEvent.click(within(dentro).getByRole("button", { name: nombre }));
  });

describe("la cola", () => {
  it("pinta las filas tal como llegan, con el pago y el checklist en texto", () => {
    pintar();
    expect(mockPedidos).toHaveBeenCalledWith("cola");
    expect(filas()).toHaveLength(4);
    const nueva = filaDe("Nora Nueva");
    expect(within(nueva).getByText("Meta Ads")).toBeInTheDocument();
    // El texto del paso que manda el servidor es parte del nombre del botón de la pastilla y de cada chip.
    expect(within(nueva).getByRole("button", { name: "Pago: Pendiente. intentó pagar con Flow" })).toHaveTextContent(/^Pendiente$/);
    ["Cuenta", "Integración", "Capacitación"].forEach((nombre) =>
      expect(within(nueva).getByRole("button", { name: new RegExp(`^${nombre}: Falta\\.`) })).toBeInTheDocument(),
    );
    expect(within(nueva).getByText("Pendiente de pago")).toBeInTheDocument();
    const lista = filaDe("Tienda Lista");
    expect(within(lista).getByText("Lía Lista")).toBeInTheDocument();
    expect(within(lista).getByText("Pagado")).toBeInTheDocument();
    expect(within(lista).getAllByRole("button", { name: /^(Cuenta|Integración|Capacitación): Hecho\./ })).toHaveLength(3);
    expect(within(lista).getByText("Zoe Torres")).toBeInTheDocument();
    expect(within(lista).getByText("Lista para activar")).toBeInTheDocument();
  });

  it("columnas del mockup y Gestionar", () => {
    pintar();
    const encabezados = within(tabla())
      .getAllByRole("columnheader")
      .map((h) => h.textContent?.trim());
    expect(encabezados).toEqual([
      "Negocio",
      "Contacto",
      "Origen",
      "Plan",
      "Pago",
      "Checklist",
      "Resp.",
      "Días",
      "Estado",
      "Alerta",
      "Acción",
    ]);
    const lista = filaDe("Tienda Lista");
    expect(within(lista).getByText("Otro")).toBeInTheDocument(); // Origen = acquisitionChannel
    expect(within(lista).getByText("Basic")).toBeInTheDocument(); // Plan
    ["Cta", "Int", "Cap"].forEach((abreviatura) => expect(within(lista).getByText(abreviatura)).toBeInTheDocument());
    expect(within(lista).getByTitle("Entró el 01-12-2026")).toHaveTextContent("7d");
    expect(within(lista).getByTitle("Entró el 01-12-2026")).not.toHaveClass("text-pc-bad");
    expect(within(lista).getByRole("button", { name: "Gestionar" })).toBeInTheDocument();
    // Sin plan ni responsable dice «—», no inventa nada.
    const nueva = filaDe("Nora Nueva");
    expect(within(nueva).getAllByText("—").length).toBeGreaterThanOrEqual(2);
    // Una fila con alerta pinta los días en rojo y trae la alerta después de las columnas del mockup.
    expect(within(filaDe("Pablo Pago")).getByTitle("Entró el 08-12-2026")).toHaveClass("text-pc-bad");
    expect(within(filaDe("Pablo Pago")).getByText("pagó hace 2 días y no tiene empresa")).toBeInTheDocument();
    // Un negocio con avatar: la inicial, sin que sea parte del nombre del botón.
    expect(within(lista).getByRole("button", { name: "Tienda Lista" })).toBeInTheDocument();
  });

  it("un paso sin datos (la fuente no respondió) no se muestra como pendiente ni como hecho", () => {
    const SIN_DATOS = filaActivacion({
      userId: uid(9),
      companyName: "Tienda Sin Datos",
      state: "PAYMENT",
      steps: { ...filaActivacion().steps, payment: paso("NO_DATA", "NO_DATA", "sin datos"), account: paso("NO_DATA", "NO_DATA", "sin datos") },
      alerts: [],
    });
    publicar([SIN_DATOS]);
    pintar();
    const fila = filaDe("Tienda Sin Datos");
    expect(within(fila).getByText("Sin datos")).toBeInTheDocument();
    expect(within(fila).queryByText("Pendiente")).not.toBeInTheDocument();
    expect(within(fila).queryByText("Pagado")).not.toBeInTheDocument();
    expect(within(fila).getByRole("button", { name: /^Cuenta: Sin datos\./ })).toBeInTheDocument();
  });

  it("los días llevan la fecha de entrada y las alertas se ven en rojo", () => {
    pintar();
    const pago = filaDe("Pablo Pago");
    expect(within(pago).getByTitle("Entró el 08-12-2026")).toHaveTextContent("2");
    expect(within(pago).getByText("pagó hace 2 días y no tiene empresa")).toBeInTheDocument();
  });

  it("si el backend no manda el nombre de la empresa sale de insights (y solo entonces se pide)", () => {
    pintar();
    expect(mockInsightsActivo).toHaveBeenLastCalledWith(true);
    expect(within(tabla()).getByText(`Empresa ${uid(104)}`)).toBeInTheDocument();
    expect(within(filaDe(`Empresa ${uid(104)}`)).getByText("Sara Sinnombre")).toBeInTheDocument();
  });

  it("con todos los nombres de empresa no pide insights", () => {
    publicar([PAGO, NUEVA, LISTA]);
    pintar();
    expect(mockInsightsActivo).toHaveBeenLastCalledWith(false);
  });

  it("los chips cuentan lo que dice el backend (no las filas)", () => {
    publicar([PAGO, NUEVA, LISTA, SIN_NOMBRE], {
      counts: { PAYMENT: 5, ACCOUNT: 3, INTEGRATION: 2, TRAINING: 4, READY: 1, ACTIVE: 12, DISCARDED: 2, LEGACY: 30, OLD_UNPAID: 40 },
      outOfTime: 6,
    });
    pintar();
    const texto = within(chips())
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(texto).toEqual([
      "En activación 15",
      "Fuera de plazo 6",
      "Pendiente de pago 5",
      "Cuenta 3",
      "Integración 2",
      "Capacitación 4",
      "Lista para activar 1",
      "Activas 12",
      "Descartadas 2",
      "Activos antes del checklist 30",
    ]);
    expect(screen.getByRole("button", { name: "Ver más viejos (40)" })).toBeInTheDocument();
  });

  it("una fuente caída se avisa arriba de la tabla con Reintentar", () => {
    const refetch = jest.fn();
    mockConsultas.cola = {
      ...ok(colaActivacion([PAGO], { sources: { subscriptions: "OK", companies: "OK", users: "OK", onboardingUsers: "ERROR", integrations: "OK", sunat: "OK" } })),
      refetch,
    };
    pintar();
    // Una sola franja (la cola es lo que se ve y de donde salen las cuentas), arriba de los KPIs.
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo leer ingresos y links de las cuentas: esos pasos dicen «sin datos»");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("si una fuente de la cola falla, avisa arriba de los KPIs que las cuentas pueden estar incompletas", () => {
    const refetch = jest.fn();
    mockConsultas.cola = {
      ...ok(colaActivacion([PAGO], { sources: { subscriptions: "OK", companies: "OK", users: "OK", onboardingUsers: "OK", integrations: "ERROR", sunat: "OK" } })),
      refetch,
    };
    pintar();
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("No se pudo leer integraciones");
    expect(aviso).toHaveTextContent("las cuentas de abajo pueden estar incompletas");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    const primerKpi = screen.getByRole("region", { name: "En activación" });
    expect(aviso.compareDocumentPosition(primerKpi) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(aviso).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("con todas las fuentes bien no hay franja sobre los KPIs", () => {
    pintar();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("mirando otro filtro, el aviso de arriba es de la cola y el de la tabla, del filtro", () => {
    const ERROR = (fuente: "integrations" | "sunat") => ({
      subscriptions: "OK",
      companies: "OK",
      users: "OK",
      onboardingUsers: "OK",
      integrations: fuente === "integrations" ? "ERROR" : "OK",
      sunat: fuente === "sunat" ? "ERROR" : "OK",
    }) as const;
    mockQuery = "filtro=activas";
    mockConsultas.cola = ok(colaActivacion([PAGO], { sources: ERROR("integrations") }));
    mockConsultas.ACTIVE = ok(colaActivacion([filaActivacion({ userId: uid(50), companyName: "Tienda Cerrada", state: "ACTIVE", alerts: [] })], { sources: ERROR("sunat") }));
    pintar();
    const avisos = screen.getAllByRole("alert");
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toHaveTextContent("No se pudo leer integraciones");
    expect(avisos[0]).toHaveTextContent("las cuentas de abajo pueden estar incompletas");
    expect(avisos[1]).toHaveTextContent("No se pudo leer comprobantes de SUNAT");
    expect(avisos[1]).not.toHaveTextContent("las cuentas de abajo");
  });

  it("mientras carga muestra el esqueleto; si cae, avisa y reintenta", () => {
    mockConsultas.cola = cargando;
    const { refrescar } = pintar();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const refetch = jest.fn();
    mockConsultas.cola = caido(refetch);
    refrescar();
    // T6-2b: el aviso de la cola va arriba de los KPIs (una sola vez: la tabla no lo repite).
    expect(screen.getByText("No se pudo leer la cola de Activación.")).toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(refetch).toHaveBeenCalled();
  });

  it("vacía dice que no hay nadie", () => {
    publicar([]);
    pintar();
    // Sin filas, la tabla deja solo su mensaje.
    expect(screen.getByText("Nadie en la cola de Activación")).toBeInTheDocument();
  });
});

describe("filtros", () => {
  it("un chip de estado filtra la cola sin pedir otra cosa y queda en la URL", async () => {
    pintar();
    await pulsar(/^Lista para activar/, chips());
    expect(filas()).toHaveLength(1);
    expect(within(tabla()).getByText("Tienda Lista")).toBeInTheDocument();
    expect(mockPedidos).not.toHaveBeenCalledWith("READY");
    expect(mockReplace).toHaveBeenCalledWith("/superadmin/altas?filtro=ready", { scroll: false });
  });

  it("«Fuera de plazo» (el enlace del Resumen) deja las filas con alerta", () => {
    mockQuery = "filtro=fuera-de-plazo";
    pintar();
    expect(within(chips()).getByRole("button", { name: /^Fuera de plazo/ })).toHaveAttribute("aria-pressed", "true");
    expect(filas()).toHaveLength(2);
    expect(within(tabla()).getByText("Pablo Pago")).toBeInTheDocument();
    expect(within(tabla()).getByText(`Empresa ${uid(104)}`)).toBeInTheDocument();
  });

  it.each([
    ["activas", "ACTIVE", "Activa"],
    ["descartadas", "DISCARDED", "Descartada"],
    ["antes-del-checklist", "LEGACY", "Activo antes del checklist"],
  ] as const)("«%s» pide su estado al backend", (id, estado, texto) => {
    mockQuery = `filtro=${id}`;
    mockConsultas[estado] = ok(colaActivacion([filaActivacion({ userId: uid(50), companyName: "Tienda Cerrada", state: estado, alerts: [] })]));
    pintar();
    expect(mockPedidos).toHaveBeenCalledWith(estado);
    expect(filas()).toHaveLength(1);
    expect(within(filaDe("Tienda Cerrada")).getByText(texto)).toBeInTheDocument();
  });

  it("«Ver más viejos» pide los registrados sin pagar fuera de la ventana y deja volver", async () => {
    mockConsultas.OLD_UNPAID = ok(colaActivacion([filaActivacion({ userId: uid(60), name: "Vera Vieja", companyId: null, companyName: null, state: "OLD_UNPAID", alerts: [] })]));
    const vista = pintar();
    expect(screen.getByText("Registrados sin pagar hace más de 30 días: no entran a la cola.")).toBeInTheDocument();
    await pulsar("Ver más viejos (0)");
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/altas?filtro=viejos", { scroll: false });
    vista.refrescar();
    expect(mockPedidos).toHaveBeenCalledWith("OLD_UNPAID");
    expect(within(tabla()).getByText("Vera Vieja")).toBeInTheDocument();
    await pulsar("Volver a la cola");
    expect(filas()).toHaveLength(4);
  });

  it("la búsqueda filtra por empresa, dueño o correo", async () => {
    pintar();
    fireEvent.change(screen.getByLabelText("Buscar en la Activación"), { target: { value: "nora@" } });
    expect(filas()).toHaveLength(1);
    expect(screen.getByText("1 de 4 · En activación")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar en la Activación"), { target: { value: "empresa 0a0a" } });
    expect(within(tabla()).getByText(`Empresa ${uid(104)}`)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar en la Activación"), { target: { value: "zzz" } });
    expect(screen.getByText("Nadie coincide con la búsqueda")).toBeInTheDocument();
  });

  it("un filtro desconocido en la URL se ve como la cola", () => {
    mockQuery = "filtro=cualquiera";
    pintar();
    expect(within(chips()).getByRole("button", { name: /^En activación/ })).toHaveAttribute("aria-pressed", "true");
    expect(filas()).toHaveLength(4);
  });
});

describe("Excel", () => {
  it("baja lo que se ve, con el filtro y los pasos en texto", async () => {
    mockQuery = "filtro=ready";
    pintar();
    await pulsar("Excel");
    expect(descargarTabla).toHaveBeenCalledTimes(1);
    const arg = (descargarTabla as jest.Mock).mock.calls[0][0];
    expect(arg.titulo).toBe("Superadmin - Activación");
    expect(arg.hoja).toBe("Activación");
    expect(arg.filtros).toEqual([
      ["Filtro", "Lista para activar"],
      ["Búsqueda", "—"],
    ]);
    expect(arg.filas).toEqual([
      expect.objectContaining({
        cliente: "Tienda Lista",
        dueño: "Lía Lista",
        canal: "Otro",
        estado: "Lista para activar",
        dias: 7,
        pago: "Hecho: pagó el 01-12",
        capacitacion: "Hecho: capacitación del 05-12",
        responsable: "Zoe Torres",
        alertas: "",
      }),
    ]);
  });
});

describe("la activación al costado", () => {
  it("tocar el cliente abre su bloque «Activación» con el enlace a la ficha", async () => {
    pintar();
    await pulsar("Tienda Lista", tabla());
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByRole("heading", { name: "Tienda Lista" })).toBeInTheDocument();
    expect(within(panel).getByRole("region", { name: "Activación" })).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Abrir la ficha del cliente" })).toHaveAttribute(
      "href",
      `/superadmin/clientes/${uid(103)}`,
    );
  });

  it("sin empresa ni suscripción no hay ficha a la que ir; «Gestionar» abre el mismo bloque", async () => {
    const SOLA = filaActivacion({ userId: uid(7), name: "Sol Sola", companyId: null, companyName: null, clientState: null, steps: { ...filaActivacion().steps, account: paso("PENDING", "NEVER_SIGNED_IN", "nunca entró") }, state: "ACCOUNT" });
    publicar([SOLA]);
    pintar();
    await pulsar("Gestionar", filaDe("Sol Sola"));
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByRole("region", { name: "Activación" })).toBeInTheDocument();
    expect(within(panel).queryByRole("link", { name: "Abrir la ficha del cliente" })).not.toBeInTheDocument();
  });
});

describe("altas a medias", () => {
  it("Dar de alta abre el diálogo desde la búsqueda de cuenta", async () => {
    pintar();
    await pulsar("Dar de alta", screen.getByRole("region", { name: "Cola de Activación / Alta" }));
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText("Alta de cliente")).toBeInTheDocument();
    expect(within(dialogo).getByText("Buscar cuenta")).toBeInTheDocument();
  });

  it("pagó y no tiene empresa: «Crear empresa» abre el alta en el paso de la empresa con su cuenta", async () => {
    pintar();
    await pulsar("Crear empresa", filaDe("Pablo Pago"));
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText(/Ya tiene cuenta y plan: falta crear su empresa/)).toBeInTheDocument();
    expect(within(dialogo).getByLabelText("Correo de facturación")).toHaveValue("pablo@ejemplo.test");
    fireEvent.change(within(dialogo).getByLabelText("Nombre de la empresa"), { target: { value: "Tienda de prueba" } });
    fireEvent.change(within(dialogo).getByLabelText("Dirección de facturación"), { target: { value: "Av. Ejemplo 123" } });
    await pulsar("Dar de alta", dialogo);
    await waitFor(() => expect(crearEmpresaAlta).toHaveBeenCalledWith(expect.objectContaining({ userId: uid(1), name: "Tienda de prueba" })));
    expect(asegurarDueño).not.toHaveBeenCalled();
    expect(crearSuscripcionManual).not.toHaveBeenCalled();
    await pulsar("Abrir ficha", await screen.findByRole("dialog"));
    expect(mockPush).toHaveBeenCalledWith(`/superadmin/clientes/${uid(301)}`);
  });

  it("registrado sin pagar: «Dar de alta (paga por fuera)» usa la cuenta que ya existe", async () => {
    pintar();
    await pulsar("Dar de alta (paga por fuera)", filaDe("Nora Nueva"));
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText(/Se usa la cuenta ya registrada \(nora@ejemplo\.test\)/)).toBeInTheDocument();
    expect(within(dialogo).queryByText("Buscar cuenta")).not.toBeInTheDocument();
    expect(within(dialogo).getByLabelText("Plan")).toBeInTheDocument();
  });

  it("con empresa no hay alta a medias: la acción es «Gestionar»", () => {
    pintar();
    expect(within(filaDe("Tienda Lista")).getByRole("button", { name: "Gestionar" })).toBeInTheDocument();
    expect(within(filaDe("Tienda Lista")).queryByRole("button", { name: "Crear empresa" })).not.toBeInTheDocument();
  });

  it("el diálogo sigue abierto aunque la fila salga de la cola al refrescar", async () => {
    const vista = pintar();
    await pulsar("Crear empresa", filaDe("Pablo Pago"));
    publicar([NUEVA, LISTA, SIN_NOMBRE]);
    vista.refrescar();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(filas()).toHaveLength(3);
  });
});

describe("KPIs de la cola", () => {
  const COLA = {
    counts: { PAYMENT: 5, ACCOUNT: 3, INTEGRATION: 2, TRAINING: 4, READY: 1, ACTIVE: 12, DISCARDED: 2, LEGACY: 30, OLD_UNPAID: 40 },
    outOfTime: 6,
  };
  const kpi = (nombre: string) => screen.getByRole("region", { name: nombre });
  const NOMBRES = ["En activación", "Sin pago confirmado", "Integración pendiente", "Atascados (fuera de plazo)", "Activados"];

  it("KPIs con las cuentas del servidor", () => {
    publicar([PAGO, NUEVA, LISTA, SIN_NOMBRE], COLA);
    pintar();
    expect(within(kpi("En activación")).getByText("15")).toBeInTheDocument(); // 5 + 3 + 2 + 4 + 1, sin Activas
    expect(within(kpi("Sin pago confirmado")).getByText("5")).toBeInTheDocument();
    expect(within(kpi("Integración pendiente")).getByText("2")).toBeInTheDocument();
    expect(within(kpi("Atascados (fuera de plazo)")).getByText("6")).toBeInTheDocument();
    expect(within(kpi("Activados")).getByText("12")).toBeInTheDocument();
  });

  it("un estado que el servidor no cuenta es 0 (la cola llegó), no «—»", () => {
    publicar([], { counts: {}, outOfTime: 0 });
    pintar();
    NOMBRES.forEach((nombre) => expect(within(kpi(nombre)).getByText("0")).toBeInTheDocument());
  });

  it("mientras la cola carga o si falla dicen «—», nunca 0", () => {
    mockConsultas.cola = cargando;
    const { refrescar } = pintar();
    NOMBRES.forEach((nombre) => {
      expect(within(kpi(nombre)).getByText("—")).toBeInTheDocument();
      expect(within(kpi(nombre)).queryByText("0")).not.toBeInTheDocument();
    });
    mockConsultas.cola = caido();
    refrescar();
    NOMBRES.forEach((nombre) => {
      expect(within(kpi(nombre)).getByText("—")).toBeInTheDocument();
      expect(within(kpi(nombre)).queryByText("0")).not.toBeInTheDocument();
    });
  });

  it("si falló un refresco de la cola no quedan los números viejos: KPIs «—», chips sin cuenta y aviso arriba de los KPIs", () => {
    const refetch = jest.fn();
    mockConsultas.cola = { ...ok(colaActivacion([PAGO, NUEVA], COLA)), isError: true, error: new Error("Network Error"), refetch };
    pintar();
    NOMBRES.forEach((nombre) => {
      expect(within(kpi(nombre)).getByText("—")).toBeInTheDocument();
      expect(within(kpi(nombre)).queryByText(/^\d+$/)).not.toBeInTheDocument();
    });
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("No se pudo leer la cola de Activación");
    expect(aviso.compareDocumentPosition(kpi("En activación")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Los chips y «Ver más viejos» tampoco traen cuentas de la cola vieja.
    const chip = screen.getByRole("group", { name: "Filtrar la Activación" });
    expect(within(chip).queryByText(/^\d+$/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ver más viejos/ })).not.toBeInTheDocument();
    fireEvent.click(within(aviso).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("con otro filtro, si la cola cae también avisa arriba de los KPIs y la tabla del filtro sigue", () => {
    mockQuery = "filtro=activas";
    const refetch = jest.fn();
    mockConsultas.cola = caido(refetch);
    mockConsultas.ACTIVE = ok(colaActivacion([filaActivacion({ userId: uid(50), companyName: "Tienda Cerrada", state: "ACTIVE", alerts: [] })]));
    pintar();
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("No se pudo leer la cola de Activación");
    expect(aviso.compareDocumentPosition(kpi("En activación")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(kpi("En activación")).getByText("—")).toBeInTheDocument();
    expect(within(tabla()).getByText("Tienda Cerrada")).toBeInTheDocument();
    fireEvent.click(within(aviso).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("sin permiso para la cola el aviso lo dice, sin Reintentar, y los KPIs dicen «—»", () => {
    mockConsultas.cola = { ...caido(), error: { response: { status: 403 } } };
    pintar();
    expect(screen.getByRole("alert")).toHaveTextContent("Tu cuenta no tiene permiso para ver la cola de Activación");
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    NOMBRES.forEach((nombre) => expect(within(kpi(nombre)).getByText("—")).toBeInTheDocument());
  });

  it("siguen las cuentas de la cola aunque se mire otro filtro", () => {
    publicar([PAGO, NUEVA, LISTA, SIN_NOMBRE], COLA);
    mockQuery = "filtro=activas";
    mockConsultas.ACTIVE = ok(colaActivacion([filaActivacion({ userId: uid(50), companyName: "Tienda Cerrada", state: "ACTIVE", alerts: [] })]));
    pintar();
    expect(within(kpi("En activación")).getByText("15")).toBeInTheDocument();
    expect(within(kpi("Activados")).getByText("12")).toBeInTheDocument();
  });
});

describe("Puerta única", () => {
  const ENV = "NEXT_PUBLIC_FRONTEND_URL";
  const anterior = process.env[ENV];
  const writeText = jest.fn();
  const franja = () => screen.getByRole("region", { name: "Puerta única" });

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  });
  afterEach(() => {
    if (anterior === undefined) delete process.env[ENV];
    else process.env[ENV] = anterior;
  });

  it("Puerta única copia el link de registro", async () => {
    process.env[ENV] = "https://app.powip.test";
    pintar();
    expect(franja()).toHaveTextContent("todos los negocios (web, partner, referido o manual) entran por el mismo formulario.");
    expect(within(franja()).getByText("https://app.powip.test/onboarding")).toBeInTheDocument();
    await pulsar("Copiar link", franja());
    expect(writeText).toHaveBeenCalledWith("https://app.powip.test/onboarding");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link de registro copiado"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("sin la variable usa el origen de la página", async () => {
    delete process.env[ENV];
    pintar();
    const origen = window.location.origin;
    expect(await within(franja()).findByText(`${origen}/onboarding`)).toBeInTheDocument();
    await pulsar("Copiar link", franja());
    expect(writeText).toHaveBeenCalledWith(`${origen}/onboarding`);
  });

  it("una variable vacía (como en .env.example) se trata como si no estuviera", async () => {
    process.env[ENV] = "";
    pintar();
    expect(await within(franja()).findByText(`${window.location.origin}/onboarding`)).toBeInTheDocument();
  });

  it("sin navigator.clipboard (página sin https) avisa: nunca dice que copió", async () => {
    process.env[ENV] = "https://app.powip.test";
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    pintar();
    await pulsar("Copiar link", franja());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo copiar el link: selecciónalo y cópialo a mano"));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("una barra final de la variable no se duplica, y si el portapapeles no deja copiar avisa en vez de decir que copió", async () => {
    process.env[ENV] = "https://app.powip.test/";
    writeText.mockRejectedValue(new Error("denied"));
    pintar();
    expect(within(franja()).getByText("https://app.powip.test/onboarding")).toBeInTheDocument();
    await pulsar("Copiar link", franja());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo copiar el link: selecciónalo y cópialo a mano"));
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("el stepper del cajón", () => {
  const EN_INTEGRACION = filaActivacion({
    userId: uid(8),
    name: "Ines Integra",
    companyId: uid(108),
    companyName: "Tienda Integra",
    state: "INTEGRATION",
    steps: { ...filaActivacion().steps, integration: paso("PENDING", "NOT_CONNECTED", "sin integración") },
    missing: ["INTEGRATION", "TRAINING"],
    alerts: [],
  });
  const lista = (panel: HTMLElement) => within(panel).getByRole("list", { name: "Progreso de la activación" });

  it("el cajón muestra el stepper con el paso del servidor", async () => {
    publicar([EN_INTEGRACION]);
    pintar();
    await pulsar("Tienda Integra", tabla());
    const panel = screen.getByRole("dialog");
    const items = within(lista(panel)).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items.filter((li) => li.getAttribute("aria-current") === "step")).toEqual([items[2]]);
    expect(items[2]).toHaveTextContent("Integración");
    expect(items[0]).toHaveTextContent("Pago (hecho)");
    expect(items[1]).toHaveTextContent("Cuenta (hecho)");
    expect(items[3]).not.toHaveTextContent("hecho");
    // Va arriba del bloque «Activación».
    const ficha = within(panel).getByRole("region", { name: "Activación" });
    expect(lista(panel).compareDocumentPosition(ficha) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("sigue a la cola: si el servidor cambia el paso, el stepper también", async () => {
    publicar([EN_INTEGRACION]);
    const vista = pintar();
    await pulsar("Tienda Integra", tabla());
    publicar([
      {
        ...EN_INTEGRACION,
        state: "TRAINING",
        steps: { ...EN_INTEGRACION.steps, integration: paso("DONE", "CONNECTED", "Shopify") },
        missing: ["TRAINING"],
      },
    ]);
    vista.refrescar();
    const actual = within(lista(screen.getByRole("dialog")))
      .getAllByRole("listitem")
      .find((li) => li.getAttribute("aria-current") === "step");
    expect(actual).toHaveTextContent("Capacitación");
  });

  it("si la fila sale de la cola (se descartó o se activó) el stepper desaparece y la ficha sigue", async () => {
    publicar([EN_INTEGRACION]);
    const vista = pintar();
    await pulsar("Tienda Integra", tabla());
    expect(lista(screen.getByRole("dialog"))).toBeInTheDocument();
    publicar([]); // la cola refrescada ya no la trae
    vista.refrescar();
    const panel = screen.getByRole("dialog");
    expect(within(panel).queryByRole("list", { name: "Progreso de la activación" })).not.toBeInTheDocument();
    expect(panel.querySelector('[aria-current="step"]')).toBeNull();
    expect(within(panel).getByRole("heading", { name: "Tienda Integra" })).toBeInTheDocument();
    expect(within(panel).getByRole("region", { name: "Activación" })).toBeInTheDocument();
  });

  it("una activación de antes del checklist no tiene paso actual: no se muestra un stepper vacío", async () => {
    mockQuery = "filtro=antes-del-checklist";
    mockConsultas.LEGACY = ok(colaActivacion([filaActivacion({ userId: uid(61), companyName: "Tienda Antigua", state: "LEGACY", alerts: [] })]));
    pintar();
    await pulsar("Tienda Antigua", tabla());
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByRole("region", { name: "Activación" })).toBeInTheDocument();
    expect(within(panel).queryByRole("list", { name: "Progreso de la activación" })).not.toBeInTheDocument();
  });

  it.each([
    ["PAYMENT", "Pago"],
    ["ACCOUNT", "Cuenta"],
    ["INTEGRATION", "Integración"],
    ["TRAINING", "Capacitación"],
    ["READY", "Activo"],
    ["ACTIVE", "Activo"],
  ] as const)("pasosDeActivacion: el estado %s deja «%s» como el actual", (state, actual) => {
    const pasos = pasosDeActivacion(filaActivacion({ state }));
    expect(pasos.map((p) => p.etiqueta)).toEqual(["Pago", "Cuenta", "Integración", "Capacitación", "Activo"]);
    expect(pasos.filter((p) => p.estado === "actual").map((p) => p.etiqueta)).toEqual([actual]);
  });

  it("pasosDeActivacion: «hecho» es lo que dice el servidor en cada paso", () => {
    const pasos = pasosDeActivacion(
      filaActivacion({
        state: "ACCOUNT",
        steps: {
          payment: paso("DONE", "PAID", "pagó"),
          account: paso("PENDING", "NEVER_SIGNED_IN", "nunca entró"),
          integration: paso("DONE", "CONNECTED", "Shopify"),
          training: paso("NO_DATA", "NO_DATA", "sin datos"),
        },
      }),
    );
    expect(pasos.map((p) => p.estado)).toEqual(["hecho", "actual", "hecho", "pendiente", "pendiente"]);
  });

  it.each(["LEGACY", "DISCARDED", "OLD_UNPAID"] as const)("pasosDeActivacion: %s no tiene paso actual", (state) => {
    expect(pasosDeActivacion(filaActivacion({ state })).some((p) => p.estado === "actual")).toBe(false);
  });
});

describe("las razones de cada paso", () => {
  const SIN_ENTRAR = filaActivacion({
    userId: uid(10),
    name: "Sin Entrar",
    companyId: uid(110),
    companyName: "Tienda Sin Entrar",
    state: "ACCOUNT",
    steps: {
      ...filaActivacion().steps,
      payment: paso("PENDING", "CHECKOUT_TRIED", "intentó pagar con Flow"),
      account: paso("PENDING", "NEVER_SIGNED_IN", "nunca entró"),
    },
    alerts: [],
  });

  it("el chip de un paso pendiente se alcanza con el teclado: lo dice su nombre y Enter abre el motivo", async () => {
    publicar([SIN_ENTRAR]);
    pintar();
    const user = userEvent.setup();
    const chip = within(filaDe("Tienda Sin Entrar")).getByRole("button", { name: "Cuenta: Falta. nunca entró" });
    act(() => chip.focus());
    expect(chip).toHaveFocus();
    expect(screen.queryByText("nunca entró")).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(await screen.findByText("nunca entró")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("nunca entró")).not.toBeInTheDocument());
  });

  it("con un toque (clic) abre el motivo, sin pasar el mouse por encima", async () => {
    publicar([SIN_ENTRAR]);
    pintar();
    await pulsar("Cuenta: Falta. nunca entró", filaDe("Tienda Sin Entrar"));
    expect(await screen.findByText("nunca entró")).toBeInTheDocument();
  });

  it("la pastilla del pago también dice lo que dijo el servidor", async () => {
    publicar([SIN_ENTRAR]);
    pintar();
    await pulsar("Pago: Pendiente. intentó pagar con Flow", filaDe("Tienda Sin Entrar"));
    expect(await screen.findByText("intentó pagar con Flow")).toBeInTheDocument();
  });

  it("los chips y la pastilla son botones del orden de tabulación", () => {
    publicar([SIN_ENTRAR]);
    pintar();
    const fila = filaDe("Tienda Sin Entrar");
    ["Pago", "Cuenta", "Integración", "Capacitación"].forEach((nombre) => {
      const boton = within(fila).getByRole("button", { name: new RegExp(`^${nombre}: `) });
      expect(boton).not.toHaveAttribute("tabindex", "-1");
    });
  });
});
