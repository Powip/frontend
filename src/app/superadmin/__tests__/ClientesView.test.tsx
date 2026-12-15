/**
 * Tests: Clientes del superadmin (T5-1, regla de oro; T5-7, paginación por el servidor) — la pantalla pide a
 * `admin/insights` la página con sus filtros, búsqueda, orden y página (que viven en la URL) y pinta lo que vuelve: filas,
 * cuentas de los chips, señales, integraciones, franjas por fuente caída y los enlaces al Perfil 360 (la ficha es una
 * página, `PerfilEmpresa.test.tsx`; un `?ficha=` viejo redirige). El Excel pide todo lo filtrado (`page_size=all`). Las
 * reglas (estados, señales, conteos, qué entra en cada filtro) se prueban en ms-subscription. T6-2a: es el «Directorio de
 * Empresas» del mockup (KPIs, «Más filtros», columnas del mockup primero y el menú de cada fila, con el DropdownMenu REAL
 * de Radix). Datos inventados.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "sonner";
import type { AdminInsights, InsightsRow, ParamsClientes } from "@/lib/superadmin/types";
import { descargarTabla } from "@/lib/superadmin/excel";
import { getClientesPagina } from "@/services/superadminListas";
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
const mockPush = jest.fn();
// El router de Next es el mismo entre renders.
const mockRouter = { replace: mockReplace, push: mockPush };
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => "/superadmin/clientes",
  useRouter: () => mockRouter,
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
// `todaviaNoDisponible` llama a `toast(...)` directamente.
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
jest.mock("@/services/superadminListas", () => ({ getClientesPagina: jest.fn() }));
// El alta se prueba en AltaDialog.test; acá solo que «Dar de alta» la abre y que «Abrir la ficha» lleva al Perfil 360.
jest.mock("../_components/acciones/AltaDialog", () => ({
  AltaDialog: ({ onAbrirFicha }: { onAbrirFicha: (d: { userId: string; companyId: string | null }) => void }) => (
    <div data-testid="alta">
      <button type="button" onClick={() => onAbrirFicha({ userId: "u7", companyId: null })}>
        Abrir la ficha del alta
      </button>
    </div>
  ),
}));

const NOW = new Date("2026-12-02T15:00:00Z");

const mockHooks: Record<string, unknown> = {};
const mockPedidos = jest.fn();

// La lista lee las empresas (el teléfono del Excel) y los usuarios (el dueño de «Nueva empresa»). La ficha ya no es de esta
// vista: es la página del Perfil 360 (PerfilEmpresa.test.tsx).
jest.mock("@/hooks/useSuperadminData", () => ({
  useSuperadminCompanies: () => mockHooks.companies,
  useUsersSummary: () => mockHooks.users,
}));

// T5-7: la página de Clientes.
jest.mock("@/hooks/useSuperadminListas", () => ({
  useClientesPagina: (params: unknown) => {
    mockPedidos(params);
    return mockHooks.insights;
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
const cambiarConteos = (cambio: Parameters<typeof conteos>[0]) => {
  data = { ...data, filterCounts: { ...data.filterCounts, ...cambio } };
  publicar();
};

beforeAll(() => {
  // Los diálogos de acción (useAccion) arman su requestId al abrirse; jsdom no trae randomUUID.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => "00000000-0000-4000-8000-000000000001",
  });
});

beforeEach(() => {
  mockQuery = "";
  window.sessionStorage.clear();
  mockReplace.mockClear();
  mockPush.mockClear();
  mockPedidos.mockReset();
  (descargarTabla as jest.Mock).mockClear();
  (toast as unknown as jest.Mock).mockClear();
  (toast.error as jest.Mock).mockClear();
  totalServidor = null;
  data = base();
  publicar();
  (getClientesPagina as jest.Mock).mockReset().mockImplementation(async () => conMeta());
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
/** La celda de una columna (por el texto de su encabezado) en la fila de ese cliente. */
const celda = (nombre: string, columna: string) => {
  const indice = screen.getAllByRole("columnheader").findIndex((th) => th.textContent?.startsWith(columna));
  return within(filaDe(nombre)).getAllByRole("cell")[indice];
};
/** El nombre de cada fila, en el orden en que se ven (es el enlace al Perfil 360). */
const nombresEnOrden = () => filas().map((f) => within(f).getAllByRole("link")[0].textContent);
/** «Más filtros» (uso y «Solo exentas»): lo abre si está cerrado. */
const abrirMasFiltros = () => {
  const boton = screen.getByRole("button", { name: /^Más filtros/ });
  if (boton.getAttribute("aria-expanded") !== "true") fireEvent.click(boton);
};

describe("la lista que el Perfil 360 recuerda para «Volver a Empresas»", () => {
  const CLAVE = "sa:ultimaListaEmpresas";

  it("guarda la lista tal como está en la URL (filtro, orden, página)", () => {
    mockQuery = "filtro=mora&orden=mrr&dir=desc&pagina=3";
    pintar();
    expect(window.sessionStorage.getItem(CLAVE)).toBe("/superadmin/clientes?filtro=mora&orden=mrr&dir=desc&pagina=3");
  });

  it("sin filtros guarda la ruta sola, y la pisa si la URL cambia", () => {
    const r = render(vista());
    expect(window.sessionStorage.getItem(CLAVE)).toBe("/superadmin/clientes");
    mockQuery = "filtro=pagan&pagina=2";
    r.rerender(vista());
    expect(window.sessionStorage.getItem(CLAVE)).toBe("/superadmin/clientes?filtro=pagan&pagina=2");
    mockQuery = "";
    r.rerender(vista());
    expect(window.sessionStorage.getItem(CLAVE)).toBe("/superadmin/clientes");
  });

  it("un enlace viejo con ?ficha= redirige y no se guarda", () => {
    window.sessionStorage.setItem(CLAVE, "/superadmin/clientes?filtro=mora");
    mockQuery = "ficha=c1&filtro=pagan";
    pintar();
    expect(window.sessionStorage.getItem(CLAVE)).toBe("/superadmin/clientes?filtro=mora");
  });

  it("si el navegador no deja escribir el almacenamiento, la lista se pinta igual", () => {
    const escribir = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("lleno");
    });
    try {
      pintar();
      expect(filas()).toHaveLength(5);
    } finally {
      escribir.mockRestore();
    }
  });
});

describe("lo que llega del backend", () => {
  it("cada chip muestra la cuenta que manda el backend, no la que daría contar las filas", () => {
    cambiarConteos({ pagan: 7, mora: 3 });
    pintar();
    for (const nombre of ["Todos 5", "Activos 7", "En mora 3", "Se fueron 1", "Sin pago 1", "Cortesía 0", "Sin empresa 1", "Sin canal 4"]) {
      expect(screen.getByRole("button", { name: nombre })).toBeInTheDocument();
    }
    expect(filas()).toHaveLength(5);
  });

  it("un chip en null (le falta una fuente) dice «—», nunca un cero inventado", () => {
    cambiarConteos({ "sin-empresa": null, "sin-plan": null, "en-riesgo": null, "con-oportunidad": null });
    pintar();
    for (const nombre of ["Sin empresa —", "Sin pago —", "En riesgo —", "Con oportunidad —", "Activos 2"]) {
      expect(screen.getByRole("button", { name: nombre })).toBeInTheDocument();
    }
  });

  it("las filas van en el orden del backend (MRR y nombre), sin reordenarse en el navegador", () => {
    pintar();
    expect(nombresEnOrden()).toEqual([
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
    abrirMasFiltros();
    expect(screen.getByRole("checkbox", { name: "Solo exentas" })).toBeChecked();
    expect(pedido()).toEqual({ ...SIN_FILTROS, exentas: true });
    fireEvent.click(screen.getByRole("checkbox", { name: "Solo exentas" }));
    expect(pedido().exentas).toBe(false);
  });

  it("el uso va al servidor («Recibe pedidos y nadie entra» incluido)", () => {
    mockQuery = "uso=recibe-sin-uso";
    pintar();
    abrirMasFiltros();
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
    fireEvent.click(screen.getByRole("button", { name: /^Activos/ }));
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
  const encabezado = () => screen.getByRole("columnheader", { name: "MRR" });

  it("1: escribir en la búsqueda o cambiar un filtro conserva el orden de columna elegido", () => {
    pintar();
    fireEvent.click(within(encabezado()).getByRole("button"));
    expect(encabezado()).toHaveAttribute("aria-sort", "descending");
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), { target: { value: "e" } });
    expect(encabezado()).toHaveAttribute("aria-sort", "descending");
    fireEvent.click(screen.getByRole("button", { name: /^Activos/ }));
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
    expect(nombresEnOrden()[0]).toBe("Nombre u9 Prueba");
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
    expect(screen.getByRole("button", { name: /^Activos/ })).toHaveAttribute("aria-pressed", "true");
    // «Más filtros» se montó cerrado (la URL no tenía ninguno) y su botón ahora dice cuántos hay.
    expect(screen.getByRole("button", { name: /^Más filtros/ })).toHaveTextContent("(2)");
    abrirMasFiltros();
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
  const celdaIntegraciones = (nombre: string) => celda(nombre, "Integraciones");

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
      expect(celda("Empresa c1", "Integraciones")).toHaveTextContent("—");
      expect(screen.queryByRole("button", { name: /Conectada y sin acceso/ })).not.toBeInTheDocument();
      expect(screen.getByText(/No se pudo leer integraciones/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Activos 2" })).toBeInTheDocument();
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
  const celdaSenales = (nombre: string) => celda(nombre, "Señales");
  const textoDelTip = async (boton: HTMLElement): Promise<string> => {
    fireEvent.focus(boton);
    return (await screen.findByRole("tooltip")).textContent ?? "";
  };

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
});

describe("Excel (pide todo lo filtrado: page_size=all)", () => {
  const filasExcel = () => (descargarTabla as jest.Mock).mock.calls.at(-1)[0].filas as Record<string, unknown>[];
  const exportar = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo armar el Excel de clientes"));
    expect(descargarTabla).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Exportar" })).toBeEnabled());
  });

  it("sin filas no se puede exportar", () => {
    data = insights({ rows: [], filterCounts: conteos() });
    publicar();
    pintar();
    expect(screen.getByRole("button", { name: "Exportar" })).toBeDisabled();
    expect(screen.getByText("Ningún cliente con estos filtros")).toBeInTheDocument();
    expect(screen.queryByText(/^Mostrando/)).not.toBeInTheDocument();
  });
});

describe("el Perfil 360 (la ficha ya no es un cajón de esta lista)", () => {
  it("un enlace viejo con ?ficha= lleva al Perfil 360", () => {
    mockQuery = "ficha=user%3Au1";
    pintar();
    expect(mockReplace).toHaveBeenCalledWith("/superadmin/clientes/user%3Au1");
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("sin ?ficha= no redirige, ni con otros filtros en la URL", () => {
    const r = pintar();
    expect(mockReplace).not.toHaveBeenCalled();
    r.unmount();
    mockQuery = "filtro=mora&q=ana";
    pintar();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("el nombre de la empresa (un enlace) y la fila llevan a su Perfil 360, sin abrir cajón", () => {
    pintar();
    expect(screen.getByRole("link", { name: "Empresa c1" })).toHaveAttribute("href", "/superadmin/clientes/c1");
    // El clic en el enlace lo resuelve el enlace (pestaña nueva con Ctrl o el botón del medio): la fila no navega además.
    fireEvent.click(screen.getByRole("link", { name: "Empresa c1" }), { ctrlKey: true });
    expect(mockPush).not.toHaveBeenCalled();
    fireEvent.click(within(filaDe("Nombre u9 Prueba")).getAllByRole("cell")[1]);
    expect(mockPush).toHaveBeenLastCalledWith("/superadmin/clientes/user%3Au9");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("un enlace viejo con ?ficha= y otros filtros también lleva al Perfil 360, sin pedir ni pintar la lista", () => {
    mockQuery = "filtro=mora&ficha=c2";
    pintar();
    expect(mockReplace).toHaveBeenCalledWith("/superadmin/clientes/c2");
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockPedidos).not.toHaveBeenCalled();
    expect(screen.queryByRole("table", { name: "Clientes" })).not.toBeInTheDocument();
  });
});

describe("Directorio de Empresas (T6-2a, mockup)", () => {
  const kpi = (nombre: string) => screen.getByRole("region", { name: nombre });
  const original = process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
  afterEach(() => {
    if (original === undefined) delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
    else process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = original;
  });

  it("KPIs del directorio con las cuentas del servidor", () => {
    cambiarConteos({ todos: 30, pagan: 19, "en-riesgo": 4, "se-fueron": 5, suspendidas: 2 });
    pintar();
    expect(kpi("Total clientes")).toHaveTextContent("30");
    expect(kpi("Activos")).toHaveTextContent("19");
    expect(kpi("En riesgo")).toHaveTextContent("4");
    expect(kpi("Inactivos")).toHaveTextContent("5");
    expect(kpi("Inactivos")).toHaveTextContent("suspendidas 2");
    expect(kpi("Trials")).toHaveTextContent("Datos de ejemplo");
  });

  it("un conteo en null (le falta una fuente) dice «—» también en el KPI", () => {
    cambiarConteos({ "en-riesgo": null, suspendidas: null });
    pintar();
    expect(kpi("En riesgo")).toHaveTextContent("—");
    expect(kpi("Inactivos")).toHaveTextContent("suspendidas —");
  });

  it("con búsqueda o «Más filtros» puestos, avisa que las cuentas siguen esos filtros", () => {
    pintar();
    expect(screen.queryByText(/Las cuentas siguen/)).not.toBeInTheDocument();
    cleanupYPintar("uso=fria");
    expect(screen.getByText("Las cuentas siguen la búsqueda y «Más filtros».")).toBeInTheDocument();
  });

  it("con los datos de ejemplo apagados no queda «Datos de ejemplo» y lo real sigue; lo real nunca lleva la insignia", () => {
    pintar();
    for (const nombre of ["Total clientes", "Activos", "En riesgo", "Inactivos", "Directorio de Empresas"]) {
      expect(screen.getByRole("region", { name: nombre })).not.toHaveTextContent("Datos de ejemplo");
    }
    cleanupYPintar("", "off");
    expect(screen.queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Trials" })).not.toBeInTheDocument();
    expect(kpi("Total clientes")).toHaveTextContent("5");
    expect(screen.getByRole("table", { name: "Clientes" })).toBeInTheDocument();
  });

  it("columnas del mockup primero y las de hoy después", () => {
    pintar();
    const encabezados = screen.getAllByRole("columnheader").map((th) => th.textContent);
    expect(encabezados.slice(0, 13)).toEqual([
      "Empresa",
      "Plan",
      "MRR",
      "Pedidos 30d",
      "Usuarios",
      "Último acceso",
      "Estado",
      "Señales",
      "Vence",
      "Pago",
      "Uso",
      "Trabajados 30 d",
      "Integraciones",
    ]);
    // La última es la del menú de cada fila.
    expect(encabezados).toHaveLength(14);
    expect(screen.getAllByRole("columnheader")[13]).toHaveTextContent("Acciones");
  });

  it("Pedidos 30d y Usuarios salen de la fila; sin empresa o sin el dato, «—»", () => {
    cambiarFila("c2", { signInKnown: false, lastSignInAt: null });
    pintar();
    expect(celda("Empresa c4", "Pedidos 30d")).toHaveTextContent("448");
    expect(celda("Empresa c1", "Pedidos 30d")).toHaveTextContent("0");
    expect(celda("Nombre u9 Prueba", "Pedidos 30d")).toHaveTextContent("—");
    expect(celda("Empresa c1", "Usuarios")).toHaveTextContent("1");
    expect(celda("Empresa c2", "Usuarios")).toHaveTextContent("—");
    expect(celda("Empresa c1", "MRR")).toHaveTextContent("S/ 99");
    expect(celda("Empresa c1", "Último acceso")).toHaveTextContent("hace 5 h");
  });

  it("el nombre es un enlace al Perfil 360, con el RUC chico debajo", () => {
    cambiarFila("c1", { company: { id: "c1", name: "Empresa c1", userId: "u1", cuit: "20123456789", createdAt: null } });
    pintar();
    expect(screen.getByRole("link", { name: "Empresa c1" })).toHaveAttribute("href", "/superadmin/clientes/c1");
    expect(within(filaDe("Nombre u9 Prueba")).getByRole("link", { name: "Nombre u9 Prueba" })).toHaveAttribute(
      "href",
      "/superadmin/clientes/user%3Au9",
    );
    expect(celda("Empresa c1", "Empresa")).toHaveTextContent("RUC 20123456789");
  });

  describe("menú de cada fila (DropdownMenu real de Radix)", () => {
    const abrirMenu = async (nombre: string) => {
      await userEvent.click(within(filaDe(nombre)).getByRole("button", { name: `Acciones de ${nombre}` }));
      return screen.findByRole("menu");
    };
    const opciones = (menu: HTMLElement) => within(menu).getAllByRole("menuitem").map((o) => o.textContent);

    it("kebab: Ver perfil 360 navega; Entrar como admin y Eliminar solo avisan", async () => {
      pintar();
      const menu = await abrirMenu("Empresa c2");
      expect(opciones(menu)).toEqual(expect.arrayContaining(["Ver perfil 360", "Entrar como admin", "Eliminar"]));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Entrar como admin" }));
      expect(toast).toHaveBeenLastCalledWith("Todavía no disponible");
      await abrirMenu("Empresa c2");
      await userEvent.click(await screen.findByRole("menuitem", { name: "Eliminar" }));
      expect(toast).toHaveBeenCalledTimes(2);
      expect(toast).toHaveBeenLastCalledWith("Todavía no disponible");
      // Ni abrir el menú ni elegir una opción abren la fila.
      expect(mockPush).not.toHaveBeenCalled();
      await abrirMenu("Empresa c2");
      await userEvent.click(await screen.findByRole("menuitem", { name: "Ver perfil 360" }));
      expect(mockPush).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith("/superadmin/clientes/c2");
    });

    it("kebab: Cambiar plan solo donde la ficha lo ofrece y abre su diálogo", async () => {
      cambiarFila("c1", { client: clienteAdmin("u1", { gateway: "MANUAL", subscriptionId: "s1" }) });
      pintar();
      expect(opciones(await abrirMenu("Empresa c3"))).not.toContain("Cambiar plan");
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(opciones(await abrirMenu("Empresa c1"))).toContain("Cambiar plan");
      await userEvent.click(screen.getByRole("menuitem", { name: "Cambiar plan" }));
      expect(await screen.findByRole("dialog", { name: "Cambiar plan" })).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("kebab: cerrar «Cambiar plan» deja la página usable (body sin pointer-events: none)", async () => {
      cambiarFila("c1", { client: clienteAdmin("u1", { gateway: "MANUAL", subscriptionId: "s1" }) });
      pintar();
      await abrirMenu("Empresa c1");
      await userEvent.click(screen.getByRole("menuitem", { name: "Cambiar plan" }));
      const dialogo = await screen.findByRole("dialog", { name: "Cambiar plan" });
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      // Mientras el diálogo está abierto Radix bloquea el resto de la página (así esta prueba mira algo real).
      expect(document.body.style.pointerEvents).toBe("none");
      await userEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await waitFor(() => expect(document.body.style.pointerEvents).not.toBe("none"));
      // Y se puede seguir usando: el menú vuelve a abrir.
      expect(await abrirMenu("Empresa c2")).toBeInTheDocument();
    });

    it("kebab: Suspender o Levantar suspensión según el servidor; sin empresa no está", async () => {
      cambiarFila("c3", { suspended: true });
      pintar();
      expect(opciones(await abrirMenu("Nombre u9 Prueba")).filter((t) => /Suspender|Levantar suspensión/.test(t ?? ""))).toEqual([]);
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      const c3 = opciones(await abrirMenu("Empresa c3"));
      expect(c3).toContain("Levantar suspensión");
      expect(c3).not.toContain("Suspender");
      await userEvent.click(screen.getByRole("menuitem", { name: "Levantar suspensión" }));
      expect(await screen.findByRole("dialog", { name: "Levantar suspensión" })).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      const c1 = opciones(await abrirMenu("Empresa c1"));
      expect(c1).toContain("Suspender");
      await userEvent.click(screen.getByRole("menuitem", { name: "Suspender" }));
      expect(await screen.findByRole("dialog", { name: "Suspender" })).toBeInTheDocument();
    });
  });

  it("Importar existente abre «Nueva empresa»; Dar de alta abre el alta", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Importar existente" }));
    expect(await screen.findByRole("dialog", { name: "Nueva empresa" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Nueva empresa" }), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva empresa" })).not.toBeInTheDocument());
    expect(screen.queryByTestId("alta")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dar de alta" }));
    expect(screen.getByTestId("alta")).toBeInTheDocument();
    // «Abrir la ficha» del alta lleva al Perfil 360 de la cuenta (o de su empresa) y cierra el alta.
    fireEvent.click(screen.getByRole("button", { name: "Abrir la ficha del alta" }));
    expect(mockPush).toHaveBeenCalledWith("/superadmin/clientes/user%3Au7");
    expect(screen.queryByTestId("alta")).not.toBeInTheDocument();
  });

  it("Importar existente espera la lista de usuarios (busca al dueño ahí)", () => {
    mockHooks.users = consultaCargando();
    pintar();
    expect(screen.getByRole("button", { name: "Importar existente" })).toBeDisabled();
  });

  it("Más filtros: con ?uso=fria dice (1), arranca abierto y muestra Fría", () => {
    mockQuery = "uso=fria";
    pintar();
    const boton = screen.getByRole("button", { name: /^Más filtros/ });
    expect(boton).toHaveTextContent("(1)");
    expect(boton).toHaveAttribute("aria-expanded", "true");
    expect((screen.getByRole("combobox", { name: "Uso" }) as HTMLSelectElement).value).toBe("fria");
    expect(screen.getByRole("option", { name: "Fría", selected: true })).toBeInTheDocument();
  });

  it("Más filtros: sin ninguno puesto arranca cerrado y sin número", () => {
    pintar();
    const boton = screen.getByRole("button", { name: /^Más filtros/ });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    expect(boton).not.toHaveTextContent(/\(\d\)/);
    expect(screen.queryByRole("combobox", { name: "Uso" })).not.toBeInTheDocument();
  });
});

/** Vuelve a pintar desde cero con otra URL y, si se pide, otro valor del interruptor de los datos de ejemplo. */
function cleanupYPintar(query: string, ejemplos?: string) {
  cleanup();
  mockQuery = query;
  if (ejemplos !== undefined) process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = ejemplos;
  pintar();
}
