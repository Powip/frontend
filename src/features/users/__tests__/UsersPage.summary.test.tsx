import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import UsersPage from "@/app/usuarios/page";
import * as csv from "../usersCsv";

let permissions: string[] = ["MANAGE_USERS"];
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { user: { id: "actor" }, company: { id: "company" }, accessToken: "token" },
    hasPermission: (name: string) => permissions.includes(name),
  }),
}));
jest.mock("@/components/header/HeaderConfig", () => ({
  HeaderConfig: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
jest.mock("@/components/modals/UserModal", () => ({ __esModule: true, default: () => null }));
jest.mock("../RolesPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("../UserChangesPanel", () => ({
  __esModule: true,
  default: () => <p>Panel historial</p>,
}));
jest.mock("../useCompanyRoles", () => ({
  useCompanyRoles: () => ({ roles: [], loading: false, error: "", refresh: jest.fn() }),
}));
jest.mock("@/services/userService", () => ({
  getUsersByCompany: jest.fn().mockResolvedValue([
    {
      id: "a",
      name: "Ana",
      surname: "Pérez",
      email: "ana@example.com",
      identityDocument: "1",
      status: true,
      lastSignInAt: "2026-12-02T15:30:00Z",
      role: { id: "r", name: "VENTAS" },
    },
    {
      id: "b",
      name: "Luis",
      surname: "Ríos",
      email: "luis@example.com",
      identityDocument: "2",
      status: false,
      role: { id: "r", name: "VENTAS" },
    },
    {
      id: "c",
      name: "Eva",
      surname: "Soto",
      email: "eva@example.com",
      identityDocument: "3",
      status: true,
      role: { id: "r", name: "VENTAS" },
    },
  ]),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

beforeEach(() => {
  permissions = ["MANAGE_USERS"];
});

test("muestra tarjetas de total, activos e inactivos y el último acceso", async () => {
  render(<UsersPage />);
  await screen.findByText("Ana Pérez");
  const summary = screen.getByTestId("users-summary");
  expect(within(summary).getByText("Total").nextSibling).toHaveTextContent("3");
  expect(within(summary).getByText("Activos").nextSibling).toHaveTextContent("2");
  expect(within(summary).getByText("Inactivos").nextSibling).toHaveTextContent("1");
  expect(screen.getByRole("columnheader", { name: "Último acceso" })).toBeInTheDocument();
  expect(screen.getAllByText("Nunca")).toHaveLength(2);
});

test("exporta a CSV los usuarios filtrados", async () => {
  const download = jest.spyOn(csv, "downloadCsv").mockImplementation(() => undefined);
  const user = userEvent.setup();
  render(<UsersPage />);
  await screen.findByText("Ana Pérez");
  await user.type(screen.getByPlaceholderText(/Buscar/), "luis");
  await user.click(screen.getByRole("button", { name: /Exportar CSV/ }));
  expect(download).toHaveBeenCalledTimes(1);
  const [name, content] = download.mock.calls[0];
  expect(name).toMatch(/^usuarios-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(content).toContain("luis@example.com");
  expect(content).not.toContain("ana@example.com");
});

test("la pestaña Historial solo aparece con MANAGE_USERS", async () => {
  const user = userEvent.setup();
  const view = render(<UsersPage />);
  await screen.findByText("Ana Pérez");
  await user.click(screen.getByRole("tab", { name: "Historial" }));
  expect(screen.getByText("Panel historial")).toBeInTheDocument();
  view.unmount();

  permissions = [];
  render(<UsersPage />);
  await screen.findByText("Ana Pérez");
  expect(screen.queryByRole("tab", { name: "Historial" })).not.toBeInTheDocument();
});
