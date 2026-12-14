/**
 * Tests: FEAT-37 T5-8 desde el Perfil 360 (T6-2a) — «Registrar pago» de la cabecera de la página sigue pidiendo el código
 * de la 2FA. Con el camino real (`StepUpProvider`, `useAccion`, el servicio con axios simulado): sin token el registro va
 * sin `X-Step-Up`; ante el 403 `STEP_UP_REQUIRED` se pide el código y se repite la MISMA llamada, con el MISMO requestId,
 * ahora con la cabecera. Las lecturas de la página quedan sin respuesta. Códigos, tokens e ids inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import axiosAuth from "@/lib/axiosAuth";
import { tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import { pedirTokenDePaso } from "@/services/superadminSeguridad";
import { StepUpProvider } from "../_components/acciones/StepUpDialog";
import { PerfilEmpresa } from "../_components/PerfilEmpresa";
import { clienteAdmin, fila, usuario } from "./fixtures/insights";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
jest.mock("@/services/superadminSeguridad", () => ({ pedirTokenDePaso: jest.fn() }));
// Un superadmin con sesión: las lecturas de la página se piden (y quedan sin respuesta).
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { accessToken: "t", user: { email: "x", platformAdmin: true } } }),
}));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));

const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const mockPedirToken = pedirTokenDePaso as jest.Mock;
const BASE = "https://subs.test/api/v1/subscriptions/admin";
const errorHttp = (status: number, data: unknown) => Object.assign(new Error("Request failed"), { response: { status, data } });
const PEDIDO = () => errorHttp(403, { status: 403, code: "STEP_UP_REQUIRED", error: "Confirmá con tu código" });
const EN_10_MIN = () => new Date(Date.now() + 10 * 60_000).toISOString();
const NOW = new Date("2026-12-10T15:00:00Z");

/** Una empresa con plan manual vigente: «Registrar pago» está en la cabecera del perfil. */
const FILA = fila("c1", {
  owner: usuario("u1", { companyId: "c1" }),
  client: clienteAdmin("u1", { gateway: "MANUAL", subscriptionId: "s1", startDate: "2026-11-13", endDate: "2026-12-12" }),
  state: "PAYING",
});

/** Lo que respondería la vista previa del pago (valores fijos, sin calcular). */
const PREVIA = {
  currency: "PEN",
  kind: "RENEWAL",
  suggestedAmount: 99,
  coverage: { from: "2026-12-13", to: "2027-01-11" },
  durationDays: 30,
  warnings: [],
};
const RESPUESTA = {
  subscription: { id: "s1", userId: "u1", gateway: "MANUAL", status: "ACTIVE", plan: "Basic", startDate: "2026-12-13", endDate: "2027-01-11", autoRenewal: false },
  payment: { date: "2026-12-10T12:00:00", concept: "PLAN", amount: 99, status: "PAID", method: "YAPE" },
};
const URL_PAGO = `${BASE}/subscriptions/s1/payments`;

let uuids = 0;
beforeAll(() => {
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => `req-${++uuids}` });
});

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  jest.clearAllMocks();
  get.mockReset().mockImplementation(() => new Promise(() => {}));
  post.mockReset();
  mockPedirToken.mockReset();
  tokenDePaso.limpiar();
});

afterAll(() => tokenDePaso.limpiar());

it("Registrar pago desde el perfil: 403 → código → la misma llamada con el mismo requestId y X-Step-Up", async () => {
  let registros = 0;
  post.mockImplementation((url: string) => {
    if (url === `${URL_PAGO}/preview`) return Promise.resolve({ data: PREVIA });
    if (url === URL_PAGO) return ++registros === 1 ? Promise.reject(PEDIDO()) : Promise.resolve({ data: RESPUESTA });
    return new Promise(() => {});
  });
  mockPedirToken.mockResolvedValue({ stepUpToken: "tok-de-prueba", expiresAt: EN_10_MIN() });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <StepUpProvider>
        <TooltipProvider>
          <PerfilEmpresa row={FILA} clients={null} now={NOW} nowDialogos={NOW} empresasDelDueño={[FILA]} />
        </TooltipProvider>
      </StepUpProvider>
    </QueryClientProvider>,
  );
  // Las lecturas de la página salieron y siguen sin respuesta: la cabecera y las acciones se ven igual.
  expect(get).toHaveBeenCalled();

  fireEvent.click(within(screen.getByRole("region", { name: "Acciones" })).getByRole("button", { name: "Registrar pago" }));
  const dialogo = await screen.findByRole("dialog", { name: "Registrar pago" });
  // Se completa como en RegistrarPagoDialog.test: el monto sugerido llega de la vista previa.
  await waitFor(() => expect(within(dialogo).getByLabelText("Monto (S/)")).toHaveValue("99"));
  expect(within(dialogo).getByLabelText("Fecha del pago")).toHaveValue("2026-12-10");
  await waitFor(() => expect(within(dialogo).getByRole("button", { name: "Confirmar" })).toBeEnabled());
  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar" }));
  });

  const pedido = await screen.findByRole("dialog", { name: "Confirmá con tu código" });
  fireEvent.change(within(pedido).getByLabelText(/Código/), { target: { value: "123 456" } });
  await act(async () => {
    fireEvent.click(within(pedido).getByRole("button", { name: "Confirmar" }));
  });

  await waitFor(() => expect(post.mock.calls.filter(([url]) => url === URL_PAGO)).toHaveLength(2));
  const [primera, segunda] = post.mock.calls.filter(([url]) => url === URL_PAGO);
  expect(primera[1]).toEqual(expect.objectContaining({ requestId: expect.stringMatching(/^req-/), amount: 99, paidOn: "2026-12-10", method: "YAPE" }));
  // Sin token la primera va como siempre (sin config de más).
  expect(primera).toHaveLength(2);
  expect(segunda[1]).toEqual(primera[1]);
  expect(segunda[2]).toEqual({ headers: { "X-Step-Up": "tok-de-prueba" } });
  expect(mockPedirToken).toHaveBeenCalledWith({ code: "123456" });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Pago registrado. Vence el 11-01-2027"));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Registrar pago" })).not.toBeInTheDocument());
});
