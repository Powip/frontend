/**
 * Tests: armazón de /superadmin — guarda, pestañas con ruta propia, enlace a Partners y «Actualizado».
 */
import { render, screen, within } from "@testing-library/react";
import SuperadminLayout from "../layout";

let mockPathname = "/superadmin/clientes";
const mockReplace = jest.fn();
let mockPlatformAdmin = true;
jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { accessToken: "t", user: { email: "superadmin@example.test", platformAdmin: mockPlatformAdmin } }, loading: false }),
}));
jest.mock("@/components/header/Header", () => ({ __esModule: true, default: () => null }));
jest.mock("@/hooks/useSuperadminData", () => {
  const listo = { dataUpdatedAt: new Date("2026-12-02T19:32:00Z").getTime(), isSuccess: true };
  return {
    useAdminOverview: () => listo,
    useAdminClients: () => listo,
    usePlatformUsage: () => listo,
    useUsersSummary: () => listo,
    useSuperadminCompanies: () => listo,
    useRefreshSuperadmin: () => jest.fn(),
  };
});

beforeEach(() => {
  mockReplace.mockReset();
  mockPlatformAdmin = true;
  mockPathname = "/superadmin/clientes";
});

it("muestra las secciones con la actual marcada y el enlace a Partners", () => {
  render(<SuperadminLayout>contenido</SuperadminLayout>);
  const nav = screen.getByRole("navigation", { name: "Secciones del superadmin" });
  const nombres = within(nav).getAllByRole("link").map((l) => l.textContent);
  expect(nombres).toEqual(["Resumen", "Clientes", "Ingresos", "Unit Economics", "Usuarios", "Historial", "Plataforma", "Configuración", "CRM", "Partners →"]);
  expect(within(nav).getByRole("link", { name: "Clientes" })).toHaveAttribute("aria-current", "page");
  expect(within(nav).getByRole("link", { name: "Resumen" })).not.toHaveAttribute("aria-current");
  expect(within(nav).getByRole("link", { name: "Partners →" })).toHaveAttribute("href", "/partners/admin");
  expect(screen.getByText("contenido")).toBeInTheDocument();
  expect(screen.getByText(/Actualizado 14:32/)).toBeInTheDocument();
});

it("muestraLasPestanasNuevasEnOrden: Unit Economics y Configuración con su ruta y la activa marcada", () => {
  mockPathname = "/superadmin/unit-economics";
  render(<SuperadminLayout>contenido</SuperadminLayout>);
  const nav = screen.getByRole("navigation", { name: "Secciones del superadmin" });
  const nombres = within(nav).getAllByRole("link").map((l) => l.textContent);
  expect(nombres).toEqual(["Resumen", "Clientes", "Ingresos", "Unit Economics", "Usuarios", "Historial", "Plataforma", "Configuración", "CRM", "Partners →"]);
  const unit = within(nav).getByRole("link", { name: "Unit Economics" });
  expect(unit).toHaveAttribute("href", "/superadmin/unit-economics");
  expect(unit).toHaveAttribute("aria-current", "page");
  const config = within(nav).getByRole("link", { name: "Configuración" });
  expect(config).toHaveAttribute("href", "/superadmin/configuracion");
  expect(config).not.toHaveAttribute("aria-current");
  expect(within(nav).getByRole("link", { name: "Clientes" })).not.toHaveAttribute("aria-current");
});

it("quien no es superadmin vuelve al inicio sin ver nada", () => {
  mockPlatformAdmin = false;
  render(<SuperadminLayout>contenido</SuperadminLayout>);
  expect(mockReplace).toHaveBeenCalledWith("/");
  expect(screen.queryByText("contenido")).not.toBeInTheDocument();
});
