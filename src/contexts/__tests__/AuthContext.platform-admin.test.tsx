import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import axios from "axios";
import QueryProvider from "@/components/providers/QueryProvider";
import { tokenStore } from "@/lib/tokenStore";
import { tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import { renewCurrentSession } from "@/lib/sessionRefresh";
import { fetchCompanyById, fetchUserCompany } from "@/services/companyService";
import { fetchUserSubscription } from "@/services/fetchUserSubscription";
import { AuthProvider, useAuth } from "../AuthContext";

jest.mock("@tanstack/react-query-devtools", () => ({ ReactQueryDevtools: () => null }));
jest.mock("@/services/companyService", () => ({
  fetchUserCompany: jest.fn(),
  fetchCompanyById: jest.fn(),
}));
jest.mock("@/services/fetchUserSubscription", () => ({ fetchUserSubscription: jest.fn() }));

const USER_A = "11111111-1111-4111-8111-111111111111";
const COMPANY_A = "33333333-3333-4333-8333-333333333333";

function token(id: string, companyId?: string, role = "USER", extra: Record<string, unknown> = {}) {
  const payload = {
    ...extra,
    id,
    email: "session-a@review.invalid",
    role,
    permissions: role === "ADMINISTRADOR" ? ["FIXTURE_ADMIN_PERMISSION"] : [],
    companyId,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  return `${btoa(JSON.stringify({ alg: "none" }))}.${btoa(JSON.stringify(payload))}.fixture`;
}

let currentAuth: ReturnType<typeof useAuth>;
let queryClient: QueryClient;

function SessionProbe() {
  currentAuth = useAuth();
  queryClient = useQueryClient();
  return <p data-testid="session">{currentAuth.auth?.user.id ?? "anonymous"}</p>;
}

async function renderSession() {
  render(<QueryProvider><AuthProvider><SessionProbe /></AuthProvider></QueryProvider>);
  await waitFor(() => expect(currentAuth.loading).toBe(false));
}

async function login(accessToken: string) {
  await act(async () => { await currentAuth.login({ accessToken }); });
}

beforeEach(() => {
  tokenStore.set(null);
  localStorage.clear();
  jest.mocked(fetchUserCompany).mockReset().mockResolvedValue(null);
  jest.mocked(fetchCompanyById).mockReset().mockResolvedValue(null);
  jest.mocked(fetchUserSubscription).mockReset().mockResolvedValue(null);
  jest.spyOn(axios, "post").mockRejectedValue(new Error("No fixture session"));
  jest.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  queryClient?.clear();
  tokenStore.set(null);
  localStorage.clear();
  jest.restoreAllMocks();
});

// FEAT-37 T3-1: el usuario que se arma del token trae platformAdmin (solo el booleano true cuenta).
describe("elUsuarioDelTokenTraePlatformAdmin", () => {
  it.each([[true, true], [undefined, false], ["true", false]])("login: platformAdmin %p → %p", async (claim, esperado) => {
    await renderSession();
    await login(token(USER_A, COMPANY_A, "USER", claim === undefined ? {} : { platformAdmin: claim }));
    expect(currentAuth.auth?.user.platformAdmin).toBe(esperado);
  });

  it("refresh público: el token nuevo manda", async () => {
    await renderSession();
    await login(token(USER_A, COMPANY_A));
    expect(currentAuth.auth?.user.platformAdmin).toBe(false);
    jest.mocked(axios.post).mockResolvedValueOnce({ data: { accessToken: token(USER_A, COMPANY_A, "USER", { platformAdmin: true }) } });
    await act(async () => { expect(await currentAuth.refreshSession()).toBe(true); });
    expect(currentAuth.auth?.user.platformAdmin).toBe(true);
  });

  it("renovación automática: el token nuevo manda (también para quitarlo)", async () => {
    await renderSession();
    await login(token(USER_A, COMPANY_A, "USER", { platformAdmin: true }));
    expect(currentAuth.auth?.user.platformAdmin).toBe(true);
    jest.mocked(axios.post).mockClear().mockResolvedValueOnce({ data: { accessToken: token(USER_A, COMPANY_A) } });
    await act(async () => { expect(await renewCurrentSession(tokenStore.snapshot())).toBe(true); });
    expect(currentAuth.auth?.user.platformAdmin).toBe(false);
  });
});

// FEAT-37 T5-8: el token de paso de la 2FA vive solo en memoria y se va con la sesión.
describe("tokenDePasoSeVaConLaSesion", () => {
  const EN_10_MIN = () => new Date(Date.now() + 10 * 60_000).toISOString();

  it("logout lo borra", async () => {
    await renderSession();
    await login(token(USER_A, COMPANY_A, "USER", { platformAdmin: true }));
    tokenDePaso.guardar("tok-de-prueba", EN_10_MIN());
    const limpiar = jest.spyOn(tokenDePaso, "limpiar");
    jest.mocked(axios.post).mockResolvedValue({ data: {} });
    await act(async () => { await currentAuth.logout(); });
    expect(limpiar).toHaveBeenCalled();
    expect(tokenDePaso.vigente()).toBeNull();
  });

  it("renovar el token de acceso de la misma sesión no lo borra", async () => {
    await renderSession();
    await login(token(USER_A, COMPANY_A, "USER", { platformAdmin: true }));
    tokenDePaso.guardar("tok-de-prueba", EN_10_MIN());
    jest.mocked(axios.post).mockClear().mockResolvedValueOnce({ data: { accessToken: token(USER_A, COMPANY_A, "USER", { platformAdmin: true, jti: "otro" }) } });
    await act(async () => { expect(await renewCurrentSession(tokenStore.snapshot())).toBe(true); });
    expect(tokenDePaso.vigente()).toBe("tok-de-prueba");
    tokenDePaso.limpiar();
  });
});
