/**
 * Tests: historial de acciones del superadmin (sección y ficha). Datos inventados.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { buildClientRows } from "@/lib/superadmin/model";
import type { AdminAction, AdminClients } from "@/lib/superadmin/types";
import { ClienteFicha } from "../_components/ClienteFicha";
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
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminActions: (filtro: unknown) => {
    mockActionsArgs(filtro);
    return mockHooks.actions;
  },
  useUsersSummary: () => mockHooks.users,
  useSuperadminCompanies: () => mockHooks.companies,
  useAdminClients: () => mockHooks.clients,
  useClientPayments: () => ok([]),
  // Las tarjetas de add-ons de la ficha (T4-2) tienen su propia prueba: acá solo tienen que poder pintarse.
  useAdminOverview: () => ok({ addOnCatalog: [] }),
  usePlatformUsage: () => ok({ generatedAt: "", from: "", to: "", rows: [] }),
  useSunatUsage: () => ok({ sunat: { ok: true, rows: [] } }),
  useOffers: () => ok([]),
}));

beforeEach(() => {
  mockPush.mockReset();
  mockActionsArgs.mockReset();
  mockHooks.actions = ok([
    accion("a1", { createdAt: "2026-12-09T15:00:00Z", action: "EXEMPTION_SET", detail: { after: { until: null } }, reason: "Socio" }),
    accion("a2", { createdAt: "2026-12-10T15:00:00Z", actorUserId: "borrado" }),
  ]);
  mockHooks.users = ok([
    { id: "admin1", name: "Ana", surname: "Admin", email: "ana@example.test", phoneNumber: null, companyId: null, roleName: "ADMINISTRADOR", status: true, createdAt: null, lastSignInAt: null },
  ]);
  mockHooks.companies = ok([{ id: "c1", name: "Empresa c1", userId: "u1", stores: [] }]);
  mockHooks.clients = ok(clientes);
});

const pintar = () =>
  render(
    <TooltipProvider>
      <HistorialView />
    </TooltipProvider>,
  );

const filas = () => within(screen.getByRole("table", { name: "Historial de acciones" })).getAllByRole("row").slice(1);

it("lista lo más nuevo primero, con el autor y el motivo", () => {
  pintar();
  const [primera, segunda] = filas();
  expect(primera).toHaveTextContent("Suspendió");
  expect(segunda).toHaveTextContent("Eximió sin fecha");
  expect(segunda).toHaveTextContent("Ana Admin");
  expect(segunda).toHaveTextContent("Socio");
  expect(mockActionsArgs).toHaveBeenLastCalledWith({ limit: 500 });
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
  expect(mockPush).toHaveBeenCalledWith("/superadmin/clientes?ficha=c1");
});

it("filtra por tipo de acción", () => {
  pintar();
  fireEvent.change(screen.getByLabelText("Acción"), { target: { value: "exenciones" } });
  expect(filas()).toHaveLength(1);
  expect(filas()[0]).toHaveTextContent("Eximió sin fecha");
});

it("historial caído no rompe la ficha", () => {
  mockHooks.actions = caido;
  const [row] = buildClientRows({ companies: [{ id: "c1", name: "Empresa c1", userId: "u1", stores: [] }], clients: clientes, users: [], usage: null, now: NOW });
  render(<ClienteFicha row={row} clients={clientes} now={NOW} onOpenChange={jest.fn()} />);
  const ficha = screen.getByRole("dialog");
  expect(within(ficha).getByText("No se pudo leer el historial")).toBeInTheDocument();
  expect(within(ficha).getByRole("heading", { name: "Empresa c1" })).toBeInTheDocument();
  expect(within(ficha).getByRole("button", { name: "Copiar contacto" })).toBeInTheDocument();
  expect(mockActionsArgs).toHaveBeenLastCalledWith({ userId: "u1", companyId: "c1", limit: 10 });
});

it("la ficha muestra las acciones de su dueño y su empresa", () => {
  const [row] = buildClientRows({ companies: [{ id: "c1", name: "Empresa c1", userId: "u1", stores: [] }], clients: clientes, users: [], usage: null, now: NOW });
  render(<ClienteFicha row={row} clients={clientes} now={NOW} onOpenChange={jest.fn()} />);
  const ficha = screen.getByRole("dialog");
  expect(within(ficha).getByText(/Eximió sin fecha/)).toBeInTheDocument();
  expect(within(ficha).getByText(/Suspendió/)).toBeInTheDocument();
});

it("las acciones del alta se leen en la tabla y el filtro Altas deja solo esas", () => {
  mockHooks.actions = ok([
    accion("a1", { createdAt: "2026-12-09T15:00:00Z", action: "SUSPENSION_SET" }),
    accion("a2", { createdAt: "2026-12-10T14:00:00Z", action: "OWNER_CREATED", source: "usuarios", companyId: null, targetUserId: "u1", reason: null }),
    accion("a3", { createdAt: "2026-12-10T14:30:00Z", action: "INVITE_SENT", source: "usuarios", companyId: null, targetUserId: "u1", reason: null }),
  ]);
  pintar();
  expect(filas()).toHaveLength(3);
  expect(filas()[0]).toHaveTextContent("Mandó el link para crear la contraseña");
  expect(filas()[1]).toHaveTextContent("Dio de alta la cuenta");
  // El dueño de una empresa lleva a la ficha de su empresa.
  expect(within(filas()[1]).getByRole("button", { name: "Empresa c1" })).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Acción"), { target: { value: "altas" } });
  expect(filas()).toHaveLength(2);
  expect(screen.queryByText("Suspendió")).not.toBeInTheDocument();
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
  const [row] = buildClientRows({ companies: [{ id: "c1", name: "Empresa c1", userId: "u1", stores: [] }], clients: clientes, users: [], usage: null, now: NOW });
  render(<ClienteFicha row={row} clients={clientes} now={NOW} onOpenChange={jest.fn()} />);
  const ficha = screen.getByRole("dialog");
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
    const [row] = buildClientRows({ companies: [{ id: "c1", name: "Empresa c1", userId: "u1", stores: [] }], clients: clientes, users: [], usage: null, now: NOW });
    render(<ClienteFicha row={row} clients={clientes} now={NOW} onOpenChange={jest.fn()} />);
    return within(screen.getByRole("dialog"));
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

  it("el nombre entra en las cinco acciones de Usuarios y en la búsqueda", () => {
    mockHooks.actions = ok([
      deUsuarios("a1", { createdAt: "2026-12-10T10:00:00Z", action: "USER_REACTIVATED", targetUserId: "u2" }),
      deUsuarios("a2", { createdAt: "2026-12-10T11:00:00Z", action: "USER_ROLE_CHANGED", targetUserId: "u2", detail: { from: "VENTAS", to: "COURIER" } }),
      deUsuarios("a3", { createdAt: "2026-12-10T12:00:00Z", action: "PASSWORD_LINK_SENT", targetUserId: "u2", detail: { sentTo: "p•••@dominio.test" } }),
      deUsuarios("a4", { createdAt: "2026-12-10T13:00:00Z", action: "USER_PROFILE_UPDATED", targetUserId: "u2", detail: { fields: ["phoneNumber"] } }),
      accion("a5", { createdAt: "2026-12-10T14:00:00Z" }),
    ]);
    pintar();
    // De la más nueva (la suspensión, sin nombre) a la más vieja.
    expect(filas()[4]).toHaveTextContent("Reactivó la cuenta de Pedro Empleado");
    expect(filas()[3]).toHaveTextContent("Cambió el rol de Pedro Empleado: de VENTAS a COURIER");
    expect(filas()[2]).toHaveTextContent("Mandó el link para cambiar la contraseña de Pedro Empleado a p•••@dominio.test");
    expect(filas()[1]).toHaveTextContent("Editó el perfil de Pedro Empleado (teléfono)");
    // La búsqueda mira el texto: «de Pedro Empleado» deja las cuatro acciones sobre su cuenta, no la suspensión.
    fireEvent.change(screen.getByLabelText("Buscar en el historial"), { target: { value: "de pedro empleado" } });
    expect(filas()).toHaveLength(4);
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
      deUsuarios("a1", { createdAt: "2026-12-10T10:00:00Z", action: "INVITE_SENT", targetUserId: "u2", companyId: null, reason: null }),
      accion("a2", { createdAt: "2026-12-10T11:00:00Z", targetUserId: "u2" }),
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
