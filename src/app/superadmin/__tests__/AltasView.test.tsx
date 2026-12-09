/**
 * Tests: pestaña «Altas» del superadmin (FEAT-37 E2, F4). «Nueva alta» y dos listas para retomar altas a medias:
 * «Con plan y sin empresa» y «Registrados sin pagar». Todas abren el diálogo del alta. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AdminClient, AdminClients, ChannelOption, UserSummary } from "@/lib/superadmin/types";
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

jest.mock("@/services/superadminAlta", () => ({
  buscarCuentas: jest.fn(),
  asegurarDueño: jest.fn(),
  crearSuscripcionManual: jest.fn(),
  crearEmpresaAlta: jest.fn(),
  invitar: jest.fn(),
  getAuthActions: jest.fn(),
}));
jest.mock("@/services/onboardingService", () => ({ fetchPlans: jest.fn(), fetchAddOns: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
  usePathname: () => "/superadmin/altas",
  useSearchParams: () => new URLSearchParams(""),
}));

const CANALES: ChannelOption[] = [{ code: "OTHER", label: "Otro" }];
const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const cargando = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
const caido = (refetch = jest.fn()) => ({
  data: undefined,
  isPending: false,
  isError: true,
  isFetching: false,
  error: new Error("Network Error"),
  refetch,
});

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminClients: () => mockHooks.clients,
  useSuperadminCompanies: () => mockHooks.companies,
  useUsersSummary: () => mockHooks.users,
}));

const NOW = new Date("2026-12-10T15:00:00Z");

const usuario = (id: string, over: Partial<UserSummary> = {}): UserSummary => ({
  id,
  name: "Eva",
  surname: "Prueba",
  email: `${id}@ejemplo.test`,
  phoneNumber: "999000111",
  companyId: null,
  roleName: "USUARIO",
  status: true,
  createdAt: "2026-12-08T15:00:00Z",
  lastSignInAt: null,
  ...over,
});

const cliente = (userId: string, over: Partial<AdminClient> = {}): AdminClient => ({
  userId,
  state: "PAYING",
  chargeInProgress: false,
  access: null,
  plan: "Basic",
  gateway: "MANUAL",
  startDate: "2026-12-09",
  endDate: "2027-01-08",
  autoRenewal: false,
  mrr: 99,
  nextChargeDate: null,
  nextAmount: null,
  pendingPlan: null,
  scheduled: null,
  addOns: [],
  extraRucs: [],
  firstPaymentAt: "2026-12-09T12:00:00",
  lastPaymentAt: "2026-12-09T12:00:00",
  lastPaymentAmount: 99,
  paymentsCount: 1,
  totalPaid: 99,
  lastFailedAt: null,
  checkoutAttempts: 0,
  subscriptionId: `s-${userId}`,
  flowCharging: null,
  acquisitionChannel: "OTHER",
  acquisitionPartnerCode: null,
  cancelRequestedAt: null,
  cancelReason: null,
  canUndoCancel: false,
  ...over,
});

const clientes = (lista: AdminClient[]): AdminClients => ({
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
const EMPRESA_OK = { id: "c-1", name: "Tienda de prueba", store_id: "t-1", ownerSync: "ok", warehouse: "ok" };

let uuids = 0;
beforeAll(() => {
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

beforeEach(() => {
  mockPush.mockReset();
  [buscarCuentas, asegurarDueño, crearSuscripcionManual, crearEmpresaAlta, invitar, getAuthActions].forEach((m) =>
    (m as jest.Mock).mockReset(),
  );
  (fetchPlans as jest.Mock).mockReset().mockResolvedValue(PLANES);
  (fetchAddOns as jest.Mock).mockReset().mockResolvedValue([]);
  (buscarCuentas as jest.Mock).mockResolvedValue([]);
  (crearEmpresaAlta as jest.Mock).mockResolvedValue(EMPRESA_OK);
  (getAuthActions as jest.Mock).mockResolvedValue([]);
  // Por defecto: una cuenta que pagó y no tiene empresa, y dos registradas que no pagaron (una intentó con Flow).
  mockHooks.users = ok([
    usuario("pago", { name: "Pablo", surname: "Pago", roleName: "ADMINISTRADOR" }),
    usuario("nuevo", { name: "Nora", surname: "Nueva", createdAt: "2026-12-09T15:00:00Z" }),
    usuario("intento", { name: "Ivo", surname: "Intento", createdAt: "2026-12-05T15:00:00Z" }),
  ]);
  mockHooks.companies = ok([]);
  mockHooks.clients = ok(clientes([cliente("pago"), cliente("intento", { state: "NEVER_PAID", plan: null, paymentsCount: 0, checkoutAttempts: 2 })]));
});

function pintar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const vista = () => (
    <QueryClientProvider client={queryClient}>
      <AltasView now={NOW} />
    </QueryClientProvider>
  );
  const { rerender } = render(vista());
  /** Los hooks de datos están simulados: se cambian y se vuelve a pintar, como cuando react-query refresca. */
  return { refrescar: () => rerender(vista()) };
}

// `hidden`: con un diálogo abierto, Radix esconde el resto de la página para los lectores de pantalla.
const lista = (nombre: string) => screen.getByRole("region", { name: nombre, hidden: true });
const filas = (nombre: string) => within(within(lista(nombre)).getByRole("table", { name: nombre })).getAllByRole("row").slice(1);
const pulsar = (nombre: string | RegExp, dentro: HTMLElement | typeof document.body = document.body) =>
  act(async () => {
    fireEvent.click(within(dentro).getByRole("button", { name: nombre }));
  });

describe("listas", () => {
  it("muestra Con plan y sin empresa con quien pagó y no tiene empresa, y Registrados sin pagar con el resto", () => {
    pintar();
    expect(screen.getByRole("button", { name: "Nueva alta" })).toBeInTheDocument();
    const pagaron = filas("Con plan y sin empresa");
    expect(pagaron).toHaveLength(1);
    expect(pagaron[0]).toHaveTextContent("Pablo Pago");
    expect(pagaron[0]).toHaveTextContent("pago@ejemplo.test");
    expect(pagaron[0]).toHaveTextContent("Basic");
    const sinPagar = filas("Registrados sin pagar");
    expect(sinPagar).toHaveLength(2);
    // Lo más nuevo primero.
    expect(sinPagar[0]).toHaveTextContent("Nora Nueva");
    expect(sinPagar[1]).toHaveTextContent("Ivo Intento");
  });

  it("marca «Intentó pagar con Flow» solo a quien abrió un pago sin terminarlo", () => {
    pintar();
    const [nora, ivo] = filas("Registrados sin pagar");
    expect(nora).not.toHaveTextContent(/intentó pagar con flow/i);
    expect(ivo).toHaveTextContent("Intentó pagar con Flow");
  });

  it("unAltaAMediasApareceEnSuLista: una cuenta con plan y sin empresa aparece en la primera lista y no en la segunda", () => {
    // Lo que deja un alta cortada después del paso 2: la cuenta ya es ADMINISTRADOR, con suscripción manual y pago.
    mockHooks.users = ok([usuario("medias", { name: "Marta", surname: "Medias", roleName: "ADMINISTRADOR" })]);
    mockHooks.clients = ok(clientes([cliente("medias", { gateway: "MANUAL", plan: "Basic anual", paymentsCount: 1 })]));
    pintar();
    const primera = filas("Con plan y sin empresa");
    expect(primera).toHaveLength(1);
    expect(primera[0]).toHaveTextContent("Marta Medias");
    expect(primera[0]).toHaveTextContent("Basic anual");
    expect(primera[0]).toHaveTextContent("Manual");
    expect(within(lista("Registrados sin pagar")).queryByRole("table")).not.toBeInTheDocument();
  });

  it("un alta en cortesía cortada antes de la empresa aparece en Con plan y sin empresa, no en la otra", () => {
    // Cortesía: sin pago (0 pagos de plan), suscripción manual y la cuenta ya es ADMINISTRADOR.
    mockHooks.users = ok([usuario("corte", { name: "Cora", surname: "Cortesía", roleName: "ADMINISTRADOR" })]);
    mockHooks.clients = ok(clientes([cliente("corte", { state: "COURTESY", paymentsCount: 0, lastPaymentAt: null, mrr: 0 })]));
    pintar();
    const primera = filas("Con plan y sin empresa");
    expect(primera).toHaveLength(1);
    expect(primera[0]).toHaveTextContent("Cora Cortesía");
    expect(primera[0]).toHaveTextContent("Cortesía");
    expect(within(lista("Registrados sin pagar")).queryByRole("table")).not.toBeInTheDocument();
  });

  it("un alta cortada tras el paso 1 (ADMINISTRADOR sin empresa ni plan) aparece en Registrados sin pagar", () => {
    mockHooks.users = ok([usuario("cortada", { name: "Carla", surname: "Cortada", roleName: "ADMINISTRADOR" })]);
    mockHooks.clients = ok(clientes([]));
    pintar();
    const segunda = filas("Registrados sin pagar");
    expect(segunda).toHaveLength(1);
    expect(segunda[0]).toHaveTextContent("Carla Cortada");
    expect(within(segunda[0]).getByRole("button", { name: "Dar de alta (paga por fuera)" })).toBeInTheDocument();
    expect(within(lista("Con plan y sin empresa")).queryByRole("table")).not.toBeInTheDocument();
  });

  it("nadie sale en las dos listas", () => {
    mockHooks.users = ok([
      usuario("a", { name: "Ana", surname: "Pago", roleName: "ADMINISTRADOR" }),
      usuario("b", { name: "Beto", surname: "Cortesía", roleName: "ADMINISTRADOR" }),
      usuario("c", { name: "Cata", surname: "Cortada", roleName: "ADMINISTRADOR" }),
      usuario("d", { name: "Dino", surname: "Solo" }),
    ]);
    mockHooks.clients = ok(clientes([cliente("a"), cliente("b", { state: "COURTESY", paymentsCount: 0 })]));
    pintar();
    const primera = filas("Con plan y sin empresa").map((f) => f.textContent ?? "");
    const segunda = filas("Registrados sin pagar").map((f) => f.textContent ?? "");
    expect(primera).toHaveLength(2);
    expect(segunda).toHaveLength(2);
    expect(primera.join()).toMatch(/Ana Pago/);
    expect(primera.join()).toMatch(/Beto Cortesía/);
    expect(segunda.join()).toMatch(/Cata Cortada/);
    expect(segunda.join()).toMatch(/Dino Solo/);
    expect(segunda.join()).not.toMatch(/Beto|Ana/);
  });

  it("una empresa que ya existe no sale en Con plan y sin empresa", () => {
    mockHooks.companies = ok([{ id: "c1", name: "Empresa de Pablo", userId: "pago", stores: [] }]);
    pintar();
    expect(within(lista("Con plan y sin empresa")).queryByRole("table")).not.toBeInTheDocument();
    expect(within(lista("Con plan y sin empresa")).getByText("Nadie en esta lista")).toBeInTheDocument();
  });

  it("con las listas vacías dice «Nadie en esta lista» en cada una", () => {
    mockHooks.users = ok([]);
    mockHooks.clients = ok(clientes([]));
    pintar();
    expect(within(lista("Con plan y sin empresa")).getByText("Nadie en esta lista")).toBeInTheDocument();
    expect(within(lista("Registrados sin pagar")).getByText("Nadie en esta lista")).toBeInTheDocument();
  });

  it("pagina de a 10", () => {
    mockHooks.users = ok(Array.from({ length: 12 }, (_, i) => usuario(`u${String(i).padStart(2, "0")}`, { createdAt: `2026-11-${String(10 + i)}T15:00:00Z` })));
    mockHooks.clients = ok(clientes([]));
    pintar();
    expect(filas("Registrados sin pagar")).toHaveLength(10);
    expect(within(lista("Registrados sin pagar")).getByText(/Mostrando 1 - 10 de 12/)).toBeInTheDocument();
    fireEvent.click(within(lista("Registrados sin pagar")).getByRole("button", { name: "2" }));
    expect(filas("Registrados sin pagar")).toHaveLength(2);
  });

  it("el buscador de Registrados sin pagar filtra por nombre o correo, sin tocar la otra lista", () => {
    mockHooks.users = ok([
      usuario("pago", { name: "Pablo", surname: "Pago", roleName: "ADMINISTRADOR" }),
      usuario("u-2", { name: "Nora", surname: "Nueva" }),
      usuario("u-3", { name: "Ivo", surname: "Intento", email: "buscado@ejemplo.test" }),
    ]);
    mockHooks.clients = ok(clientes([cliente("pago")]));
    pintar();
    const caja = within(lista("Registrados sin pagar")).getByRole("searchbox", { name: "Buscar registrado" });
    // Por nombre (el correo de Nora no lo contiene) y por apellido.
    fireEvent.change(caja, { target: { value: "nora" } });
    expect(filas("Registrados sin pagar")).toHaveLength(1);
    expect(filas("Registrados sin pagar")[0]).toHaveTextContent("Nora Nueva");
    fireEvent.change(caja, { target: { value: "INTENTO" } });
    expect(filas("Registrados sin pagar")).toHaveLength(1);
    expect(filas("Registrados sin pagar")[0]).toHaveTextContent("Ivo Intento");
    fireEvent.change(caja, { target: { value: "BUSCADO@" } });
    expect(filas("Registrados sin pagar")).toHaveLength(1);
    expect(filas("Registrados sin pagar")[0]).toHaveTextContent("Ivo Intento");
    expect(filas("Con plan y sin empresa")).toHaveLength(1);
    fireEvent.change(caja, { target: { value: "  " } });
    expect(filas("Registrados sin pagar")).toHaveLength(2);
  });

  it("si la búsqueda no encuentra a nadie lo dice y deja volver", () => {
    pintar();
    const caja = within(lista("Registrados sin pagar")).getByRole("searchbox", { name: "Buscar registrado" });
    fireEvent.change(caja, { target: { value: "zzz" } });
    expect(within(lista("Registrados sin pagar")).getByText("Nadie coincide con la búsqueda")).toBeInTheDocument();
    expect(within(lista("Registrados sin pagar")).queryByRole("table")).not.toBeInTheDocument();
    fireEvent.change(caja, { target: { value: "" } });
    expect(filas("Registrados sin pagar")).toHaveLength(2);
  });

  it("la búsqueda vuelve a la primera página", () => {
    mockHooks.users = ok(Array.from({ length: 12 }, (_, i) => usuario(`u${String(i).padStart(2, "0")}`, { createdAt: `2026-11-${String(10 + i)}T15:00:00Z` })));
    mockHooks.clients = ok(clientes([]));
    pintar();
    fireEvent.click(within(lista("Registrados sin pagar")).getByRole("button", { name: "2" }));
    expect(filas("Registrados sin pagar")).toHaveLength(2);
    fireEvent.change(within(lista("Registrados sin pagar")).getByRole("searchbox", { name: "Buscar registrado" }), { target: { value: "u0" } });
    // Los 10 que coinciden caben en una página: no queda en la segunda, que ahora no existe.
    expect(filas("Registrados sin pagar")).toHaveLength(10);
  });

  it("cada lista espera lo suyo: sin Usuarios, Con plan y sin empresa se ve y la otra avisa", () => {
    mockHooks.users = caido();
    pintar();
    expect(filas("Con plan y sin empresa")).toHaveLength(1);
    expect(within(lista("Registrados sin pagar")).getByText("No se pudo leer la lista «Registrados sin pagar»")).toBeInTheDocument();
    expect(within(lista("Registrados sin pagar")).queryByRole("table")).not.toBeInTheDocument();
  });

  it("sin suscripciones no hay listas inventadas: las dos avisan y reintentan", () => {
    const refetch = jest.fn();
    mockHooks.clients = caido(refetch);
    pintar();
    expect(within(lista("Con plan y sin empresa")).getByText(/No se pudo leer/)).toBeInTheDocument();
    expect(within(lista("Registrados sin pagar")).getByText(/No se pudo leer/)).toBeInTheDocument();
    fireEvent.click(within(lista("Con plan y sin empresa")).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("mientras cargan muestra esqueletos y no listas vacías", () => {
    mockHooks.companies = cargando;
    pintar();
    expect(within(lista("Con plan y sin empresa")).getByRole("status", { name: /Cargando/ })).toBeInTheDocument();
    expect(screen.queryByText("Nadie en esta lista")).not.toBeInTheDocument();
  });
});

describe("abre el alta", () => {
  it("Nueva alta abre el diálogo desde la búsqueda de cuenta", async () => {
    pintar();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await pulsar("Nueva alta");
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText("Alta de cliente")).toBeInTheDocument();
    expect(within(dialogo).getByText("Buscar cuenta")).toBeInTheDocument();
  });

  it("pagoSinEmpresaAbreElAltaEnElPaso3: «Crear empresa» abre solo empresa y link, con la cuenta de quien pagó", async () => {
    pintar();
    await pulsar("Crear empresa", filas("Con plan y sin empresa")[0]);
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText(/Ya tiene cuenta y plan: falta crear su empresa/)).toBeInTheDocument();
    expect(within(dialogo).getByLabelText("Nombre de la empresa")).toBeInTheDocument();
    expect(within(dialogo).queryByLabelText("Correo")).not.toBeInTheDocument();
    expect(within(dialogo).queryByLabelText("Plan")).not.toBeInTheDocument();
    // El teléfono y el correo de la cuenta ya vienen puestos en la empresa.
    expect(within(dialogo).getByLabelText("Teléfono de la empresa")).toHaveValue("999000111");
    expect(within(dialogo).getByLabelText("Correo de facturación")).toHaveValue("pago@ejemplo.test");

    fireEvent.change(within(dialogo).getByLabelText("Nombre de la empresa"), { target: { value: "Tienda de prueba" } });
    fireEvent.change(within(dialogo).getByLabelText("Dirección de facturación"), { target: { value: "Av. Ejemplo 123" } });
    await pulsar("Dar de alta", dialogo);
    await waitFor(() => expect(crearEmpresaAlta).toHaveBeenCalledTimes(1));
    expect(crearEmpresaAlta).toHaveBeenCalledWith(expect.objectContaining({ userId: "pago", name: "Tienda de prueba" }));
    // No se vuelve a crear la cuenta ni el plan.
    expect(asegurarDueño).not.toHaveBeenCalled();
    expect(crearSuscripcionManual).not.toHaveBeenCalled();
  });

  it("«Crear empresa» de una cortesía abre el alta en el paso de la empresa", async () => {
    mockHooks.users = ok([usuario("corte", { name: "Cora", surname: "Cortesía", roleName: "ADMINISTRADOR" })]);
    mockHooks.clients = ok(clientes([cliente("corte", { state: "COURTESY", paymentsCount: 0 })]));
    pintar();
    await pulsar("Crear empresa", filas("Con plan y sin empresa")[0]);
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText(/Ya tiene cuenta y plan: falta crear su empresa/)).toBeInTheDocument();
    fireEvent.change(within(dialogo).getByLabelText("Nombre de la empresa"), { target: { value: "Tienda de prueba" } });
    fireEvent.change(within(dialogo).getByLabelText("Dirección de facturación"), { target: { value: "Av. Ejemplo 123" } });
    await pulsar("Dar de alta", dialogo);
    await waitFor(() => expect(crearEmpresaAlta).toHaveBeenCalledWith(expect.objectContaining({ userId: "corte" })));
  });

  it("registradoSinPagarAbreElAltaConSuCuenta: «Dar de alta (paga por fuera)» usa la cuenta que ya existe", async () => {
    pintar();
    await pulsar("Dar de alta (paga por fuera)", filas("Registrados sin pagar")[1]);
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText(/Se usa la cuenta ya registrada \(intento@ejemplo\.test\)/)).toBeInTheDocument();
    // No pide los datos de la cuenta ni busca: va directo al plan y la empresa.
    expect(within(dialogo).queryByLabelText("Correo")).not.toBeInTheDocument();
    expect(within(dialogo).queryByText("Buscar cuenta")).not.toBeInTheDocument();
    expect(within(dialogo).getByLabelText("Plan")).toBeInTheDocument();
    expect(within(dialogo).getByLabelText("Nombre de la empresa")).toBeInTheDocument();
  });

  it("registradoSinPagar: al darlo de alta, el paso de la cuenta usa el usuario de la fila y no crea otro", async () => {
    (asegurarDueño as jest.Mock).mockResolvedValue({ userId: "intento", created: false, role: "ADMINISTRADOR" });
    (crearSuscripcionManual as jest.Mock).mockResolvedValue({
      subscription: { id: "s-1", userId: "intento", gateway: "MANUAL", status: "ACTIVE", plan: "Basic", startDate: "2026-12-10", endDate: "2027-01-09", autoRenewal: false },
      payment: { date: "2026-12-10T12:00:00", concept: "PLAN", amount: 99, status: "PAID", method: "YAPE" },
    });
    pintar();
    await pulsar("Dar de alta (paga por fuera)", filas("Registrados sin pagar")[1]);
    const dialogo = screen.getByRole("dialog");
    await waitFor(() => expect(within(dialogo).getByRole("option", { name: /Basic/ })).toBeInTheDocument());
    fireEvent.change(within(dialogo).getByLabelText("Plan"), { target: { value: "p-basic" } });
    fireEvent.click(within(dialogo).getByLabelText("Otro"));
    fireEvent.change(within(dialogo).getByLabelText("Nombre de la empresa"), { target: { value: "Tienda de prueba" } });
    fireEvent.change(within(dialogo).getByLabelText("Dirección de facturación"), { target: { value: "Av. Ejemplo 123" } });
    await pulsar("Dar de alta", dialogo);
    await waitFor(() => expect(crearEmpresaAlta).toHaveBeenCalledTimes(1));
    expect(asegurarDueño).toHaveBeenCalledWith({ requestId: expect.any(String), existingUserId: "intento" });
    expect(crearSuscripcionManual).toHaveBeenCalledWith("intento", expect.objectContaining({ planId: "p-basic" }));
    expect(crearEmpresaAlta).toHaveBeenCalledWith(expect.objectContaining({ userId: "intento" }));
  });

  it("cada botón abre el alta de su fila: el diálogo trae la cuenta de esa fila", async () => {
    pintar();
    await pulsar("Dar de alta (paga por fuera)", filas("Registrados sin pagar")[0]);
    expect(within(screen.getByRole("dialog")).getByText(/\(nuevo@ejemplo\.test\)/)).toBeInTheDocument();
  });

  it("Cerrar saca el diálogo", async () => {
    pintar();
    await pulsar("Crear empresa", filas("Con plan y sin empresa")[0]);
    await pulsar("Cancelar", screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("al terminar, «Abrir ficha» lleva a Clientes con la fila de la empresa nueva", async () => {
    pintar();
    await pulsar("Crear empresa", filas("Con plan y sin empresa")[0]);
    const dialogo = screen.getByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Nombre de la empresa"), { target: { value: "Tienda de prueba" } });
    fireEvent.change(within(dialogo).getByLabelText("Dirección de facturación"), { target: { value: "Av. Ejemplo 123" } });
    await pulsar("Dar de alta", dialogo);
    await pulsar("Abrir ficha", await screen.findByRole("dialog"));
    expect(mockPush).toHaveBeenCalledWith("/superadmin/clientes?ficha=c-1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("el diálogo sigue abierto aunque la fila salga de la lista al refrescar los datos", async () => {
    const vista = pintar();
    await pulsar("Crear empresa", filas("Con plan y sin empresa")[0]);
    // La empresa ya quedó creada: la lista ya no trae a esa cuenta, y el diálogo no se cierra por eso.
    mockHooks.companies = ok([{ id: "c-1", name: "Tienda de prueba", userId: "pago", stores: [] }]);
    vista.refrescar();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(lista("Con plan y sin empresa")).getByText("Nadie en esta lista")).toBeInTheDocument();
  });
});
