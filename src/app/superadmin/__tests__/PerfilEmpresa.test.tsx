/**
 * Tests: el Perfil 360 en página propia (FEAT-37 T6-2a, `/superadmin/clientes/[id]`) — la página abre la ficha por la
 * clave de la ruta (decodificada), la pinta en el acto con lo que ya está en la caché de la lista mientras llega la del
 * servidor, y la reparte en la cabecera (con las acciones de hoy, siempre a la vista), los KPIs y las 12 pestañas del
 * mockup, con la pestaña en la URL. Lo que Powip no tiene va con «Datos de ejemplo» y desaparece con
 * `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS=off`. Las pruebas de «ficha», de «bajas», de «integraciones» y de «señales» son las del
 * cajón de Clientes (que ya no existe) con el mismo nombre y las mismas aserciones; cambia solo cómo se abre y en qué
 * pestaña se busca. La pestaña sigue a `?pestana=` aunque la página ya esté abierta. Datos inventados.
 */
import { fireEvent, render, screen, within, type RenderResult } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { formatSoles } from "@/features/panel-control/shared/utils/format";
import type { AdminClient, AdminInsights, ChannelOption, CompanyProfile, InsightsRow } from "@/lib/superadmin/types";
import type { ClavePestaña } from "@/lib/superadmin/perfil";
import { PerfilEmpresa } from "../_components/PerfilEmpresa";
import SuperadminPerfilPage from "../clientes/[id]/page";
import {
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
let mockId = "c1";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => `/superadmin/clientes/${mockId}`,
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
  useParams: () => ({ id: mockId }),
}));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", user: { email: "x" } } }) }));
jest.mock("@/services/companyService", () => ({ createCompany: jest.fn() }));
// Lo que la caché de React Query tiene de las listas de Clientes (`["superadmin", "insights", …]`).
let mockCache: [readonly unknown[], unknown][] = [];
// Las vistas previas de los diálogos (D5-6) se prueban en cada diálogo; acá quedan sin respuesta.
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn(), getQueriesData: () => mockCache }),
  keepPreviousData: undefined,
  useQuery: () => ({ data: undefined, isFetching: false, isError: false, isPlaceholderData: false, refetch: jest.fn() }),
}));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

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
const mockCobrosFlow = jest.fn();
const PAGO_UNICO = [{ date: "2026-11-25T10:00:00", concept: "PLAN", amount: 99, status: "PAID", method: "flow" }];
let mockPagosFicha: unknown[] = PAGO_UNICO;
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
  // T5-4: el contenido de las piezas de ventas se prueba en OperacionFicha.test.tsx; acá, cuándo se piden (y los KPIs).
  useCompanyProfile: (companyId: string | null) => {
    mockPerfil(companyId);
    return mockHooks.perfil ?? { data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() };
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
  // «Cobros de Flow» se prueba en CobrosFlowFicha.test.tsx; acá, que se pide con el dueño.
  useCobrosFlow: (userId: string | null) => {
    mockCobrosFlow(userId);
    return { data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
}));

// FEAT-38: la sección de partners de la pestaña «Integraciones». Su contenido se prueba en PartnersFicha.test.tsx; acá,
// dónde aparece y con qué empresa la pide.
const mockConexiones = jest.fn();
jest.mock("@/hooks/usePartnerConnections", () => ({
  useAdminPartnerConnections: (companyId: string | null) => {
    mockConexiones(companyId);
    return { data: [], isError: false, refetch: jest.fn() };
  },
}));

// T5-7: la ficha. Sin una respuesta propia (`mockHooks.ficha`), muestra lo que la página le pasa de la caché de la lista
// (la fila conocida), como hace el hook con `placeholderData`.
jest.mock("@/hooks/useSuperadminListas", () => ({
  useClienteFicha: (key: string | null, conocida: unknown) => {
    mockFicha(key);
    if (mockHooks.ficha) return mockHooks.ficha;
    return { data: key ? conocida : undefined, isPending: !conocida, isError: false, isFetching: false, error: null, refetch: jest.fn() };
  },
}));

const PERFIL: CompanyProfile = {
  companyId: "c1",
  generatedAt: "2026-12-02T15:00:00.000Z",
  window: { from: "2026-11-03", to: "2026-12-02", days: 30 },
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
  couriers: [{ key: "olva", label: "Olva Courier", orders: 30, delivered: 20, rejected: 10, deliveryRate: 0.6667 }],
  topSkus: [{ sku: "SKU-POLO-M", name: "Polo de prueba", units: 50, amount: 2500 }],
  skusSold: 13,
};

const SIN_EMPRESA = "Esta cuenta todavía no tiene empresa: no hay operación que mostrar.";

/**
 * La base, como en Clientes: u9 paga sin empresa (S/ 129), c1 paga (S/ 99), c2 está en mora, c3 se fue y está exenta, c4
 * nunca pagó.
 */
function base(): AdminInsights {
  const u9 = clienteAdmin("u9", { mrr: 129 });
  return insights({
    rows: [
      fila("user:u9", { client: u9, state: "PAYING", paidWithoutCompany: true }),
      fila("c1", { owner: usuario("u1", { companyId: "c1" }), client: clienteAdmin("u1") }),
      fila("c2", { owner: usuario("u2", { companyId: "c2" }), client: clienteAdmin("u2", { state: "OVERDUE", mrr: 0 }), state: "OVERDUE" }),
      fila("c3", { owner: usuario("u3", { companyId: "c3" }), client: clienteAdmin("u3", { state: "LOST", mrr: 0 }), state: "LOST", exempt: true }),
      fila("c4", { owner: usuario("u4", { companyId: "c4" }), client: null, state: "NEVER_PAID" }),
    ],
    filterCounts: conteos({ todos: 5, pagan: 2, mora: 1, "se-fueron": 1, "sin-plan": 1, "sin-empresa": 1, "sin-canal": 4, exentas: 1 }),
  });
}

let data: AdminInsights;
const conMeta = () => ({ ...data, meta: { page: 1, page_size: 25, total: data.rows.length } });
/** La página de Clientes que ya se leyó queda en la caché: la ficha se arma con ella mientras llega la del servidor. */
const publicar = () => {
  mockCache = [[["superadmin", "insights", "pagina", { page: 1 }], conMeta()]];
};
const cambiarFila = (key: string, cambio: Partial<InsightsRow>) => {
  data = { ...data, rows: data.rows.map((r) => (r.key === key ? { ...r, ...cambio } : r)) };
  publicar();
};
const cambiarCliente = (key: string, cambio: Partial<AdminClient>) => {
  const actual = data.rows.find((r) => r.key === key)!;
  cambiarFila(key, { client: { ...(actual.client ?? clienteAdmin(actual.ownerId ?? key)), ...cambio } });
};

const EJEMPLOS_ORIGINAL = process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;

beforeEach(() => {
  mockQuery = "";
  mockId = "c1";
  window.sessionStorage.clear();
  mockReplace.mockClear();
  mockPayments.mockReset();
  mockPerfil.mockReset();
  mockComprobantes.mockReset();
  mockFicha.mockReset();
  mockActivacion.mockReset();
  mockFacturasCliente.mockReset();
  mockAvisosCliente.mockReset();
  mockCobrosFlow.mockReset();
  (toast as unknown as jest.Mock).mockClear();
  (toast.error as jest.Mock).mockClear();
  mockPagosFicha = PAGO_UNICO;
  delete mockHooks.ficha;
  delete mockHooks.perfil;
  data = base();
  publicar();
  mockHooks.clients = consultaOk({ acquisitionChannels: CANALES });
  mockHooks.companies = consultaOk([
    { id: "c1", name: "Empresa c1", userId: "u-c1", stores: [], phone: "011111111", billingEmail: "facturas-c1@ejemplo.test" },
    { id: "c2", name: "Empresa c2", userId: "u-c2", stores: [] },
  ]);
  mockHooks.users = consultaOk([usuario("u1")]);
});

afterEach(() => {
  if (EJEMPLOS_ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
  else process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = EJEMPLOS_ORIGINAL;
});

const pagina = () => (
  <TooltipProvider>
    <SuperadminPerfilPage />
  </TooltipProvider>
);
let vista: RenderResult;
/** El Perfil 360 de una fila, como lo abre la ruta: `/superadmin/clientes/<clave escapada>[?pestana=…]`. */
const pintarPerfil = (key: string, pestana?: string) => {
  mockId = encodeURIComponent(key);
  mockQuery = pestana ? `pestana=${pestana}` : "";
  vista = render(pagina());
  return perfil();
};
const perfil = () => screen.getByRole("region", { name: "Perfil 360" });
/** Una fila suelta (sin la página): las pruebas de una cuenta sin dueño. */
const pintarSuelto = (row: InsightsRow, pestañaInicial?: ClavePestaña) =>
  render(
    <TooltipProvider>
      <PerfilEmpresa row={row} clients={null} now={NOW} empresasDelDueño={[]} pestañaInicial={pestañaInicial} />
    </TooltipProvider>,
  );
const irA = async (pestaña: string) => {
  await userEvent.click(screen.getByRole("tab", { name: pestaña }));
};

describe("la página", () => {
  it("abre por la clave de la ruta, decodificada", () => {
    mockId = "user%3Au9";
    render(pagina());
    expect(mockFicha).toHaveBeenLastCalledWith("user:u9");
    expect(within(perfil()).getByRole("heading", { level: 2, name: "Nombre u9 Prueba" })).toBeInTheDocument();
  });

  it("cabecera con nombre, estado, usuarios y «Volver a Empresas»", () => {
    const ficha = pintarPerfil("c1");
    expect(within(ficha).getByRole("heading", { level: 2, name: "Empresa c1" })).toBeInTheDocument();
    expect(within(ficha).getByText("Activo")).toBeInTheDocument();
    expect(within(ficha).getByText("Basic")).toBeInTheDocument();
    expect(within(ficha).getByText("1 usuario")).toBeInTheDocument();
    expect(within(ficha).getByRole("link", { name: "Volver a Empresas" })).toHaveAttribute("href", "/superadmin/clientes");
  });

  describe("«Volver a Empresas» vuelve a la lista de la que se vino", () => {
    const CLAVE = "sa:ultimaListaEmpresas";

    it("con la lista filtrada que Empresas dejó guardada, el enlace apunta a ella", () => {
      window.sessionStorage.setItem(CLAVE, "/superadmin/clientes?filtro=mora&pagina=3");
      const ficha = pintarPerfil("c1");
      expect(within(ficha).getByRole("link", { name: "Volver a Empresas" })).toHaveAttribute(
        "href",
        "/superadmin/clientes?filtro=mora&pagina=3",
      );
    });

    it.each([
      ["otro sitio", "https://otro.example/superadmin/clientes?filtro=mora"],
      ["otra ruta del superadmin", "/superadmin/ingresos"],
      ["un perfil", "/superadmin/clientes/c2?pestana=pagos"],
      ["una ruta que solo empieza igual", "/superadmin/clientesXYZ?filtro=mora"],
      ["un enlace viejo a la ficha", "/superadmin/clientes?ficha=c2"],
      ["texto cualquiera", "basura"],
    ])("si lo guardado es basura (%s), vuelve a la lista sin filtros", (_nombre, guardado) => {
      window.sessionStorage.setItem(CLAVE, guardado);
      const ficha = pintarPerfil("c1");
      expect(within(ficha).getByRole("link", { name: "Volver a Empresas" })).toHaveAttribute("href", "/superadmin/clientes");
    });

    it("si el navegador no deja leer el almacenamiento, vuelve a la lista sin filtros", () => {
      const leer = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("bloqueado");
      });
      try {
        const ficha = pintarPerfil("c1");
        expect(within(ficha).getByRole("link", { name: "Volver a Empresas" })).toHaveAttribute("href", "/superadmin/clientes");
      } finally {
        leer.mockRestore();
      }
    });

    it("también desde la ficha que no se pudo leer (404)", () => {
      window.sessionStorage.setItem(CLAVE, "/superadmin/clientes?q=ropa&orden=mrr&dir=desc");
      mockHooks.ficha = consultaCaida(404);
      const ficha = pintarPerfil("no-existe");
      expect(within(ficha).getByRole("link", { name: "Volver a Empresas" })).toHaveAttribute(
        "href",
        "/superadmin/clientes?q=ropa&orden=mrr&dir=desc",
      );
    });
  });

  it("las 12 pestañas del mockup, Salud primero", () => {
    pintarPerfil("c1");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Salud",
      "Ventas & GMV",
      "Pedidos",
      "Productos & SKUs",
      "Facturación",
      "Pagos & Recaudos",
      "Envíos & Couriers",
      "Integraciones & Upsell",
      "Suscripción",
      "Usuarios",
      "Soporte",
      "Actividad",
    ]);
    expect(screen.getByRole("tab", { name: "Salud" })).toHaveAttribute("aria-selected", "true");
  });

  it("?pestana= abre esa pestaña y una desconocida abre Salud", () => {
    pintarPerfil("c1", "suscripcion");
    expect(screen.getByRole("tab", { name: "Suscripción" })).toHaveAttribute("aria-selected", "true");
    expect(within(perfil()).getByRole("region", { name: "Suscripción" })).toBeInTheDocument();
    vista.unmount();
    pintarPerfil("c1", "otra");
    expect(screen.getByRole("tab", { name: "Salud" })).toHaveAttribute("aria-selected", "true");
  });

  it("cambiar de pestaña deja la URL", async () => {
    pintarPerfil("c1");
    await irA("Pedidos");
    expect(mockReplace).toHaveBeenCalledWith("/superadmin/clientes/c1?pestana=pedidos", { scroll: false });
    expect(screen.getByRole("tab", { name: "Pedidos" })).toHaveAttribute("aria-selected", "true");
  });

  it("con la página abierta, la pestaña sigue a ?pestana= cuando la URL cambia (la campana y el buscador reabren el mismo perfil)", async () => {
    pintarPerfil("c1");
    expect(screen.getByRole("tab", { name: "Salud" })).toHaveAttribute("aria-selected", "true");

    mockQuery = "pestana=suscripcion";
    vista.rerender(pagina());
    expect(screen.getByRole("tab", { name: "Suscripción" })).toHaveAttribute("aria-selected", "true");
    expect(within(perfil()).getByRole("region", { name: "Suscripción" })).toBeInTheDocument();

    // Una pestaña desconocida o ninguna es «Salud».
    mockQuery = "pestana=otra";
    vista.rerender(pagina());
    expect(screen.getByRole("tab", { name: "Salud" })).toHaveAttribute("aria-selected", "true");
    mockQuery = "pestana=pedidos";
    vista.rerender(pagina());
    expect(screen.getByRole("tab", { name: "Pedidos" })).toHaveAttribute("aria-selected", "true");
    mockQuery = "";
    vista.rerender(pagina());
    expect(screen.getByRole("tab", { name: "Salud" })).toHaveAttribute("aria-selected", "true");

    // Un clic en una pestaña se queda aunque la URL todavía no haya llegado, y el eco de la URL no la cambia.
    await irA("Usuarios");
    expect(screen.getByRole("tab", { name: "Usuarios" })).toHaveAttribute("aria-selected", "true");
    mockQuery = "pestana=usuarios";
    vista.rerender(pagina());
    expect(screen.getByRole("tab", { name: "Usuarios" })).toHaveAttribute("aria-selected", "true");
  });

  it("MRR: sin cobro (S/ 0) o sin plan dice «—», como la lista de Empresas", () => {
    const enMora = pintarPerfil("c2");
    expect(within(enMora).getByRole("region", { name: "MRR" })).toHaveTextContent("—");
    expect(within(enMora).getByRole("region", { name: "MRR" })).not.toHaveTextContent("S/ 0");
    vista.unmount();
    const sinPlan = pintarPerfil("c4");
    expect(within(sinPlan).getByRole("region", { name: "MRR" })).toHaveTextContent("—");
  });

  it("KPIs reales y LTV de ejemplo", () => {
    mockHooks.perfil = consultaOk(PERFIL);
    const ficha = pintarPerfil("c1");
    expect(within(ficha).getByRole("region", { name: "MRR" })).toHaveTextContent(formatSoles(99));
    expect(within(ficha).getByRole("region", { name: "GMV 30d" })).toHaveTextContent(formatSoles(PERFIL.gmv));
    expect(within(ficha).getByRole("region", { name: "Pedidos 30d" })).toHaveTextContent("80");
    expect(within(ficha).getByRole("region", { name: "Ticket prom." })).toHaveTextContent("S/ 57.50");
    expect(within(ficha).getByRole("region", { name: "LTV" })).toHaveTextContent("Datos de ejemplo");
    expect(within(ficha).getByRole("region", { name: "GMV 30d" })).not.toHaveTextContent("Datos de ejemplo");
  });

  it("las acciones de hoy se ven en cualquier pestaña", () => {
    cambiarCliente("c1", { gateway: "MANUAL", subscriptionId: "s1" });
    const ficha = pintarPerfil("c1", "soporte");
    expect(screen.getByRole("tab", { name: "Soporte" })).toHaveAttribute("aria-selected", "true");
    for (const nombre of [
      "Registrar pago",
      "Extender",
      "Cambiar plan",
      "Agregar add-on",
      "Dar de baja",
      "Cortar ahora",
      "Eximir",
      "Suspender",
      "Reenviar link",
    ]) {
      expect(within(ficha).getByRole("button", { name: nombre })).toBeInTheDocument();
    }
  });

  it("«Entrar como admin» solo avisa", async () => {
    pintarPerfil("c1");
    await userEvent.click(screen.getByRole("button", { name: "Entrar como admin" }));
    expect(toast).toHaveBeenCalledWith("Todavía no disponible");
  });

  it("sin empresa no pide la operación", async () => {
    const ficha = pintarPerfil(data.rows[0].key);
    expect(data.rows[0].companyId).toBeNull();
    expect(within(ficha).getByRole("region", { name: "GMV 30d" })).toHaveTextContent("—");
    await irA("Ventas & GMV");
    expect(within(ficha).getByText(SIN_EMPRESA)).toBeInTheDocument();
    await irA("Facturación");
    expect(within(ficha).getByText(SIN_EMPRESA)).toBeInTheDocument();
    expect(mockPerfil).not.toHaveBeenCalled();
    expect(mockComprobantes).not.toHaveBeenCalled();
  });

  it("Productos & SKUs: top SKU real y catálogo de ejemplo", () => {
    mockHooks.perfil = consultaOk(PERFIL);
    const ficha = pintarPerfil("c1", "productos");
    expect(within(within(ficha).getByRole("table", { name: "Productos más vendidos" })).getByText("SKU-POLO-M")).toBeInTheDocument();
    expect(within(within(ficha).getByRole("region", { name: "Catálogo" })).getByText("Datos de ejemplo")).toBeInTheDocument();
    expect(within(ficha).getByRole("region", { name: "Productos más vendidos" })).not.toHaveTextContent("Datos de ejemplo");
  });

  it("Pedidos de ejemplo sin clientes finales", () => {
    const ficha = pintarPerfil("c1", "pedidos");
    const pedidos = within(within(ficha).getByRole("region", { name: "Últimos pedidos" }));
    expect(pedidos.getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Pedido", "Monto", "Estado", "Courier"]);
    expect(pedidos.queryByRole("columnheader", { name: "Cliente" })).not.toBeInTheDocument();
    expect(pedidos.getByText("Datos de ejemplo")).toBeInTheDocument();
  });

  it("los bloques reales no llevan «Datos de ejemplo»", async () => {
    mockHooks.perfil = consultaOk(PERFIL);
    const ficha = pintarPerfil("c1");
    for (const region of ["Uso (30 días)", "Datos y contacto", "Acciones", "MRR", "GMV 30d"]) {
      expect(within(ficha).getByRole("region", { name: region })).not.toHaveTextContent("Datos de ejemplo");
    }
    await irA("Ventas & GMV");
    expect(within(ficha).getByRole("region", { name: "Ventas (30 días)" })).not.toHaveTextContent("Datos de ejemplo");
    await irA("Pagos & Recaudos");
    expect(within(ficha).getByRole("region", { name: "Contra entrega (COD)" })).not.toHaveTextContent("Datos de ejemplo");
  });

  it("con EJEMPLOS=off no queda ninguna insignia y lo real sigue", async () => {
    process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = "off";
    mockHooks.perfil = consultaOk(PERFIL);
    const ficha = pintarPerfil("c1");
    expect(within(ficha).queryAllByText("Datos de ejemplo")).toHaveLength(0);
    expect(within(ficha).getByRole("region", { name: "Uso (30 días)" })).toBeInTheDocument();
    expect(within(ficha).queryByRole("region", { name: "LTV" })).not.toBeInTheDocument();
    await irA("Soporte");
    expect(within(ficha).getByText("Próximamente")).toBeInTheDocument();
    // En ninguna pestaña queda un bloque de ejemplo, y los reales se ven.
    for (const pestaña of ["Ventas & GMV", "Pedidos", "Productos & SKUs", "Pagos & Recaudos", "Suscripción"]) {
      await irA(pestaña);
      expect(within(ficha).queryAllByText("Datos de ejemplo")).toHaveLength(0);
    }
    await irA("Ventas & GMV");
    expect(within(ficha).getByRole("region", { name: "Ventas (30 días)" })).toBeInTheDocument();
  });
});

describe("ficha", () => {
  it("se abre con los pagos del dueño, los datos de la empresa completa y deja copiar el contacto", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const ficha = pintarPerfil("c1");
    expect(within(ficha).getByRole("heading", { name: "Empresa c1" })).toBeInTheDocument();
    expect(mockFicha).toHaveBeenLastCalledWith("c1");
    expect(within(ficha).getByText("011111111")).toBeInTheDocument();
    expect(within(ficha).getByText("facturas-c1@ejemplo.test")).toBeInTheDocument();
    fireEvent.click(within(ficha).getByRole("button", { name: "Copiar contacto" }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("u1@correo.test"));
    await irA("Suscripción");
    expect(mockPayments).toHaveBeenLastCalledWith("u1", 1);
    expect(within(ficha).getByText("Plan")).toBeInTheDocument();
    await irA("Ventas & GMV");
    expect(within(ficha).getByRole("heading", { name: "Tiendas y canales" })).toBeInTheDocument();
  });

  it("sin la empresa completa no muestra tiendas ni cuestionario y el resto sigue", async () => {
    mockHooks.companies = consultaCargando();
    const ficha = pintarPerfil("c1");
    expect(within(ficha).queryByRole("heading", { name: "Cuestionario" })).not.toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Copiar contacto" })).toBeInTheDocument();
    await irA("Ventas & GMV");
    expect(within(ficha).queryByRole("heading", { name: "Tiendas y canales" })).not.toBeInTheDocument();
  });

  it("el acceso a la app es el que manda el backend", async () => {
    cambiarFila("c1", { access: "Bloqueado" });
    const ficha = pintarPerfil("c1");
    await irA("Suscripción");
    expect(within(ficha).getByText("Acceso a la app").closest("div")).toHaveTextContent("Bloqueado");
  });

  it.each(["FLOW", "SHOPIFY"])("un cobro %s en curso se muestra como cobro automático", async (gateway) => {
    cambiarCliente("c1", { gateway, chargeInProgress: true });
    const ficha = pintarPerfil("c1");
    await irA("Suscripción");
    expect(within(ficha).getByText("en curso (cobro automático)")).toBeInTheDocument();
  });

  it("la ficha abierta muestra el vencimiento nuevo sin cerrarse", async () => {
    pintarPerfil("c1");
    await irA("Suscripción");
    expect(within(perfil()).getByText(/24-12-2026/)).toBeInTheDocument();
    cambiarCliente("c1", { startDate: "2026-12-25", endDate: "2027-01-11" });
    vista.rerender(pagina());
    expect(within(perfil()).getByText(/11-01-2027/)).toBeInTheDocument();
  });

  it("T5-4: Ventas & GMV pide la operación de su empresa", async () => {
    expect(mockPerfil).not.toHaveBeenCalled();
    expect(mockComprobantes).not.toHaveBeenCalled();
    const ficha = pintarPerfil("c1");
    await irA("Ventas & GMV");
    const ventas = within(ficha).getByRole("region", { name: "Ventas (30 días)" });
    expect(within(ventas).getByText("Cargando las ventas…")).toBeInTheDocument();
    expect(mockPerfil).toHaveBeenLastCalledWith("c1");
    // Los comprobantes se piden al abrir su pestaña.
    expect(mockComprobantes).not.toHaveBeenCalled();
    await irA("Facturación");
    const sunat = within(ficha).getByRole("region", { name: "Comprobantes SUNAT" });
    expect(within(sunat).getByText("Cargando los comprobantes…")).toBeInTheDocument();
    expect(mockComprobantes).toHaveBeenLastCalledWith("c1");
  });

  it("T5-3: «Activación» va antes de «Acciones» y se pide con la ficha abierta, para su dueño", () => {
    expect(mockActivacion).not.toHaveBeenCalled();
    const ficha = pintarPerfil("c1");
    const activacion = within(ficha).getByRole("region", { name: "Activación" });
    const acciones = within(ficha).getByRole("region", { name: "Acciones" });
    expect(activacion.compareDocumentPosition(acciones) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(activacion).getByText("Cargando…")).toBeInTheDocument();
    expect(mockActivacion).toHaveBeenLastCalledWith("u1");
  });

  it("T5-3: una ficha sin dueño no muestra «Activación» ni la pide", () => {
    pintarSuelto(fila("c1", { ownerId: null, client: clienteAdmin("u1") }));
    expect(screen.queryByRole("region", { name: "Activación" })).not.toBeInTheDocument();
    expect(mockActivacion).not.toHaveBeenCalled();
  });

  it("T5-5: «Facturación» y «Avisos de cobro» van después de «Pagos» y se piden con la ficha abierta, para su dueño", async () => {
    const ficha = pintarPerfil("c1");
    expect(mockFacturasCliente).not.toHaveBeenCalled();
    expect(mockAvisosCliente).not.toHaveBeenCalled();
    await irA("Suscripción");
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
    pintarSuelto(fila("c1", { ownerId: null, client: clienteAdmin("u1") }), "suscripcion");
    expect(screen.queryByRole("region", { name: "Facturación" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Avisos de cobro" })).not.toBeInTheDocument();
    expect(mockFacturasCliente).not.toHaveBeenCalled();
    expect(mockAvisosCliente).not.toHaveBeenCalled();
  });

  it("No cobrar: «Cobros de Flow» va en Suscripción y se pide para el dueño, también en una fila sin empresa", async () => {
    const ficha = pintarPerfil(data.rows[0].key);
    expect(mockCobrosFlow).not.toHaveBeenCalled();
    await irA("Suscripción");
    const cobros = within(ficha).getByRole("region", { name: "Cobros de Flow" });
    expect(within(cobros).getByText("Cargando cobros de Flow…")).toBeInTheDocument();
    expect(mockCobrosFlow).toHaveBeenLastCalledWith(data.rows[0].ownerId);
  });

  it("No cobrar: una ficha sin dueño no muestra «Cobros de Flow» ni los pide", () => {
    pintarSuelto(fila("c1", { ownerId: null, client: clienteAdmin("u1") }), "suscripcion");
    expect(screen.queryByRole("region", { name: "Cobros de Flow" })).not.toBeInTheDocument();
    expect(mockCobrosFlow).not.toHaveBeenCalled();
  });

  it("T5-4: una fila sin empresa no muestra «Operación» ni la pide", async () => {
    const ficha = pintarPerfil(data.rows[0].key);
    await irA("Ventas & GMV");
    expect(within(ficha).queryByRole("region", { name: "Ventas (30 días)" })).not.toBeInTheDocument();
    expect(mockPerfil).not.toHaveBeenCalled();
  });

  it("con la fila en la caché de la lista se pinta en el acto mientras llega la del servidor", () => {
    pintarPerfil("c2");
    expect(mockFicha).toHaveBeenLastCalledWith("c2");
    expect(within(perfil()).getByRole("heading", { name: "Empresa c2" })).toBeInTheDocument();
  });

  describe("T5-7: la ficha se lee por su clave (admin/insights/{key})", () => {
    it("un cliente que no está en la página se pide por su clave y se pinta lo que manda el servidor", () => {
      mockHooks.ficha = consultaOk({ ...conMeta(), row: fila("c9", { owner: usuario("u9b", { companyId: "c9" }) }), ownerCompanies: [] });
      pintarPerfil("c9");
      expect(mockFicha).toHaveBeenLastCalledWith("c9");
      expect(within(perfil()).getByRole("heading", { name: "Empresa c9" })).toBeInTheDocument();
    });

    it("mientras llega (y no está en la página) dice que está cargando", () => {
      mockHooks.ficha = consultaCargando();
      pintarPerfil("c9");
      expect(within(perfil()).getByRole("heading", { name: "Cargando la ficha…" })).toBeInTheDocument();
    });

    it("404: «No existe ese cliente», sin reintentar, con «Volver a Empresas»", () => {
      mockHooks.ficha = consultaCaida(404);
      const ficha = pintarPerfil("no-existe");
      expect(within(ficha).getByRole("heading", { name: "No existe ese cliente" })).toBeInTheDocument();
      expect(within(ficha).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
      expect(within(ficha).getByRole("link", { name: "Volver a Empresas" })).toHaveAttribute("href", "/superadmin/clientes");
    });

    it("503: la franja dice que no se pudo leer empresas y deja reintentar", () => {
      const caida = consultaCaida(503);
      mockHooks.ficha = caida;
      const ficha = pintarPerfil("c9");
      expect(within(ficha).getByText("No se pudo leer empresas: la ficha de esta empresa no se puede armar ahora.")).toBeInTheDocument();
      fireEvent.click(within(ficha).getByRole("button", { name: "Reintentar" }));
      expect(caida.refetch).toHaveBeenCalledTimes(1);
    });

    it("sin permiso lo dice, sin reintentar", () => {
      mockHooks.ficha = consultaCaida(403);
      pintarPerfil("c9");
      expect(within(perfil()).getByRole("heading", { name: "Tu cuenta no tiene permiso para ver este cliente" })).toBeInTheDocument();
      expect(within(perfil()).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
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
      fireEvent.click(within(pintarPerfil("c1")).getByRole("button", { name: "Cortar ahora" }));
      const dialogo = screen.getByRole("dialog", { name: "Cortar ahora" });
      const select = within(dialogo).getByLabelText("Empresa");
      expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Elegí la empresa", "Empresa c1", "Otra del dueño"]);
    });
  });

  it("ofrece las acciones según la pasarela", async () => {
    const addOns = [
      { code: "ia", name: "Asistente IA", amount: 30, endDate: null, manual: false },
      { code: "web", name: "Tienda web", amount: 0, endDate: "2027-01-10", manual: true },
    ];
    cambiarCliente("c1", { subscriptionId: "s1", addOns });
    cambiarCliente("c2", { gateway: "MANUAL", subscriptionId: "s2", addOns });
    let ficha = pintarPerfil("c1");
    expect(within(ficha).getByRole("button", { name: "Agregar add-on" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cambiar plan" })).toBeInTheDocument();
    expect(within(ficha).queryByRole("button", { name: "Registrar pago" })).not.toBeInTheDocument();
    await irA("Suscripción");
    expect(within(ficha).getByRole("button", { name: "Quitar Tienda web" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Quitar Asistente IA" })).toBeInTheDocument();
    vista.unmount();
    ficha = pintarPerfil("c2");
    for (const nombre of ["Registrar pago", "Extender", "Cambiar plan", "Agregar add-on"]) {
      expect(within(ficha).getByRole("button", { name: nombre })).toBeInTheDocument();
    }
  });

  it("otra pasarela no ofrece cambiar el plan y sigue regalando add-ons; «Se fue» tampoco cambia el plan", () => {
    cambiarCliente("c1", { gateway: "MERCADOPAGO", subscriptionId: "s1" });
    cambiarCliente("c3", { subscriptionId: "s3" });
    let ficha = pintarPerfil("c1");
    expect(within(ficha).queryByRole("button", { name: "Cambiar plan" })).not.toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Regalar add-on" })).toBeInTheDocument();
    vista.unmount();
    ficha = pintarPerfil("c3");
    expect(within(ficha).getByRole("button", { name: "Agregar add-on" })).toBeInTheDocument();
    expect(within(ficha).queryByRole("button", { name: "Cambiar plan" })).not.toBeInTheDocument();
  });

  it("con una bajada de plan programada en Flow la ficha lo dice y deja deshacerla", () => {
    cambiarCliente("c1", { subscriptionId: "s1", pendingPlan: "Starter", nextChargeDate: "2026-12-25" });
    Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => "00000000-0000-4000-8000-000000000002" });
    const ficha = pintarPerfil("c1");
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
      const ficha = pintarPerfil("c2");
      jest.setSystemTime(new Date("2026-12-10T15:00:00Z"));
      fireEvent.click(within(ficha).getByRole("button", { name: "Registrar pago" }));
      expect(screen.getByLabelText("Fecha del pago")).toHaveValue("2026-12-10");
    } finally {
      jest.useRealTimers();
    }
  });

  it("muestra el canal (con la lista de `admin/clients`) y deja cambiarlo", async () => {
    cambiarCliente("c1", { acquisitionChannel: "REFERRAL_PARTNER", acquisitionPartnerCode: "PARTNER-1" });
    let ficha = pintarPerfil("c1", "suscripcion");
    expect(within(ficha).getByText("Referido / Partner · código PARTNER-1")).toBeInTheDocument();
    fireEvent.click(within(ficha).getByRole("button", { name: "Cambiar" }));
    const dialogo = screen.getByRole("dialog", { name: "Canal de adquisición" });
    expect(within(dialogo).getByRole("radio", { name: "Referido / Partner" })).toBeChecked();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    vista.unmount();
    ficha = pintarPerfil("user:u9");
    await irA("Suscripción");
    expect(within(ficha).getByText("Canal de adquisición").closest("div")).toHaveTextContent("Sin canal");
    expect(within(ficha).getByRole("button", { name: "Cambiar" })).toBeInTheDocument();
  });

  it("sin dueño no hay botón para cambiar el canal", () => {
    pintarSuelto(fila("c1", { ownerId: null, client: clienteAdmin("u1") }), "suscripcion");
    expect(screen.getByText("Canal de adquisición")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cambiar" })).not.toBeInTheDocument();
  });

  it("T5-7: los pagos de la ficha se piden de a 10 al servidor, página por página, con su total", async () => {
    mockPagosFicha = Array.from({ length: 12 }, (_, i) => ({ date: `2026-${String(i + 1).padStart(2, "0")}-05T10:00:00`, concept: "PLAN", amount: 99, status: "PAID", method: "flow" }));
    const ficha = pintarPerfil("c1");
    await irA("Suscripción");
    const pagos = () => within(within(ficha).getByRole("table", { name: "Pagos del cliente" })).getAllByRole("row").slice(1);
    expect(mockPayments).toHaveBeenLastCalledWith("u1", 1);
    expect(pagos()).toHaveLength(10);
    expect(within(ficha).getByText("Mostrando 1 - 10 de 12 pagos")).toBeInTheDocument();
    fireEvent.click(within(ficha).getByRole("button", { name: /Siguiente/ }));
    expect(mockPayments).toHaveBeenLastCalledWith("u1", 2);
    expect(pagos()).toHaveLength(2);
    expect(within(ficha).getByText("Mostrando 11 - 12 de 12 pagos")).toBeInTheDocument();
  });

  it("T5-7: con un solo pago no hay paginador de pagos", async () => {
    const ficha = pintarPerfil("c1");
    await irA("Suscripción");
    expect(within(ficha).queryByText(/de 1 pagos/)).not.toBeInTheDocument();
  });
});

describe("bajas desde la ficha (obedece `cancelScheduled` del backend)", () => {
  const BAJA = { cancelRequestedAt: "2026-12-01T10:00:00", cancelReason: "Se va", canUndoCancel: true };
  const conBaja = (key: string, cambio: Partial<AdminClient> = {}) => {
    cambiarCliente(key, { subscriptionId: `s-${key}`, ...BAJA, ...cambio });
    cambiarFila(key, { cancelScheduled: true });
  };

  it("en una manual con baja deja deshacer y cortar, y dice hasta cuándo; no ofrece cobrar ni cambiar", () => {
    conBaja("c1", { gateway: "MANUAL" });
    const ficha = pintarPerfil("c1");
    for (const nombre of ["Registrar pago", "Extender", "Cambiar plan", "Dar de baja", "Agregar add-on"]) {
      expect(within(ficha).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
    }
    expect(within(ficha).getByText("Baja programada para el 24-12-2026 · Se va")).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Deshacer baja" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cortar ahora" })).toBeInTheDocument();
  });

  it("en Flow no hay «Deshacer baja» aunque el backend diga canUndoCancel, y se dice que Flow no lo permite", () => {
    conBaja("c1", { gateway: "FLOW" });
    const ficha = pintarPerfil("c1");
    expect(within(ficha).queryByRole("button", { name: "Deshacer baja" })).not.toBeInTheDocument();
    expect(within(ficha).getByText("Flow no permite deshacer una baja: para volver, el cliente se pasa a Flow de nuevo")).toBeInTheDocument();
  });

  it("con `cancelRequestedAt` lleno pero sin `cancelScheduled` (cortada sin pagar) no muestra nada de la baja", () => {
    cambiarCliente("c2", { state: "NEVER_PAID", gateway: "MANUAL", subscriptionId: "s2", ...BAJA });
    cambiarFila("c2", { state: "NEVER_PAID", cancelScheduled: false });
    const ficha = pintarPerfil("c2");
    expect(within(ficha).queryByText(/Baja programada para el/)).not.toBeInTheDocument();
    for (const nombre of ["Cortar ahora", "Dar de baja", "Cambiar plan", "Deshacer baja"]) {
      expect(within(ficha).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
    }
  });

  it("sin baja se ofrece «Dar de baja» y «Cortar ahora»; sin empresa no se puede cortar", () => {
    cambiarCliente("c1", { subscriptionId: "s1" });
    cambiarCliente("user:u9", { gateway: "MANUAL", subscriptionId: "s9" });
    let ficha = pintarPerfil("c1");
    expect(within(ficha).getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
    expect(within(ficha).getByRole("button", { name: "Cortar ahora" })).toBeInTheDocument();
    vista.unmount();
    ficha = pintarPerfil("user:u9");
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
    fireEvent.click(within(pintarPerfil("c1")).getByRole("button", { name: "Cortar ahora" }));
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
    fireEvent.click(within(pintarPerfil("c1")).getByRole("button", { name: "Dar de baja" }));
    expect(screen.getByRole("heading", { name: "Dar de baja" })).toBeInTheDocument();
    vista.unmount();
    fireEvent.click(within(pintarPerfil("c2")).getByRole("button", { name: "Deshacer baja" }));
    expect(screen.getByRole("heading", { name: "Deshacer baja" })).toBeInTheDocument();
  });
});

// Las pruebas de «integraciones» y «señales» de Clientes (plan 18 F2 y plan 13 R1) que miraban la ficha, con el mismo nombre y
// las mismas aserciones: la ficha es ahora el Perfil 360, en la pestaña «Integraciones & Upsell» y en «Salud».
describe("integraciones (plan 18 F2)", () => {
  // La página toma la hora de ahora: «hace 2 días» se cuenta desde el día de las pruebas.
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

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
  };
  const seccionIntegraciones = () => {
    const titulo = within(perfil()).getByRole("heading", { name: "Integraciones" });
    return within(titulo.closest("section") as HTMLElement);
  };

  it("la ficha lista cada integración con su actividad, el grupo que dice `cut` y el detalle de SUNAT", () => {
    conIntegraciones();
    pintarPerfil("c2", "integraciones");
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
    vista.unmount();

    pintarPerfil("c1", "integraciones");
    items = seccionIntegraciones().getAllByRole("listitem");
    expect(items[1]).toHaveTextContent("SUNAT");
    expect(items[1]).toHaveTextContent("12 comprobantes en 30 días");
    expect(seccionIntegraciones().queryByText(/Conectada y sin acceso/)).not.toBeInTheDocument();
  });

  it("sin nada conectado lo dice, y quien pagó sin empresa no tiene el bloque", () => {
    pintarPerfil("c1", "integraciones");
    expect(seccionIntegraciones().getByText("Ninguna integración conectada")).toBeInTheDocument();
    vista.unmount();
    pintarPerfil("user:u9", "integraciones");
    expect(within(perfil()).queryByRole("heading", { name: "Integraciones" })).not.toBeInTheDocument();
  });

  describe("con integraciones en ERROR", () => {
    it("la ficha dice «sin datos de integraciones»", () => {
      data = {
        ...data,
        sources: { ...data.sources, integrations: "ERROR" },
        rows: data.rows.map((r) => ({ ...r, integrations: null })),
        filterCounts: { ...data.filterCounts, "conectada-sin-acceso": null },
      };
      publicar();
      pintarPerfil("c2", "integraciones");
      expect(within(perfil()).getByText("sin datos de integraciones")).toBeInTheDocument();
    });
  });
});

// FEAT-38 T1: las pruebas de partners que miraban el cajón de Clientes, ahora en la pestaña «Integraciones & Upsell».
describe("integraciones con partners (FEAT-38)", () => {
  beforeEach(() => {
    mockConexiones.mockReset();
  });

  it("la pestaña de integraciones de una empresa muestra las integraciones con partners, con su empresa y sus tiendas", () => {
    mockHooks.companies = consultaOk([
      { id: "c1", name: "Empresa c1", userId: "u-c1", stores: [{ id: "s1", name: "Tienda Norte" }] },
      { id: "c2", name: "Empresa c2", userId: "u-c2", stores: [] },
    ]);
    pintarPerfil("c1", "integraciones");
    expect(within(perfil()).getByRole("heading", { name: "Integraciones con partners" })).toBeInTheDocument();
    expect(mockConexiones).toHaveBeenCalledWith("c1");
    // Con una sola tienda, el diálogo de «Conectar Wizybot» ya la trae elegida.
    fireEvent.click(within(perfil()).getByRole("button", { name: "Conectar Wizybot" }));
    expect(screen.getByLabelText("Tienda")).toHaveValue("s1");
  });

  it("sin empresa, o sin la empresa completa, no muestra integraciones con partners ni las pide", () => {
    pintarPerfil("user:u9", "integraciones");
    expect(within(perfil()).queryByRole("heading", { name: "Integraciones con partners" })).not.toBeInTheDocument();
    vista.unmount();
    mockHooks.companies = consultaCargando();
    pintarPerfil("c1", "integraciones");
    expect(within(perfil()).queryByRole("heading", { name: "Integraciones con partners" })).not.toBeInTheDocument();
    expect(mockConexiones).not.toHaveBeenCalled();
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
  };
  const bloque = (titulo: string) => within(perfil()).getByRole("heading", { name: titulo }).closest("section") as HTMLElement;

  it("la ficha dice cada regla con su dato, sin repetir el dato igual a la regla, y las oportunidades aparte", () => {
    conSenales();
    pintarPerfil("c1");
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
    pintarPerfil("c1");
    expect(within(bloque("Señales")).getAllByRole("listitem").map((i) => i.textContent)).toEqual([
      "○Nadie de la empresa entró en 14 días · sin datos",
      "●Renovación apagada en Flow o Shopify",
    ]);
    vista.unmount();
    pintarPerfil("c2");
    expect(within(perfil()).queryByRole("heading", { name: "Señales" })).not.toBeInTheDocument();
    expect(within(bloque("Oportunidades")).getByRole("listitem")).toHaveTextContent(
      "En cortesía o exenta, con uso Activo · en cortesía y Activa · candidata a pagar",
    );
  });

  it("un cliente que paga sin ninguna regla cumplida lo dice; sin reglas no hay bloques", () => {
    cambiarFila("c1", { signals: senales([regla("sin-ingresos", { rule: "Nadie de la empresa entró en 14 días" })]) });
    pintarPerfil("c1");
    expect(within(bloque("Señales")).getByText("Sin señales de riesgo")).toBeInTheDocument();
    vista.unmount();
    pintarPerfil("c2");
    expect(within(perfil()).queryByRole("heading", { name: "Señales" })).not.toBeInTheDocument();
    expect(within(perfil()).queryByRole("heading", { name: "Oportunidades" })).not.toBeInTheDocument();
  });
});
