/**
 * Tests: pestaña «Altas» = cola de Activación (FEAT-37 T5-3). La vista pinta lo que manda `GET admin/onboarding` (pasos,
 * días, alertas y conteos): filtros por estado, «Fuera de plazo», «Activos antes del checklist», «Ver más viejos», el
 * nombre de la empresa desde insights si no llega, Excel, el bloque de la activación al costado y las altas a medias
 * («Crear empresa», «Dar de alta (paga por fuera)», «Nueva alta»). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
import { AltasView } from "../_components/AltasView";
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
  [mockPush, mockReplace, mockPedidos, mockInsightsActivo, descargarTabla as jest.Mock].forEach((m) => m.mockReset());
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
  it("pinta las filas tal como llegan, con sus columnas y los pasos con ícono y texto", () => {
    pintar();
    expect(mockPedidos).toHaveBeenCalledWith("cola");
    const encabezados = within(tabla())
      .getAllByRole("columnheader")
      .map((h) => h.textContent?.trim());
    expect(encabezados.slice(0, 10)).toEqual([
      "Cliente",
      "Canal",
      "Días",
      "Pago",
      "Cuenta",
      "Integración",
      "Capacitación",
      "Responsable",
      "Alerta",
      "Acción",
    ]);
    expect(filas()).toHaveLength(4);
    const nueva = filaDe("Nora Nueva");
    expect(within(nueva).getByText("Meta Ads")).toBeInTheDocument();
    expect(within(nueva).getByText("intentó pagar con Flow")).toBeInTheDocument();
    expect(within(nueva).getAllByRole("img", { name: "Falta" })).toHaveLength(4);
    expect(within(nueva).getByText("Pendiente de pago")).toBeInTheDocument();
    const lista = filaDe("Tienda Lista");
    expect(within(lista).getByText("Lía Lista")).toBeInTheDocument();
    expect(within(lista).getAllByRole("img", { name: "Hecho" })).toHaveLength(4);
    expect(within(lista).getByText("Zoe Torres")).toBeInTheDocument();
    expect(within(lista).getByText("Lista para activar")).toBeInTheDocument();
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
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo leer ingresos y links de las cuentas: esos pasos dicen «sin datos».");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("mientras carga muestra el esqueleto; si cae, avisa y reintenta", () => {
    mockConsultas.cola = cargando;
    const { refrescar } = pintar();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const refetch = jest.fn();
    mockConsultas.cola = caido(refetch);
    refrescar();
    expect(screen.getByText("No se pudo leer la cola de Activación")).toBeInTheDocument();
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
      `/superadmin/clientes?ficha=${uid(103)}`,
    );
  });

  it("sin empresa ni suscripción no hay ficha a la que ir; «Ver activación» abre el mismo bloque", async () => {
    const SOLA = filaActivacion({ userId: uid(7), name: "Sol Sola", companyId: null, companyName: null, clientState: null, steps: { ...filaActivacion().steps, account: paso("PENDING", "NEVER_SIGNED_IN", "nunca entró") }, state: "ACCOUNT" });
    publicar([SOLA]);
    pintar();
    await pulsar("Ver activación", filaDe("Sol Sola"));
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByRole("region", { name: "Activación" })).toBeInTheDocument();
    expect(within(panel).queryByRole("link", { name: "Abrir la ficha del cliente" })).not.toBeInTheDocument();
  });
});

describe("altas a medias", () => {
  it("Nueva alta abre el diálogo desde la búsqueda de cuenta", async () => {
    pintar();
    await pulsar("Nueva alta");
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
    expect(mockPush).toHaveBeenCalledWith(`/superadmin/clientes?ficha=${uid(301)}`);
  });

  it("registrado sin pagar: «Dar de alta (paga por fuera)» usa la cuenta que ya existe", async () => {
    pintar();
    await pulsar("Dar de alta (paga por fuera)", filaDe("Nora Nueva"));
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText(/Se usa la cuenta ya registrada \(nora@ejemplo\.test\)/)).toBeInTheDocument();
    expect(within(dialogo).queryByText("Buscar cuenta")).not.toBeInTheDocument();
    expect(within(dialogo).getByLabelText("Plan")).toBeInTheDocument();
  });

  it("con empresa no hay alta a medias: la acción es ver la activación", () => {
    pintar();
    expect(within(filaDe("Tienda Lista")).getByRole("button", { name: "Ver activación" })).toBeInTheDocument();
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
