/**
 * Ventas por chat (CRM) en el menú lateral (v16, capítulo 5): es un módulo más del menú de Powip,
 * con sus pantallas en desplegable por grupo (Hoy, Qué vendemos, Automático, Resultados, Ajustes).
 * Solo aparece con acceso confirmado por ms-crm; las pantallas de administración solo para el admin
 * del CRM y Pau solo con Pau pagado. Dentro del CRM (v19) el menú propio lista las pantallas y
 * aquí queda un solo enlace «Ventas por chat».
 */

import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { Sidebar, isChildActive } from "../Sidebar";

jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { capabilities: { view: false } }, isError: false }),
}));

jest.mock("@/features/equipo/EquipoUi", () => ({
  useEquipoAcceso: () => ({ data: undefined, isError: false }),
  useCompRol: () => ({ data: undefined }),
}));

type Acceso = { isSuccess: boolean; data?: { allowed: boolean; pau?: boolean } };
let mockCrmAccess: Acceso = { isSuccess: false };
jest.mock("@/hooks/useCrmPlan", () => ({
  useCrmAccess: () => mockCrmAccess,
}));

let mockCrmAdmin = true;
const mockUseCrmMe = jest.fn((_enabled?: boolean) => ({ isAdmin: mockCrmAdmin }));
jest.mock("@/hooks/useCrmMe", () => ({
  useCrmMe: (enabled?: boolean) => mockUseCrmMe(enabled),
}));

const mockUser = {
  id: "sidebar-crm-user",
  email: "sidebar-crm@negocio.invalid",
  name: "Fixture",
  surname: "User",
  role: "ADMINISTRADOR",
  permissions: [] as string[],
};

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { user: mockUser, company: { id: "co-crm" } },
    logout: jest.fn(),
    hasPermission: (permission: string) => mockUser.permissions.includes(permission),
  }),
}));

let mockPath = "/comercial/leads"; // fuera del CRM: el módulo es un desplegable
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

const enlacesCrm = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('a[href^="/comercial/ventas-chat"]')).map((a) => a.getAttribute("href"));

describe("Sidebar · módulo Ventas por chat", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
    mockPath = "/comercial/leads";
    mockCrmAdmin = true;
    mockUseCrmMe.mockClear();
  });

  it("sin acceso confirmado por ms-crm no aparece y no se pregunta el nivel del CRM", () => {
    mockCrmAccess = { isSuccess: true, data: { allowed: false } };
    render(<Sidebar />);
    expect(screen.queryByRole("button", { name: /Ventas por chat/ })).not.toBeInTheDocument();
    expect(mockUseCrmMe).toHaveBeenCalledWith(false);
  });

  it("mientras ms-crm no responde no aparece", () => {
    mockCrmAccess = { isSuccess: false };
    const { container } = render(<Sidebar />);
    expect(enlacesCrm(container)).toEqual([]);
  });

  it("es un módulo propio (no un enlace de Comercial), con Add-on y las pantallas por grupo", () => {
    mockCrmAccess = { isSuccess: true, data: { allowed: true, pau: true } };
    const { container } = render(<Sidebar />);
    const modulo = screen.getByRole("button", { name: /Ventas por chat/ });
    expect(modulo).toHaveTextContent("Add-on");
    expect(mockUseCrmMe).toHaveBeenCalledWith(true);
    fireEvent.click(modulo);
    expect(enlacesCrm(container)).toEqual([
      "/comercial/ventas-chat/bandeja",
      "/comercial/ventas-chat/llamadas",
      "/comercial/ventas-chat/agenda",
      "/comercial/ventas-chat/embudo",
      "/comercial/ventas-chat/rompe-vistos",
      "/comercial/ventas-chat/productos",
      "/comercial/ventas-chat/guion",
      "/comercial/ventas-chat/objeciones",
      "/comercial/ventas-chat/ficha",
      "/comercial/ventas-chat/seguimientos",
      "/comercial/ventas-chat/difusiones",
      "/comercial/ventas-chat/pau",
      "/comercial/ventas-chat/equipo",
      "/comercial/ventas-chat/auditoria",
      "/comercial/ventas-chat/colas",
      "/comercial/ventas-chat/ajustes",
    ]);
    for (const grupo of ["Hoy", "Qué vendemos", "Automático", "Resultados"]) {
      expect(screen.getByText(grupo)).toBeInTheDocument();
    }
    // «Ajustes» es grupo y pantalla a la vez.
    expect(screen.getAllByText("Ajustes")).toHaveLength(2);
    // Comercial ya no tiene el enlace suelto a la raíz del CRM.
    expect(container.querySelector('a[href="/comercial/ventas-chat"]')).toBeNull();
  });

  it("vendedora: sin pantallas de administración; sin Pau pagado no ve Pau", () => {
    mockCrmAccess = { isSuccess: true, data: { allowed: true, pau: false } };
    mockCrmAdmin = false;
    const { container } = render(<Sidebar />);
    fireEvent.click(screen.getByRole("button", { name: /Ventas por chat/ }));
    expect(enlacesCrm(container)).toEqual([
      "/comercial/ventas-chat/bandeja",
      "/comercial/ventas-chat/llamadas",
      "/comercial/ventas-chat/agenda",
      "/comercial/ventas-chat/embudo",
      "/comercial/ventas-chat/rompe-vistos",
      "/comercial/ventas-chat/productos",
      "/comercial/ventas-chat/guion",
      "/comercial/ventas-chat/ficha",
      "/comercial/ventas-chat/seguimientos",
      "/comercial/ventas-chat/difusiones",
    ]);
    expect(screen.queryByText("Resultados")).not.toBeInTheDocument();
  });

  it("dentro del CRM queda una sola entrada «Ventas por chat», activa y con Add-on (v19)", () => {
    mockCrmAccess = { isSuccess: true, data: { allowed: true, pau: true } };
    mockPath = "/comercial/ventas-chat/agenda";
    const { container } = render(<Sidebar />);
    expect(enlacesCrm(container)).toEqual(["/comercial/ventas-chat/bandeja"]);
    const enlace = container.querySelector('a[href="/comercial/ventas-chat/bandeja"]');
    expect(enlace).toHaveAttribute("aria-current", "page");
    expect(enlace).toHaveTextContent("Ventas por chat");
    expect(enlace).toHaveTextContent("Add-on");
    expect(screen.queryByText("Qué vendemos")).not.toBeInTheDocument();
  });

  it("una pantalla del CRM sigue activa en sus subrutas", () => {
    expect(isChildActive("/comercial/ventas-chat/bandeja/c-1", "/comercial/ventas-chat/bandeja")).toBe(true);
    expect(isChildActive("/comercial/ventas-chat/agenda", "/comercial/ventas-chat/bandeja")).toBe(false);
  });
});
