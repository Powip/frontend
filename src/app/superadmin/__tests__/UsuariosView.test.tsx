/**
 * Tests: Usuarios del superadmin — filtro y columna «Estado», menú por fila (editar, cambiar rol, desactivar o reactivar
 * y mandar el link, con lo imposible deshabilitado y su motivo), rol propio, registrados sin pagar por mes (y el mes que
 * se conserva al desmarcar), editar manda solo lo que cambió (y nada si no cambió), alta con dirección y distrito sin rol
 * por defecto ni roles propios, y 403. Datos inventados.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { UserSummary } from "@/lib/superadmin/types";
import { cambiarEstado, cambiarRol, editarPerfil, getPerfilUsuario, mandarLinkContrasena } from "@/services/superadminUsuarios";
import { createCompanyUser, createPlatformUser } from "@/services/userService";
import { UsuariosView } from "../_components/UsuariosView";

let mockQuery = "";
let mockSesionId: string | undefined = "admin-1";
const mockReplace = jest.fn();
const mockInvalidate = jest.fn();
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => "/superadmin/usuarios",
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { accessToken: "t", user: { email: "admin@example.test", ...(mockSesionId ? { id: mockSesionId } : {}) } } }),
}));
jest.mock("@/services/userService", () => ({
  updateUser: jest.fn().mockResolvedValue({}),
  createCompanyUser: jest.fn(),
  createPlatformUser: jest.fn(),
  getRoles: jest.fn(),
}));
jest.mock("@/services/superadminUsuarios", () => ({
  cambiarEstado: jest.fn(),
  cambiarRol: jest.fn(),
  mandarLinkContrasena: jest.fn(),
  editarPerfil: jest.fn(),
  getPerfilUsuario: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn() }));
// El menú de Radix abre con el puntero: acá sus opciones se pintan siempre, como en las demás pruebas del repo.
jest.mock("@/components/ui/dropdown-menu", () => {
  const R = jest.requireActual<typeof import("react")>("react");
  const Pass = ({ children }: { children?: React.ReactNode }) => R.createElement("div", null, children);
  return {
    DropdownMenu: Pass,
    DropdownMenuTrigger: Pass,
    DropdownMenuContent: Pass,
    DropdownMenuSeparator: () => null,
    DropdownMenuLabel: Pass,
    DropdownMenuItem: ({ children, ...props }: { children?: React.ReactNode } & Record<string, unknown>) =>
      R.createElement("button", { type: "button", role: "menuitem", ...props }, children),
  };
});
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidate }),
  useQuery: () => ({
    data: [
      { id: "r1", name: "ADMINISTRADOR" },
      { id: "r2", name: "VENTAS" },
      { id: "r3", name: "CUSTOM_tienda_x" },
      { id: "r4", name: "SUPERADMIN" },
    ],
  }),
}));

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });

const user = (id: string, over: Partial<UserSummary> = {}): UserSummary => ({
  id,
  name: `Nombre ${id}`,
  surname: "Prueba",
  email: `${id}@example.test`,
  phoneNumber: "900000000",
  companyId: "c1",
  roleName: "VENTAS",
  status: true,
  createdAt: "2026-10-05T15:00:00Z",
  lastSignInAt: null,
  ...over,
});

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useUsersSummary: () => mockHooks.users,
  useSuperadminCompanies: () => mockHooks.companies,
  useAdminClients: () => mockHooks.clients,
}));

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

beforeEach(() => {
  mockQuery = "";
  mockSesionId = "admin-1";
  mockReplace.mockClear();
  mockInvalidate.mockClear();
  for (const mock of [cambiarEstado, cambiarRol, editarPerfil, mandarLinkContrasena, createCompanyUser, createPlatformUser]) {
    (mock as jest.Mock).mockReset().mockResolvedValue({});
  }
  (cambiarEstado as jest.Mock).mockResolvedValue({ userId: "u1", active: false });
  (cambiarRol as jest.Mock).mockResolvedValue({ userId: "u1", role: "COURIER", ownerChanged: false });
  (mandarLinkContrasena as jest.Mock).mockResolvedValue({ sentTo: "n\u2022\u2022\u2022@example.test" });
  // «Editar» lee con la ruta del superadmin (`GET /users/{id}/profile`), que sirve con cualquier rol de la cuenta.
  (getPerfilUsuario as jest.Mock).mockReset().mockResolvedValue({
    id: "u1",
    name: "Nombre u1",
    surname: "Prueba",
    phoneNumber: "900000000",
    identityDocument: "00000001",
    address: null,
    district: null,
  });
  mockHooks.companies = ok([{ id: "c1", name: "Empresa c1", userId: "u0" }]);
  mockHooks.clients = ok({
    generatedAt: "",
    today: "2026-12-02",
    accessDeadline: null,
    pilotCompanyIds: [],
    exemptCompanyIds: [],
    suspendedCompanyIds: [],
    accessOverrides: [],
    accessWithoutSubscription: null,
    clients: [
      {
        userId: "n1",
        state: "NEVER_PAID",
        paymentsCount: 0,
        checkoutAttempts: 1,
        subscriptionId: null,
        flowCharging: null,
        addOns: [],
        extraRucs: [],
      },
    ],
  });
  mockHooks.users = ok([
    user("u1"),
    user("u2", { roleName: "CUSTOM_tienda_x" }),
    user("n1", { roleName: "USUARIO", companyId: null, createdAt: "2026-11-10T15:00:00Z" }),
    user("n2", { roleName: "USUARIO", companyId: null, createdAt: "2026-12-01T03:00:00Z" }),
    user("n3", { roleName: "USUARIO", companyId: null, createdAt: "2026-10-20T15:00:00Z" }),
  ]);
});

const pintar = () =>
  render(
    <TooltipProvider>
      <UsuariosView now={new Date("2026-12-02T15:00:00Z")} />
    </TooltipProvider>,
  );

const filas = () => within(screen.getByRole("table", { name: "Usuarios" })).getAllByRole("row").slice(1);
const fila = (texto: string) => filas().find((f) => f.textContent?.includes(texto)) as HTMLElement;

/** Una opción del menú de la fila de ese usuario. */
const opcion = (correo: string, nombre: string | RegExp) => within(fila(correo)).getByRole("menuitem", { name: nombre });
const textoDelTip = async (elemento: HTMLElement): Promise<string> => {
  fireEvent.focus(elemento);
  return (await screen.findByRole("tooltip")).textContent ?? "";
};

it("un rol propio se muestra como tal, se edita, pero su «Cambiar rol» está deshabilitado con el motivo", async () => {
  pintar();
  const correo = "u2@example.test";
  expect(fila(correo)).toHaveTextContent("Rol propio");
  expect(opcion(correo, "Editar")).not.toHaveAttribute("aria-disabled");
  expect(opcion(correo, "Cambiar rol")).toHaveAttribute("aria-disabled", "true");
  expect(opcion(correo, "Desactivar")).not.toHaveAttribute("aria-disabled");
  expect(await textoDelTip(opcion(correo, "Cambiar rol"))).toContain("Tiene un rol propio de la empresa");
  // Un clic en lo deshabilitado no abre nada.
  fireEvent.click(opcion(correo, "Cambiar rol"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("lista los registrados sin pagar del mes pedido y marca a quien lo intentó", () => {
  mockQuery = "filtro=sin-pagar&mes=2026-11";
  pintar();
  expect(filas().map((f) => f.textContent?.match(/n\d@example\.test/)?.[0]).sort()).toEqual(["n1@example.test", "n2@example.test"]);
  expect(fila("n1@example.test")).toHaveTextContent("Intentó pagar");
  expect(fila("n2@example.test")).not.toHaveTextContent("Intentó pagar");
});

it("editarYaNoCambiaElRolYPideDireccion: «Editar» abre el perfil sin el rol y con dirección y distrito", async () => {
  pintar();
  fireEvent.click(opcion("u1@example.test", "Editar"));
  const dialogo = await screen.findByRole("dialog", { name: "Editar usuario" });
  await within(dialogo).findByLabelText("Teléfono");
  for (const campo of ["Nombre", "Apellido", "Documento", "Dirección", "Distrito", "Motivo"]) {
    expect(within(dialogo).getByLabelText(campo)).toBeInTheDocument();
  }
  expect(within(dialogo).queryByLabelText("Rol")).not.toBeInTheDocument();
  expect(getPerfilUsuario).toHaveBeenCalledWith("u1");
});

it("editar cambiando solo el teléfono manda solo el teléfono, por la ruta del perfil", async () => {
  pintar();
  fireEvent.click(opcion("u1@example.test", "Editar"));
  const telefono = await screen.findByLabelText("Teléfono");
  fireEvent.change(telefono, { target: { value: "988777666" } });
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lo corrigió el cliente" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() =>
    expect(editarPerfil).toHaveBeenCalledWith("u1", { requestId: expect.any(String), reason: "Lo corrigió el cliente", phoneNumber: "988777666" }),
  );
  expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ["superadmin"] });
  await waitFor(() => expect(screen.queryByLabelText("Teléfono")).not.toBeInTheDocument());
});

it("sin cambios no se manda nada", async () => {
  pintar();
  fireEvent.click(opcion("u1@example.test", "Editar"));
  await screen.findByLabelText("Teléfono");
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Solo miraba" } });
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  expect(editarPerfil).not.toHaveBeenCalled();
});

it("el alta no trae un rol elegido ni ofrece roles propios o superadmin", () => {
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Nuevo usuario" }));
  const rol = screen.getByLabelText("Rol") as HTMLSelectElement;
  expect(rol.value).toBe("");
  const opciones = Array.from(rol.options).map((o) => o.value);
  expect(opciones).toEqual(["", "ADMINISTRADOR", "VENTAS"]);
});

it("un 403 dice que la cuenta no tiene permiso", () => {
  mockHooks.users = { data: undefined, isPending: false, isError: true, isFetching: false, error: { response: { status: 403 } }, refetch: jest.fn() };
  pintar();
  expect(screen.getByText("Tu cuenta no tiene permiso para ver usuarios")).toBeInTheDocument();
});

it("si llegó marcada por la URL y suscripciones no responde, la casilla se puede desmarcar", () => {
  mockQuery = "filtro=sin-pagar&mes=2026-11";
  mockHooks.clients = { data: undefined, isPending: false, isError: true, isFetching: false, error: { response: { status: 500 } }, refetch: jest.fn() };
  pintar();
  const casilla = screen.getByRole("checkbox", { name: "Registrados sin pagar" });
  expect(casilla).toBeEnabled();
  fireEvent.click(casilla);
  expect(filas()).toHaveLength(5);
});

it("la lista se ve en páginas de 25", () => {
  mockHooks.users = ok(Array.from({ length: 30 }, (_, i) => user(`p${i}`)));
  pintar();
  expect(filas()).toHaveLength(25);
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  expect(filas()).toHaveLength(5);
  expect(screen.getByText("Mostrando 26 - 30 de 30 usuarios")).toBeInTheDocument();
});

describe("menores de la tanda 1 (plan 13 M1)", () => {
  it("1: escribir en la búsqueda o cambiar un filtro conserva el orden de columna elegido", () => {
    pintar();
    const encabezado = () => screen.getByRole("columnheader", { name: /Correo/ });
    fireEvent.click(within(encabezado()).getByRole("button"));
    expect(encabezado()).toHaveAttribute("aria-sort", "descending");
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar usuario" }), { target: { value: "example" } });
    expect(encabezado()).toHaveAttribute("aria-sort", "descending");
    fireEvent.change(screen.getByRole("combobox", { name: "Filtrar por rol" }), { target: { value: "USUARIO" } });
    expect(encabezado()).toHaveAttribute("aria-sort", "descending");
    expect(filas().map((f) => f.textContent?.match(/n\d@example\.test/)?.[0])).toEqual(["n3@example.test", "n2@example.test", "n1@example.test"]);
  });
});

describe("filtros que siguen la URL (plan 13 M1, menor 2)", () => {
  const vista = () => (
    <TooltipProvider>
      <UsuariosView now={new Date("2026-12-02T15:00:00Z")} />
    </TooltipProvider>
  );
  const caja = () => screen.getByRole("searchbox", { name: "Buscar usuario" }) as HTMLInputElement;
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("2: escribir filtra al instante pero la URL se toca una sola vez, a los 300 ms de la última tecla", () => {
    render(vista());
    fireEvent.change(caja(), { target: { value: "n" } });
    fireEvent.change(caja(), { target: { value: "n1" } });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(filas()).toHaveLength(1);
    act(() => void jest.advanceTimersByTime(300));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith("/superadmin/usuarios?q=n1", { scroll: false });
  });

  it("2: los selectores y la casilla tocan la URL en el acto, con el mes que se ve", () => {
    render(vista());
    fireEvent.change(screen.getByRole("combobox", { name: "Filtrar por rol" }), { target: { value: "USUARIO" } });
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/usuarios?rol=USUARIO", { scroll: false });
    fireEvent.click(screen.getByRole("checkbox", { name: "Registrados sin pagar" }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/usuarios?rol=USUARIO&filtro=sin-pagar&mes=2026-11", { scroll: false });
  });

  it("2: atrás y adelante restauran los filtros y la búsqueda, y la URL limpia los quita", () => {
    mockQuery = "rol=USUARIO";
    const r = render(vista());
    expect(filas()).toHaveLength(3);
    const navegar = (query: string) => {
      mockQuery = query;
      r.rerender(vista());
    };
    navegar("");
    expect(filas()).toHaveLength(5);
    navegar("filtro=sin-pagar&mes=2026-11&q=n1");
    expect(screen.getByRole("checkbox", { name: "Registrados sin pagar" })).toBeChecked();
    expect((screen.getByRole("combobox", { name: "Mes de registro" }) as HTMLSelectElement).value).toBe("2026-11");
    expect(caja().value).toBe("n1");
    expect(filas()).toHaveLength(1);
    navegar("");
    expect(screen.getByRole("checkbox", { name: "Registrados sin pagar" })).not.toBeChecked();
    expect(caja().value).toBe("");
    expect(filas()).toHaveLength(5);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("2: al salir de la ruta no queda una búsqueda pendiente que vuelva a navegar", () => {
    const r = render(vista());
    fireEvent.change(caja(), { target: { value: "n1" } });
    r.unmount();
    act(() => void jest.advanceTimersByTime(1000));
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("estado: columna y filtro (plan 12 FU1)", () => {
  const correos = () => filas().map((f) => f.textContent?.match(/[a-z]\d@example\.test/)?.[0]);

  beforeEach(() => {
    mockHooks.users = ok([
      user("a1", { createdAt: "2026-10-05T15:00:00Z" }),
      user("a2", { status: false, createdAt: "2026-10-04T15:00:00Z" }),
      user("a3", { createdAt: "2026-10-03T15:00:00Z" }),
      user("a4", { status: false, createdAt: "2026-10-02T15:00:00Z" }),
    ]);
  });

  it("filtroEstado: la lista se puede acotar a activos o a inactivos y la URL lo recuerda", () => {
    pintar();
    const filtro = screen.getByRole("combobox", { name: "Filtrar por estado" }) as HTMLSelectElement;
    expect(Array.from(filtro.options).map((o) => [o.value, o.textContent])).toEqual([
      ["", "Todos los estados"],
      ["activo", "Activo"],
      ["inactivo", "Inactivo"],
    ]);
    expect(correos()).toEqual(["a1@example.test", "a2@example.test", "a3@example.test", "a4@example.test"]);

    fireEvent.change(filtro, { target: { value: "inactivo" } });
    expect(correos()).toEqual(["a2@example.test", "a4@example.test"]);
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/usuarios?estado=inactivo", { scroll: false });
    expect(screen.getByText("2 de 4 usuarios")).toBeInTheDocument();

    fireEvent.change(filtro, { target: { value: "activo" } });
    expect(correos()).toEqual(["a1@example.test", "a3@example.test"]);
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/usuarios?estado=activo", { scroll: false });

    fireEvent.change(filtro, { target: { value: "" } });
    expect(correos()).toHaveLength(4);
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/usuarios", { scroll: false });
  });

  it("filtroEstado: un enlace con ?estado=inactivo abre el filtro puesto, y se combina con los otros", () => {
    mockQuery = "estado=inactivo&rol=VENTAS&q=a4";
    pintar();
    expect((screen.getByRole("combobox", { name: "Filtrar por estado" }) as HTMLSelectElement).value).toBe("inactivo");
    expect(correos()).toEqual(["a4@example.test"]);
  });

  it("filtroEstado: un valor desconocido en la URL se ve como Todos los estados y no esconde a nadie", async () => {
    const { descargarTabla } = jest.requireMock("@/lib/superadmin/excel") as { descargarTabla: jest.Mock };
    for (const raro of ["pausado", "ACTIVO", "inactivo,activo", "%20"]) {
      mockQuery = `estado=${raro}`;
      const { unmount } = pintar();
      const filtro = screen.getByRole("combobox", { name: "Filtrar por estado" }) as HTMLSelectElement;
      expect(filtro.value).toBe("");
      expect(filtro.selectedOptions[0]).toHaveTextContent("Todos los estados");
      expect(correos()).toHaveLength(4);
      expect(screen.getByText("4 de 4 usuarios")).toBeInTheDocument();
      unmount();
    }
    mockQuery = "estado=pausado";
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Excel/i }));
    await waitFor(() => expect(descargarTabla).toHaveBeenCalled());
    const { filtros } = descargarTabla.mock.calls.at(-1)[0] as { filtros: [string, string][] };
    expect(filtros).toContainEqual(["Estado", "Todos"]);
    // Y elegir uno de verdad sigue filtrando.
    fireEvent.change(screen.getByRole("combobox", { name: "Filtrar por estado" }), { target: { value: "activo" } });
    expect(correos()).toEqual(["a1@example.test", "a3@example.test"]);
  });

  it("filtroEstado: la columna dice Activo o Inactivo con texto", () => {
    pintar();
    expect(fila("a1@example.test")).toHaveTextContent("Activo");
    expect(fila("a2@example.test")).toHaveTextContent("Inactivo");
  });

  it("filtroEstado: el Excel dice qué estado se filtró", async () => {
    const { descargarTabla } = jest.requireMock("@/lib/superadmin/excel") as { descargarTabla: jest.Mock };
    pintar();
    fireEvent.change(screen.getByRole("combobox", { name: "Filtrar por estado" }), { target: { value: "inactivo" } });
    fireEvent.click(screen.getByRole("button", { name: /Excel/i }));
    await waitFor(() => expect(descargarTabla).toHaveBeenCalled());
    const { filtros, filas: salida } = descargarTabla.mock.calls.at(-1)[0] as { filtros: [string, string][]; filas: { estado: string }[] };
    expect(filtros).toContainEqual(["Estado", "Inactivo"]);
    expect(salida.map((f) => f.estado)).toEqual(["Inactivo", "Inactivo"]);
  });
});

describe("menú por fila (plan 12 FU1)", () => {
  it("cada fila ofrece editar, cambiar rol, desactivar y mandar el link; una inactiva ofrece reactivar", () => {
    mockHooks.users = ok([user("a1"), user("a2", { status: false })]);
    pintar();
    const nombres = (correo: string) => within(fila(correo)).getAllByRole("menuitem").map((o) => o.textContent);
    expect(nombres("a1@example.test")).toEqual(["Editar", "Cambiar rol", "Desactivar", "Mandar link para cambiar la contraseña"]);
    expect(nombres("a2@example.test")).toEqual(["Editar", "Cambiar rol", "Reactivar", "Mandar link para cambiar la contraseña"]);
    expect(within(fila("a1@example.test")).getByRole("button", { name: "Acciones de Nombre a1 Prueba" })).toBeInTheDocument();
  });

  it("duenoNoSeDesactivaYDiceUsaSuspender: el dueño tiene «Desactivar» deshabilitado con el motivo en el tooltip", async () => {
    mockHooks.users = ok([user("d1", { roleName: "ADMINISTRADOR" })]);
    pintar();
    const desactivar = opcion("d1@example.test", "Desactivar");
    expect(desactivar).toHaveAttribute("aria-disabled", "true");
    expect(await textoDelTip(desactivar)).toContain("Es el dueño: usá Suspender en la ficha");
    fireEvent.click(desactivar);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(cambiarEstado).not.toHaveBeenCalled();
    // Lo demás sí se puede.
    expect(opcion("d1@example.test", "Editar")).not.toHaveAttribute("aria-disabled");
    expect(opcion("d1@example.test", "Cambiar rol")).not.toHaveAttribute("aria-disabled");
    expect(opcion("d1@example.test", /Mandar link/)).not.toHaveAttribute("aria-disabled");
  });

  it("un administrador sin empresa se desactiva, y al dueño ya desactivado se lo reactiva", () => {
    mockHooks.users = ok([
      user("d1", { roleName: "ADMINISTRADOR", companyId: null }),
      user("d2", { roleName: "ADMINISTRADOR", status: false }),
    ]);
    pintar();
    expect(opcion("d1@example.test", "Desactivar")).not.toHaveAttribute("aria-disabled");
    expect(opcion("d2@example.test", "Reactivar")).not.toHaveAttribute("aria-disabled");
  });

  it("la propia cuenta tiene todo deshabilitado con el mismo motivo", async () => {
    mockSesionId = "u1";
    pintar();
    const correo = "u1@example.test";
    const opciones = within(fila(correo)).getAllByRole("menuitem");
    expect(opciones).toHaveLength(4);
    for (const o of opciones) expect(o).toHaveAttribute("aria-disabled", "true");
    expect(await textoDelTip(opcion(correo, "Editar"))).toContain("Es tu propia cuenta");
    fireEvent.click(opcion(correo, "Desactivar"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Las demás filas no se ven afectadas.
    expect(within(fila("n1@example.test")).getAllByRole("menuitem").every((o) => o.getAttribute("aria-disabled") !== "true")).toBe(true);
  });

  it("una cuenta de rol propio de la empresa (CUSTOM_…) se puede editar desde la fila: abre con sus datos", async () => {
    mockHooks.users = ok([user("c9", { roleName: "CUSTOM_VENDEDORA_0001" })]);
    (getPerfilUsuario as jest.Mock).mockResolvedValue({
      id: "c9",
      name: "Rosa",
      surname: "Ejemplo",
      phoneNumber: "911222333",
      identityDocument: "00000009",
      address: "Calle de prueba 123",
      district: null,
    });
    pintar();
    expect(opcion("c9@example.test", "Editar")).not.toHaveAttribute("aria-disabled");
    fireEvent.click(opcion("c9@example.test", "Editar"));
    const dialogo = await screen.findByRole("dialog", { name: "Editar usuario" });
    await within(dialogo).findByLabelText("Teléfono");
    expect(getPerfilUsuario).toHaveBeenCalledWith("c9");
    expect((within(dialogo).getByLabelText("Nombre") as HTMLInputElement).value).toBe("Rosa");
    expect((within(dialogo).getByLabelText("Dirección") as HTMLInputElement).value).toBe("Calle de prueba 123");
    expect(within(dialogo).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("cuentaProtegida: SYSTEM y SUPERADMIN tienen las cuatro opciones deshabilitadas con «Cuenta protegida», no «rol propio de la empresa»", async () => {
    mockHooks.users = ok([user("s1", { roleName: "SYSTEM" }), user("s2", { roleName: "SUPERADMIN" })]);
    pintar();
    for (const correo of ["s1@example.test", "s2@example.test"]) {
      const opciones = within(fila(correo)).getAllByRole("menuitem");
      expect(opciones).toHaveLength(4);
      for (const o of opciones) {
        expect(o).toHaveAttribute("aria-disabled", "true");
        const tip = await textoDelTip(o);
        expect(tip).toContain("Cuenta protegida");
        expect(tip).not.toContain("rol propio");
        fireEvent.click(o);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        fireEvent.blur(o);
      }
    }
    expect(getPerfilUsuario).not.toHaveBeenCalled();
    expect(cambiarEstado).not.toHaveBeenCalled();
    expect(cambiarRol).not.toHaveBeenCalled();
    expect(mandarLinkContrasena).not.toHaveBeenCalled();
  });

  it("la propia cuenta con un rol protegido sigue diciendo «Es tu propia cuenta»", async () => {
    mockSesionId = "s1";
    mockHooks.users = ok([user("s1", { roleName: "SUPERADMIN" })]);
    pintar();
    expect(await textoDelTip(opcion("s1@example.test", "Editar"))).toContain("Es tu propia cuenta");
  });

  it("una cuenta desactivada no recibe el link: «Mandar link» deshabilitado con «La cuenta está desactivada»", async () => {
    mockHooks.users = ok([user("i1", { status: false }), user("i2")]);
    pintar();
    const link = opcion("i1@example.test", /Mandar link/);
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(await textoDelTip(link)).toContain("La cuenta está desactivada");
    fireEvent.click(link);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mandarLinkContrasena).not.toHaveBeenCalled();
    // «Reactivar» sí se ofrece, y la cuenta activa sí recibe el link.
    expect(opcion("i1@example.test", "Reactivar")).not.toHaveAttribute("aria-disabled");
    expect(opcion("i2@example.test", /Mandar link/)).not.toHaveAttribute("aria-disabled");
  });

  it("sin el id de la sesión no se deshabilita ninguna fila por «propia»", () => {
    mockSesionId = undefined;
    pintar();
    expect(screen.queryAllByRole("menuitem").filter((o) => o.getAttribute("aria-disabled") === "true")).toHaveLength(1); // solo el rol propio de u2
  });

  it("al superadmin no se lo adivina: sus acciones se ofrecen y el 409 SUPERADMIN del servidor se muestra con su texto", async () => {
    (cambiarEstado as jest.Mock).mockRejectedValue(
      Object.assign(new Error("Request failed"), { response: { status: 409, data: { code: "SUPERADMIN", message: "x" } } }),
    );
    pintar();
    expect(opcion("u1@example.test", "Desactivar")).not.toHaveAttribute("aria-disabled");
    fireEvent.click(opcion("u1@example.test", "Desactivar"));
    fireEvent.change(await screen.findByLabelText("Motivo"), { target: { value: "Prueba" } });
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Es superadmin: no se cambia desde el panel.");
  });

  it("desactivar: pide el motivo, manda la acción y refresca la lista", async () => {
    pintar();
    fireEvent.click(opcion("u1@example.test", "Desactivar"));
    expect(await screen.findByRole("heading", { name: "Desactivar usuario" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Dejó el equipo" } });
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(cambiarEstado).toHaveBeenCalledWith("u1", { requestId: expect.any(String), active: false, reason: "Dejó el equipo" }));
    expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ["superadmin"] });
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Desactivar usuario" })).not.toBeInTheDocument());
  });

  it("reactivar a una cuenta inactiva", async () => {
    mockHooks.users = ok([user("a2", { status: false })]);
    pintar();
    fireEvent.click(opcion("a2@example.test", "Reactivar"));
    expect(await screen.findByRole("heading", { name: "Reactivar usuario" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Volvió" } });
    fireEvent.click(screen.getByRole("button", { name: "Reactivar" }));
    await waitFor(() => expect(cambiarEstado).toHaveBeenCalledWith("a2", { requestId: expect.any(String), active: true, reason: "Volvió" }));
  });

  it("cambiar rol: avisa si cambia quién administra la empresa y manda el rol elegido", async () => {
    mockHooks.users = ok([user("d1", { roleName: "ADMINISTRADOR" })]);
    pintar();
    fireEvent.click(opcion("d1@example.test", "Cambiar rol"));
    fireEvent.change(await screen.findByLabelText("Rol nuevo"), { target: { value: "COURIER" } });
    expect(screen.getByText(/cambia quién administra la empresa/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Cambió de puesto" } });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar rol" }));
    await waitFor(() => expect(cambiarRol).toHaveBeenCalledWith("d1", { requestId: expect.any(String), roleName: "COURIER", reason: "Cambió de puesto" }));
    expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ["superadmin"] });
  });

  it("mandar el link: muestra solo el correo enmascarado", async () => {
    pintar();
    fireEvent.click(opcion("n1@example.test", /Mandar link/));
    fireEvent.click(await screen.findByRole("button", { name: "Mandar link" }));
    const dialogo = await screen.findByRole("dialog");
    expect(await within(dialogo).findByText("Link enviado a n•••@example.test")).toBeInTheDocument();
    expect(within(dialogo).queryByText(/n1@example\.test/)).not.toBeInTheDocument();
    expect(mandarLinkContrasena).toHaveBeenCalledWith("n1", { requestId: expect.any(String) });
  });

  it("cada vez que se abre un diálogo lleva un requestId nuevo", async () => {
    pintar();
    for (let i = 0; i < 2; i++) {
      fireEvent.click(opcion("u1@example.test", "Desactivar"));
      fireEvent.change(await screen.findByLabelText("Motivo"), { target: { value: "Prueba" } });
      fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
      await waitFor(() => expect(cambiarEstado).toHaveBeenCalledTimes(i + 1));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }
    const ids = (cambiarEstado as jest.Mock).mock.calls.map(([, body]) => (body as { requestId: string }).requestId);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("alta de usuario: dirección y distrito (plan 12 FU1, menor 6)", () => {
  const abrirAlta = () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo usuario" }));
    return screen.getByRole("dialog");
  };
  const llenar = (dialogo: HTMLElement, extra: Record<string, string> = {}) => {
    const valores: Record<string, string> = {
      Documento: "00000009",
      Nombre: "Ana",
      Apellido: "Prueba",
      Correo: "ana@example.test",
      Contraseña: "clave123",
      Teléfono: "999000111",
      ...extra,
    };
    for (const [label, value] of Object.entries(valores)) fireEvent.change(within(dialogo).getByLabelText(label), { target: { value } });
    fireEvent.change(within(dialogo).getByLabelText("Rol"), { target: { value: "VENTAS" } });
  };

  it("el alta pide dirección y distrito", () => {
    const dialogo = abrirAlta();
    expect(within(dialogo).getByLabelText("Dirección")).toBeInTheDocument();
    expect(within(dialogo).getByLabelText("Distrito")).toBeInTheDocument();
  });

  it("sin empresa los manda a la cuenta de plataforma, recortados", async () => {
    const dialogo = abrirAlta();
    llenar(dialogo, { Dirección: " Calle de prueba 123 ", Distrito: " Distrito de prueba " });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Crear usuario" }));
    await waitFor(() => expect(createPlatformUser).toHaveBeenCalled());
    expect(createPlatformUser).toHaveBeenCalledWith(
      expect.objectContaining({ identityDocument: "00000009", address: "Calle de prueba 123", district: "Distrito de prueba", roleName: "VENTAS" }),
      "t",
    );
  });

  it("con empresa los manda a la cuenta de la empresa", async () => {
    const dialogo = abrirAlta();
    llenar(dialogo, { Dirección: "Calle de prueba 123", Distrito: "Distrito de prueba" });
    fireEvent.change(within(dialogo).getByLabelText("Empresa"), { target: { value: "c1" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Crear usuario" }));
    await waitFor(() => expect(createCompanyUser).toHaveBeenCalled());
    expect(createCompanyUser).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ address: "Calle de prueba 123", district: "Distrito de prueba" }),
      "t",
    );
  });

  it("son opcionales: vacíos no se mandan", async () => {
    const dialogo = abrirAlta();
    llenar(dialogo);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Crear usuario" }));
    await waitFor(() => expect(createPlatformUser).toHaveBeenCalled());
    const pedido = (createPlatformUser as jest.Mock).mock.calls[0][0] as Record<string, unknown>;
    expect(pedido.address).toBeUndefined();
    expect(pedido.district).toBeUndefined();
  });
});

describe("registrados sin pagar: el mes elegido no se pierde al desmarcar (plan 12 FU1, M1)", () => {
  const casilla = () => screen.getByRole("checkbox", { name: "Registrados sin pagar" });
  const mesElegido = () => (screen.getByRole("combobox", { name: "Mes de registro" }) as HTMLSelectElement).value;

  it("desmarcar solo quita el filtro: el mes sigue en la URL", () => {
    mockQuery = "filtro=sin-pagar&mes=2026-10";
    pintar();
    expect(mesElegido()).toBe("2026-10");
    fireEvent.click(casilla());
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/usuarios?mes=2026-10", { scroll: false });
    expect(screen.queryByRole("combobox", { name: "Mes de registro" })).not.toBeInTheDocument();
    expect(filas()).toHaveLength(5);
  });

  it("volver a marcar restaura el mes que se había elegido, no el de por defecto", () => {
    mockQuery = "filtro=sin-pagar&mes=2026-10";
    pintar();
    fireEvent.click(casilla());
    fireEvent.click(casilla());
    expect(mesElegido()).toBe("2026-10");
    const url = new URL(String(mockReplace.mock.calls.at(-1)?.[0]), "http://localhost");
    expect(url.searchParams.get("filtro")).toBe("sin-pagar");
    expect(url.searchParams.get("mes")).toBe("2026-10");
    expect(filas().map((f) => f.textContent?.match(/n\d@example\.test/)?.[0])).toEqual(["n3@example.test"]);
  });

  it("el mes que se cambia con el selector también se conserva", () => {
    pintar();
    fireEvent.click(casilla());
    expect(mesElegido()).toBe("2026-11");
    fireEvent.change(screen.getByRole("combobox", { name: "Mes de registro" }), { target: { value: "2026-10" } });
    fireEvent.click(casilla());
    fireEvent.click(casilla());
    expect(mesElegido()).toBe("2026-10");
  });
});
