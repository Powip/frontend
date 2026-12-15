/**
 * Tests: FEAT-37 T5-8 — `useAccion` con la 2FA de las acciones con dinero. Ante el 403 `STEP_UP_REQUIRED` abre el
 * diálogo del código, pide el token de paso a ms-auth y reintenta la MISMA acción con el MISMO requestId (y ahora con
 * `X-Step-Up`). Códigos, tokens e ids inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import { pedirTokenDePaso } from "@/services/superadminSeguridad";
import { StepUpProvider } from "../_components/acciones/StepUpDialog";
import { useAccion } from "../_components/acciones/useAccion";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/superadminSeguridad", () => ({ pedirTokenDePaso: jest.fn() }));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, onClick, children, ...resto }: { href: string; onClick?: () => void; children: ReactNode }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
      }}
      {...resto}
    >
      {children}
    </a>
  ),
}));

const mockPedirToken = pedirTokenDePaso as jest.Mock;
const errorHttp = (status: number, data: unknown) => Object.assign(new Error("Request failed"), { response: { status, data } });
const PEDIDO = () => errorHttp(403, { status: 403, code: "STEP_UP_REQUIRED", error: "Confirmá con tu código" });
const EN_10_MIN = () => new Date(Date.now() + 10 * 60_000).toISOString();

function Accion({ fn }: { fn: (requestId: string) => Promise<unknown> }) {
  const { ejecutar, error, incierto, guardando } = useAccion(fn, "Hecho");
  return (
    <div>
      <button type="button" onClick={() => void ejecutar()}>
        Hacer la acción
      </button>
      {guardando && <span>Guardando</span>}
      {error && <p data-testid="error">{error}</p>}
      <span data-testid="incierto">{String(incierto)}</span>
    </div>
  );
}

function pintar(fn: (requestId: string) => Promise<unknown>, { conProvider = true } = {}) {
  const contenido = <Accion fn={fn} />;
  render(
    <QueryClientProvider client={new QueryClient()}>{conProvider ? <StepUpProvider>{contenido}</StepUpProvider> : contenido}</QueryClientProvider>,
  );
}

const hacer = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Hacer la acción" }));
  });

const escribirCodigo = (valor: string) => fireEvent.change(screen.getByLabelText(/Código/), { target: { value: valor } });
const confirmar = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  });

let uuids = 0;
beforeAll(() => {
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => `req-${++uuids}` });
});

beforeEach(() => {
  jest.clearAllMocks();
  tokenDePaso.limpiar();
  mockPedirToken.mockReset();
});

afterAll(() => tokenDePaso.limpiar());

it("403 STEP_UP_REQUIRED: pide el código, guarda el token y reintenta con el mismo requestId (ya con el token)", async () => {
  const vistos: { requestId: string; token: string | null }[] = [];
  const fn = jest.fn(async (requestId: string) => {
    vistos.push({ requestId, token: tokenDePaso.vigente() });
    if (vistos.length === 1) throw PEDIDO();
    return { ok: true };
  });
  mockPedirToken.mockResolvedValue({ stepUpToken: "tok-de-prueba", expiresAt: EN_10_MIN() });
  pintar(fn);

  await hacer();
  expect(await screen.findByRole("dialog", { name: "Confirmá con tu código" })).toBeInTheDocument();
  // Mientras se pide el código la acción sigue «guardando»: no acepta otro clic.
  expect(screen.getByText("Guardando")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();

  escribirCodigo("123 456");
  await confirmar();

  await waitFor(() => expect(fn).toHaveBeenCalledTimes(2));
  expect(mockPedirToken).toHaveBeenCalledWith({ code: "123456" });
  expect(vistos[1].requestId).toBe(vistos[0].requestId);
  expect(vistos[0].token).toBeNull();
  expect(vistos[1].token).toBe("tok-de-prueba");
  expect(toast.success).toHaveBeenCalledWith("Hecho");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.queryByTestId("error")).not.toBeInTheDocument();
});

it("con un token vigente la siguiente acción no vuelve a pedir el código", async () => {
  tokenDePaso.guardar("tok-de-prueba", EN_10_MIN());
  const fn = jest.fn(async () => ({ ok: true }));
  pintar(fn);
  await hacer();
  expect(fn).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("acepta un código de respaldo", async () => {
  const fn = jest.fn().mockRejectedValueOnce(PEDIDO()).mockResolvedValueOnce({ ok: true });
  mockPedirToken.mockResolvedValue({ stepUpToken: "tok-de-prueba", expiresAt: EN_10_MIN() });
  pintar(fn);
  await hacer();
  fireEvent.click(await screen.findByRole("button", { name: "Usar un código de respaldo" }));
  expect(screen.getByLabelText("Código de respaldo")).toBeInTheDocument();
  escribirCodigo("abcde-fgh23");
  await confirmar();
  await waitFor(() => expect(fn).toHaveBeenCalledTimes(2));
  expect(mockPedirToken).toHaveBeenCalledWith({ backupCode: "abcde-fgh23" });
});

it("422: dice que el código no vale y cuántos intentos quedan, borra lo escrito y deja probar otra vez", async () => {
  const fn = jest.fn().mockRejectedValueOnce(PEDIDO()).mockResolvedValueOnce({ ok: true });
  mockPedirToken
    .mockRejectedValueOnce(errorHttp(422, { code: "INVALID_CODE", message: "x", details: { attemptsLeft: 4 } }))
    .mockResolvedValueOnce({ stepUpToken: "tok-de-prueba", expiresAt: EN_10_MIN() });
  pintar(fn);
  await hacer();
  await screen.findByRole("dialog");
  escribirCodigo("111111");
  await confirmar();

  const dialogo = screen.getByRole("dialog");
  expect(await screen.findByText(/Te quedan 4 intentos/)).toBeInTheDocument();
  expect(dialogo).toHaveTextContent("hora del teléfono");
  expect(screen.getByLabelText(/Código/)).toHaveValue("");
  expect(fn).toHaveBeenCalledTimes(1);

  escribirCodigo("222222");
  await confirmar();
  await waitFor(() => expect(fn).toHaveBeenCalledTimes(2));
});

it("429: avisa del bloqueo con cuánto esperar y no reintenta", async () => {
  const fn = jest.fn().mockRejectedValueOnce(PEDIDO());
  mockPedirToken.mockRejectedValueOnce(errorHttp(429, { code: "TWO_FACTOR_LOCKED", message: "x", details: { retryAfterSeconds: 840 } }));
  pintar(fn);
  await hacer();
  await screen.findByRole("dialog");
  escribirCodigo("111111");
  await confirmar();
  expect(await screen.findByText(/quedó bloqueada. Probá de nuevo en 14 minutos/)).toBeInTheDocument();
  expect(fn).toHaveBeenCalledTimes(1);
});

it("503: «La 2FA no está configurada en el servidor»", async () => {
  const fn = jest.fn().mockRejectedValueOnce(PEDIDO());
  mockPedirToken.mockRejectedValueOnce(errorHttp(503, { code: "STEP_UP_NOT_CONFIGURED", message: "x" }));
  pintar(fn);
  await hacer();
  await screen.findByRole("dialog");
  escribirCodigo("111111");
  await confirmar();
  expect(await screen.findByText("La 2FA no está configurada en el servidor.")).toBeInTheDocument();
  expect(fn).toHaveBeenCalledTimes(1);
});

it("409 TWO_FACTOR_NOT_ENROLLED: ofrece ir a Seguridad; al ir, cierra el diálogo y la acción queda sin hacer", async () => {
  const fn = jest.fn().mockRejectedValue(PEDIDO());
  mockPedirToken.mockRejectedValueOnce(errorHttp(409, { code: "TWO_FACTOR_NOT_ENROLLED", message: "x" }));
  pintar(fn);
  await hacer();
  await screen.findByRole("dialog");
  escribirCodigo("111111");
  await confirmar();

  expect(await screen.findByText(/Todavía no activaste la verificación en dos pasos/)).toBeInTheDocument();
  const ir = screen.getByRole("link", { name: "Ir a Seguridad" });
  expect(ir).toHaveAttribute("href", "/superadmin/seguridad");
  await act(async () => {
    fireEvent.click(ir);
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(fn).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("error")).toHaveTextContent("pide tu código de verificación en dos pasos");
});

it("el diálogo siempre deja ir a Seguridad, por si todavía no se activó", async () => {
  pintar(jest.fn().mockRejectedValue(PEDIDO()));
  await hacer();
  await screen.findByRole("dialog");
  expect(screen.getByRole("link", { name: "Activala en Seguridad" })).toHaveAttribute("href", "/superadmin/seguridad");
});

it("cancelar: la acción no se hace, no es dudosa, y el siguiente intento vuelve a pedir el código", async () => {
  const fn = jest.fn().mockRejectedValue(PEDIDO());
  pintar(fn);
  await hacer();
  await screen.findByRole("dialog");
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByTestId("error")).toHaveTextContent("No se hizo nada");
  expect(screen.getByTestId("incierto")).toHaveTextContent("false");
  expect(mockPedirToken).not.toHaveBeenCalled();

  await hacer();
  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(fn).toHaveBeenCalledTimes(2);
});

it("si el backend rechaza también el token recién dado, no pide el código en bucle", async () => {
  const fn = jest.fn().mockRejectedValue(PEDIDO());
  mockPedirToken.mockResolvedValue({ stepUpToken: "tok-de-prueba", expiresAt: EN_10_MIN() });
  pintar(fn);
  await hacer();
  await screen.findByRole("dialog");
  escribirCodigo("123456");
  await confirmar();
  await waitFor(() => expect(fn).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByTestId("error")).toHaveTextContent("pide tu código");
  expect(tokenDePaso.vigente()).toBeNull();
  expect(mockPedirToken).toHaveBeenCalledTimes(1);
});

it("fuera del panel (sin StepUpProvider) el 403 se muestra como error, sin diálogo", async () => {
  const fn = jest.fn().mockRejectedValue(PEDIDO());
  pintar(fn, { conProvider: false });
  await hacer();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByTestId("error")).toHaveTextContent("pide tu código de verificación en dos pasos");
  expect(fn).toHaveBeenCalledTimes(1);
});

it("el botón Confirmar espera 6 dígitos (o un código de respaldo con su forma)", async () => {
  pintar(jest.fn().mockRejectedValue(PEDIDO()));
  await hacer();
  await screen.findByRole("dialog");
  escribirCodigo("12345");
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  escribirCodigo("123456");
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Usar un código de respaldo" }));
  escribirCodigo("abc");
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
});
