/**
 * FEAT-40 auditoría #11 — «Cerrar sesión» pasa por `confirmLeaveIfUnsaved`: sin una pantalla con cambios sin guardar
 * (con `guardLogout`) cierra sesión en el acto, como antes; con cambios, abre el diálogo de esa pantalla y solo cierra
 * sesión si el usuario confirma. Auth y navegación son dobles de prueba.
 */
import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { Sidebar } from "../Sidebar";

jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { capabilities: { view: false } }, isError: false }),
}));

const logout = jest.fn();
const push = jest.fn();
const replace = jest.fn();

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: {
      user: {
        id: "sidebar-logout-user",
        email: "sidebar-logout@negocio.invalid",
        name: "Fixture",
        surname: "User",
        role: "ADMINISTRADOR",
        permissions: [] as string[],
      },
    },
    logout,
    hasPermission: () => true,
  }),
}));
jest.mock("next/navigation", () => ({
  usePathname: () => "/configuracion/etiquetas",
  useRouter: () => ({ push, replace }),
}));
jest.mock("next-themes", () => ({ useTheme: () => ({ theme: "light", setTheme: jest.fn() }) }));
jest.mock("next/link", () => ({ __esModule: true, default: (props: ComponentProps<"a">) => <a {...props} /> }));

/** Una pantalla con la guardia del editor de etiquetas. */
function Editor({ dirty }: { dirty: boolean }) {
  const { dialog } = useUnsavedChangesGuard(dirty, {
    description: "Si sales ahora se pierden los cambios de la plantilla.",
    cancelLabel: "Cancelar",
    confirmLabel: "Confirmar",
    guardLogout: true,
  });
  return dialog;
}

const renderWith = (dirty: boolean | null) =>
  render(
    <>
      <Sidebar />
      {dirty !== null && <Editor dirty={dirty} />}
    </>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
});

describe("Sidebar · «Cerrar sesión» con cambios sin guardar", () => {
  it("sin una pantalla con guardia, cierra sesión en el acto", async () => {
    renderWith(null);
    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/login");
  });

  it("sin cambios, cierra sesión en el acto", async () => {
    renderWith(false);
    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/login");
  });

  it("con cambios pregunta: «Cancelar» se queda; «Confirmar» cierra sesión", async () => {
    renderWith(true);
    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(screen.getByText("Si sales ahora se pierden los cambios de la plantilla.")).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(logout).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/login");
  });
});
