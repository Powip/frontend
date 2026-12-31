/** FEAT-43 T5: «Códigos de entrega» salió del menú; es una pestaña de «Entregas por validar». */
import type { ComponentProps } from "react";
import { render } from "@testing-library/react";
import { Sidebar } from "../Sidebar";

jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { capabilities: { view: false } }, isError: false }),
}));

const OWNER = "sidebar-owner-user";
const mockUser = {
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

  it("ya no está en el menú; «Entregas por validar» sí", () => {
    const { container } = render(<Sidebar />);
    expect(container.querySelector(LINK)).toBeNull();
    expect(container.querySelector('a[href="/operaciones/entregas-por-validar"]')).not.toBeNull();
  });
});
