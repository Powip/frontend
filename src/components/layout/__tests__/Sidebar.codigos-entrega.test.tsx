/**
 * Módulo Repartidor (item 140), parte 3 · «Códigos de entrega» solo lo ve el dueño del negocio (company.userId).
 * Un administrador que no es el dueño no lo ve; el servidor también lo rechaza.
 */
import type { ComponentProps } from "react";
import { render } from "@testing-library/react";
import { Sidebar } from "../Sidebar";

jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { capabilities: { view: false } }, isError: false }),
}));

const OWNER = "sidebar-owner-user";
let mockUser = {
  id: OWNER,
  email: "joel@aranni.com.pe",
  name: "Fixture",
  surname: "Owner",
  role: "ADMINISTRADOR",
  permissions: ["VIEW_DASHBOARD", "VIEW_FINANCES", "MANAGE_OPERATIONS"] as string[],
};

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { user: mockUser, company: { id: "company-1", userId: OWNER } },
    logout: jest.fn(),
    hasPermission: (permission: string) => mockUser.permissions.includes(permission),
  }),
}));

jest.mock("next/navigation", () => ({
  usePathname: () => "/operaciones/codigos-entrega",
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: jest.fn() }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: (props: ComponentProps<"a">) => <a {...props} />,
}));

const LINK = 'a[href="/operaciones/codigos-entrega"]';

describe("Sidebar · Códigos de entrega", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
  });

  it("el dueño lo ve", () => {
    mockUser = { ...mockUser, id: OWNER };
    const { container } = render(<Sidebar />);
    expect(container.querySelector(LINK)).not.toBeNull();
  });

  it("el dueño con otro correo no lo ve (módulo solo para joel@aranni.com.pe)", () => {
    mockUser = { ...mockUser, id: OWNER, email: "dueno@negocio.invalid" };
    const { container } = render(<Sidebar />);
    expect(container.querySelector(LINK)).toBeNull();
  });

  it("un administrador que no es el dueño no lo ve", () => {
    mockUser = { ...mockUser, id: "otro-admin", email: "joel@aranni.com.pe" };
    const { container } = render(<Sidebar />);
    expect(container.querySelector(LINK)).toBeNull();
  });
});
