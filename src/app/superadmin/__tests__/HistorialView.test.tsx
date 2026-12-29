/**
 * Tests: historial de acciones del superadmin (sección y ficha). T5-7: la sección pide con cursor (`useHistorial`, que se
 * prueba con dos fuentes en useSuperadminListas.test) y acá se ve qué filtros manda al servidor, «Cargar más» y que pinta
 * en el orden que llega. Datos inventados.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@/components/ui/tooltip";
import { descargarTabla } from "@/lib/superadmin/excel";
import type { AdminAction, AdminClients, FiltroHistorial, InsightsRow } from "@/lib/superadmin/types";
import { PerfilEmpresa } from "../_components/PerfilEmpresa";
import { filaDeEmpresa } from "./fixtures/insights";
import { HistorialView } from "../_components/HistorialView";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
  usePathname: () => "/superadmin/historial",
  useSearchParams: () => new URLSearchParams(""),
}));
jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn().mockResolvedValue(undefined) }));

const NOW = new Date("2026-12-10T15:00:00Z");
const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const caido = { data: undefined, isPending: false, isError: true, isFetching: false, error: new Error("Network Error"), refetch: jest.fn() };

const accion = (id: string, over: Partial<AdminAction> = {}): AdminAction => ({
  id,
  createdAt: "2026-12-10T15:00:00Z",
  actorUserId: "admin1",
  action: "SUSPENSION_SET",
  targetUserId: null,
  companyId: "c1",
  subscriptionId: null,
  reason: "Pedido del dueño",
  detail: null,
  source: "suscripciones",
  ...over,
});

const clientes: AdminClients = {
  generatedAt: "",
  today: "2026-12-10",
  accessDeadline: null,
  pilotCompanyIds: [],
  exemptCompanyIds: [],
  suspendedCompanyIds: [],
  accessOverrides: [],
  accessWithoutSubscription: null,
  acquisitionChannels: [],
  clients: [],
};

const mockHooks: Record<string, unknown> = {};
const mockActionsArgs = jest.fn();
const mockHistorialArgs = jest.fn();
const mockCargarMas = jest.fn();
const mockAdminsArgs = jest.fn();
// La sección (T5-7): las mismas acciones que la ficha, ya en el orden del servidor, más lo del cursor.
jest.mock("@/hooks/useSuperadminListas", () => ({
  useHistorial: (filtro: unknown) => {
    mockHistorialArgs(filtro);
    return {
      hayMas: false,
      cargandoMas: false,
      isPlaceholderData: false,
      aviso: null,
      cargarMas: mockCargarMas,
      ...(mockHooks.actions as object),
      ...(mockHooks.cursor as object),
    };
  },
}));
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminActions: (filtro: unknown) => {
    mockActionsArgs(filtro);
    return mockHooks.actions;
  },
  useUsersSummary: () => mockHooks.users,
  usePlatformAdmins: (activo: boolean) => {
    mockAdminsArgs(activo);
    return mockHooks.admins;
  },
  useSuperadminCompanies: () => mockHooks.companies,
  useAdminClients: () => mockHooks.clients,
  useClientPayments: () => ok([]),
  useOffers: () => ok([]),
  // T5-4: «Operación (30 días)» tiene sus pruebas en OperacionFicha.test.tsx; acá se queda cargando.
  useCompanyProfile: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  useComprobantesEmpresa: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  // T5-3: el bloque «Activación» tiene sus pruebas en ActivacionFicha.test.tsx; acá se queda cargando.
  useActivacionDe: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  // T5-5: «Facturación» y «Avisos de cobro» se prueban en FacturacionFicha.test.tsx; acá se quedan cargando.
  useFacturasCliente: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  useAvisosCliente: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  useCobrosFlow: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
}));

beforeEach(() => {
  mockPush.mockReset();
  mockActionsArgs.mockReset();
  mockHistorialArgs.mockReset();
  mockCargarMas.mockReset();
  mockAdminsArgs.mockReset();
  (descargarTabla as jest.Mock).mockClear();
  delete mockHooks.cursor;
  // Lo más nuevo primero: así llega del servidor.
  mockHooks.actions = ok([
    accion("a2", { createdAt: "2026-12-10T15:00:00Z", actorUserId: "borrado" }),
    accion("a1", { createdAt: "2026-12-09T15:00:00Z", action: "EXEMPTION_SET", detail: { after: { until: null } }, reason: "Socio" }),
  ]);
  mockHooks.users = ok([
    { id: "admin1", name: "Ana", surname: "Admin", email: "ana@example.test", phoneNumber: null, companyId: null, roleName: "ADMINISTRADOR", status: true, createdAt: null, lastSignInAt: null },
  ]);
  mockHooks.companies = ok([{ id: "c1", name: "Empresa c1", userId: "u1", stores: [] }]);
  mockHooks.clients = ok(clientes);
  // Sin superadmins en ms-auth: «Quién» ofrece solo los autores vistos (lo de antes de T5-3).
  mockHooks.admins = ok([]);
});

const pintar = () =>
  render(
    <TooltipProvider>
      <HistorialView />
    </TooltipProvider>,
  );

const filas = () => within(screen.getByRole("table", { name: "Historial de acciones" })).getAllByRole("row").slice(1);
/** «Más filtros» (Acción, Quién y Cliente): lo abre si está cerrado. */
const abrirMasFiltros = () => {
  const boton = screen.getByRole("button", { name: /^Más filtros/ });
  if (boton.getAttribute("aria-expanded") !== "true") fireEvent.click(boton);
};

const SIN_FILTRO: FiltroHistorial = { acciones: [], actorId: null, userId: null, companyId: null, q: "" };
const filtroPedido = (): FiltroHistorial => mockHistorialArgs.mock.calls.at(-1)[0];

it("pinta en el orden en que llega (lo más nuevo primero), con el autor y el motivo", () => {
  pintar();
  const [primera, segunda] = filas();
  expect(primera).toHaveTextContent("Suspendió");
  expect(segunda).toHaveTextContent("Eximió sin fecha");
  expect(segunda).toHaveTextContent("Ana Admin");
  expect(segunda).toHaveTextContent("Socio");
});

describe("T6-2b B5: Auditoría con la tarjeta, las columnas y los filtros del mockup", () => {
  it("columnas del mockup sin Antes/Después/IP", () => {
    pintar();
    const tabla = screen.getByRole("table", { name: "Historial de acciones" });
    expect(within(tabla).getAllByRole("columnheader").map((c) => c.textContent?.trim())).toEqual(["Fecha", "Usuario", "Acción", "Entidad", "Motivo"]);
  });

  it("la tabla vive en la tarjeta «Registro de auditoría», con el Excel en su encabezado", () => {
    pintar();
    const tarjeta = screen.getByRole("region", { name: "Registro de auditoría" });
    expect(within(tarjeta).getByRole("heading", { name: "Registro de auditoría" })).toBeInTheDocument();
    expect(within(tarjeta).getByRole("button", { name: "Excel" })).toBeInTheDocument();
    expect(within(tarjeta).getByRole("table", { name: "Historial de acciones" })).toBeInTheDocument();
  });

  it("Más filtros contiene Acción, Quién y Cliente", () => {
    pintar();
    abrirMasFiltros();
    const grupo = screen.getByRole("group", { name: "Más filtros" });
    expect(within(grupo).getByRole("combobox", { name: "Acción" })).toBeInTheDocument();
    expect(within(grupo).getByRole("combobox", { name: "Quién" })).toBeInTheDocument();
    expect(within(grupo).getByRole("combobox", { name: "Cliente" })).toBeInTheDocument();
  });

  it("el buscador de hoy queda a la vista, fuera de Más filtros, y los filtros arrancan plegados", () => {
    pintar();
    const boton = screen.getByRole("button", { name: /^Más filtros/ });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("combobox", { name: "Quién" })).not.toBeInTheDocument();
    const caja = screen.getByRole("searchbox", { name: "Buscar en el historial" });
    expect(caja).toBeVisible();
    // El grupo que abre el botón (plegado: sus selectores no están a la vista) no contiene el buscador.
    const grupo = document.getElementById(boton.getAttribute("aria-controls") as string) as HTMLElement;
    expect(grupo).toHaveAttribute("hidden");
    expect(grupo).not.toContainElement(caja);
  });

  it("un filtro puesto abre Más filtros y su botón dice cuántos hay", () => {
    pintar();
    abrirMasFiltros();
    fireEvent.change(screen.getByRole("combobox", { name: "Quién" }), { target: { value: "admin1" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Cliente" }), { target: { value: "c1" } });
    expect(screen.getByRole("button", { name: /^Más filtros/ })).toHaveTextContent("(2)");
  });

  it("el Excel conserva los encabezados de hoy aunque la tabla los renombre", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Excel" }));
    const llamada = (descargarTabla as jest.Mock).mock.calls.at(-1)[0];
    expect(llamada.columnas.map((c: { header: string }) => c.header)).toEqual(["Fecha", "Quién", "Acción", "Cliente", "Motivo"]);
  });
});

it("T5-7: pide el historial con cursor y sin filtros; ya no usa la lista cortada en 500", () => {
  pintar();
  expect(filtroPedido()).toEqual(SIN_FILTRO);
  expect(mockActionsArgs).not.toHaveBeenCalled();
});

it("autor desconocido muestra guion", () => {
  pintar();
  const [primera] = filas();
  expect(within(primera).getAllByRole("cell")[1]).toHaveTextContent(/^—$/);
});

it("sin Usuarios el autor también es guion y la tabla se ve", () => {
  mockHooks.users = caido;
  pintar();
  expect(filas()).toHaveLength(2);
  expect(within(filas()[1]).getAllByRole("cell")[1]).toHaveTextContent(/^—$/);
});

it("el cliente lleva a su ficha", () => {
  pintar();
  fireEvent.click(within(filas()[0]).getByRole("button", { name: "Empresa c1" }));
  expect(mockPush).toHaveBeenCalledWith("/superadmin/clientes/c1");
});

it("T5-7: el tipo de acción va al servidor con sus códigos", () => {
  pintar();
  abrirMasFiltros();
  fireEvent.change(screen.getByLabelText("Acción"), { target: { value: "exenciones" } });
  expect(filtroPedido()).toEqual({ ...SIN_FILTRO, acciones: ["EXEMPTION_SET", "EXEMPTION_LIFTED"] });
  fireEvent.change(screen.getByLabelText("Acción"), { target: { value: "" } });
  expect(filtroPedido()).toEqual(SIN_FILTRO);
});

it("T5-7: «Quién» ofrece los autores que aparecieron y filtra por su id; los demás siguen en la lista", () => {
  pintar();
  abrirMasFiltros();
  const quien = screen.getByRole("combobox", { name: "Quién" });
  // «admin1» se llama Ana Admin; «borrado» no está en Usuarios.
  expect(within(quien).getAllByRole("option").map((o) => o.textContent)).toEqual(["Todos los autores", "Ana Admin", "Usuario borrado"]);
  fireEvent.change(quien, { target: { value: "admin1" } });
  expect(filtroPedido()).toEqual({ ...SIN_FILTRO, actorId: "admin1" });
  expect(within(quien).getAllByRole("option")).toHaveLength(3);
});

it("T5-7: «Quién» también ofrece a los superadmins de ms-auth que todavía no aparecieron, con su nombre", () => {
  mockHooks.admins = ok([
    { id: "admin1", name: "Ana Admin" },
    { id: "admin2", name: "Beto Soporte" },
    { id: "admin3", name: null },
  ]);
  pintar();
  abrirMasFiltros();
  expect(mockAdminsArgs).toHaveBeenCalledWith(true);
  const quien = screen.getByRole("combobox", { name: "Quién" });
  // «admin1» sale una sola vez (es superadmin y aparece en lo cargado); «admin2» no está en Usuarios: va con el nombre
  // de ms-auth; «admin3» no tiene nombre en ninguna de las dos; «borrado» es un autor visto que ya no es superadmin.
  expect(within(quien).getAllByRole("option").map((o) => o.textContent)).toEqual([
    "Todos los autores",
    "Ana Admin",
    "Beto Soporte",
    "Usuario admin3",
    "Usuario borrado",
  ]);
  fireEvent.change(quien, { target: { value: "admin2" } });
  expect(filtroPedido()).toEqual({ ...SIN_FILTRO, actorId: "admin2" });
});

it("T5-7: si la lista de superadmins no responde, «Quién» sigue con los autores vistos", () => {
  mockHooks.admins = caido;
  pintar();
  abrirMasFiltros();
  const quien = screen.getByRole("combobox", { name: "Quién" });
  expect(within(quien).getAllByRole("option").map((o) => o.textContent)).toEqual(["Todos los autores", "Ana Admin", "Usuario borrado"]);
});

it("T5-7: «Cliente» manda la empresa y su dueño (el servidor junta lo de los dos, como en la ficha)", () => {
  pintar();
  abrirMasFiltros();
  fireEvent.change(screen.getByRole("combobox", { name: "Cliente" }), { target: { value: "c1" } });
  expect(filtroPedido()).toEqual({ ...SIN_FILTRO, companyId: "c1", userId: "u1" });
});

describe("T5-7: búsqueda (en el motivo, por el servidor)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("va al servidor a los 300 ms de la última tecla, y se avisa que mira solo el motivo", () => {
    pintar();
    const caja = screen.getByRole("searchbox", { name: "Buscar en el historial" });
    expect(caja).toHaveAccessibleDescription("La búsqueda mira solo el motivo. Para ver lo de un cliente o de un autor, abrí «Más filtros».");
    expect(caja).toHaveAttribute("placeholder", "Buscar en el motivo…");
    fireEvent.change(caja, { target: { value: "so" } });
    fireEvent.change(caja, { target: { value: " socio " } });
    act(() => void jest.advanceTimersByTime(299));
    expect(filtroPedido().q).toBe("");
    act(() => void jest.advanceTimersByTime(1));
    expect(filtroPedido()).toEqual({ ...SIN_FILTRO, q: "socio" });
  });
});

describe("T5-7: «Cargar más»", () => {
  it("con más en alguna fuente se ofrece y pide lo que sigue", () => {
    mockHooks.cursor = { hayMas: true };
    pintar();
    expect(screen.getByText("2 acciones")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    expect(mockCargarMas).toHaveBeenCalledTimes(1);
  });

  it("mientras carga no se puede volver a pedir", () => {
    mockHooks.cursor = { hayMas: true, cargandoMas: true };
    pintar();
    expect(screen.getByRole("button", { name: "Cargando…" })).toBeDisabled();
  });

  it("al final dice que no hay más y no ofrece el botón", () => {
    pintar();
    expect(screen.getByText("2 acciones · no hay más")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cargar más" })).not.toBeInTheDocument();
  });

  it("mientras llega otro filtro se ve lo anterior, atenuado y sin «Cargar más»", () => {
    mockHooks.cursor = { hayMas: true, isPlaceholderData: true };
    pintar();
    expect(screen.getByRole("table", { name: "Historial de acciones" }).closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Cargar más" })).toBeDisabled();
  });

  it("el Excel lleva lo cargado y dice que hay más", () => {
    mockHooks.cursor = { hayMas: true };
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Excel" }));
    const llamada = (descargarTabla as jest.Mock).mock.calls.at(-1)[0];
    expect(llamada.filas).toHaveLength(2);
    expect(llamada.filtros).toContainEqual(["Acciones", "2 cargadas (hay más: «Cargar más» en la pantalla)"]);
    expect(llamada.filtros).toContainEqual(["Motivo contiene", "—"]);
  });

  it("los filtros quedan a la vista aunque el historial no responda", () => {
    mockHooks.actions = caido;
    pintar();
    expect(screen.getByText("No se pudo leer el historial")).toBeInTheDocument();
    abrirMasFiltros();
    expect(screen.getByRole("combobox", { name: "Acción" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Buscar en el historial" })).toBeInTheDocument();
  });
});

/** El Perfil 360 de la fila, en la pestaña «Actividad», donde vive el historial de la ficha. */
const pintarPerfil = (row: InsightsRow) =>
  render(<PerfilEmpresa row={row} clients={clientes} now={NOW} empresasDelDueño={[]} pestañaInicial="actividad" />);
const perfil = () => screen.getByRole("region", { name: "Perfil 360" });

it("historial caído no rompe la ficha", async () => {
  mockHooks.actions = caido;
  const row = filaDeEmpresa({ id: "c1", name: "Empresa c1", userId: "u1" }, null);
  pintarPerfil(row);
  const ficha = perfil();
  expect(within(ficha).getByText("No se pudo leer el historial")).toBeInTheDocument();
  expect(within(ficha).getByRole("heading", { name: "Empresa c1" })).toBeInTheDocument();
  // «Copiar contacto» vive en la pestaña Salud: la cabecera y el resto del perfil siguen en pie.
  await userEvent.click(within(ficha).getByRole("tab", { name: "Salud" }));
  expect(within(ficha).getByRole("button", { name: "Copiar contacto" })).toBeInTheDocument();
  expect(mockActionsArgs).toHaveBeenLastCalledWith({ userId: "u1", companyId: "c1", limit: 10 });
});

it("la ficha muestra las acciones de su dueño y su empresa", () => {
  const row = filaDeEmpresa({ id: "c1", name: "Empresa c1", userId: "u1" }, null);
  pintarPerfil(row);
  const ficha = perfil();
  expect(within(ficha).getByText(/Eximió sin fecha/)).toBeInTheDocument();
  expect(within(ficha).getByText(/Suspendió/)).toBeInTheDocument();
});

it("las acciones del alta se leen en la tabla y el filtro Altas pide sus códigos", () => {
  mockHooks.actions = ok([
    accion("a3", { createdAt: "2026-12-10T14:30:00Z", action: "INVITE_SENT", source: "usuarios", companyId: null, targetUserId: "u1", reason: null }),
    accion("a2", { createdAt: "2026-12-10T14:00:00Z", action: "OWNER_CREATED", source: "usuarios", companyId: null, targetUserId: "u1", reason: null }),
    accion("a1", { createdAt: "2026-12-09T15:00:00Z", action: "SUSPENSION_SET" }),
  ]);
  pintar();
  expect(filas()).toHaveLength(3);
  expect(filas()[0]).toHaveTextContent("Mandó el link para crear la contraseña");
  expect(filas()[1]).toHaveTextContent("Dio de alta la cuenta");
  // El dueño de una empresa lleva a la ficha de su empresa.
  expect(within(filas()[1]).getByRole("button", { name: "Empresa c1" })).toBeInTheDocument();

  abrirMasFiltros();
  fireEvent.change(screen.getByLabelText("Acción"), { target: { value: "altas" } });
  expect(filtroPedido().acciones).toEqual(["OWNER_CREATED", "OWNER_PROMOTED", "INVITE_SENT", "MANUAL_SUBSCRIPTION_CREATED"]);
});

it("una misma id en las dos fuentes son dos filas (la clave lleva la fuente)", () => {
  mockHooks.actions = ok([accion("x1", { source: "usuarios", action: "INVITE_SENT", companyId: null, targetUserId: "u1" }), accion("x1")]);
  pintar();
  expect(filas()).toHaveLength(2);
});

it("con una fuente caída muestra la otra y dice cuál falta", () => {
  mockHooks.actions = { ...ok([accion("a1")]), aviso: "Falta el historial de usuarios" };
  pintar();
  expect(screen.getByText("Falta el historial de usuarios")).toBeInTheDocument();
  expect(filas()).toHaveLength(1);
});

it("sin aviso no sale ninguna nota de historial incompleto", () => {
  pintar();
  expect(screen.queryByText(/Falta el historial/)).not.toBeInTheDocument();
});

it("la ficha también dice qué historial falta", () => {
  mockHooks.actions = { ...ok([accion("a1")]), aviso: "Falta el historial de suscripciones" };
  const row = filaDeEmpresa({ id: "c1", name: "Empresa c1", userId: "u1" }, null);
  pintarPerfil(row);
  const ficha = perfil();
  expect(within(ficha).getByText("Falta el historial de suscripciones")).toBeInTheDocument();
  expect(within(ficha).getByText(/Suspendió/)).toBeInTheDocument();
});

// FEAT-37 T3-4 (FU1, ronda 1): las acciones de Usuarios sobre una cuenta que no es la del dueño dicen de quién son.
describe("el nombre de la cuenta en las acciones de Usuarios", () => {
  const persona = (id: string, name: string, surname: string) => ({
    id,
    name,
    surname,
    email: `${id}@example.test`,
    phoneNumber: null,
    companyId: "c1",
    roleName: "VENTAS",
    status: true,
    createdAt: null,
    lastSignInAt: null,
  });
  const deUsuarios = (id: string, over: Partial<AdminAction>): AdminAction =>
    accion(id, { source: "usuarios", companyId: "c1", reason: "Se fue del equipo", ...over });

  beforeEach(() => {
    mockHooks.users = ok([
      ...(mockHooks.users as { data: unknown[] }).data,
      persona("u1", "Carla", "Dueña"),
      persona("u2", "Pedro", "Empleado"),
    ]);
  });

  const ficha = () => {
    const row = filaDeEmpresa({ id: "c1", name: "Empresa c1", userId: "u1" }, null);
    pintarPerfil(row);
    return within(perfil());
  };

  it("en la tabla, una acción sobre un empleado dice su nombre", () => {
    mockHooks.actions = ok([deUsuarios("a1", { action: "USER_DEACTIVATED", targetUserId: "u2" })]);
    pintar();
    expect(filas()[0]).toHaveTextContent("Desactivó la cuenta de Pedro Empleado");
  });

  it("en la tabla, una acción sobre el dueño de la empresa no repite su nombre", () => {
    mockHooks.actions = ok([deUsuarios("a1", { action: "USER_DEACTIVATED", targetUserId: "u1" })]);
    pintar();
    expect(filas()[0]).toHaveTextContent(/Desactivó la cuenta(?! de)/);
    expect(filas()[0]).not.toHaveTextContent("Carla Dueña");
  });

  it("el nombre entra en las cinco acciones de Usuarios", () => {
    // Lo más nuevo primero, como llega del servidor.
    mockHooks.actions = ok([
      accion("a5", { createdAt: "2026-12-10T14:00:00Z" }),
      deUsuarios("a4", { createdAt: "2026-12-10T13:00:00Z", action: "USER_PROFILE_UPDATED", targetUserId: "u2", detail: { fields: ["phoneNumber"] } }),
      deUsuarios("a3", { createdAt: "2026-12-10T12:00:00Z", action: "PASSWORD_LINK_SENT", targetUserId: "u2", detail: { sentTo: "p•••@dominio.test" } }),
      deUsuarios("a2", { createdAt: "2026-12-10T11:00:00Z", action: "USER_ROLE_CHANGED", targetUserId: "u2", detail: { from: "VENTAS", to: "COURIER" } }),
      deUsuarios("a1", { createdAt: "2026-12-10T10:00:00Z", action: "USER_REACTIVATED", targetUserId: "u2" }),
    ]);
    pintar();
    // De la más nueva (la suspensión, sin nombre) a la más vieja.
    expect(filas()[4]).toHaveTextContent("Reactivó la cuenta de Pedro Empleado");
    expect(filas()[3]).toHaveTextContent("Cambió el rol de Pedro Empleado: de VENTAS a COURIER");
    expect(filas()[2]).toHaveTextContent("Mandó el link para cambiar la contraseña de Pedro Empleado a p•••@dominio.test");
    expect(filas()[1]).toHaveTextContent("Editó el perfil de Pedro Empleado (teléfono)");
  });

  it("si no se sabe el nombre, el texto queda como siempre", () => {
    mockHooks.actions = ok([deUsuarios("a1", { action: "USER_DEACTIVATED", targetUserId: "u-borrado" })]);
    pintar();
    expect(filas()[0]).toHaveTextContent(/Desactivó la cuenta(?! de )/);
    expect(filas()[0]).not.toHaveTextContent("Desactivó la cuenta de");
  });

  it("mientras la lista de usuarios no llegó, tampoco se inventa un nombre", () => {
    mockHooks.users = caido;
    mockHooks.actions = ok([deUsuarios("a1", { action: "USER_DEACTIVATED", targetUserId: "u2" })]);
    pintar();
    expect(filas()[0]).not.toHaveTextContent("Desactivó la cuenta de");
  });

  it("las acciones de suscripción y las del alta no llevan nombre de cuenta", () => {
    mockHooks.actions = ok([
      accion("a2", { createdAt: "2026-12-10T11:00:00Z", targetUserId: "u2" }),
      deUsuarios("a1", { createdAt: "2026-12-10T10:00:00Z", action: "INVITE_SENT", targetUserId: "u2", companyId: null, reason: null }),
    ]);
    pintar();
    // La columna «Cliente» puede nombrar a la persona; lo que no puede es la columna «Acción».
    const accionDe = (i: number) => within(filas()[i]).getAllByRole("cell")[2];
    expect(accionDe(1)).toHaveTextContent("Mandó el link para crear la contraseña");
    expect(accionDe(1)).not.toHaveTextContent("Pedro");
    expect(accionDe(0)).not.toHaveTextContent("Pedro");
  });

  it("en la ficha, la acción sobre un empleado de la empresa aparece con su nombre", () => {
    mockHooks.actions = ok([deUsuarios("a1", { action: "USER_DEACTIVATED", targetUserId: "u2" })]);
    expect(ficha().getByText(/Desactivó la cuenta de Pedro Empleado/)).toBeInTheDocument();
  });

  it("en la ficha, la acción sobre el dueño no repite su nombre", () => {
    mockHooks.actions = ok([deUsuarios("a1", { action: "USER_ROLE_CHANGED", targetUserId: "u1", detail: { from: "VENTAS", to: "ADMINISTRADOR", ownerChanged: true } })]);
    const f = ficha();
    expect(f.getByText(/Cambió el rol de VENTAS a ADMINISTRADOR/)).toBeInTheDocument();
    expect(f.queryByText(/Carla/)).not.toBeInTheDocument();
  });

  it("en la ficha, sin el nombre del empleado el texto queda como siempre", () => {
    mockHooks.actions = ok([deUsuarios("a1", { action: "USER_DEACTIVATED", targetUserId: "u-borrado" })]);
    const f = ficha();
    expect(f.getByText(/Desactivó la cuenta/)).toBeInTheDocument();
    expect(f.queryByText(/Desactivó la cuenta de/)).not.toBeInTheDocument();
  });
});
