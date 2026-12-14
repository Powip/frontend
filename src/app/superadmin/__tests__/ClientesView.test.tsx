/**
 * Tests: Clientes del superadmin (T5-1, regla de oro; T5-7, paginación por el servidor) — la pantalla pide a
 * `admin/insights` la página con sus filtros, búsqueda, orden y página (que viven en la URL) y pinta lo que vuelve: filas,
 * cuentas de los chips, señales, integraciones, franjas por fuente caída y la ficha (que se pide por su clave). El Excel
 * pide todo lo filtrado (`page_size=all`). Las reglas (estados, señales, conteos, qué entra en cada filtro) se prueban en
 * ms-subscription. Datos inventados.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "sonner";
import type { AdminClient, AdminInsights, ChannelOption, InsightsRow, ParamsClientes } from "@/lib/superadmin/types";
import { descargarTabla } from "@/lib/superadmin/excel";
import { getClientesPagina } from "@/services/superadminListas";
import { ClienteFicha } from "../_components/ClienteFicha";
import { ClientesView } from "../_components/ClientesView";
import {
  AYUDA_RIESGO,
  clienteAdmin,
  consultaCaida,
  consultaCargando,
  consultaOk,
  conteos,
  fila,
  insights,
  oportunidad,
  regla,
  riesgo,
  senales,
  usuario,
} from "./fixtures/insights";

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
// Las vistas previas de los diálogos (D5-6) se prueban en cada diálogo; acá quedan sin respuesta.
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  keepPreviousData: undefined,
  useQuery: () => ({ data: undefined, isFetching: false, isError: false, isPlaceholderData: false, refetch: jest.fn() }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/superadminListas", () => ({ getClientesPagina: jest.fn() }));

const NOW = new Date("2026-12-02T15:00:00Z");

const CANALES: ChannelOption[] = [
  { code: "META_ADS", label: "Meta Ads" },
  { code: "REFERRAL_PARTNER", label: "Referido / Partner" },
  { code: "OTHER", label: "Otro" },
];

const mockHooks: Record<string, unknown> = {};
const mockPayments = jest.fn();
const mockPerfil = jest.fn();
const mockComprobantes = jest.fn();
const mockActivacion = jest.fn();
const mockFacturasCliente = jest.fn();
const mockAvisosCliente = jest.fn();
const PAGO_UNICO = [{ date: "2026-11-25T10:00:00", concept: "PLAN", amount: 99, status: "PAID", method: "flow" }];
let mockPagosFicha: unknown[] = PAGO_UNICO;
const mockPedidos = jest.fn();
const mockFicha = jest.fn();

jest.mock("@/hooks/useSuperadminData", () => ({
  PAGOS_POR_PAGINA: 10,
  useAdminClients: () => mockHooks.clients,
  useSuperadminCompanies: () => mockHooks.companies,
  useUsersSummary: () => mockHooks.users,
  useAdminActions: () => ({ data: [], isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn(), aviso: null }),
  useOffers: () => ({ data: [], isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  // T5-7: el servidor manda la página pedida (de a 10) y el total.
  useClientPayments: (userId: string | null, page = 1) => {
    mockPayments(userId, page);
    const pagos = userId ? mockPagosFicha : [];
    return {
      data: pagos.slice((page - 1) * 10, page * 10),
      meta: { page, page_size: 10, total: pagos.length },
      isPending: false,
      isError: false,
      isFetching: false,
      error: null,
      refetch: jest.fn(),
    };
  },
  // T5-4: el contenido de «Operación (30 días)» se prueba en OperacionFicha.test.tsx; acá, cuándo se pide.
  useCompanyProfile: (companyId: string | null) => {
    mockPerfil(companyId);
    return { data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
  useComprobantesEmpresa: (companyId: string | null) => {
    mockComprobantes(companyId);
    return { data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
  // T5-3: el contenido del bloque «Activación» se prueba en ActivacionFicha.test.tsx; acá, cuándo se pide.
  useActivacionDe: (userId: string | null) => {
    mockActivacion(userId);
    return { data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
  // T5-5: «Facturación» y «Avisos de cobro» se prueban en FacturacionFicha.test.tsx; acá, cuándo se piden.
  useFacturasCliente: (userId: string | null) => {
    mockFacturasCliente(userId);
    return { data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
  useAvisosCliente: (userId: string | null) => {
    mockAvisosCliente(userId);
    return { data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
}));

// T5-7: la página de Clientes y la ficha. La ficha, sin una respuesta propia (`mockHooks.ficha`), muestra lo que la vista
// le pasa de la página (la fila conocida), como hace el hook con `placeholderData`.
jest.mock("@/hooks/useSuperadminListas", () => ({
  useClientesPagina: (params: unknown) => {
    mockPedidos(params);
    return mockHooks.insights;
  },
  useClienteFicha: (key: string | null, conocida: unknown) => {
    mockFicha(key);
    if (mockHooks.ficha) return mockHooks.ficha;
    return { data: key ? conocida : undefined, isPending: !conocida, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
}));

/**
 * La base, tal como la mandaría el backend (ya ordenada por MRR y nombre): u9 paga sin empresa (S/ 129), c1 paga (S/ 99),
 * c2 está en mora, c3 se fue y está exenta, c4 nunca pagó, está abandonada y recibe pedidos sin que nadie entre.
 */
function base(): AdminInsights {
  const u9 = clienteAdmin("u9", { mrr: 129 });
  return insights({
    rows: [
      fila("user:u9", { client: u9, state: "PAYING", paidWithoutCompany: true }),
      fila("c1", { owner: usuario("u1", { companyId: "c1" }), client: clienteAdmin("u1") }),
      fila("c2", { owner: usuario("u2", { companyId: "c2" }), client: clienteAdmin("u2", { state: "OVERDUE", mrr: 0 }), state: "OVERDUE" }),
      fila("c3", { owner: usuario("u3", { companyId: "c3" }), client: clienteAdmin("u3", { state: "LOST", mrr: 0 }), state: "LOST", exempt: true }),
      fila("c4", {
        owner: usuario("u4", { companyId: "c4", lastSignInAt: "2026-05-01T10:00:00Z" }),
        client: null,
        state: "NEVER_PAID",
        usageState: "ABANDONADA",
        receivesNobodyEnters: true,
        lastSignInAt: "2026-05-01T10:00:00Z",
        usage: {
          companyId: "c4",
          created: 448,
          leads: 0,
          worked: 0,
          workedPrev: 0,
          delivered: 0,
          deliveredAmount: 0,
          lastOrderAt: null,
          marketplaceOrders: 0,
          shalomOlvaGuides: 0,
        },
      }),
    ],
    filterCounts: conteos({ todos: 5, pagan: 2, mora: 1, "se-fueron": 1, "sin-plan": 1, "sin-empresa": 1, "sin-canal": 4, exentas: 1 }),
  });
}

let data: AdminInsights;
/** El total filtrado que manda el servidor en `meta`; null = las filas que hay. */
let totalServidor: number | null = null;
const conMeta = () => ({ ...data, meta: { page: 1, page_size: 25, total: totalServidor ?? data.rows.length } });
const publicar = () => {
  mockHooks.insights = consultaOk(conMeta());
};
/** Lo último que la tabla le pidió al servidor. */
const pedido = (): ParamsClientes => mockPedidos.mock.calls.at(-1)[0];
const SIN_FILTROS: ParamsClientes = { page: 1, pageSize: 25, filtro: null, uso: null, exentas: false, q: "", sort: null, dir: "desc" };
const cambiarFila = (key: string, cambio: Partial<InsightsRow>) => {
  data = { ...data, rows: data.rows.map((r) => (r.key === key ? { ...r, ...cambio } : r)) };
  publicar();
};
const cambiarCliente = (key: string, cambio: Partial<AdminClient>) => {
  const actual = data.rows.find((r) => r.key === key)!;
  cambiarFila(key, { client: { ...(actual.client ?? clienteAdmin(actual.ownerId ?? key)), ...cambio } });
};
const cambiarConteos = (cambio: Parameters<typeof conteos>[0]) => {
  data = { ...data, filterCounts: { ...data.filterCounts, ...cambio } };
  publicar();
};

beforeEach(() => {
  mockQuery = "";
  mockReplace.mockClear();
  mockPayments.mockReset();
  mockPerfil.mockReset();
  mockComprobantes.mockReset();
  mockPedidos.mockReset();
  mockFicha.mockReset();
  mockActivacion.mockReset();
  mockFacturasCliente.mockReset();
  mockAvisosCliente.mockReset();
  (descargarTabla as jest.Mock).mockClear();
  (toast.error as jest.Mock).mockClear();
  mockPagosFicha = PAGO_UNICO;
  totalServidor = null;
  delete mockHooks.ficha;
  data = base();
  publicar();
  (getClientesPagina as jest.Mock).mockReset().mockImplementation(async () => conMeta());
  mockHooks.clients = consultaOk({ acquisitionChannels: CANALES });
  mockHooks.companies = consultaOk([
    { id: "c1", name: "Empresa c1", userId: "u-c1", stores: [], phone: "011111111", billingEmail: "facturas-c1@ejemplo.test" },
    { id: "c2", name: "Empresa c2", userId: "u-c2", stores: [] },
  ]);
  mockHooks.users = consultaOk([usuario("u1")]);
});

const vista = () => (
  <TooltipProvider>
    <ClientesView now={NOW} />
  </TooltipProvider>
);
const pintar = () => render(vista());

const filas = () => within(screen.getByRole("table", { name: "Clientes" })).getAllByRole("row").slice(1);
const filaDe = (nombre: string) => filas().find((f) => f.textContent?.includes(nombre))!;
const textoFilas = () => filas().map((f) => f.textContent).join("|");

describe("lo que llega del backend", () => {
  it("cada chip muestra la cuenta que manda el backend, no la que daría contar las filas", () => {
    cambiarConteos({ pagan: 7, mora: 3 });
    pintar();
    for (const nombre of ["Todos 5", "Pagan 7", "En mora 3", "Se fueron 1", "Sin plan 1", "Cortesía 0", "Sin empresa 1", "Sin canal 4"]) {
      expect(screen.getByRole("button", { name: nombre })).toBeInTheDocument();
    }
    expect(filas()).toHaveLength(5);
  });

  it("un chip en null (le falta una fuente) dice «—», nunca un cero inventado", () => {
    cambiarConteos({ "sin-empresa": null, "sin-plan": null, "en-riesgo": null, "con-oportunidad": null });
    pintar();
    for (const nombre of ["Sin empresa —", "Sin plan —", "En riesgo —", "Con oportunidad —", "Pagan 2"]) {
      expect(screen.getByRole("button", { name: nombre })).toBeInTheDocument();
    }
  });

  it("las filas van en el orden del backend (MRR y nombre), sin reordenarse en el navegador", () => {
    pintar();
    expect(filas().map((f) => within(f).getAllByRole("button")[0].textContent)).toEqual([
      "Nombre u9 Prueba",
      "Empresa c1",
      "Empresa c2",
      "Empresa c3",
      "Empresa c4",
    ]);
  });

  it("estado, pastillas, uso, último ingreso y trabajados salen de la fila", () => {
    cambiarFila("c1", { renewalOff: true });
    pintar();
    expect(filaDe("Empresa c1")).toHaveTextContent("Activo");
    expect(filaDe("Empresa c1")).toHaveTextContent("Renovación apagada");
    expect(filaDe("Empresa c1")).toHaveTextContent("Activa");
    expect(filaDe("Empresa c1")).toHaveTextContent("hace 5 h");
    expect(filaDe("Nombre u9 Prueba")).toHaveTextContent("Pagó sin empresa");
    expect(filaDe("Empresa c3")).toHaveTextContent("Exenta");
    expect(filaDe("Empresa c4")).toHaveTextContent("Abandonada");
    expect(filaDe("Empresa c4")).toHaveTextContent("recibe 448");
  });

  it("sin usuarios ni uso para una fila (fuente caída) dice «sin datos» y nunca «Activa»", () => {
    cambiarFila("c1", { usage: null, usageKnown: false, usageState: null, signInKnown: false, lastSignInAt: null });
    pintar();
    expect(filaDe("Empresa c1")).toHaveTextContent("sin datos");
    expect(filaDe("Empresa c1")).not.toHaveTextContent("Activa");
  });

  it("mientras carga muestra el esqueleto de la tabla, sin un estado «cargando» por columna", () => {
    mockHooks.insights = consultaCargando();
    pintar();
    expect(screen.getByRole("status", { name: "Cargando clientes" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Clientes" })).not.toBeInTheDocument();
  });

  it("si la lectura falla lo dice y deja reintentar", () => {
    const caida = consultaCaida(500);
    mockHooks.insights = caida;
    pintar();
    expect(screen.getByText("No se pudo leer la lista de clientes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(caida.refetch).toHaveBeenCalledTimes(1);
  });

  it("sin permiso lo dice", () => {
    mockHooks.insights = consultaCaida(403);
    pintar();
    expect(screen.getByText("Tu cuenta no tiene permiso para ver los clientes")).toBeInTheDocument();
  });

  it("T5-7: sin nada en la URL pide la primera página de 25, sin filtros ni orden", () => {
    pintar();
    expect(pedido()).toEqual(SIN_FILTROS);
  });

  it("T5-7: mientras llega otra página se ve la anterior, atenuada (no vuelve el esqueleto)", () => {
    mockHooks.insights = { ...consultaOk(conMeta()), isPlaceholderData: true, isFetching: true };
    pintar();
    expect(filas()).toHaveLength(5);
    expect(screen.getByRole("table", { name: "Clientes" }).closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("status", { name: "Cargando clientes" })).not.toBeInTheDocument();
  });
});

describe("filtros (los aplica el servidor)", () => {
  it("el filtro llega desde la URL y va al servidor", () => {
    mockQuery = "filtro=mora";
    pintar();
    expect(pedido()).toEqual({ ...SIN_FILTROS, filtro: "mora" });
    expect(screen.getByRole("button", { name: /^En mora/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("Suspendidas: llega desde la URL (el enlace de «Qué atender hoy») y pinta las filas que manda el servidor", () => {
    data = { ...data, rows: data.rows.filter((r) => r.key === "c1" || r.key === "c3").map((r) => ({ ...r, suspended: true })) };
    cambiarConteos({ suspendidas: 2 });
    mockQuery = "filtro=suspendidas";
    pintar();
    expect(pedido().filtro).toBe("suspendidas");
    expect(screen.getByRole("button", { name: "Suspendidas 2" })).toHaveAttribute("aria-pressed", "true");
    expect(filas()).toHaveLength(2);
    expect(textoFilas()).toContain("Empresa c1");
    expect(textoFilas()).toContain("Empresa c3");
  });

  it("el chip pide ese filtro al hacer clic y toca la URL", () => {
    cambiarConteos({ suspendidas: 1 });
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Suspendidas 1" }));
    expect(pedido()).toEqual({ ...SIN_FILTROS, filtro: "suspendidas" });
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?filtro=suspendidas", { scroll: false });
    expect(screen.getByRole("button", { name: "Suspendidas 1" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /^Todos/ }));
    expect(pedido().filtro).toBeNull();
  });

  it("Sin canal: va al servidor con su cuenta", () => {
    cambiarConteos({ "sin-canal": 3 });
    mockQuery = "filtro=sin-canal";
    pintar();
    expect(pedido().filtro).toBe("sin-canal");
    expect(screen.getByRole("button", { name: "Sin canal 3" })).toHaveAttribute("aria-pressed", "true");
  });

  it("el enlace de exenciones por vencer abre Clientes con «Solo exentas» marcado y lo pide", () => {
    mockQuery = "exentas=1";
    pintar();
    expect(screen.getByRole("checkbox", { name: "Solo exentas" })).toBeChecked();
    expect(pedido()).toEqual({ ...SIN_FILTROS, exentas: true });
    fireEvent.click(screen.getByRole("checkbox", { name: "Solo exentas" }));
    expect(pedido().exentas).toBe(false);
  });

  it("el uso va al servidor («Recibe pedidos y nadie entra» incluido)", () => {
    mockQuery = "uso=recibe-sin-uso";
    pintar();
    expect(pedido().uso).toBe("recibe-sin-uso");
    fireEvent.change(screen.getByRole("combobox", { name: "Uso" }), { target: { value: "fria" } });
    expect(pedido().uso).toBe("fria");
    fireEvent.change(screen.getByRole("combobox", { name: "Uso" }), { target: { value: "todas" } });
    expect(pedido().uso).toBeNull();
  });

  it("Baja programada (de enlace): se pide, con su cuenta y una ✕ que lo quita", () => {
    cambiarConteos({ "baja-programada": 2 });
    mockQuery = "filtro=baja-programada";
    pintar();
    expect(pedido().filtro).toBe("baja-programada");
    expect(screen.getByRole("button", { name: "Quitar filtro Baja programada" })).toHaveTextContent("Baja programada 2");
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtro Baja programada" }));
    expect(pedido().filtro).toBeNull();
    expect(screen.queryByRole("button", { name: "Quitar filtro Baja programada" })).not.toBeInTheDocument();
  });

  it("Renovación apagada (de enlace): se pide, con su cuenta", () => {
    cambiarConteos({ "renovacion-apagada": 1 });
    mockQuery = "filtro=renovacion-apagada";
    pintar();
    expect(pedido().filtro).toBe("renovacion-apagada");
    expect(screen.getByRole("button", { name: "Quitar filtro Renovación apagada" })).toHaveTextContent("Renovación apagada 1");
  });

  it("un valor desconocido en la URL se ve como «Todos» y no se manda (el servidor lo rechazaría)", () => {
    mockQuery = "filtro=viejo&uso=otro&orden=raro&pagina=abc";
    pintar();
    expect(screen.getByRole("button", { name: "Todos 5" })).toHaveAttribute("aria-pressed", "true");
    expect(pedido()).toEqual(SIN_FILTROS);
  });

  it("cambiar un filtro vuelve a la primera página", () => {
    totalServidor = 100;
    publicar();
    mockQuery = "pagina=3&uso=activa";
    pintar();
    expect(pedido().page).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: /^Pagan/ }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?uso=activa&filtro=pagan", { scroll: false });
    expect(pedido()).toEqual({ ...SIN_FILTROS, uso: "activa", filtro: "pagan" });
  });
});

describe("búsqueda (va al servidor al dejar de escribir)", () => {
  const caja = () => screen.getByRole("searchbox", { name: "Buscar cliente" }) as HTMLInputElement;
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("la caja cambia en el acto, pero `q` va al servidor una sola vez, a los 300 ms de la última tecla", () => {
    pintar();
    fireEvent.change(caja(), { target: { value: "2" } });
    fireEvent.change(caja(), { target: { value: "20" } });
    fireEvent.change(caja(), { target: { value: " 2012 " } });
    expect(caja().value).toBe(" 2012 ");
    expect(pedido().q).toBe("");
    act(() => void jest.advanceTimersByTime(299));
    expect(pedido().q).toBe("");
    act(() => void jest.advanceTimersByTime(1));
    expect(pedido()).toEqual({ ...SIN_FILTROS, q: "2012" });
    // Ni «2» ni «20» llegaron a pedirse.
    expect(new Set(mockPedidos.mock.calls.map(([p]) => (p as ParamsClientes).q))).toEqual(new Set(["", "2012"]));
  });

  it("una búsqueda que llega en la URL se pide en el acto, y escribir vuelve a la primera página", () => {
    totalServidor = 100;
    publicar();
    mockQuery = "q=u9&pagina=2";
    pintar();
    expect(pedido()).toEqual({ ...SIN_FILTROS, q: "u9", page: 2 });
    fireEvent.change(caja(), { target: { value: "u91" } });
    act(() => void jest.advanceTimersByTime(300));
    expect(pedido()).toEqual({ ...SIN_FILTROS, q: "u91" });
  });

  it("la caja no deja pasar de 100 caracteres (el servidor responde 400)", () => {
    pintar();
    expect(caja()).toHaveAttribute("maxLength", "100");
  });
});

describe("páginas y orden (los hace el servidor)", () => {
  it("la página, el orden y la dirección se leen de la URL y se piden", () => {
    totalServidor = 80;
    publicar();
    mockQuery = "pagina=2&orden=vence&dir=asc";
    pintar();
    expect(pedido()).toEqual({ ...SIN_FILTROS, page: 2, sort: "vence", dir: "asc" });
    expect(screen.getByRole("columnheader", { name: /Vence/ })).toHaveAttribute("aria-sort", "ascending");
  });

  it("los controles de página muestran el total del servidor y piden la siguiente", () => {
    totalServidor = 60;
    publicar();
    pintar();
    expect(screen.getByText("Mostrando 1 - 25 de 60 clientes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?pagina=2", { scroll: false });
    expect(pedido().page).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes", { scroll: false });
    expect(pedido().page).toBe(1);
  });

  it("una página que quedó más allá del final vuelve a la última que existe", () => {
    totalServidor = 30;
    publicar();
    mockQuery = "pagina=9";
    pintar();
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?pagina=2", { scroll: false });
    expect(pedido().page).toBe(2);
  });

  it("no corrige la página mirando una respuesta vieja (la del filtro anterior)", () => {
    totalServidor = 5;
    mockHooks.insights = { ...consultaOk(conMeta()), isPlaceholderData: true };
    mockQuery = "pagina=3";
    pintar();
    expect(mockReplace).not.toHaveBeenCalled();
  });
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
    expect(pedido()).toEqual(expect.objectContaining({ sort: "mrr", dir: "desc", filtro: "pagan" }));
  });

  it("T5-7: ordenar pide al servidor (desc, asc, sin orden), toca la URL y no reordena en el navegador", () => {
    pintar();
    const empresa = () => within(screen.getByRole("columnheader", { name: /Empresa/ })).getByRole("button");
    fireEvent.click(empresa());
    expect(pedido()).toEqual({ ...SIN_FILTROS, sort: "empresa", dir: "desc" });
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?orden=empresa", { scroll: false });
    // Las filas quedan como las mandó el servidor (esta respuesta de prueba no cambia).
    expect(filas().map((f) => within(f).getAllByRole("button")[0].textContent)[0]).toBe("Nombre u9 Prueba");
    fireEvent.click(empresa());
    expect(pedido()).toEqual({ ...SIN_FILTROS, sort: "empresa", dir: "asc" });
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?orden=empresa&dir=asc", { scroll: false });
    fireEvent.click(empresa());
    expect(pedido()).toEqual(SIN_FILTROS);
  });

  it("T5-7: se pueden ordenar las 11 columnas", () => {
    pintar();
    const ordenables = screen.getAllByRole("columnheader").filter((th) => th.hasAttribute("aria-sort"));
    expect(ordenables).toHaveLength(11);
  });
});

describe("filtros que siguen la URL (plan 13 M1, menor 2)", () => {
  const caja = () => screen.getByRole("searchbox", { name: "Buscar cliente" }) as HTMLInputElement;
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("2: escribir se ve al instante pero la URL se toca una sola vez, a los 300 ms de la última tecla", () => {
    render(vista());
    fireEvent.change(caja(), { target: { value: "e" } });
    fireEvent.change(caja(), { target: { value: "em" } });
    fireEvent.change(caja(), { target: { value: "emp" } });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(caja().value).toBe("emp");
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
    totalServidor = 100;
    publicar();
    mockQuery = "filtro=mora";
    const r = render(vista());
    expect(pedido().filtro).toBe("mora");
    const navegar = (query: string) => {
      mockQuery = query;
      r.rerender(vista());
    };
    navegar("");
    expect(pedido().filtro).toBeNull();
    expect(screen.getByRole("button", { name: /^Todos/ })).toHaveAttribute("aria-pressed", "true");
    navegar("filtro=pagan&q=u9&uso=activa&exentas=1&pagina=2&orden=mrr");
    expect(screen.getByRole("button", { name: /^Pagan/ })).toHaveAttribute("aria-pressed", "true");
    expect(caja().value).toBe("u9");
    expect((screen.getByRole("combobox", { name: "Uso" }) as HTMLSelectElement).value).toBe("activa");
    expect(screen.getByRole("checkbox", { name: "Solo exentas" })).toBeChecked();
    act(() => void jest.advanceTimersByTime(300));
    expect(pedido()).toEqual({ ...SIN_FILTROS, filtro: "pagan", q: "u9", uso: "activa", exentas: true, page: 2, sort: "mrr" });
    navegar("");
    expect(caja().value).toBe("");
    expect(screen.getByRole("checkbox", { name: "Solo exentas" })).not.toBeChecked();
    act(() => void jest.advanceTimersByTime(300));
    expect(pedido()).toEqual(SIN_FILTROS);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("2: la URL que esta misma vista escribió no pisa lo que se siguió tecleando", () => {
    const r = render(vista());
    fireEvent.change(caja(), { target: { value: "a" } });
    act(() => void jest.advanceTimersByTime(300));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?q=a", { scroll: false });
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
      ["conectada-sin-acceso", /^Conectada y sin acceso/],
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

describe("fuentes que el backend no pudo leer", () => {
  const conFuentes = (cambio: Partial<AdminInsights["sources"]>) => {
    data = { ...data, sources: { ...data.sources, ...cambio } };
    publicar();
  };

  it("usuarios y uso: se dice que esas columnas dicen «sin datos» y que el aviso de riesgo cuenta sin esa regla", () => {
    conFuentes({ users: "ERROR", usage: "ERROR" });
    pintar();
    expect(screen.getByText("No se pudo leer usuarios: esas columnas dicen «sin datos».")).toBeInTheDocument();
    expect(screen.getByText("No se pudo leer uso: esas columnas dicen «sin datos».")).toBeInTheDocument();
    expect(screen.getAllByText("El aviso de riesgo cuenta sin esa regla.")).toHaveLength(2);
  });

  it("SUNAT: solo el aviso de riesgo cuenta sin esa regla; no es una columna «sin datos»", () => {
    conFuentes({ sunat: "ERROR" });
    pintar();
    expect(screen.getByText("No se pudo leer comprobantes de SUNAT: el aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
    expect(screen.queryByText(/esas columnas dicen/)).not.toBeInTheDocument();
  });

  it("empresas: se dice; los problemas de SUNAT (solo del Resumen) no se anuncian acá", () => {
    conFuentes({ companies: "ERROR", sunatProblems: "ERROR" });
    pintar();
    expect(screen.getByText("No se pudo leer empresas: esas columnas dicen «sin datos».")).toBeInTheDocument();
    expect(screen.queryByText(/problemas de SUNAT/)).not.toBeInTheDocument();
  });

  it("Reintentar vuelve a pedir insights (el backend solo guarda las respuestas buenas)", () => {
    conFuentes({ usage: "ERROR" });
    pintar();
    const aviso = screen.getByText(/No se pudo leer uso/).closest("li")!;
    fireEvent.click(within(aviso).getByRole("button", { name: "Reintentar" }));
    expect((mockHooks.insights as { refetch: jest.Mock }).refetch).toHaveBeenCalledTimes(1);
  });

  it("con todo OK no se escribe ninguna nota", () => {
    pintar();
    expect(screen.queryByText(/No se pudo leer/)).not.toBeInTheDocument();
    expect(screen.queryByText(/cuenta sin esa regla/)).not.toBeInTheDocument();
  });
});

describe("integraciones (plan 18 F2)", () => {
  const integracion = (code: string, name: string, cut: boolean, lastActivity: string | null = null, detail: string | null = null) => ({
    code,
    group: cut ? "CORTE" : "INFO",
    lastActivity,
    detail,
    name,
    cut,
  });
  const conIntegraciones = () => {
    cambiarFila("c1", { integrations: [integracion("olva", "Olva", false), integracion("sunat", "SUNAT", false, null, "12 comprobantes en 30 días")] });
    cambiarFila("c2", {
      integrations: [
        integracion("shopify", "Shopify", true, "2026-11-30T15:00:00.000Z"),
        integracion("olva", "Olva", false, "2026-12-02T12:00:00.000Z"),
        integracion("yavendio", "YaVendió", true),
      ],
      connectedWithoutAccess: true,
    });
    cambiarFila("c4", { integrations: [integracion("eva", "EVA", true)], connectedWithoutAccess: true });
    cambiarConteos({ "conectada-sin-acceso": 2 });
  };
  const celdaIntegraciones = (nombre: string) => within(filaDe(nombre)).getAllByRole("cell").at(-1)!;
  const seccionIntegraciones = () => {
    const titulo = within(screen.getByRole("dialog")).getByRole("heading", { name: "Integraciones" });
    return within(titulo.closest("section") as HTMLElement);
  };

  it("la columna muestra el nombre que manda el backend y el filtro deja las conectadas sin acceso", () => {
    conIntegraciones();
    pintar();
    expect(celdaIntegraciones("Empresa c1")).toHaveTextContent("Olva, SUNAT");
    expect(celdaIntegraciones("Empresa c2")).toHaveTextContent("Shopify, Olva, YaVendió");
    expect(celdaIntegraciones("Empresa c4")).toHaveTextContent("EVA");
    // Quien pagó sin empresa no tiene qué conectar: «—», no «Ninguna».
    expect(celdaIntegraciones("Nombre u9 Prueba")).toHaveTextContent("—");
    // Una empresa sin nada conectado: «Ninguna».
    expect(celdaIntegraciones("Empresa c3")).toHaveTextContent("Ninguna");

    fireEvent.click(screen.getByRole("button", { name: "Conectada y sin acceso 2" }));
    expect(screen.getByRole("button", { name: "Conectada y sin acceso 2" })).toHaveAttribute("aria-pressed", "true");
    expect(pedido().filtro).toBe("conectada-sin-acceso");
  });

  it("la ficha lista cada integración con su actividad, el grupo que dice `cut` y el detalle de SUNAT", () => {
    conIntegraciones();
    const r = pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
    let items = seccionIntegraciones().getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Shopify");
    expect(items[0]).toHaveTextContent("hace 2 días");
    expect(items[0]).toHaveTextContent("Entra en el corte");
    expect(items[1]).toHaveTextContent("Olva");
    expect(items[1]).toHaveTextContent("hace 3 h");
    expect(items[1]).toHaveTextContent("Informativa");
    expect(items[2]).toHaveTextContent("YaVendió");
    expect(items[2]).toHaveTextContent("sin dato");
    expect(seccionIntegraciones().getByText(/Conectada y sin acceso/)).toBeInTheDocument();
    r.unmount();

    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
    items = seccionIntegraciones().getAllByRole("listitem");
    expect(items[1]).toHaveTextContent("SUNAT");
    expect(items[1]).toHaveTextContent("12 comprobantes en 30 días");
    expect(seccionIntegraciones().queryByText(/Conectada y sin acceso/)).not.toBeInTheDocument();
  });

  it("sin nada conectado lo dice, y quien pagó sin empresa no tiene el bloque", () => {
    const r = pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
    expect(seccionIntegraciones().getByText("Ninguna integración conectada")).toBeInTheDocument();
    r.unmount();
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nombre u9 Prueba" }));
    expect(within(screen.getByRole("dialog")).queryByRole("heading", { name: "Integraciones" })).not.toBeInTheDocument();
  });

  describe("con integraciones en ERROR", () => {
    const caidas = () => {
      data = {
        ...data,
        sources: { ...data.sources, integrations: "ERROR" },
        rows: data.rows.map((r) => ({ ...r, integrations: null })),
        filterCounts: { ...data.filterCounts, "conectada-sin-acceso": null },
      };
      publicar();
    };

    it("la columna dice «—», el chip no se ofrece, se dice y el resto de Clientes sigue", () => {
      caidas();
      pintar();
      expect(within(filaDe("Empresa c1")).getAllByRole("cell").at(-1)).toHaveTextContent("—");
      expect(screen.queryByRole("button", { name: /Conectada y sin acceso/ })).not.toBeInTheDocument();
      expect(screen.getByText(/No se pudo leer integraciones/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Pagan 2" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
      expect(within(screen.getByRole("dialog")).getByText("sin datos de integraciones")).toBeInTheDocument();
    });

    it("un enlace al filtro no deja la tabla vacía: el servidor manda todas y el chip «Todos» queda marcado", () => {
      caidas();
      mockQuery = "filtro=conectada-sin-acceso";
      pintar();
      expect(filas()).toHaveLength(5);
      expect(screen.getByRole("button", { name: /^Todos/ })).toHaveAttribute("aria-pressed", "true");
    });

    it("Reintentar vuelve a pedir insights", () => {
      caidas();
      pintar();
      const aviso = screen.getByText(/No se pudo leer integraciones/).closest("li")!;
      fireEvent.click(within(aviso).getByRole("button", { name: "Reintentar" }));
      expect((mockHooks.insights as { refetch: jest.Mock }).refetch).toHaveBeenCalledTimes(1);
    });
  });
});

describe("señales (plan 13 R1)", () => {
  const conSenales = () => {
    cambiarFila("c1", {
      signals: senales([
        riesgo("sin-ingresos", "Nadie de la empresa entró en 14 días", "sin ingresos hace 20 días"),
        riesgo("renovacion-apagada", "Renovación apagada en Flow o Shopify", "renovación apagada en Flow o Shopify"),
        regla("addon-sin-cobrar", { type: "oportunidad", rule: "Add-on sin cobrar" }),
      ]),
    });
    cambiarFila("c2", { signals: senales([oportunidad("cortesia-activa", "En cortesía o exenta, con uso Activo", "en cortesía y Activa · candidata a pagar")]) });
    cambiarFila("user:u9", {
      signals: senales([
        riesgo("addon-sin-uso", "Paga un add-on que no usa", "paga Courier y no lo usó en 30 días", "paga Marketplace y no lo usó en 30 días"),
      ]),
    });
    cambiarConteos({ "en-riesgo": 2, "con-oportunidad": 1 });
  };
  const celdaSenales = (nombre: string) => within(filaDe(nombre)).getAllByRole("cell")[2];
  const textoDelTip = async (boton: HTMLElement): Promise<string> => {
    fireEvent.focus(boton);
    return (await screen.findByRole("tooltip")).textContent ?? "";
  };
  const bloque = (titulo: string) => within(screen.getByRole("dialog")).getByRole("heading", { name: titulo }).closest("section") as HTMLElement;

  it("chips, pastilla y columna salen de las señales y del conteo del backend", () => {
    conSenales();
    pintar();
    expect(screen.getByRole("button", { name: "En riesgo 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Con oportunidad 1" })).toBeInTheDocument();
    expect(within(filaDe("Empresa c1")).getByRole("button", { name: "En riesgo" })).toBeInTheDocument();
    expect(within(filaDe("Empresa c2")).queryByRole("button", { name: "En riesgo" })).not.toBeInTheDocument();
    // La columna cuenta reglas: dos add-ons sin uso son «1 de riesgo».
    expect(celdaSenales("Empresa c1")).toHaveTextContent("2 de riesgo");
    expect(celdaSenales("Nombre u9 Prueba")).toHaveTextContent("1 de riesgo");
    expect(celdaSenales("Empresa c2")).toHaveTextContent("1 oportunidad");
    expect(celdaSenales("Empresa c4")).toHaveTextContent("—");

    fireEvent.click(screen.getByRole("button", { name: "En riesgo 2" }));
    expect(pedido().filtro).toBe("en-riesgo");
    fireEvent.click(screen.getByRole("button", { name: "Con oportunidad 1" }));
    expect(pedido().filtro).toBe("con-oportunidad");
  });

  it("ordenar por «Señales» se lo pide al servidor (primero las de más riesgo)", () => {
    conSenales();
    pintar();
    fireEvent.click(within(screen.getByRole("columnheader", { name: /Señales/ })).getByRole("button"));
    expect(pedido()).toEqual({ ...SIN_FILTROS, sort: "senales", dir: "desc" });
  });

  it("las razones salen en el tooltip de la pastilla y de la columna", async () => {
    conSenales();
    pintar();
    const chip = await textoDelTip(within(filaDe("Empresa c1")).getByRole("button", { name: "En riesgo" }));
    expect(chip).toContain("sin ingresos hace 20 días");
    expect(chip).toContain("renovación apagada en Flow o Shopify");
  });

  it("el tooltip de la columna lista cada señal de la regla", async () => {
    conSenales();
    pintar();
    const tip = await textoDelTip(within(celdaSenales("Nombre u9 Prueba")).getByRole("button"));
    expect(tip).toContain("paga Courier y no lo usó en 30 días");
    expect(tip).toContain("paga Marketplace y no lo usó en 30 días");
  });

  it("la ayuda de «En riesgo» es el texto que manda el backend", async () => {
    pintar();
    const texto = await textoDelTip(screen.getByRole("button", { name: "Qué significa En riesgo" }));
    expect(texto).toContain(AYUDA_RIESGO);
  });

  it("la ficha dice cada regla con su dato, sin repetir el dato igual a la regla, y las oportunidades aparte", () => {
    conSenales();
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
    const items = within(bloque("Señales")).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Nadie de la empresa entró en 14 días · sin ingresos hace 20 días");
    expect(items[1].textContent).toContain("Renovación apagada en Flow o Shopify");
    expect(items[1].textContent).not.toContain("·");
    // La regla de oportunidad aplica pero no se cumple.
    expect(within(bloque("Oportunidades")).getByText("Sin oportunidades por ahora")).toBeInTheDocument();
  });

  it("una regla «sin-datos» dice «sin datos»; sin reglas de riesgo no hay bloque «Señales»", () => {
    cambiarFila("c1", {
      signals: senales([
        regla("sin-ingresos", { rule: "Nadie de la empresa entró en 14 días", status: "sin-datos", source: "usuarios", scope: "fuente" }),
        riesgo("renovacion-apagada", "Renovación apagada en Flow o Shopify", "renovación apagada en Flow o Shopify"),
      ]),
    });
    cambiarFila("c2", { signals: senales([oportunidad("cortesia-activa", "En cortesía o exenta, con uso Activo", "en cortesía y Activa · candidata a pagar")]) });
    const r = pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
    expect(within(bloque("Señales")).getAllByRole("listitem").map((i) => i.textContent)).toEqual([
      "○Nadie de la empresa entró en 14 días · sin datos",
      "●Renovación apagada en Flow o Shopify",
    ]);
    r.unmount();
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
    expect(within(screen.getByRole("dialog")).queryByRole("heading", { name: "Señales" })).not.toBeInTheDocument();
    expect(within(bloque("Oportunidades")).getByRole("listitem")).toHaveTextContent(
      "En cortesía o exenta, con uso Activo · en cortesía y Activa · candidata a pagar",
    );
  });

  it("un cliente que paga sin ninguna regla cumplida lo dice; sin reglas no hay bloques", () => {
    cambiarFila("c1", { signals: senales([regla("sin-ingresos", { rule: "Nadie de la empresa entró en 14 días" })]) });
    const r = pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c1" }));
    expect(within(bloque("Señales")).getByText("Sin señales de riesgo")).toBeInTheDocument();
    r.unmount();
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Empresa c2" }));
    expect(within(screen.getByRole("dialog")).queryByRole("heading", { name: "Señales" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByRole("heading", { name: "Oportunidades" })).not.toBeInTheDocument();
  });
});

describe("Excel (pide todo lo filtrado: page_size=all)", () => {
  const filasExcel = () => (descargarTabla as jest.Mock).mock.calls.at(-1)[0].filas as Record<string, unknown>[];
  const exportar = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Excel" }));
    await waitFor(() => expect(descargarTabla).toHaveBeenCalled());
  };

  it("pide al servidor todo, con los mismos filtros y orden, y exporta lo que vuelve (no solo la página)", async () => {
    cambiarFila("c1", { lastSignInAt: "2026-12-02T01:30:00Z" });
    const todo = { ...conMeta(), rows: [...data.rows, fila("c7")], meta: { page: 1, page_size: "all" as const, total: 6 } };
    (getClientesPagina as jest.Mock).mockResolvedValue(todo);
    mockQuery = "uso=activa&orden=mrr&dir=asc&pagina=2";
    pintar();
    await exportar();
    expect(getClientesPagina).toHaveBeenCalledWith({ ...SIN_FILTROS, uso: "activa", sort: "mrr", dir: "asc", page: 1, pageSize: "all" });
    expect(filasExcel()).toHaveLength(6);
    expect(filasExcel().find((f) => f.empresa === "Empresa c1")?.ingreso).toBe("2026-12-01");
    expect(filasExcel().find((f) => f.empresa === "Empresa c1")?.integraciones).toBe("Ninguna");
    expect(filasExcel().find((f) => f.empresa === "Nombre u9 Prueba")?.integraciones).toBe("sin datos");
    expect(filasExcel().find((f) => f.empresa === "Empresa c4")).toEqual(
      expect.objectContaining({ estado: "Sin pago", uso: "Abandonada", creados: 448, mrr: null }),
    );
  });

  it("con los filtros en la cabecera, y la búsqueda que dice la caja aunque todavía no se haya pedido", async () => {
    mockQuery = "filtro=mora";
    pintar();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), { target: { value: "c2" } });
    await exportar();
    expect(getClientesPagina).toHaveBeenLastCalledWith({ ...SIN_FILTROS, filtro: "mora", q: "c2", page: 1, pageSize: "all" });
    const llamada = (descargarTabla as jest.Mock).mock.calls.at(-1)[0];
    expect(llamada.filtros).toContainEqual(["Estado", "En mora"]);
    expect(llamada.filtros).toContainEqual(["Búsqueda", "c2"]);
  });

  it("sin teléfono del dueño usa el de la empresa (de `GET /company`)", async () => {
    cambiarFila("c1", { owner: usuario("u1", { companyId: "c1", phoneNumber: null }) });
    pintar();
    await exportar();
    expect(filasExcel().find((f) => f.empresa === "Empresa c1")?.telefono).toBe("011111111");
  });

  it("si no se pudo traer todo lo dice y no descarga nada", async () => {
    (getClientesPagina as jest.Mock).mockRejectedValue({ response: { status: 503 } });
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Excel" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo armar el Excel de clientes"));
    expect(descargarTabla).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Excel" })).toBeEnabled();
  });

  it("sin filas no se puede exportar", () => {
    data = insights({ rows: [], filterCounts: conteos() });
    publicar();
    pintar();
    expect(screen.getByRole("button", { name: "Excel" })).toBeDisabled();
    expect(screen.getByText("Ningún cliente con estos filtros")).toBeInTheDocument();
    expect(screen.queryByText(/^Mostrando/)).not.toBeInTheDocument();
  });
});

describe("ficha", () => {
  const abrir = (nombre: string) => {
    fireEvent.click(screen.getByRole("button", { name: nombre }));
    return screen.getByRole("dialog");
  };

  it("se abre con los pagos del dueño, los datos de la empresa completa y deja copiar el contacto", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    pintar();
    const ficha = abrir("Empresa c1");
    expect(within(ficha).getByRole("heading", { name: "Empresa c1" })).toBeInTheDocument();
    expect(mockFicha).toHaveBeenLastCalledWith("c1");
    expect(mockPayments).toHaveBeenLastCalledWith("u1", 1);
    expect(within(ficha).getByText("Plan")).toBeInTheDocument();
    expect(within(ficha).getByText("011111111")).toBeInTheDocument();
    expect(within(ficha).getByText("facturas-c1@ejemplo.test")).toBeInTheDocument();
    expect(within(ficha).getByRole("heading", { name: "Tiendas y canales" })).toBeInTheDocument();
    fireEvent.click(within(ficha).getByRole("button", { name: "Copiar contacto" }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("u1@correo.test"));
  });

  it("sin la empresa completa no muestra tiendas ni cuestionario y el resto sigue", () => {
    mockHooks.companies = consultaCargando();
    pintar();
    const ficha = abrir("Empresa c1");
    expect(within(ficha).queryByRole("heading", { name: "Tiendas y canales" })).not.toBeInTheDocument();
    expect(within(ficha).queryByRole("heading", { name: "Cuestionario" })).not.toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Copiar contacto" })).toBeInTheDocument();
  });

  it("el acceso a la app es el que manda el backend", () => {
    cambiarFila("c1", { access: "Bloqueado" });
    pintar();
    const ficha = abrir("Empresa c1");
    expect(within(ficha).getByText("Acceso a la app").closest("div")).toHaveTextContent("Bloqueado");
  });

  it.each(["FLOW", "SHOPIFY"])("un cobro %s en curso se muestra como cobro automático", (gateway) => {
    cambiarCliente("c1", { gateway, chargeInProgress: true });
    pintar();
    const ficha = abrir("Empresa c1");
    expect(within(ficha).getByText("en curso (cobro automático)")).toBeInTheDocument();
  });

  it("la ficha abierta muestra el vencimiento nuevo sin cerrarse", () => {
    const r = pintar();
    abrir("Empresa c1");
    expect(within(screen.getByRole("dialog")).getByText(/24-12-2026/)).toBeInTheDocument();
    cambiarCliente("c1", { startDate: "2026-12-25", endDate: "2027-01-11" });
    r.rerender(vista());
    expect(within(screen.getByRole("dialog")).getByText(/11-01-2027/)).toBeInTheDocument();
  });

  it("T5-4: «Operación (30 días)» va después de «Uso» y se pide solo con la ficha abierta, para su empresa", () => {
    pintar();
    expect(mockPerfil).not.toHaveBeenCalled();
    expect(mockComprobantes).not.toHaveBeenCalled();
    const ficha = abrir("Empresa c1");
    const uso = within(ficha).getByRole("region", { name: "Uso (30 días)" });
    const operacion = within(ficha).getByRole("region", { name: "Operación (30 días)" });
    expect(uso.compareDocumentPosition(operacion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(operacion).getByText("Cargando las ventas…")).toBeInTheDocument();
    expect(mockPerfil).toHaveBeenLastCalledWith("c1");
    expect(mockComprobantes).toHaveBeenLastCalledWith("c1");
  });

  it("T5-3: «Activación» va antes de «Acciones» y se pide con la ficha abierta, para su dueño", () => {
    pintar();
    expect(mockActivacion).not.toHaveBeenCalled();
    const ficha = abrir("Empresa c1");
    const activacion = within(ficha).getByRole("region", { name: "Activación" });
    const acciones = within(ficha).getByRole("region", { name: "Acciones" });
    expect(activacion.compareDocumentPosition(acciones) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(activacion).getByText("Cargando…")).toBeInTheDocument();
    expect(mockActivacion).toHaveBeenLastCalledWith("u1");
  });

  it("T5-3: una ficha sin dueño no muestra «Activación» ni la pide", () => {
    render(<ClienteFicha row={fila("c1", { ownerId: null, client: clienteAdmin("u1") })} clients={null} now={NOW} onOpenChange={jest.fn()} />);
    expect(screen.queryByRole("region", { name: "Activación" })).not.toBeInTheDocument();
    expect(mockActivacion).not.toHaveBeenCalled();
  });

  it("T5-5: «Facturación» y «Avisos de cobro» van después de «Pagos» y se piden con la ficha abierta, para su dueño", () => {
    pintar();
    expect(mockFacturasCliente).not.toHaveBeenCalled();
    expect(mockAvisosCliente).not.toHaveBeenCalled();
    const ficha = abrir("Empresa c1");
    const pagos = within(ficha).getByRole("region", { name: "Pagos" });
    const facturacion = within(ficha).getByRole("region", { name: "Facturación" });
    const avisos = within(ficha).getByRole("region", { name: "Avisos de cobro" });
    expect(pagos.compareDocumentPosition(facturacion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(facturacion.compareDocumentPosition(avisos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(facturacion).getByText("Cargando facturas…")).toBeInTheDocument();
    expect(within(avisos).getByText("Cargando avisos…")).toBeInTheDocument();
    expect(mockFacturasCliente).toHaveBeenLastCalledWith("u1");
    expect(mockAvisosCliente).toHaveBeenLastCalledWith("u1");
  });

  it("T5-5: una ficha sin dueño no muestra «Facturación» ni «Avisos de cobro» ni los pide", () => {
    render(<ClienteFicha row={fila("c1", { ownerId: null, client: clienteAdmin("u1") })} clients={null} now={NOW} onOpenChange={jest.fn()} />);
    expect(screen.queryByRole("region", { name: "Facturación" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Avisos de cobro" })).not.toBeInTheDocument();
    expect(mockFacturasCliente).not.toHaveBeenCalled();
    expect(mockAvisosCliente).not.toHaveBeenCalled();
  });

  it("T5-4: una fila sin empresa no muestra «Operación» ni la pide", () => {
    pintar();
    const ficha = abrir(data.rows[0].name);
    expect(within(ficha).queryByRole("region", { name: "Operación (30 días)" })).not.toBeInTheDocument();
    expect(mockPerfil).not.toHaveBeenCalled();
  });

  it("la ficha se abre desde la URL con lo que ya está en la página mientras llega la del servidor", () => {
    mockQuery = "ficha=c2";
    pintar();
    expect(mockFicha).toHaveBeenLastCalledWith("c2");
    expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Empresa c2" })).toBeInTheDocument();
  });

  // T6-1: el buscador global de la barra superior lleva a una empresa con `/superadmin/clientes?ficha=<key>`; si ya se está
  // en Clientes la ruta no se vuelve a montar, así que la ficha tiene que seguir a la URL.
  describe("T6-1: la ficha sigue a ?ficha= estando ya en Clientes", () => {
    it("un ?ficha= nuevo abre esa ficha, y otro posterior cambia a la nueva", () => {
      const r = render(vista());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      mockQuery = "ficha=c2";
      r.rerender(vista());
      expect(mockFicha).toHaveBeenLastCalledWith("c2");
      expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Empresa c2" })).toBeInTheDocument();

      mockQuery = "ficha=c1";
      r.rerender(vista());
      expect(mockFicha).toHaveBeenLastCalledWith("c1");
      expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Empresa c1" })).toBeInTheDocument();
    });

    it("cerrar la ficha que llegó por la URL la quita de la URL, así el mismo enlace se puede volver a abrir", () => {
      mockQuery = "ficha=c2&filtro=mora";
      const r = render(vista());
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      // Los demás filtros de la URL se quedan.
      expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/clientes?filtro=mora", { scroll: false });

      mockQuery = "filtro=mora";
      r.rerender(vista());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      mockQuery = "filtro=mora&ficha=c2";
      r.rerender(vista());
      expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Empresa c2" })).toBeInTheDocument();
    });

    it("cerrar una ficha abierta con un clic en la lista (sin ?ficha=) no toca la URL", () => {
      pintar();
      const ficha = abrir(data.rows[0].name);
      fireEvent.keyDown(ficha, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  describe("T5-7: la ficha se lee por su clave (admin/insights/{key})", () => {
    it("un cliente que no está en la página se pide por su clave y se pinta lo que manda el servidor", () => {
      mockHooks.ficha = consultaOk({ ...conMeta(), row: fila("c9", { owner: usuario("u9b", { companyId: "c9" }) }), ownerCompanies: [] });
      mockQuery = "ficha=c9";
      pintar();
      expect(mockFicha).toHaveBeenLastCalledWith("c9");
      expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Empresa c9" })).toBeInTheDocument();
    });

    it("mientras llega (y no está en la página) dice que está cargando", () => {
      mockHooks.ficha = consultaCargando();
      mockQuery = "ficha=c9";
      pintar();
      expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Cargando la ficha…" })).toBeInTheDocument();
    });

    it("404: «No existe ese cliente», sin reintentar, y cerrar la saca", () => {
      mockHooks.ficha = consultaCaida(404);
      mockQuery = "ficha=no-existe";
      pintar();
      const ficha = screen.getByRole("dialog");
      expect(within(ficha).getByRole("heading", { name: "No existe ese cliente" })).toBeInTheDocument();
      expect(within(ficha).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
      fireEvent.keyDown(ficha, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(mockFicha).toHaveBeenLastCalledWith(null);
    });

    it("503: la franja dice que no se pudo leer empresas y deja reintentar", () => {
      const caida = consultaCaida(503);
      mockHooks.ficha = caida;
      mockQuery = "ficha=c9";
      pintar();
      const ficha = screen.getByRole("dialog");
      expect(within(ficha).getByText("No se pudo leer empresas: la ficha de esta empresa no se puede armar ahora.")).toBeInTheDocument();
      fireEvent.click(within(ficha).getByRole("button", { name: "Reintentar" }));
      expect(caida.refetch).toHaveBeenCalledTimes(1);
    });

    it("sin permiso lo dice, sin reintentar", () => {
      mockHooks.ficha = consultaCaida(403);
      mockQuery = "ficha=c9";
      pintar();
      expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Tu cuenta no tiene permiso para ver este cliente" })).toBeInTheDocument();
      expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    });

    it("«Cortar ahora» ofrece las empresas del dueño que manda el servidor, aunque no estén en la página", () => {
      const c1 = data.rows.find((r) => r.key === "c1")!;
      const conPlan = { ...c1, client: clienteAdmin("u1", { subscriptionId: "s1" }) };
      mockHooks.ficha = consultaOk({
        ...conMeta(),
        row: conPlan,
        ownerCompanies: [
          { key: "c1", companyId: "c1", name: "Empresa c1" },
          { key: "c8", companyId: "c8", name: "Otra del dueño" },
        ],
      });
      pintar();
      fireEvent.click(within(abrir("Empresa c1")).getByRole("button", { name: "Cortar ahora" }));
      const dialogo = screen.getByRole("dialog", { name: "Cortar ahora" });
      const select = within(dialogo).getByLabelText("Empresa");
      expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Elegí la empresa", "Empresa c1", "Otra del dueño"]);
    });
  });

  it("ofrece las acciones según la pasarela", () => {
    const addOns = [
      { code: "ia", name: "Asistente IA", amount: 30, endDate: null, manual: false },
      { code: "web", name: "Tienda web", amount: 0, endDate: "2027-01-10", manual: true },
    ];
    cambiarCliente("c1", { subscriptionId: "s1", addOns });
    cambiarCliente("c2", { gateway: "MANUAL", subscriptionId: "s2", addOns });
    const r = pintar();
    let ficha = abrir("Empresa c1");
    expect(within(ficha).getByRole("button", { name: "Agregar add-on" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cambiar plan" })).toBeInTheDocument();
    expect(within(ficha).queryByRole("button", { name: "Registrar pago" })).not.toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Quitar Tienda web" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Quitar Asistente IA" })).toBeInTheDocument();
    r.unmount();
    pintar();
    ficha = abrir("Empresa c2");
    for (const nombre of ["Registrar pago", "Extender", "Cambiar plan", "Agregar add-on"]) {
      expect(within(ficha).getByRole("button", { name: nombre })).toBeInTheDocument();
    }
  });

  it("otra pasarela no ofrece cambiar el plan y sigue regalando add-ons; «Se fue» tampoco cambia el plan", () => {
    cambiarCliente("c1", { gateway: "MERCADOPAGO", subscriptionId: "s1" });
    cambiarCliente("c3", { subscriptionId: "s3" });
    const r = pintar();
    let ficha = abrir("Empresa c1");
    expect(within(ficha).queryByRole("button", { name: "Cambiar plan" })).not.toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Regalar add-on" })).toBeInTheDocument();
    r.unmount();
    pintar();
    ficha = abrir("Empresa c3");
    expect(within(ficha).getByRole("button", { name: "Agregar add-on" })).toBeInTheDocument();
    expect(within(ficha).queryByRole("button", { name: "Cambiar plan" })).not.toBeInTheDocument();
  });

  it("con una bajada de plan programada en Flow la ficha lo dice y deja deshacerla", () => {
    cambiarCliente("c1", { subscriptionId: "s1", pendingPlan: "Starter", nextChargeDate: "2026-12-25" });
    Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => "00000000-0000-4000-8000-000000000002" });
    pintar();
    const ficha = abrir("Empresa c1");
    expect(within(ficha).getByText("Baja a Starter el 25-12-2026")).toBeInTheDocument();
    fireEvent.click(within(ficha).getByRole("button", { name: "Deshacer cambio" }));
    expect(screen.getByRole("heading", { name: "Deshacer cambio de plan" })).toBeInTheDocument();
  });

  it("los diálogos de la ficha toman el día en que se abren, no el de cuando se abrió Clientes", () => {
    cambiarCliente("c2", { gateway: "MANUAL", subscriptionId: "s2" });
    Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => "00000000-0000-4000-8000-000000000001" });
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
      fireEvent.click(within(abrir("Empresa c2")).getByRole("button", { name: "Registrar pago" }));
      expect(screen.getByLabelText("Fecha del pago")).toHaveValue("2026-12-10");
    } finally {
      jest.useRealTimers();
    }
  });

  it("muestra el canal (con la lista de `admin/clients`) y deja cambiarlo", () => {
    cambiarCliente("c1", { acquisitionChannel: "REFERRAL_PARTNER", acquisitionPartnerCode: "PARTNER-1" });
    const r = pintar();
    let ficha = abrir("Empresa c1");
    expect(within(ficha).getByText("Referido / Partner · código PARTNER-1")).toBeInTheDocument();
    fireEvent.click(within(ficha).getByRole("button", { name: "Cambiar" }));
    const dialogo = screen.getByRole("dialog", { name: "Canal de adquisición" });
    expect(within(dialogo).getByRole("radio", { name: "Referido / Partner" })).toBeChecked();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    r.unmount();
    pintar();
    ficha = abrir("Nombre u9 Prueba");
    expect(within(ficha).getByText("Canal de adquisición").closest("div")).toHaveTextContent("Sin canal");
    expect(within(ficha).getByRole("button", { name: "Cambiar" })).toBeInTheDocument();
  });

  it("sin dueño no hay botón para cambiar el canal", () => {
    render(<ClienteFicha row={fila("c1", { ownerId: null, client: clienteAdmin("u1") })} clients={null} now={NOW} onOpenChange={jest.fn()} />);
    expect(screen.getByText("Canal de adquisición")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cambiar" })).not.toBeInTheDocument();
  });

  it("T5-7: los pagos de la ficha se piden de a 10 al servidor, página por página, con su total", () => {
    mockPagosFicha = Array.from({ length: 12 }, (_, i) => ({ date: `2026-${String(i + 1).padStart(2, "0")}-05T10:00:00`, concept: "PLAN", amount: 99, status: "PAID", method: "flow" }));
    pintar();
    const ficha = abrir("Empresa c1");
    const pagos = () => within(within(ficha).getByRole("table", { name: "Pagos del cliente" })).getAllByRole("row").slice(1);
    expect(mockPayments).toHaveBeenLastCalledWith("u1", 1);
    expect(pagos()).toHaveLength(10);
    expect(within(ficha).getByText("Mostrando 1 - 10 de 12 pagos")).toBeInTheDocument();
    fireEvent.click(within(ficha).getByRole("button", { name: /Siguiente/ }));
    expect(mockPayments).toHaveBeenLastCalledWith("u1", 2);
    expect(pagos()).toHaveLength(2);
    expect(within(ficha).getByText("Mostrando 11 - 12 de 12 pagos")).toBeInTheDocument();
  });

  it("T5-7: con un solo pago no hay paginador de pagos", () => {
    pintar();
    const ficha = abrir("Empresa c1");
    expect(within(ficha).queryByText(/de 1 pagos/)).not.toBeInTheDocument();
  });
});

describe("bajas desde la ficha (obedece `cancelScheduled` del backend)", () => {
  const BAJA = { cancelRequestedAt: "2026-12-01T10:00:00", cancelReason: "Se va", canUndoCancel: true };
  const abrir = (nombre: string) => {
    fireEvent.click(screen.getByRole("button", { name: nombre }));
    return screen.getByRole("dialog");
  };
  const conBaja = (key: string, cambio: Partial<AdminClient> = {}) => {
    cambiarCliente(key, { subscriptionId: `s-${key}`, ...BAJA, ...cambio });
    cambiarFila(key, { cancelScheduled: true });
  };

  it("en una manual con baja deja deshacer y cortar, y dice hasta cuándo; no ofrece cobrar ni cambiar", () => {
    conBaja("c1", { gateway: "MANUAL" });
    pintar();
    const ficha = abrir("Empresa c1");
    for (const nombre of ["Registrar pago", "Extender", "Cambiar plan", "Dar de baja", "Agregar add-on"]) {
      expect(within(ficha).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
    }
    expect(within(ficha).getByText("Baja programada para el 24-12-2026 · Se va")).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Deshacer baja" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cortar ahora" })).toBeInTheDocument();
  });

  it("en Flow no hay «Deshacer baja» aunque el backend diga canUndoCancel, y se dice que Flow no lo permite", () => {
    conBaja("c1", { gateway: "FLOW" });
    pintar();
    const ficha = abrir("Empresa c1");
    expect(within(ficha).queryByRole("button", { name: "Deshacer baja" })).not.toBeInTheDocument();
    expect(within(ficha).getByText("Flow no permite deshacer una baja: para volver, el cliente se pasa a Flow de nuevo")).toBeInTheDocument();
  });

  it("con `cancelRequestedAt` lleno pero sin `cancelScheduled` (cortada sin pagar) no muestra nada de la baja", () => {
    cambiarCliente("c2", { state: "NEVER_PAID", gateway: "MANUAL", subscriptionId: "s2", ...BAJA });
    cambiarFila("c2", { state: "NEVER_PAID", cancelScheduled: false });
    pintar();
    const ficha = abrir("Empresa c2");
    expect(within(ficha).queryByText(/Baja programada para el/)).not.toBeInTheDocument();
    for (const nombre of ["Cortar ahora", "Dar de baja", "Cambiar plan", "Deshacer baja"]) {
      expect(within(ficha).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
    }
  });

  it("sin baja se ofrece «Dar de baja» y «Cortar ahora»; sin empresa no se puede cortar", () => {
    cambiarCliente("c1", { subscriptionId: "s1" });
    cambiarCliente("user:u9", { gateway: "MANUAL", subscriptionId: "s9" });
    const r = pintar();
    let ficha = abrir("Empresa c1");
    expect(within(ficha).getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cortar ahora" })).toBeInTheDocument();
    r.unmount();
    pintar();
    ficha = abrir("Nombre u9 Prueba");
    expect(within(ficha).getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
    expect(within(ficha).queryByRole("button", { name: "Cortar ahora" })).not.toBeInTheDocument();
  });

  it("un dueño con varias empresas elige cuál cortar, con los nombres de sus filas y su exención", () => {
    data = insights({
      rows: [
        fila("c1", { ownerId: "u1", owner: usuario("u1", { companyId: "c1" }), client: clienteAdmin("u1", { subscriptionId: "s1" }) }),
        fila("c5", { ownerId: "u1", owner: usuario("u1", { companyId: "c1" }), client: clienteAdmin("u1", { subscriptionId: "s1" }), exempt: true }),
        fila("c2"),
      ],
    });
    publicar();
    pintar();
    fireEvent.click(within(abrir("Empresa c1")).getByRole("button", { name: "Cortar ahora" }));
    const dialogo = screen.getByRole("dialog", { name: "Cortar ahora" });
    const select = within(dialogo).getByLabelText("Empresa");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Elegí la empresa", "Empresa c1", "Empresa c5"]);
    fireEvent.change(select, { target: { value: "c5" } });
    expect(within(dialogo).getByText(/está exenta/)).toBeInTheDocument();
  });

  it("los botones abren sus diálogos", () => {
    cambiarCliente("c1", { subscriptionId: "s1" });
    conBaja("c2", { gateway: "MANUAL", state: "PAYING" });
    cambiarFila("c2", { state: "PAYING" });
    const r = pintar();
    fireEvent.click(within(abrir("Empresa c1")).getByRole("button", { name: "Dar de baja" }));
    expect(screen.getByRole("heading", { name: "Dar de baja" })).toBeInTheDocument();
    r.unmount();
    pintar();
    fireEvent.click(within(abrir("Empresa c2")).getByRole("button", { name: "Deshacer baja" }));
    expect(screen.getByRole("heading", { name: "Deshacer baja" })).toBeInTheDocument();
  });
});
