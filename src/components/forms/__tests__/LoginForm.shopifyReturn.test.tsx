/**
 * Tests: LoginForm · regreso a /shopify/vincular
 *
 * Quien llega desde /shopify/vincular sin empresa ni plan vuelve a esa página, que ya sabe qué
 * hacer sin empresa (revisar el plan de Shopify). Cualquier otro regreso conserva el gate de siempre.
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import { useAuth } from "@/contexts/AuthContext";
import { getPartnerLoginStatus } from "@/features/partners/services/get-partner-login-status";
import LoginForm from "../LoginForm";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
}));

jest.mock("axios", () => {
  const actual = jest.requireActual("axios");
  return { ...actual, __esModule: true, default: { ...actual.default, post: jest.fn(), get: jest.fn() } };
});

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));

jest.mock("@/features/partners/services/get-partner-login-status", () => ({
  getPartnerLoginStatus: jest.fn(),
}));

jest.mock("../../modals/forgotPasswortModal", () => ({ __esModule: true, default: () => null }));

const mockPost = jest.mocked(axios.post);
const mockUseAuth = jest.mocked(useAuth);
const mockGetPartnerLoginStatus = jest.mocked(getPartnerLoginStatus);
const mockLogin = jest.fn();

interface LoginResult {
  company: unknown;
  subscription: { status: string } | null;
  user?: { companyId?: string };
}

function setupLogin(result: LoginResult, returnTo: string | null) {
  mockPost.mockResolvedValue({ data: { accessToken: "new-token" } });
  mockLogin.mockResolvedValue({ accessToken: "new-token", user: {}, exp: 0, ...result });
  window.history.replaceState(null, "", returnTo ? `/login?volver=${encodeURIComponent(returnTo)}` : "/login");
}

async function submitLogin() {
  const user = userEvent.setup();
  render(<LoginForm />);
  await user.type(screen.getByLabelText(/correo electrónico/i), "tienda@example.com");
  await user.type(screen.getByLabelText(/^contraseña$/i), "secret");
  await user.click(screen.getByRole("button", { name: /ingresar/i }));
}

beforeEach(() => {
  mockPush.mockReset();
  mockPost.mockReset();
  mockLogin.mockReset();
  mockGetPartnerLoginStatus.mockReset();
  mockGetPartnerLoginStatus.mockResolvedValue("not_partner");
  mockUseAuth.mockReturnValue({ auth: null, login: mockLogin, inventories: [] } as unknown as ReturnType<typeof useAuth>);
});

afterEach(() => window.history.replaceState(null, "", "/"));

describe("LoginForm · regreso a /shopify/vincular", () => {
  it("sin empresa ni plan, con volver=/shopify/vincular → vuelve a /shopify/vincular", async () => {
    setupLogin({ company: null, subscription: null }, "/shopify/vincular");

    await submitLogin();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/shopify/vincular"));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalledWith("/sin-plan");
  });

  it("sin empresa y con plan activo, con volver=/shopify/vincular → vuelve a /shopify/vincular", async () => {
    setupLogin({ company: null, subscription: { status: "ACTIVE" } }, "/shopify/vincular");

    await submitLogin();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/shopify/vincular"));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("sin empresa ni plan, sin volver → /sin-plan igual que hoy", async () => {
    setupLogin({ company: null, subscription: null }, null);

    await submitLogin();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/sin-plan"));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it.each(["/dashboard", "/shopify/otra", "/shopify/vincular/otra", "/shopify/vincular?x=1", "/shopify/vincular#c=abc"])(
    "sin empresa ni plan, con volver=%s → /sin-plan igual que hoy",
    async (returnTo) => {
      setupLogin({ company: null, subscription: null }, returnTo);

      await submitLogin();

      await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/sin-plan"));
      expect(mockPush).toHaveBeenCalledTimes(1);
    },
  );

  it("sin empresa y con plan activo, con otro volver → /new-company igual que hoy", async () => {
    setupLogin({ company: null, subscription: { status: "ACTIVE" } }, "/dashboard");

    await submitLogin();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/new-company"));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("con empresa, con volver=/shopify/vincular → vuelve ahí (igual que con cualquier otro retorno)", async () => {
    setupLogin({ company: { id: "c1" }, subscription: null }, "/shopify/vincular");

    await submitLogin();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/shopify/vincular"));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });
});
