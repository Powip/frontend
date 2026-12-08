import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import UsersPage from "@/app/usuarios/page";
import { getUsersByCompany } from "@/services/userService";
import { getUsersPage, listInvitations } from "../usersMockupService";

let enabled = true;
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: {
      user: { id: "actor" },
      company: { id: "company", name: "Tienda" },
      accessToken: "token",
    },
    hasPermission: () => true,
  }),
}));
jest.mock("@/components/header/HeaderConfig", () => ({
  HeaderConfig: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
jest.mock("@/components/modals/UserModal", () => ({ __esModule: true, default: () => null }));
jest.mock("../RolesPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("../UserChangesPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("../useCompanyRoles", () => ({
  useCompanyRoles: () => ({ roles: [], loading: false, error: "", refresh: jest.fn() }),
}));
jest.mock("../useUsersMockupAccess", () => ({
  useUsersMockupAccess: () => ({ scope: "s", enabled, loading: false }),
}));
jest.mock("../usersMockupService", () => ({
  ...jest.requireActual("../usersMockupService"),
  getUsersPage: jest.fn(),
  listInvitations: jest.fn(),
}));
jest.mock("@/services/userService", () => ({ getUsersByCompany: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const ana = {
  id: "a",
  name: "Ana",
  surname: "Pérez",
  email: "ana@example.com",
  identityDocument: "1",
  status: true,
  role: { id: "r", name: "VENTAS" },
};
const pageResult = (page: number, pageSize: number) => ({
  items: [ana],
  page,
  pageSize,
  total: 120,
  totalPages: Math.ceil(120 / pageSize),
  counts: { total: 120, active: 100, inactive: 20, customRoles: 3 },
});

beforeEach(() => {
  jest.clearAllMocks();
  enabled = true;
  (getUsersPage as jest.Mock).mockImplementation(async (query) =>
    pageResult(query.page, query.pageSize),
  );
  (listInvitations as jest.Mock).mockResolvedValue([]);
  (getUsersByCompany as jest.Mock).mockResolvedValue([ana]);
});

test("con acceso: lista paginada en el servidor, conteos del servidor e invitar", async () => {
  const user = userEvent.setup();
  render(<UsersPage />);
  await screen.findByText("Ana Pérez");
  expect(getUsersPage).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 50 }));
  expect(getUsersByCompany).not.toHaveBeenCalled();
  const summary = screen.getByTestId("users-summary");
  expect(within(summary).getByText("Activos ahora").nextSibling).toHaveTextContent("100");
  expect(within(summary).getByText("Roles personalizados").nextSibling).toHaveTextContent("3");
  expect(screen.getByRole("button", { name: /Invitar por email/ })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: /Usuarios \(120\)/ })).toBeInTheDocument();

  await user.selectOptions(screen.getByLabelText("Por página"), "10");
  await waitFor(() =>
    expect(getUsersPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, pageSize: 10 }),
    ),
  );
});

test("sin acceso: pantalla de siempre, sin invitar ni lista del servidor", async () => {
  enabled = false;
  render(<UsersPage />);
  await screen.findByText("Ana Pérez");
  expect(getUsersByCompany).toHaveBeenCalled();
  expect(getUsersPage).not.toHaveBeenCalled();
  expect(listInvitations).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /Invitar por email/ })).not.toBeInTheDocument();
  expect(screen.queryByText("Roles personalizados")).not.toBeInTheDocument();
});
