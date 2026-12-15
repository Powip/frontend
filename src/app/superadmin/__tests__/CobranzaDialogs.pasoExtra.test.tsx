/**
 * Tests: FEAT-37 T5-8 con las facturas de T5-5 — anular una factura y «Emitir en SUNAT» están en
 * `StepUpFilter.MONEY_ROUTES`. Con el servicio real (axios simulado): sin token van sin `X-Step-Up`; ante el 403
 * `STEP_UP_REQUIRED` el diálogo pide el código y repite la MISMA llamada con el MISMO requestId, ahora con la cabecera.
 * Códigos, tokens e ids inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import { tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import { pedirTokenDePaso } from "@/services/superadminSeguridad";
import { AnularFacturaDialog, EmitirFacturaDialog } from "../_components/acciones/CobranzaDialogs";
import { StepUpProvider } from "../_components/acciones/StepUpDialog";
import { factura, uid } from "./fixtures/cobranza";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/superadminSeguridad", () => ({ pedirTokenDePaso: jest.fn() }));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));

const post = axiosAuth.post as jest.Mock;
const mockPedirToken = pedirTokenDePaso as jest.Mock;
const BASE = "https://subs.test/api/v1/subscriptions/admin";
const errorHttp = (status: number, data: unknown) => Object.assign(new Error("Request failed"), { response: { status, data } });
const PEDIDO = () => errorHttp(403, { status: 403, code: "STEP_UP_REQUIRED", error: "Confirmá con tu código" });
const EN_10_MIN = () => new Date(Date.now() + 10 * 60_000).toISOString();

const PAGADA = factura({ id: uid(401), number: "PW-000401", status: "PAID", state: "PAID", stateText: "Pagada", sunatStatus: "NOT_SENT" });
const PENDIENTE = factura({ id: uid(402), number: "PW-000402" });

let uuids = 0;
beforeAll(() => {
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => `req-${++uuids}` });
});

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  jest.clearAllMocks();
  post.mockReset();
  mockPedirToken.mockReset();
  tokenDePaso.limpiar();
});

afterAll(() => tokenDePaso.limpiar());

function pintar(dialogo: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StepUpProvider>{dialogo}</StepUpProvider>
    </QueryClientProvider>,
  );
}

/** El 403 abre el diálogo del código; se escribe y se confirma. */
async function darElCodigo() {
  const pedido = await screen.findByRole("dialog", { name: "Confirmá con tu código" });
  fireEvent.change(within(pedido).getByLabelText(/Código/), { target: { value: "123 456" } });
  await act(async () => {
    fireEvent.click(within(pedido).getByRole("button", { name: "Confirmar" }));
  });
}

it("Emitir en SUNAT: 403 → código → la misma llamada con el mismo requestId y X-Step-Up", async () => {
  post.mockRejectedValueOnce(PEDIDO()).mockResolvedValueOnce({ data: { ...PAGADA, sunatStatus: "ACCEPTED", sunatSeries: "F002", sunatNumber: "00000020" } });
  mockPedirToken.mockResolvedValue({ stepUpToken: "tok-de-prueba", expiresAt: EN_10_MIN() });
  const onClose = jest.fn();
  pintar(<EmitirFacturaDialog factura={PAGADA} modo="on" onClose={onClose} />);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Emitir en SUNAT" }));
  });
  await darElCodigo();

  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  const [primera, segunda] = post.mock.calls;
  expect(primera[0]).toBe(`${BASE}/invoices/${uid(401)}/emit`);
  // Sin token la primera va como siempre (sin config de más).
  expect(primera).toHaveLength(2);
  expect(segunda[0]).toBe(`${BASE}/invoices/${uid(401)}/emit`);
  expect(segunda[1]).toEqual(primera[1]);
  expect(segunda[2]).toEqual({ headers: { "X-Step-Up": "tok-de-prueba" } });
  expect(mockPedirToken).toHaveBeenCalledWith({ code: "123456" });
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(toast.success).toHaveBeenCalledWith("Factura PW-000401: aceptada · F002-00000020");
});

it("Anular: 403 → código → la misma llamada (mismo requestId y motivo) con X-Step-Up", async () => {
  post.mockRejectedValueOnce(PEDIDO()).mockResolvedValueOnce({ data: { ...PENDIENTE, status: "VOID", state: "VOID" } });
  mockPedirToken.mockResolvedValue({ stepUpToken: "tok-de-prueba", expiresAt: EN_10_MIN() });
  const onClose = jest.fn();
  pintar(<AnularFacturaDialog factura={PENDIENTE} onClose={onClose} />);

  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Duplicada" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Anular factura" }));
  });
  await darElCodigo();

  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  const [primera, segunda] = post.mock.calls;
  expect(primera[0]).toBe(`${BASE}/invoices/${uid(402)}/void`);
  expect(primera[1]).toEqual({ requestId: expect.stringMatching(/^req-/), reason: "Duplicada" });
  expect(primera).toHaveLength(2);
  expect(segunda[1]).toEqual(primera[1]);
  expect(segunda[2]).toEqual({ headers: { "X-Step-Up": "tok-de-prueba" } });
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(toast.success).toHaveBeenCalledWith("Factura PW-000402 anulada");
});

it("con un token vigente van con X-Step-Up de entrada y no piden el código", async () => {
  tokenDePaso.guardar("tok-de-prueba", EN_10_MIN());
  post.mockResolvedValue({ data: { ...PAGADA, sunatStatus: "DRY_RUN" } });
  pintar(<EmitirFacturaDialog factura={PAGADA} modo="dry-run" onClose={jest.fn()} />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Armar la prueba" }));
  });
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  expect(post.mock.calls[0][2]).toEqual({ headers: { "X-Step-Up": "tok-de-prueba" } });
  expect(screen.queryByRole("dialog", { name: "Confirmá con tu código" })).not.toBeInTheDocument();
});

it("si se cancela el código no se hizo nada: queda el texto de la 2FA y se puede volver a confirmar", async () => {
  post.mockRejectedValue(PEDIDO());
  pintar(<EmitirFacturaDialog factura={PAGADA} modo="on" onClose={jest.fn()} />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Emitir en SUNAT" }));
  });
  const pedido = await screen.findByRole("dialog", { name: "Confirmá con tu código" });
  await act(async () => {
    fireEvent.click(within(pedido).getByRole("button", { name: "Cancelar" }));
  });
  expect(await screen.findByText(/Esta acción pide tu código de verificación en dos pasos\. No se hizo nada/)).toBeInTheDocument();
  expect(post).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Emitir en SUNAT" })).toBeEnabled();
  expect(toast.success).not.toHaveBeenCalled();
});
