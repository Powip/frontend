/**
 * Tests: el menú «Acciones» de cada fila de Usuarios contra el DropdownMenu REAL de Radix (FEAT-37 T3-4, revisión final).
 * `UsuariosView.test.tsx` pinta las opciones con un mock del menú; acá no se mockea, para fijar lo que solo Radix hace:
 * una opción deshabilitada (`aria-disabled`, no `disabled`) no ejecuta su acción ni cierra el menú (`onSelect` con
 * `preventDefault`) y su motivo es accesible (tooltip y descripción de la opción). T6-2b: el kebab de tres puntos sigue
 * llamándose «Acciones de …» y nada de lo que se hace en su menú abre el cajón de la fila. Datos inventados.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { UserSummary } from "@/lib/superadmin/types";
import { cambiarEstado, getPerfilUsuario, mandarLinkContrasena } from "@/services/superadminUsuarios";
import { UsuariosView } from "../_components/UsuariosView";

const mockSesionId = "admin-1";
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/superadmin/usuarios",
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { accessToken: "t", user: { id: mockSesionId, email: "admin@example.test" } } }),
}));
jest.mock("@/services/userService", () => ({
  updateUser: jest.fn(),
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
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useQuery: () => ({ data: [{ id: "r1", name: "VENTAS" }] }),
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
  useSuperadminCompanies: () => mockHooks.companies,
  // T6-2b: los KPIs y la pestaña «Actividad» del cajón (acá no se abre).
  useUsersSummary: () => mockHooks.summary,
  usePlatformAdmins: () => mockHooks.admins,
  useAdminActions: () => mockHooks.acciones,
}));
// T5-7: la lista llega como una página de ms-auth.
jest.mock("@/hooks/useSuperadminListas", () => ({
  useUsuariosPagina: () => {
    const consulta = mockHooks.users as { data: unknown[] };
    return { ...consulta, isPlaceholderData: false, data: { data: consulta.data, meta: { page: 1, page_size: 25, total: consulta.data.length } } };
  },
}));
jest.mock("@/services/superadminListas", () => ({ getTodosLosUsuarios: jest.fn() }));

beforeAll(() => {
  // jsdom no trae lo que el menú de Radix pide al abrirse; el navegador sí.
  class ResizeObserverFalso {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverFalso;
  Element.prototype.scrollIntoView = jest.fn();
  Element.prototype.hasPointerCapture = jest.fn(() => false);
  Element.prototype.releasePointerCapture = jest.fn();
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => "00000000-0000-4000-8000-000000000001",
  });
});

beforeEach(() => {
  for (const mock of [cambiarEstado, getPerfilUsuario, mandarLinkContrasena]) (mock as jest.Mock).mockReset().mockResolvedValue({});
  mockHooks.companies = ok([{ id: "c1", name: "Empresa c1", userId: "u0" }]);
  // La propia cuenta (todo deshabilitado, «Es tu propia cuenta»), una común y una protegida («Cuenta protegida»).
  mockHooks.users = ok([user(mockSesionId), user("u1"), user("s1", { roleName: "SYSTEM" })]);
  mockHooks.summary = ok((mockHooks.users as { data: UserSummary[] }).data);
  mockHooks.admins = ok([]);
  mockHooks.acciones = { data: [], isPending: false, isError: false, isFetching: false, error: null, aviso: null, refetch: jest.fn() };
});

const pintar = () =>
  render(
    <TooltipProvider>
      <UsuariosView now={new Date("2026-12-02T15:00:00Z")} />
    </TooltipProvider>,
  );

/** Abre el menú real de esa fila con el teclado (Enter sobre «Acciones»), como lo haría quien no usa el puntero. */
async function abrirMenu(correo: string) {
  const fila = within(screen.getByRole("table", { name: "Usuarios" }))
    .getAllByRole("row")
    .find((f) => f.textContent?.includes(correo)) as HTMLElement;
  fireEvent.keyDown(within(fila).getByRole("button", { name: /^Acciones de/ }), { key: "Enter" });
  return screen.findByRole("menu");
}

const opcion = (nombre: string | RegExp) => screen.getByRole("menuitem", { name: nombre });

/** El cajón de la fila abierto se reconoce por sus pestañas. */
const cajonAbierto = () => screen.queryByRole("tab", { name: "Perfil" }) !== null;

describe("menú real de Radix en Usuarios", () => {
  it("opcionDeshabilitadaNoEjecutaSuAccion: el clic y el teclado no abren nada, no llaman al servicio y el menú sigue abierto", async () => {
    pintar();
    const menu = await abrirMenu(`${mockSesionId}@example.test`);
    const opciones = within(menu).getAllByRole("menuitem");
    expect(opciones).toHaveLength(4);

    for (const o of opciones) {
      expect(o).toHaveAttribute("aria-disabled", "true");
      // Con `aria-disabled` y no `disabled`: la opción sigue pudiendo recibir el foco (y con él, su motivo).
      expect(o).not.toHaveAttribute("disabled");
      expect(o).not.toHaveAttribute("data-disabled");
      fireEvent.click(o);
      // Enter sobre una opción de Radix hace el mismo clic: tampoco ejecuta nada.
      fireEvent.keyDown(o, { key: "Enter" });
      fireEvent.keyDown(o, { key: " " });
    }
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(cambiarEstado).not.toHaveBeenCalled();
    expect(getPerfilUsuario).not.toHaveBeenCalled();
    expect(mandarLinkContrasena).not.toHaveBeenCalled();
    // `onSelect` con `preventDefault`: elegir lo deshabilitado no cierra el menú.
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("una opción habilitada sí ejecuta su acción y cierra el menú (lo que distingue a la anterior)", async () => {
    pintar();
    await abrirMenu("u1@example.test");
    for (const o of screen.getAllByRole("menuitem")) expect(o).not.toHaveAttribute("aria-disabled");
    fireEvent.click(opcion("Desactivar"));
    expect(await screen.findByRole("dialog", { name: "Desactivar usuario" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("motivoAccesible: al enfocar una opción deshabilitada el tooltip dice por qué y la opción lo trae como descripción", async () => {
    pintar();
    await abrirMenu(`${mockSesionId}@example.test`);
    const desactivar = opcion("Desactivar");
    fireEvent.focus(desactivar);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Es tu propia cuenta");
    // `aria-describedby` apunta al tooltip: un lector de pantalla lee la opción y después el motivo.
    expect(desactivar).toHaveAccessibleDescription("Es tu propia cuenta");
  });

  it("cuentaProtegida: las cuatro opciones de una cuenta SYSTEM dicen «Cuenta protegida» y ninguna ejecuta nada", async () => {
    pintar();
    const menu = await abrirMenu("s1@example.test");
    const opciones = within(menu).getAllByRole("menuitem");
    expect(opciones).toHaveLength(4);
    for (const o of opciones) {
      expect(o).toHaveAttribute("aria-disabled", "true");
      fireEvent.focus(o);
      await waitFor(() => expect(o).toHaveAccessibleDescription("Cuenta protegida"));
      fireEvent.click(o);
    }
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(cambiarEstado).not.toHaveBeenCalled();
    expect(getPerfilUsuario).not.toHaveBeenCalled();
  });
});

describe("el menú real de la fila no abre el cajón (T6-2b)", () => {
  it("el clic en el kebab y abrir su menú con el teclado no abren el cajón; el kebab sigue llamándose «Acciones de …»", async () => {
    pintar();
    const fila = within(screen.getByRole("table", { name: "Usuarios" }))
      .getAllByRole("row")
      .find((f) => f.textContent?.includes("u1@example.test")) as HTMLElement;
    // El clic que sigue al puntero es el que llegaría a la fila.
    fireEvent.click(within(fila).getByRole("button", { name: "Acciones de Nombre u1 Prueba" }));
    expect(cajonAbierto()).toBe(false);
    expect(await abrirMenu("u1@example.test")).toBeInTheDocument();
    expect(cajonAbierto()).toBe(false);
  });

  it("elegir una opción deshabilitada no abre nada, ni el cajón", async () => {
    pintar();
    await abrirMenu(`${mockSesionId}@example.test`);
    fireEvent.click(opcion("Desactivar"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(cajonAbierto()).toBe(false);
  });

  it("elegir una opción habilitada abre su diálogo y no el cajón", async () => {
    pintar();
    await abrirMenu("u1@example.test");
    fireEvent.click(opcion("Desactivar"));
    expect(await screen.findByRole("dialog", { name: "Desactivar usuario" })).toBeInTheDocument();
    expect(cajonAbierto()).toBe(false);
  });

  it("un clic en la fila (fuera del menú) sí abre el cajón", () => {
    pintar();
    const fila = within(screen.getByRole("table", { name: "Usuarios" }))
      .getAllByRole("row")
      .find((f) => f.textContent?.includes("u1@example.test")) as HTMLElement;
    fireEvent.click(fila);
    expect(cajonAbierto()).toBe(true);
  });
});
