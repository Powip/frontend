import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axiosAuth from "@/lib/axiosAuth";
import ForcedPasswordChange from "../ForcedPasswordChange";

const logout = jest.fn().mockResolvedValue(undefined);
const replace = jest.fn();
let mockUser: { id: string; companyId?: string } = { id: "u-1", companyId: "c-1" };
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { user: mockUser }, logout }),
}));
jest.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const previousApi = process.env.NEXT_PUBLIC_API_USERS;

beforeAll(() => {
  process.env.NEXT_PUBLIC_API_USERS = "http://auth.test/api/v1";
});
afterAll(() => {
  process.env.NEXT_PUBLIC_API_USERS = previousApi;
});
beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: "u-1", companyId: "c-1" };
});

const page = () =>
  render(
    <ForcedPasswordChange>
      <p>Página privada</p>
    </ForcedPasswordChange>,
  );

it("sin clave temporal deja ver la página", async () => {
  get.mockResolvedValue({ data: { mustChangePassword: false } });
  page();
  await waitFor(() => expect(get).toHaveBeenCalled());
  expect(screen.getByText("Página privada")).toBeInTheDocument();
});

it("sin empresa (alta o pago del plan) no consulta ms-auth", async () => {
  mockUser = { id: "u-1" };
  page();
  expect(screen.getByText("Página privada")).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(get).not.toHaveBeenCalled();
});

it("si la consulta falla no bloquea", async () => {
  get.mockRejectedValue(new Error("red"));
  page();
  await waitFor(() => expect(get).toHaveBeenCalled());
  expect(screen.getByText("Página privada")).toBeInTheDocument();
});

it("con clave temporal obliga a cambiarla y cierra la sesión", async () => {
  get.mockResolvedValue({ data: { mustChangePassword: true } });
  post.mockResolvedValue({ data: {} });
  page();
  expect(await screen.findByTestId("forced-password-change")).toBeInTheDocument();
  expect(screen.queryByText("Página privada")).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Contraseña temporal *"), {
    target: { value: "temp1234" },
  });
  fireEvent.change(screen.getByLabelText("Nueva contraseña *"), { target: { value: "temp1234" } });
  fireEvent.change(screen.getByLabelText("Confirmar nueva contraseña *"), {
    target: { value: "temp1234" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar contraseña" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/distinta a la temporal/);

  fireEvent.change(screen.getByLabelText("Nueva contraseña *"), { target: { value: "propia123" } });
  fireEvent.change(screen.getByLabelText("Confirmar nueva contraseña *"), {
    target: { value: "propia123" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Guardar contraseña" }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  expect(post).toHaveBeenCalledWith("http://auth.test/api/v1/auth/update-password", {
    userId: "u-1",
    currentPassword: "temp1234",
    newPassword: "propia123",
    confirmPassword: "propia123",
  });
  expect(logout).toHaveBeenCalled();
});
