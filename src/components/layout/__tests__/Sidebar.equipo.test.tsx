/**
 * Módulo Equipo en el menú: lo decide ms-ventas (GET /equipo/acceso), sin variable en Vercel.
 * Si la llamada falla (403 u otro error) o aún no responde, el grupo Equipo no aparece.
 */

import { render } from "@testing-library/react";
import type { ComponentProps } from "react";
import { Sidebar } from "../Sidebar";

jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { capabilities: { view: false } }, isError: false }),
}));

type Acceso = { data?: { userId: string; esAdmin: boolean }; isError: boolean };
let mockAcceso: Acceso = { data: undefined, isError: false };
const mockUseEquipoAcceso = jest.fn((_enabled?: boolean) => mockAcceso);
let mockRol: { data?: { esAdmin: boolean; esAprobador: boolean } } = { data: undefined };
jest.mock("@/features/equipo/EquipoUi", () => ({
  useEquipoAcceso: (enabled?: boolean) => mockUseEquipoAcceso(enabled),
  useCompRol: () => mockRol,
}));

let mockUser = {
  id: "sidebar-equipo-user",
  email: "sidebar-equipo@negocio.invalid",
  name: "Fixture",
  surname: "User",
  role: "ADMINISTRADOR",
  permissions: [] as string[],
};

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { user: mockUser },
    logout: jest.fn(),
    hasPermission: (permission: string) => mockUser.permissions.includes(permission),
  }),
}));

jest.mock("next/navigation", () => ({
  usePathname: () => "/equipo/cuotas", // abre el grupo Equipo si se muestra
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: jest.fn() }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: (props: ComponentProps<"a">) => <a {...props} />,
}));

const enlacesEquipo = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('a[href^="/equipo"]')).map((a) => a.getAttribute("href"));

describe("Sidebar · módulo Equipo", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    mockUser = { ...mockUser, role: "ADMINISTRADOR", permissions: [] };
    mockUseEquipoAcceso.mockClear();
  });

  it("ms-ventas responde que no (403): no aparece Equipo", () => {
    mockAcceso = { data: undefined, isError: true };
    expect(enlacesEquipo(render(<Sidebar />).container)).toEqual([]);
  });

  it("mientras ms-ventas no responde: no aparece Equipo", () => {
    mockAcceso = { data: undefined, isError: false };
    expect(enlacesEquipo(render(<Sidebar />).container)).toEqual([]);
  });

  it("administrador habilitado: ve las pantallas de administración y Mi rendimiento", () => {
    mockAcceso = { data: { userId: "u1", esAdmin: true }, isError: false };
    expect(enlacesEquipo(render(<Sidebar />).container)).toEqual([
      "/equipo/cuotas",
      "/equipo/campanas",
      "/equipo/notas",
      "/equipo/configuracion",
      "/equipo/administracion",
      "/equipo/mi-rendimiento",
    ]);
  });

  it("aprobador de comisiones: Cuotas, Configuración (solo lectura) y Mi rendimiento", () => {
    mockAcceso = { data: { userId: "u3", esAdmin: false }, isError: false };
    mockRol = { data: { esAdmin: false, esAprobador: true } };
    expect(enlacesEquipo(render(<Sidebar />).container)).toEqual([
      "/equipo/cuotas",
      "/equipo/configuracion",
      "/equipo/mi-rendimiento",
    ]);
    mockRol = { data: undefined };
  });

  it("colaborador habilitado: solo Mi rendimiento", () => {
    mockAcceso = { data: { userId: "u2", esAdmin: false }, isError: false };
    expect(enlacesEquipo(render(<Sidebar />).container)).toEqual(["/equipo/mi-rendimiento"]);
  });

  it("courier: ni siquiera pregunta a ms-ventas", () => {
    mockUser = { ...mockUser, role: "COURIER" };
    mockAcceso = { data: undefined, isError: false };
    render(<Sidebar />);
    expect(mockUseEquipoAcceso).toHaveBeenCalledWith(false);
  });
});
