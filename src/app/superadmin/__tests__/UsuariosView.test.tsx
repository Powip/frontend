/**
 * Tests: Usuarios del superadmin — rol propio sin «Editar», registrados sin pagar por mes, editar manda solo lo que
 * cambió (y nada si no cambió), alta sin rol por defecto ni roles propios, y 403. Datos inventados.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { UserSummary } from "@/lib/superadmin/types";
import { getUserProfile, updateUser } from "@/services/userService";
import { UsuariosView } from "../_components/UsuariosView";

let mockQuery = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => "/superadmin/usuarios",
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", user: { email: "x" } } }) }));
jest.mock("@/services/userService", () => ({
  getUserProfile: jest.fn(),
  updateUser: jest.fn().mockResolvedValue({}),
  createCompanyUser: jest.fn(),
  createPlatformUser: jest.fn(),
  getRoles: jest.fn(),
}));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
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

beforeEach(() => {
  mockQuery = "";
  mockReplace.mockClear();
  (updateUser as jest.Mock).mockClear();
  (getUserProfile as jest.Mock).mockResolvedValue({
    id: "u1",
    name: "Nombre u1",
    surname: "Prueba",
    email: "u1@example.test",
    address: null,
    city: "LIMA",
    province: null,
    district: null,
    phoneNumber: "900000000",
    status: true,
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

it("un rol propio se muestra como tal y no se puede editar", () => {
  pintar();
  expect(fila("u2@example.test")).toHaveTextContent("Rol propio");
  expect(within(fila("u2@example.test")).queryByRole("button", { name: /Editar/ })).not.toBeInTheDocument();
  expect(within(fila("u1@example.test")).getByRole("button", { name: /Editar/ })).toBeInTheDocument();
});

it("lista los registrados sin pagar del mes pedido y marca a quien lo intentó", () => {
  mockQuery = "filtro=sin-pagar&mes=2026-11";
  pintar();
  expect(filas().map((f) => f.textContent?.match(/n\d@example\.test/)?.[0]).sort()).toEqual(["n1@example.test", "n2@example.test"]);
  expect(fila("n1@example.test")).toHaveTextContent("Intentó pagar");
  expect(fila("n2@example.test")).not.toHaveTextContent("Intentó pagar");
});

it("editar cambiando solo el teléfono manda solo el teléfono", async () => {
  pintar();
  fireEvent.click(within(fila("u1@example.test")).getByRole("button", { name: /Editar/ }));
  const telefono = await screen.findByLabelText("Teléfono");
  fireEvent.change(telefono, { target: { value: "988777666" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(updateUser).toHaveBeenCalledWith("u1", { phoneNumber: "988777666" }, "t"));
});

it("sin cambios no se manda nada", async () => {
  pintar();
  fireEvent.click(within(fila("u1@example.test")).getByRole("button", { name: /Editar/ }));
  await screen.findByLabelText("Teléfono");
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(screen.queryByLabelText("Teléfono")).not.toBeInTheDocument());
  expect(updateUser).not.toHaveBeenCalled();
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
