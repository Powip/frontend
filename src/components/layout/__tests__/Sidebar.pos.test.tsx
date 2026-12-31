/**
 * Punto de Venta en el menú: lo decide ms-ventas (GET /pos/acceso), sin variable en Vercel.
 * Si la llamada falla (403 u otro error) o aún no responde, no aparece nada del POS.
 */

import { render } from "@testing-library/react";
import type { ComponentProps } from "react";
import { Sidebar } from "../Sidebar";

jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { capabilities: { view: false } }, isError: false }),
}));

jest.mock("@/features/equipo/EquipoUi", () => ({
  useEquipoAcceso: () => ({ data: undefined, isError: false }),
  useCompRol: () => ({ data: undefined }),
}));

type Acceso = { data?: { userId: string; esAdmin: boolean }; isError: boolean };
let mockAcceso: Acceso = { data: undefined, isError: false };
const mockUsePosAcceso = jest.fn((_enabled?: boolean) => mockAcceso);
jest.mock("@/features/pos/PosUi", () => ({
  usePosAcceso: (enabled?: boolean) => mockUsePosAcceso(enabled),
}));

let mockPath = "/punto-de-venta/vender"; // abre el grupo Punto de Venta si se muestra
let mockUser = {
  id: "sidebar-pos-user",
  email: "sidebar-pos@negocio.invalid",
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
  usePathname: () => mockPath,
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: jest.fn() }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: (props: ComponentProps<"a">) => <a {...props} />,
}));

const enlacesPos = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('a[href^="/punto-de-venta"]')).map((a) =>
    a.getAttribute("href"),
  );

describe("Sidebar · Punto de Venta", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    mockUser = { ...mockUser, role: "ADMINISTRADOR", permissions: [] };
    mockPath = "/punto-de-venta/vender";
    mockUsePosAcceso.mockClear();
  });

  it("ms-ventas responde que no (403): no aparece el Punto de Venta", () => {
    mockAcceso = { data: undefined, isError: true };
    expect(enlacesPos(render(<Sidebar />).container)).toEqual([]);
  });

  it("mientras ms-ventas no responde: no aparece el Punto de Venta", () => {
    mockAcceso = { data: undefined, isError: false };
    expect(enlacesPos(render(<Sidebar />).container)).toEqual([]);
  });

  it("dueño habilitado: ve todas las pantallas del POS", () => {
    mockAcceso = { data: { userId: "u1", esAdmin: true }, isError: false };
    expect(enlacesPos(render(<Sidebar />).container)).toEqual([
      "/punto-de-venta/vender",
      "/punto-de-venta/cajas",
      "/punto-de-venta/reportes",
      "/punto-de-venta/dashboard",
      "/punto-de-venta/puntos-venta",
      "/punto-de-venta/caja-chica",
      "/punto-de-venta/auditoria",
      "/punto-de-venta/mi-plan",
    ]);
  });

  it("cajero habilitado: solo vender, cajas y sus ventas", () => {
    mockAcceso = { data: { userId: "u2", esAdmin: false }, isError: false };
    expect(enlacesPos(render(<Sidebar />).container)).toEqual([
      "/punto-de-venta/vender",
      "/punto-de-venta/cajas",
      "/punto-de-venta/reportes",
    ]);
  });

  it("Cuentas por cobrar va dentro de Finanzas y solo con el POS habilitado", () => {
    mockPath = "/finanzas"; // abre el grupo Finanzas
    mockAcceso = { data: { userId: "u1", esAdmin: true }, isError: false };
    expect(enlacesPos(render(<Sidebar />).container)).toEqual([
      "/punto-de-venta/cuentas-por-cobrar",
    ]);
    mockAcceso = { data: undefined, isError: true };
    expect(enlacesPos(render(<Sidebar />).container)).toEqual([]);
  });

  it("courier: ni siquiera pregunta a ms-ventas", () => {
    mockUser = { ...mockUser, role: "COURIER" };
    mockAcceso = { data: undefined, isError: false };
    render(<Sidebar />);
    expect(mockUsePosAcceso).toHaveBeenCalledWith(false);
  });
});
