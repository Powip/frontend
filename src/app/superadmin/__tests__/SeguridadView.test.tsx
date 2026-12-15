/**
 * Tests: /superadmin/seguridad (FEAT-37 T5-8) — activar la 2FA con contraseña y QR, los códigos de respaldo (copiar,
 * descargar y «Los guardé»), regenerarlos y desactivar con contraseña y código, y «Probar mi código». Secretos, códigos,
 * contraseñas y tokens inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import {
  activarDosPasos,
  desactivarDosPasos,
  getEstadoDosPasos,
  iniciarDosPasos,
  pedirTokenDePaso,
  regenerarCodigos,
} from "@/services/superadminSeguridad";
import { SeguridadView } from "../_components/SeguridadView";

jest.mock("@/services/superadminSeguridad", () => ({
  getEstadoDosPasos: jest.fn(),
  iniciarDosPasos: jest.fn(),
  activarDosPasos: jest.fn(),
  desactivarDosPasos: jest.fn(),
  regenerarCodigos: jest.fn(),
  pedirTokenDePaso: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("qrcode", () => ({ __esModule: true, default: { toDataURL: jest.fn() } }));

const mockEstado = getEstadoDosPasos as jest.Mock;
const mockIniciar = iniciarDosPasos as jest.Mock;
const mockActivar = activarDosPasos as jest.Mock;
const mockDesactivar = desactivarDosPasos as jest.Mock;
const mockRegenerar = regenerarCodigos as jest.Mock;
const mockPedirToken = pedirTokenDePaso as jest.Mock;
const mockQr = QRCode.toDataURL as unknown as jest.Mock;

const SECRETO = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const OTPAUTH = `otpauth://totp/Powip:superadmin%40ejemplo.test?secret=${SECRETO}&issuer=Powip&algorithm=SHA1&digits=6&period=30`;
const CODIGOS = Array.from({ length: 10 }, (_, i) => `prue${i}-codig`);
const NUEVOS = Array.from({ length: 10 }, (_, i) => `nuev${i}-codig`);
const DESACTIVADA = { enabled: false, pending: false, backupCodesLeft: 0, lockedUntil: null };
const ACTIVA = { enabled: true, pending: false, backupCodesLeft: 8, lockedUntil: null };
const CONTRASENA = "clave-de-prueba-123";

const errorHttp = (status: number, data: unknown) => Object.assign(new Error("Request failed"), { response: { status, data } });

function pintar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <SeguridadView />
    </QueryClientProvider>,
  );
}

const pulsar = (nombre: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nombre }));
  });
const escribirCodigo = (etiqueta: string, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const escribirContrasena = (valor = CONTRASENA) => escribirCodigo("Tu contraseña actual", valor);

/** «Activar» pide primero la contraseña; «Continuar» trae el QR. */
async function empezarAlta() {
  await screen.findByText("Desactivada");
  await pulsar("Activar");
  escribirContrasena();
  await pulsar("Continuar");
}

const consola = ["log", "info", "warn", "error", "debug"] as const;
let espias: jest.SpyInstance[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  tokenDePaso.limpiar();
  mockEstado.mockReset().mockResolvedValue(DESACTIVADA);
  mockQr.mockReset().mockResolvedValue("data:image/png;base64,qr-de-prueba");
  espias = consola.map((m) => jest.spyOn(console, m).mockImplementation(() => undefined));
});

afterEach(() => {
  espias.forEach((e) => e.mockRestore());
  tokenDePaso.limpiar();
});

/** Nada de lo que se loguea puede traer el secreto, un código de respaldo o un token. */
function sinSecretosEnLaConsola() {
  const escrito = JSON.stringify(espias.flatMap((e) => e.mock.calls));
  for (const prohibido of [SECRETO, ...CODIGOS, ...NUEVOS, "tok-de-prueba", CONTRASENA]) expect(escrito).not.toContain(prohibido);
}

describe("activar", () => {
  it("QR desde el otpauth, secreto agrupado, primer código y los 10 códigos con copiar, descargar y «Los guardé»", async () => {
    mockIniciar.mockResolvedValue({ otpauthUri: OTPAUTH, secret: SECRETO });
    mockActivar.mockResolvedValue({ enabled: true, backupCodes: CODIGOS });
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const crear = jest.fn(() => "blob:codigos");
    const revocar = jest.fn();
    Object.assign(URL, { createObjectURL: crear, revokeObjectURL: revocar });
    const clics = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("powip-codigos-de-respaldo.txt");
      expect(this.href).toBe("blob:codigos");
    });
    pintar();

    expect(await screen.findByText("Desactivada")).toBeInTheDocument();
    await pulsar("Activar");
    // Sin la contraseña no se pide el secreto.
    expect(mockIniciar).not.toHaveBeenCalled();
    const campo = screen.getByLabelText("Tu contraseña actual");
    expect(campo).toHaveAttribute("type", "password");
    expect(campo).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    escribirContrasena();
    await pulsar("Continuar");
    expect(mockIniciar).toHaveBeenCalledWith(CONTRASENA);

    expect(mockQr).toHaveBeenCalledWith(OTPAUTH, expect.objectContaining({ width: 192 }));
    expect(await screen.findByRole("img", { name: "Código QR para la app de autenticación" })).toHaveAttribute(
      "src",
      "data:image/png;base64,qr-de-prueba",
    );
    expect(screen.getByLabelText("Secreto")).toHaveTextContent("JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP");
    expect(screen.getByRole("link", { name: /Abrir en la app de autenticación/ })).toHaveAttribute("href", OTPAUTH);

    expect(screen.getByRole("button", { name: "Confirmar y activar" })).toBeDisabled();
    escribirCodigo("Código de 6 dígitos de la app", "123 456");
    await pulsar("Confirmar y activar");
    expect(mockActivar).toHaveBeenCalledWith("123456");

    const dialogo = await screen.findByRole("dialog", { name: /tus códigos de respaldo/ });
    const lista = within(dialogo).getByRole("list", { name: "Códigos de respaldo" });
    expect(within(lista).getAllByRole("listitem").map((li) => li.textContent)).toEqual(CODIGOS);
    // El secreto ya no se muestra.
    expect(screen.queryByLabelText("Secreto")).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Copiar" }));
    });
    expect(writeText).toHaveBeenCalledWith(CODIGOS.join("\n"));
    expect(toast.success).toHaveBeenCalledWith("Códigos copiados");

    fireEvent.click(within(dialogo).getByRole("button", { name: "Descargar .txt" }));
    expect(clics).toHaveBeenCalledTimes(1);
    const blob = (crear.mock.calls[0] as unknown as [Blob])[0];
    // jsdom no trae Blob.text(): se lee con FileReader.
    const contenido = await new Promise<string>((resolve) => {
      const lector = new FileReader();
      lector.onload = () => resolve(String(lector.result));
      lector.readAsText(blob);
    });
    for (const codigo of CODIGOS) expect(contenido).toContain(codigo);
    expect(revocar).toHaveBeenCalledWith("blob:codigos");

    // «Listo» espera la casilla; Escape tampoco cierra.
    const listo = within(dialogo).getByRole("button", { name: "Listo" });
    expect(listo).toBeDisabled();
    fireEvent.keyDown(dialogo, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole("checkbox", { name: "Los guardé en un lugar seguro" }));
    expect(listo).toBeEnabled();
    await act(async () => {
      fireEvent.click(listo);
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(CODIGOS[0])).not.toBeInTheDocument();
    await waitFor(() => expect(mockEstado).toHaveBeenCalledTimes(2));

    sinSecretosEnLaConsola();
    clics.mockRestore();
  });

  it("un código incorrecto al activar muestra el 422 con los intentos y borra lo escrito", async () => {
    mockIniciar.mockResolvedValue({ otpauthUri: OTPAUTH, secret: SECRETO });
    mockActivar.mockRejectedValue(errorHttp(422, { code: "INVALID_CODE", message: "x", details: { attemptsLeft: 2 } }));
    pintar();
    await empezarAlta();
    await screen.findByLabelText("Secreto");
    escribirCodigo("Código de 6 dígitos de la app", "111111");
    await pulsar("Confirmar y activar");
    expect(await screen.findByText(/Te quedan 2 intentos/)).toBeInTheDocument();
    expect(screen.getByLabelText("Código de 6 dígitos de la app")).toHaveValue("");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("si el QR no se puede dibujar, queda el secreto en texto", async () => {
    mockIniciar.mockResolvedValue({ otpauthUri: OTPAUTH, secret: SECRETO });
    mockQr.mockRejectedValue(new Error("qr"));
    pintar();
    await empezarAlta();
    expect(await screen.findByText(/No se pudo dibujar el QR/)).toBeInTheDocument();
    expect(screen.getByLabelText("Secreto")).toBeInTheDocument();
    sinSecretosEnLaConsola();
  });

  it("cancelar la activación vuelve al estado", async () => {
    mockIniciar.mockResolvedValue({ otpauthUri: OTPAUTH, secret: SECRETO });
    pintar();
    await empezarAlta();
    await screen.findByLabelText("Secreto");
    await pulsar("Cancelar");
    expect(screen.queryByLabelText("Secreto")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Activar" })).toBeInTheDocument();
  });

  it("con una activación a medias lo avisa", async () => {
    mockEstado.mockResolvedValue({ ...DESACTIVADA, pending: true });
    pintar();
    expect(await screen.findByText(/Quedó una activación a medias/)).toBeInTheDocument();
  });

  it("503 del setup: «La 2FA no está configurada en el servidor»", async () => {
    mockIniciar.mockRejectedValue(errorHttp(503, { code: "TWO_FACTOR_NOT_CONFIGURED", message: "x" }));
    pintar();
    await empezarAlta();
    expect(await screen.findByText("La 2FA no está configurada en el servidor.")).toBeInTheDocument();
  });

  it("contraseña incorrecta al activar: muestra el 422, borra lo escrito y no hay QR", async () => {
    mockIniciar.mockRejectedValue(
      errorHttp(422, { code: "INVALID_PASSWORD", message: "La contraseña no es correcta.", details: { attemptsLeft: 4 } }),
    );
    pintar();
    await empezarAlta();
    expect(await screen.findByText("La contraseña no es correcta. Te quedan 4 intentos.")).toBeInTheDocument();
    expect(screen.getByLabelText("Tu contraseña actual")).toHaveValue("");
    expect(screen.queryByLabelText("Secreto")).not.toBeInTheDocument();
    // Al cancelar vuelve a leer el estado (el intento puede haber bloqueado la cuenta).
    await pulsar("Cancelar");
    await waitFor(() => expect(mockEstado).toHaveBeenCalledTimes(2));
    sinSecretosEnLaConsola();
  });
});

describe("estado", () => {
  it("activa: cuántos códigos quedan, y con pocos sugiere regenerar", async () => {
    mockEstado.mockResolvedValue({ ...ACTIVA, backupCodesLeft: 2 });
    pintar();
    expect(await screen.findByText("Activa")).toBeInTheDocument();
    expect(screen.getByText(/Te quedan 2 códigos de respaldo de 10\. Conviene regenerarlos\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerar códigos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desactivar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Activar" })).not.toBeInTheDocument();
  });

  it("bloqueada: hasta qué hora (Lima); el de 24 horas dice el día y que otro superadmin la puede resetear", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-10T20:35:00Z"), doNotFake: ["setTimeout", "setInterval", "queueMicrotask", "nextTick", "setImmediate"] });
    try {
      mockEstado.mockResolvedValue({ ...ACTIVA, lockedUntil: "2026-12-10T20:45:00Z" });
      pintar();
      expect(await screen.findByText("Bloqueada por intentos fallidos hasta las 15:45.")).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it("bloqueada por el tope diario: fecha y hora, y que otro superadmin puede resetearla", async () => {
    mockEstado.mockResolvedValue({ ...ACTIVA, lockedUntil: new Date(Date.now() + 20 * 3_600_000).toISOString() });
    pintar();
    expect(await screen.findByText(/Bloqueada por intentos fallidos hasta el \d{2}-\d{2} a las \d{2}:\d{2} \(o hasta que otro superadmin la resetee\)\./)).toBeInTheDocument();
  });

  it("sin la 2FA configurada en el servidor (503) lo dice", async () => {
    mockEstado.mockRejectedValue(errorHttp(503, { code: "TWO_FACTOR_NOT_CONFIGURED", message: "x" }));
    pintar();
    expect(await screen.findByText("La 2FA no está configurada en el servidor.")).toBeInTheDocument();
  });
});

describe("regenerar y desactivar", () => {
  beforeEach(() => mockEstado.mockResolvedValue(ACTIVA));

  it("regenerar con un código de respaldo muestra los 10 nuevos con «Los guardé»", async () => {
    mockRegenerar.mockResolvedValue({ backupCodes: NUEVOS });
    pintar();
    await screen.findByText("Activa");
    await pulsar("Regenerar códigos");
    fireEvent.click(screen.getByRole("button", { name: "Usar un código de respaldo" }));
    escribirCodigo("Código de respaldo", "abcde-fgh23");
    // Sin la contraseña no se puede confirmar.
    expect(screen.getByRole("button", { name: "Regenerar" })).toBeDisabled();
    expect(screen.getByLabelText("Tu contraseña actual")).toHaveAttribute("autocomplete", "current-password");
    escribirContrasena();
    await pulsar("Regenerar");
    expect(mockRegenerar).toHaveBeenCalledWith({ backupCode: "abcde-fgh23" }, CONTRASENA);
    const dialogo = await screen.findByRole("dialog", { name: "Tus códigos de respaldo nuevos" });
    expect(within(dialogo).getAllByRole("listitem").map((li) => li.textContent)).toEqual(NUEVOS);
    expect(within(dialogo).getByRole("button", { name: "Listo" })).toBeDisabled();
    await waitFor(() => expect(mockEstado).toHaveBeenCalledTimes(2));
    sinSecretosEnLaConsola();
  });

  it("un error al regenerar (429) se muestra y no hay códigos nuevos", async () => {
    mockRegenerar.mockRejectedValue(errorHttp(429, { code: "TWO_FACTOR_LOCKED", message: "x", details: { retryAfterSeconds: 300 } }));
    pintar();
    await screen.findByText("Activa");
    await pulsar("Regenerar códigos");
    escribirContrasena();
    escribirCodigo("Código de 6 dígitos de la app", "123456");
    await pulsar("Regenerar");
    expect(await screen.findByText(/Probá de nuevo en 5 minutos/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("contraseña o código incorrectos al regenerar: el texto no dice cuál y se borran los dos", async () => {
    mockRegenerar.mockRejectedValue(
      errorHttp(422, {
        code: "INVALID_PASSWORD",
        message: "La contraseña o el código no son correctos. Si la app muestra otro código, probá con ese.",
        details: { attemptsLeft: 3 },
      }),
    );
    pintar();
    await screen.findByText("Activa");
    await pulsar("Regenerar códigos");
    escribirContrasena("otra-clave");
    escribirCodigo("Código de 6 dígitos de la app", "123456");
    await pulsar("Regenerar");
    expect(await screen.findByText(/La contraseña o el código no son correctos\..*Te quedan 3 intentos\./)).toBeInTheDocument();
    expect(screen.getByLabelText("Tu contraseña actual")).toHaveValue("");
    expect(screen.getByLabelText("Código de 6 dígitos de la app")).toHaveValue("");
    sinSecretosEnLaConsola();
  });

  it("desactivar con el código de la app: borra el token de paso en memoria y vuelve a leer el estado", async () => {
    tokenDePaso.guardar("tok-de-prueba", new Date(Date.now() + 10 * 60_000).toISOString());
    mockDesactivar.mockResolvedValue(DESACTIVADA);
    pintar();
    await screen.findByText("Activa");
    await pulsar("Desactivar");
    expect(screen.getByText(/sin ella no vas a poder hacer acciones con dinero/)).toBeInTheDocument();
    escribirContrasena();
    escribirCodigo("Código de 6 dígitos de la app", "123456");
    mockEstado.mockResolvedValue(DESACTIVADA);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Desactivar" }).at(-1) as HTMLElement);
    });
    expect(mockDesactivar).toHaveBeenCalledWith({ code: "123456" }, CONTRASENA);
    expect(tokenDePaso.vigente()).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("Verificación en dos pasos desactivada");
    expect(await screen.findByText("Desactivada")).toBeInTheDocument();
  });

  it("cancelar desactivar no llama al servidor", async () => {
    pintar();
    await screen.findByText("Activa");
    await pulsar("Desactivar");
    await pulsar("Cancelar");
    expect(mockDesactivar).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Regenerar códigos" })).toBeInTheDocument();
  });
});

describe("probar mi código", () => {
  beforeEach(() => mockEstado.mockResolvedValue(ACTIVA));

  it("con un código correcto guarda el token de paso en memoria y lo dice", async () => {
    mockPedirToken.mockResolvedValue({ stepUpToken: "tok-de-prueba", expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });
    pintar();
    await screen.findByText("Activa");
    await pulsar("Probar mi código");
    expect(screen.getByRole("button", { name: "Probar" })).toBeDisabled();
    escribirCodigo("Código de 6 dígitos de la app", "123 456");
    await pulsar("Probar");
    expect(mockPedirToken).toHaveBeenCalledWith({ code: "123456" });
    expect(await screen.findByText(/^Código correcto: tus acciones de los próximos 10 minutos van firmadas/)).toBeInTheDocument();
    expect(tokenDePaso.vigente()).toBe("tok-de-prueba");
    // No queda en el navegador ni a la vista.
    expect(screen.queryByText(/tok-de-prueba/)).not.toBeInTheDocument();
    sinSecretosEnLaConsola();
  });

  it("con un código incorrecto muestra el 422, borra lo escrito y no guarda nada", async () => {
    mockPedirToken.mockRejectedValue(errorHttp(422, { code: "INVALID_CODE", message: "x", details: { attemptsLeft: 4 } }));
    pintar();
    await screen.findByText("Activa");
    await pulsar("Probar mi código");
    escribirCodigo("Código de 6 dígitos de la app", "111111");
    await pulsar("Probar");
    expect(await screen.findByText(/Te quedan 4 intentos/)).toBeInTheDocument();
    expect(screen.getByLabelText("Código de 6 dígitos de la app")).toHaveValue("");
    expect(tokenDePaso.vigente()).toBeNull();
    await pulsar("Cancelar");
    expect(screen.getByRole("button", { name: "Probar mi código" })).toBeInTheDocument();
  });

  it("desactivada no ofrece probar el código", async () => {
    mockEstado.mockResolvedValue(DESACTIVADA);
    pintar();
    await screen.findByText("Desactivada");
    expect(screen.queryByRole("button", { name: "Probar mi código" })).not.toBeInTheDocument();
  });
});
