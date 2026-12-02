/**
 * Módulo Repartidor (item 140) · «Links repartidores» se ve en Operaciones para todos los roles de la empresa.
 * El rol COURIER (personal del courier, H8-D5) sigue viendo solo su portal /almacen.
 */
import type { ComponentProps } from "react";
import { render } from "@testing-library/react";
import { Sidebar } from "../Sidebar";

jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { capabilities: { view: false } }, isError: false }),
}));

let mockUser = {
  id: "sidebar-rep-user",
  email: "sidebar-rep@negocio.invalid",
  name: "Fixture",
  surname: "User",
  role: "VENTAS",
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
  usePathname: () => "/operaciones/links-repartidores",
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: jest.fn() }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: (props: ComponentProps<"a">) => <a {...props} />,
}));

const LINK = 'a[href="/operaciones/links-repartidores"]';

describe("Sidebar · Links repartidores", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
  });

  it.each([
    ["ADMINISTRADOR", ["VIEW_DASHBOARD", "VIEW_FINANCES", "MANAGE_OPERATIONS"]],
    ["OPERACIONES", ["VIEW_DASHBOARD", "MANAGE_OPERATIONS"]],
    ["VENTAS", ["VIEW_DASHBOARD", "VIEW_SALES"]],
    ["CALLER", ["VIEW_SALES"]],
    ["USUARIO", []],
  ])("%s ve el enlace", (role, permissions) => {
    mockUser = { ...mockUser, role, permissions };
    const { container } = render(<Sidebar />);
    expect(container.querySelector(LINK)).not.toBeNull();
  });

  it("el rol COURIER no lo ve: su portal es /almacen", () => {
    mockUser = { ...mockUser, role: "COURIER", permissions: ["MANAGE_ALMACEN"] };
    const { container } = render(<Sidebar />);
    expect(container.querySelector(LINK)).toBeNull();
  });
});
