/**
 * Tests: diálogos de las acciones del superadmin sobre usuarios (FEAT-37 T3-4, FU1): desactivar o reactivar, cambiar el
 * rol, mandar el link para cambiar la contraseña y editar el perfil. Cada diálogo nace con su requestId y lo conserva
 * en los reintentos. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { UserSummary } from "@/lib/superadmin/types";
import { cambiarEstado, cambiarRol, editarPerfil, getPerfilUsuario, mandarLinkContrasena } from "@/services/superadminUsuarios";
import { EstadoDialog, LinkContrasenaDialog, PerfilDialog, RolDialog } from "../_components/acciones/UsuarioDialogs";

jest.mock("@/services/superadminUsuarios", () => ({
  cambiarEstado: jest.fn(),
  cambiarRol: jest.fn(),
  mandarLinkContrasena: jest.fn(),
  editarPerfil: jest.fn(),
  getPerfilUsuario: jest.fn(),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", user: { id: "admin-1", email: "admin@example.test" } } }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

const mockEstado = cambiarEstado as jest.Mock;
const mockRol = cambiarRol as jest.Mock;
const mockLink = mandarLinkContrasena as jest.Mock;
const mockPerfil = editarPerfil as jest.Mock;
const mockLeer = getPerfilUsuario as jest.Mock;

const MASCARADO = "j•••@dominio.test";

const user = (over: Partial<UserSummary> = {}): UserSummary => ({
  id: "u-1",
  name: "Juan",
  surname: "Prueba",
  email: "juan.prueba@dominio.test",
  phoneNumber: "900000000",
  companyId: "c-1",
  roleName: "VENTAS",
  status: true,
  createdAt: null,
  lastSignInAt: null,
  ...over,
});

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}
const errorDeAuth = (status: number, code: string, details?: Record<string, unknown>, message = "Texto del servidor") =>
  errorHttp(status, { code, message, ...(details ? { details } : {}) });

// Lo que ms-auth contesta (Spring 6.1+, handler de `Exception`) cuando el front sale antes que la ruta: un 500, no un 404.
const rutaFaltante = () =>
  errorHttp(500, { error: "Error interno del servidor", detail: "No static resource api/v1/auth/admin/users/u-1/status." });
const metodoNoSoportado = () => errorHttp(500, { error: "Error interno del servidor", detail: "Request method 'PUT' is not supported" });
const NO_DISPONIBLE = "Esta acción todavía no está disponible.";

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

let cliente: QueryClient;
beforeEach(() => {
  cliente = new QueryClient();
  jest.spyOn(cliente, "invalidateQueries");
  mockEstado.mockReset().mockResolvedValue({ userId: "u-1", active: false });
  mockRol.mockReset().mockResolvedValue({ userId: "u-1", role: "OPERACIONES", ownerChanged: false });
  mockLink.mockReset().mockResolvedValue({ sentTo: MASCARADO });
  mockPerfil.mockReset().mockResolvedValue({ id: "u-1" });
  // La lectura del superadmin (`GET /users/{id}/profile`): solo lo que «Editar» puede cambiar; los vacíos vienen en null.
  mockLeer.mockReset().mockResolvedValue({
    id: "u-1",
    name: "Juan",
    surname: "Prueba",
    phoneNumber: "900000000",
    identityDocument: "00000001",
    address: null,
    district: null,
  });
  (toast.success as jest.Mock).mockClear();
  (toast.info as jest.Mock).mockClear();
});

const conQuery = (ui: ReactNode) => render(<QueryClientProvider client={cliente}>{ui}</QueryClientProvider>);
const escribirMotivo = (texto = "Lo pidió su empresa") => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: texto } });
const requestIdDe = (mock: jest.Mock, llamada: number) => (mock.mock.calls[llamada][1] as { requestId: string }).requestId;

describe("EstadoDialog", () => {
  it("desactivar pide un motivo, avisa que se cierran las sesiones y manda active false con el motivo recortado", async () => {
    const onClose = jest.fn();
    conQuery(<EstadoDialog user={user()} onClose={onClose} />);
    expect(screen.getByRole("heading", { name: "Desactivar usuario" })).toBeInTheDocument();
    expect(screen.getByText(/se cierran sus sesiones/i)).toBeInTheDocument();
    const confirmar = screen.getByRole("button", { name: "Desactivar" });
    expect(confirmar).toBeDisabled();

    escribirMotivo("  Dejó la empresa  ");
    expect(confirmar).toBeEnabled();
    fireEvent.click(confirmar);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockEstado).toHaveBeenCalledWith("u-1", { requestId: expect.any(String), active: false, reason: "Dejó la empresa" });
    expect(toast.success).toHaveBeenCalledWith("Usuario desactivado");
    // Después de guardar se refresca la lista de usuarios y el historial.
    expect(cliente.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["superadmin"] });
  });

  it("reactivar también pide el motivo y manda active true", async () => {
    const onClose = jest.fn();
    conQuery(<EstadoDialog user={user({ status: false })} onClose={onClose} />);
    expect(screen.getByRole("heading", { name: "Reactivar usuario" })).toBeInTheDocument();
    expect(screen.queryByText(/se cierran sus sesiones/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reactivar" })).toBeDisabled();
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Reactivar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockEstado).toHaveBeenCalledWith("u-1", { requestId: expect.any(String), active: true, reason: "Lo pidió su empresa" });
    expect(toast.success).toHaveBeenCalledWith("Usuario reactivado");
  });

  it("duenoNoSeDesactivaYDiceUsaSuspender: si ms-auth lo rechaza por ser el dueño, el diálogo sigue abierto con su texto", async () => {
    mockEstado.mockRejectedValue(errorDeAuth(409, "OWNER_USE_SUSPEND", { companyId: "c-1" }));
    const onClose = jest.fn();
    conQuery(<EstadoDialog user={user({ roleName: "ADMINISTRADOR" })} onClose={onClose} />);
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Es el dueño de la empresa: usá Suspender en la ficha de la empresa.");
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    // Es una respuesta clara: no hay aviso de «no sabemos si se guardó».
    expect(screen.getByRole("alert")).not.toHaveTextContent("No sabemos si se guardó");
  });

  it.each([
    [409, "SELF", "Es tu propia cuenta: no se cambia desde el panel."],
    [409, "SUPERADMIN", "Es superadmin: no se cambia desde el panel."],
    [409, "PROTECTED", "Es una cuenta protegida: no se cambia desde el panel."],
    [409, "REQUEST_ID_REUSED", "Este envío ya se usó para otra acción: cerrá el diálogo y abrilo de nuevo"],
    [409, "user_write_conflict", "Otra persona cambió esta cuenta mientras tanto: actualizá la lista y probá de nuevo."],
    [409, "INTEGRITY_CONFLICT", "No se pudo guardar el cambio por un conflicto con los datos guardados. Recargá y probá de nuevo."],
    [404, "USER_NOT_FOUND", "No se encontró la cuenta: puede que ya no exista. Actualizá la pantalla."],
  ])("el %i %s se muestra con su texto", async (status, code, texto) => {
    mockEstado.mockRejectedValue(errorDeAuth(status, code, undefined, "Texto en inglés del servidor"));
    conQuery(<EstadoDialog user={user()} onClose={jest.fn()} />);
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(texto);
  });

  it("un 500 es incierto: avisa, bloquea el motivo y el reintento usa el mismo requestId", async () => {
    mockEstado.mockRejectedValueOnce(errorHttp(500, {}));
    const onClose = jest.fn();
    conQuery(<EstadoDialog user={user()} onClose={onClose} />);
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Motivo")).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockEstado).toHaveBeenCalledTimes(2);
    expect(requestIdDe(mockEstado, 1)).toBe(requestIdDe(mockEstado, 0));
  });

  it.each([
    ["No static resource", rutaFaltante],
    ["Request method '…' is not supported", metodoNoSoportado],
    ["404 sin código", () => errorHttp(404, {})],
  ])("rutaQueFaltaNoEsIncierto: con %s dice que no está disponible, no bloquea el motivo y no avisa «no sabemos si se guardó»", async (_n, falla) => {
    mockEstado.mockRejectedValue(falla());
    conQuery(<EstadoDialog user={user()} onClose={jest.fn()} />);
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(NO_DISPONIBLE);
    expect(alerta).not.toHaveTextContent("No sabemos si se guardó");
    expect(alerta).not.toHaveTextContent("Error interno del servidor");
    expect(screen.getByLabelText("Motivo")).toBeEnabled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("cada vez que se abre lleva un requestId nuevo", async () => {
    const primera = conQuery(<EstadoDialog user={user()} onClose={jest.fn()} />);
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(mockEstado).toHaveBeenCalledTimes(1));
    primera.unmount();

    conQuery(<EstadoDialog user={user()} onClose={jest.fn()} />);
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(mockEstado).toHaveBeenCalledTimes(2));
    expect(requestIdDe(mockEstado, 1)).not.toBe(requestIdDe(mockEstado, 0));
  });
});

describe("RolDialog", () => {
  const elegir = (rol: string) => fireEvent.change(screen.getByLabelText("Rol nuevo"), { target: { value: rol } });

  it("ofrece solo los siete roles globales", () => {
    conQuery(<RolDialog user={user()} onClose={jest.fn()} />);
    const opciones = Array.from((screen.getByLabelText("Rol nuevo") as HTMLSelectElement).options).map((o) => o.value);
    expect(opciones).toEqual(["", "USUARIO", "ADMINISTRADOR", "VENTAS", "OPERACIONES", "CALLER", "AGENTES", "COURIER"]);
  });

  it("pide el rol y el motivo, y manda roleName con el motivo recortado", async () => {
    const onClose = jest.fn();
    conQuery(<RolDialog user={user()} onClose={onClose} />);
    const confirmar = screen.getByRole("button", { name: "Cambiar rol" });
    expect(confirmar).toBeDisabled();
    elegir("OPERACIONES");
    expect(confirmar).toBeDisabled();
    escribirMotivo(" Pasó a operaciones ");
    expect(confirmar).toBeEnabled();
    fireEvent.click(confirmar);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockRol).toHaveBeenCalledWith("u-1", { requestId: expect.any(String), roleName: "OPERACIONES", reason: "Pasó a operaciones" });
    expect(toast.success).toHaveBeenCalledWith("Rol cambiado a OPERACIONES");
    expect(cliente.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["superadmin"] });
  });

  it("el rol que ya tiene no se puede confirmar", () => {
    conQuery(<RolDialog user={user()} onClose={jest.fn()} />);
    elegir("VENTAS");
    escribirMotivo();
    expect(screen.getByRole("button", { name: "Cambiar rol" })).toBeDisabled();
    expect(screen.getByText("Ya tiene ese rol.")).toBeInTheDocument();
  });

  it("avisa que se le cierra la sesión para que el rol rija", () => {
    conQuery(<RolDialog user={user()} onClose={jest.fn()} />);
    expect(screen.getByText(/se le cierra la sesión/i)).toBeInTheDocument();
  });

  it("rolAvisaCambioDeAdministrador: al sacar al administrador de la empresa avisa antes de confirmar", () => {
    conQuery(<RolDialog user={user({ roleName: "ADMINISTRADOR" })} onClose={jest.fn()} />);
    expect(screen.queryByText(/cambia quién administra la empresa/i)).not.toBeInTheDocument();
    elegir("VENTAS");
    const aviso = screen.getByText(/cambia quién administra la empresa/i);
    expect(aviso).toHaveTextContent("Es quien administra su empresa");
    expect(aviso).toHaveTextContent("puede quedar sin ningún administrador");
    // El aviso está antes del botón de confirmar.
    expect(aviso.compareDocumentPosition(screen.getByRole("button", { name: "Cambiar rol" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Si vuelve a elegir el mismo rol, el aviso se va.
    elegir("ADMINISTRADOR");
    expect(screen.queryByText(/cambia quién administra la empresa/i)).not.toBeInTheDocument();
  });

  it("rolAvisaCambioDeAdministrador: al pasar a ADMINISTRADOR a alguien con empresa también avisa", () => {
    conQuery(<RolDialog user={user()} onClose={jest.fn()} />);
    elegir("ADMINISTRADOR");
    expect(screen.getByText(/cambia quién administra la empresa/i)).toHaveTextContent("Va a administrar su empresa");
  });

  it("rolAvisaCambioDeAdministrador: entre roles que no administran no avisa", () => {
    conQuery(<RolDialog user={user()} onClose={jest.fn()} />);
    elegir("COURIER");
    expect(screen.queryByText(/cambia quién administra la empresa/i)).not.toBeInTheDocument();
  });

  it("rolAvisaCambioDeAdministrador: una cuenta sin empresa no avisa, ni al salir ni al entrar a ADMINISTRADOR", () => {
    const primera = conQuery(<RolDialog user={user({ roleName: "ADMINISTRADOR", companyId: null })} onClose={jest.fn()} />);
    elegir("VENTAS");
    expect(screen.queryByText(/cambia quién administra la empresa/i)).not.toBeInTheDocument();
    primera.unmount();
    conQuery(<RolDialog user={user({ roleName: "VENTAS", companyId: null })} onClose={jest.fn()} />);
    elegir("ADMINISTRADOR");
    expect(screen.queryByText(/cambia quién administra la empresa/i)).not.toBeInTheDocument();
  });

  it("si ms-auth dice que cambió quién administra la empresa, la confirmación lo repite", async () => {
    mockRol.mockResolvedValue({ userId: "u-1", role: "VENTAS", ownerChanged: true });
    const onClose = jest.fn();
    conQuery(<RolDialog user={user({ roleName: "ADMINISTRADOR" })} onClose={onClose} />);
    elegir("VENTAS");
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar rol" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Rol cambiado a VENTAS. Cambió quién administra la empresa.");
  });

  it("ROLE_NOT_ALLOWED (422) muestra el texto del servidor y el diálogo sigue abierto", async () => {
    mockRol.mockRejectedValue(errorDeAuth(422, "ROLE_NOT_ALLOWED", undefined, "La cuenta tiene un rol propio de su empresa."));
    const onClose = jest.fn();
    conQuery(<RolDialog user={user()} onClose={onClose} />);
    elegir("COURIER");
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar rol" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La cuenta tiene un rol propio de su empresa.");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("ROLE_NOT_ALLOWED (422) sin texto del servidor cae al del front", async () => {
    mockRol.mockRejectedValue(errorHttp(422, { code: "ROLE_NOT_ALLOWED" }));
    conQuery(<RolDialog user={user()} onClose={jest.fn()} />);
    elegir("COURIER");
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar rol" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ese rol no se puede poner desde el panel");
  });

  it("rutaQueFaltaNoEsIncierto: el 500 «No static resource» dice que no está disponible y no bloquea el rol ni el motivo", async () => {
    mockRol.mockRejectedValue(rutaFaltante());
    conQuery(<RolDialog user={user()} onClose={jest.fn()} />);
    elegir("COURIER");
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar rol" }));
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(NO_DISPONIBLE);
    expect(alerta).not.toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Motivo")).toBeEnabled();
    expect(screen.getByLabelText("Rol nuevo")).toBeEnabled();
  });

  it("un choque de lectura (user_write_conflict) se reintenta con el mismo requestId y sin bloquear los campos", async () => {
    mockRol.mockRejectedValueOnce(errorDeAuth(409, "user_write_conflict"));
    const onClose = jest.fn();
    conQuery(<RolDialog user={user()} onClose={onClose} />);
    elegir("COURIER");
    escribirMotivo();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar rol" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Otra persona cambió esta cuenta mientras tanto");
    expect(screen.getByLabelText("Motivo")).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar rol" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(requestIdDe(mockRol, 1)).toBe(requestIdDe(mockRol, 0));
  });
});

describe("LinkContrasenaDialog", () => {
  const confirmar = () => screen.getByRole("button", { name: "Mandar link" });

  it("linkMuestraSoloElCorreoEnmascarado: pide confirmación sin mostrar el correo y después muestra solo el enmascarado", async () => {
    mockLink.mockResolvedValue({ sentTo: MASCARADO, link: "https://app.test/restablecer-contrasena?token=abc", token: "abc" });
    const onClose = jest.fn();
    conQuery(<LinkContrasenaDialog user={user()} onClose={onClose} />);
    expect(screen.getByRole("heading", { name: "Mandar link para cambiar la contraseña" })).toBeInTheDocument();
    expect(mockLink).not.toHaveBeenCalled();
    expect(document.body).not.toHaveTextContent("juan.prueba@dominio.test");

    fireEvent.click(confirmar());
    expect(await screen.findByText(`Link enviado a ${MASCARADO}`)).toBeInTheDocument();
    expect(mockLink).toHaveBeenCalledWith("u-1", { requestId: expect.any(String) });
    expect(toast.success).toHaveBeenCalledWith(`Link enviado a ${MASCARADO}`);
    // Ni el correo entero, ni un link, ni el token: el panel nunca los ve.
    expect(document.body).not.toHaveTextContent("juan.prueba@dominio.test");
    expect(document.body).not.toHaveTextContent("restablecer");
    expect(document.body).not.toHaveTextContent("token");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    // Ya no se ofrece mandar otro: queda «Cerrar».
    expect(screen.queryByRole("button", { name: "Mandar link" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalled();
    expect(cliente.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["superadmin"] });
  });

  it("TOO_SOON dice los segundos que faltan, el diálogo sigue abierto y el reintento usa el mismo requestId", async () => {
    mockLink.mockRejectedValueOnce(errorDeAuth(429, "TOO_SOON", { retryAfterSeconds: 42 }));
    conQuery(<LinkContrasenaDialog user={user()} onClose={jest.fn()} />);
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Esperá 42 s");
    expect(screen.getByRole("alert")).not.toHaveTextContent("No sabemos si se guardó");
    expect(toast.success).not.toHaveBeenCalled();

    fireEvent.click(confirmar());
    expect(await screen.findByText(`Link enviado a ${MASCARADO}`)).toBeInTheDocument();
    expect(requestIdDe(mockLink, 1)).toBe(requestIdDe(mockLink, 0));
  });

  it("rutaQueFaltaNoEsIncierto: el 500 «No static resource» dice que no está disponible y se puede volver a intentar", async () => {
    mockLink.mockRejectedValueOnce(rutaFaltante());
    conQuery(<LinkContrasenaDialog user={user()} onClose={jest.fn()} />);
    fireEvent.click(confirmar());
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(NO_DISPONIBLE);
    expect(alerta).not.toHaveTextContent("No sabemos si se guardó");
    expect(toast.success).not.toHaveBeenCalled();
    // Cuando la ruta ya está, el mismo diálogo manda el link con el mismo requestId.
    fireEvent.click(confirmar());
    expect(await screen.findByText(`Link enviado a ${MASCARADO}`)).toBeInTheDocument();
    expect(requestIdDe(mockLink, 1)).toBe(requestIdDe(mockLink, 0));
  });

  it.each(["EMAIL_FAILED", "EMAIL_SEND_FAILED"])(
    "%s (502): dice que no se pudo enviar el correo, no es incierto y el reintento usa el mismo requestId",
    async (code) => {
      mockLink.mockRejectedValueOnce(errorDeAuth(502, code));
      conQuery(<LinkContrasenaDialog user={user()} onClose={jest.fn()} />);
      fireEvent.click(confirmar());
      const alerta = await screen.findByRole("alert");
      expect(alerta).toHaveTextContent("No se pudo enviar el correo");
      expect(alerta).not.toHaveTextContent("No sabemos si se guardó");
      expect(toast.success).not.toHaveBeenCalled();

      fireEvent.click(confirmar());
      expect(await screen.findByText(`Link enviado a ${MASCARADO}`)).toBeInTheDocument();
      expect(requestIdDe(mockLink, 1)).toBe(requestIdDe(mockLink, 0));
    },
  );

  it.each([
    [409, "INACTIVE", "La cuenta está desactivada: reactivala primero."],
    [409, "NO_EMAIL", "La cuenta no tiene un correo válido: no se le puede mandar el link."],
    [409, "SELF", "Es tu propia cuenta: no se cambia desde el panel."],
    [409, "SUPERADMIN", "Es superadmin: no se cambia desde el panel."],
    [409, "PROTECTED", "Es una cuenta protegida: no se cambia desde el panel."],
  ])("el %i %s se muestra con su texto", async (status, code, texto) => {
    mockLink.mockRejectedValue(errorDeAuth(status, code));
    conQuery(<LinkContrasenaDialog user={user()} onClose={jest.fn()} />);
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent(texto);
  });
});

describe("PerfilDialog", () => {
  const abrir = async (usuario = user()) => {
    const onClose = jest.fn();
    conQuery(<PerfilDialog user={usuario} onClose={onClose} />);
    await screen.findByLabelText("Teléfono");
    return onClose;
  };
  const guardar = () => screen.getByRole("button", { name: "Guardar" });
  const cambiar = (label: string, valor: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: valor } });

  it("lee el usuario con la ruta del superadmin y pide dirección y distrito, pero ya no el rol", async () => {
    await abrir();
    expect(mockLeer).toHaveBeenCalledWith("u-1");
    for (const campo of ["Nombre", "Apellido", "Teléfono", "Documento", "Dirección", "Distrito", "Motivo"]) {
      expect(screen.getByLabelText(campo)).toBeInTheDocument();
    }
    expect(screen.queryByLabelText("Rol")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Rol nuevo")).not.toBeInTheDocument();
    // ms-auth no edita el departamento ni la provincia desde esta ruta: no se ofrecen para no prometer algo que no se guarda.
    expect(screen.queryByLabelText("Departamento")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Provincia")).not.toBeInTheDocument();
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Juan");
    expect((screen.getByLabelText("Documento") as HTMLInputElement).value).toBe("00000001");
    expect((screen.getByLabelText("Dirección") as HTMLInputElement).value).toBe("");
  });

  it("manda solo lo que cambió, con el motivo, y refresca la lista", async () => {
    const onClose = await abrir();
    cambiar("Teléfono", "988777666");
    cambiar("Distrito", " Distrito de prueba ");
    escribirMotivo("Corrección pedida por el cliente");
    fireEvent.click(guardar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockPerfil).toHaveBeenCalledTimes(1);
    expect(mockPerfil).toHaveBeenCalledWith("u-1", {
      requestId: expect.any(String),
      reason: "Corrección pedida por el cliente",
      phoneNumber: "988777666",
      district: "Distrito de prueba",
    });
    expect(toast.success).toHaveBeenCalledWith("Usuario actualizado");
    expect(cliente.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["superadmin"] });
  });

  it("nunca manda el rol ni el departamento o la provincia, aunque el perfil los traiga", async () => {
    await abrir();
    cambiar("Nombre", "Juana");
    escribirMotivo();
    fireEvent.click(guardar());
    await waitFor(() => expect(mockPerfil).toHaveBeenCalled());
    const cuerpo = mockPerfil.mock.calls[0][1] as Record<string, unknown>;
    expect(Object.keys(cuerpo).sort()).toEqual(["name", "reason", "requestId"]);
  });

  it("sin cambios no se puede guardar ni se manda nada", async () => {
    await abrir();
    escribirMotivo();
    expect(guardar()).toBeDisabled();
    fireEvent.click(guardar());
    expect(mockPerfil).not.toHaveBeenCalled();
  });

  it("sin motivo no se puede guardar", async () => {
    await abrir();
    cambiar("Nombre", "Juana");
    expect(guardar()).toBeDisabled();
    escribirMotivo("   ");
    expect(guardar()).toBeDisabled();
  });

  it("dejar en blanco un dato que tiene se manda tal cual: es ms-auth quien lo rechaza (INVALID_FIELD)", async () => {
    mockPerfil.mockRejectedValue(errorDeAuth(400, "INVALID_FIELD", { field: "name" }, "El nombre no puede quedar en blanco."));
    const onClose = await abrir();
    cambiar("Nombre", "");
    escribirMotivo();
    fireEvent.click(guardar());
    await waitFor(() => expect(mockPerfil).toHaveBeenCalledWith("u-1", expect.objectContaining({ name: "" })));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("INVALID_FIELD se muestra junto al campo que dice details.field, no arriba", async () => {
    mockPerfil.mockRejectedValue(errorDeAuth(400, "INVALID_FIELD", { field: "phoneNumber" }, "El teléfono no puede pasar de 30 caracteres."));
    const onClose = await abrir();
    cambiar("Teléfono", "9".repeat(31));
    escribirMotivo();
    fireEvent.click(guardar());
    const campo = screen.getByLabelText("Teléfono");
    await waitFor(() => expect(campo).toBeInvalid());
    expect(campo).toHaveAccessibleDescription("El teléfono no puede pasar de 30 caracteres.");
    // Solo ese campo queda marcado, y el texto no se repite arriba como error general.
    expect(screen.getByLabelText("Nombre")).toBeValid();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Arreglado el dato, se vuelve a mandar (la falla fue clara: no quedó nada anotado) y la marca se va.
    cambiar("Teléfono", "988777666");
    mockPerfil.mockResolvedValue({ id: "u-1" });
    fireEvent.click(guardar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockPerfil).toHaveBeenLastCalledWith("u-1", expect.objectContaining({ phoneNumber: "988777666" }));
  });

  it("DOCUMENT_IN_USE se muestra junto al documento con su texto", async () => {
    mockPerfil.mockRejectedValue(errorDeAuth(409, "DOCUMENT_IN_USE", undefined, "Ya existe otra cuenta con ese documento de identidad."));
    const onClose = await abrir();
    cambiar("Documento", "00000002");
    escribirMotivo();
    fireEvent.click(guardar());
    const campo = screen.getByLabelText("Documento");
    await waitFor(() => expect(campo).toBeInvalid());
    expect(campo).toHaveAccessibleDescription("Ya existe otra cuenta con ese documento de identidad");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("un error que no es de un campo sale arriba, con su texto, y no marca ningún campo", async () => {
    mockPerfil.mockRejectedValue(errorDeAuth(409, "PROTECTED"));
    await abrir();
    cambiar("Nombre", "Juana");
    escribirMotivo();
    fireEvent.click(guardar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Es una cuenta protegida: no se cambia desde el panel.");
    expect(screen.getByLabelText("Nombre")).toBeValid();
  });

  it("un 500 es incierto: bloquea los campos y el reintento usa el mismo requestId", async () => {
    mockPerfil.mockRejectedValueOnce(errorHttp(500, {}));
    const onClose = await abrir();
    cambiar("Nombre", "Juana");
    escribirMotivo();
    fireEvent.click(guardar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Nombre")).toBeDisabled();
    fireEvent.click(guardar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(requestIdDe(mockPerfil, 1)).toBe(requestIdDe(mockPerfil, 0));
  });

  it("rutaQueFaltaNoEsIncierto: guardar con el 500 «No static resource» dice que no está disponible y no bloquea los campos", async () => {
    mockPerfil.mockRejectedValueOnce(rutaFaltante());
    await abrir();
    cambiar("Nombre", "Juana");
    escribirMotivo();
    fireEvent.click(guardar());
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(NO_DISPONIBLE);
    expect(alerta).not.toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Nombre")).toBeEnabled();
  });

  it("una cuenta con rol propio de la empresa (CUSTOM_…) abre con sus datos: la lectura es la del superadmin", async () => {
    mockLeer.mockResolvedValue({
      id: "u-9",
      name: "Rosa",
      surname: "Ejemplo",
      phoneNumber: "911222333",
      identityDocument: "00000009",
      address: "Calle de prueba 123",
      district: "Distrito de prueba",
    });
    await abrir(user({ id: "u-9", name: "Rosa", surname: "Ejemplo", roleName: "CUSTOM_VENDEDORA_0001" }));
    expect(mockLeer).toHaveBeenCalledWith("u-9");
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Rosa");
    expect((screen.getByLabelText("Documento") as HTMLInputElement).value).toBe("00000009");
    expect((screen.getByLabelText("Dirección") as HTMLInputElement).value).toBe("Calle de prueba 123");
    expect((screen.getByLabelText("Distrito") as HTMLInputElement).value).toBe("Distrito de prueba");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("los datos que vienen en null se muestran vacíos y no se mandan si no se tocan", async () => {
    mockLeer.mockResolvedValue({ id: "u-1", name: "Juan", surname: null, phoneNumber: null, identityDocument: null, address: null, district: null });
    await abrir();
    expect((screen.getByLabelText("Apellido") as HTMLInputElement).value).toBe("");
    cambiar("Nombre", "Juana");
    escribirMotivo();
    fireEvent.click(guardar());
    await waitFor(() => expect(mockPerfil).toHaveBeenCalled());
    expect(Object.keys(mockPerfil.mock.calls[0][1] as object).sort()).toEqual(["name", "reason", "requestId"]);
  });

  describe("cuando la lectura falla no deja editar y explica por qué", () => {
    const sinCampos = () => {
      expect(screen.queryByLabelText("Nombre")).not.toBeInTheDocument();
      expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Guardar" })).toBeDisabled();
    };
    const abrirConFalla = async (error: unknown) => {
      mockLeer.mockRejectedValue(error);
      conQuery(<PerfilDialog user={user()} onClose={jest.fn()} />);
      return screen.findByRole("alert");
    };

    it("un 409 de cuenta protegida o del propio superadmin dice el motivo de ms-auth", async () => {
      expect(await abrirConFalla(errorDeAuth(409, "PROTECTED"))).toHaveTextContent("Es una cuenta protegida: no se cambia desde el panel.");
      sinCampos();
    });

    it("un 409 SUPERADMIN o SELF se lee con su texto, no con el genérico", async () => {
      expect(await abrirConFalla(errorDeAuth(409, "SUPERADMIN"))).toHaveTextContent("Es superadmin: no se cambia desde el panel.");
      sinCampos();
    });

    it("un 409 SELF se lee con su texto", async () => {
      expect(await abrirConFalla(errorDeAuth(409, "SELF"))).toHaveTextContent("Es tu propia cuenta: no se cambia desde el panel.");
      sinCampos();
    });

    it("un 404 USER_NOT_FOUND dice que no se encontró la cuenta", async () => {
      expect(await abrirConFalla(errorDeAuth(404, "USER_NOT_FOUND"))).toHaveTextContent("No se encontró la cuenta");
      sinCampos();
    });

    it("un 404 sin código (la ruta todavía no está) dice que la acción no está disponible", async () => {
      expect(await abrirConFalla(errorHttp(404, {}))).toHaveTextContent("Esta acción todavía no está disponible");
      sinCampos();
    });

    it("rutaQueFaltaNoEsIncierto: la lectura con el 500 «No static resource» o «Request method» dice lo mismo que un 404 sin código", async () => {
      expect(await abrirConFalla(rutaFaltante())).toHaveTextContent(NO_DISPONIBLE);
      expect(screen.getByRole("alert")).not.toHaveTextContent("No se pudo leer el usuario completo");
      sinCampos();
    });

    it("rutaQueFaltaNoEsIncierto: el 500 «Request method '…' is not supported» de la lectura", async () => {
      expect(await abrirConFalla(metodoNoSoportado())).toHaveTextContent(NO_DISPONIBLE);
      sinCampos();
    });

    it("cualquier otra falla (500, sin red) dice que no se pudo leer el usuario completo", async () => {
      expect(await abrirConFalla(errorHttp(500, {}))).toHaveTextContent("No se pudo leer el usuario completo");
      sinCampos();
    });
  });

  it("el error de un campo se va en cuanto se edita ese campo, y los otros campos no lo limpian", async () => {
    mockPerfil.mockRejectedValue(errorDeAuth(400, "INVALID_FIELD", { field: "phoneNumber" }, "El teléfono no puede pasar de 30 caracteres."));
    await abrir();
    cambiar("Teléfono", "9".repeat(31));
    escribirMotivo();
    fireEvent.click(guardar());
    const campo = screen.getByLabelText("Teléfono");
    await waitFor(() => expect(campo).toBeInvalid());
    // Editar otro campo no borra el error de este.
    cambiar("Nombre", "Juana");
    expect(campo).toBeInvalid();
    expect(campo).toHaveAccessibleDescription("El teléfono no puede pasar de 30 caracteres.");
    // Editar este sí.
    cambiar("Teléfono", "988777666");
    expect(campo).toBeValid();
    expect(campo).not.toHaveAccessibleDescription("El teléfono no puede pasar de 30 caracteres.");
    expect(screen.queryByText("El teléfono no puede pasar de 30 caracteres.")).not.toBeInTheDocument();
    // Y el texto del campo no reaparece arriba como error general.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("si el segundo intento falla en el mismo campo, el error vuelve a marcarlo", async () => {
    mockPerfil.mockRejectedValue(errorDeAuth(400, "INVALID_FIELD", { field: "phoneNumber" }, "El teléfono no puede pasar de 30 caracteres."));
    await abrir();
    cambiar("Teléfono", "9".repeat(31));
    escribirMotivo();
    fireEvent.click(guardar());
    const campo = screen.getByLabelText("Teléfono");
    await waitFor(() => expect(campo).toBeInvalid());
    cambiar("Teléfono", "9".repeat(32));
    expect(campo).toBeValid();
    fireEvent.click(guardar());
    await waitFor(() => expect(campo).toBeInvalid());
  });

  it("el error de un campo usa el token pc-bad, no un rojo suelto", async () => {
    mockPerfil.mockRejectedValue(errorDeAuth(400, "INVALID_FIELD", { field: "name" }, "El nombre no puede quedar en blanco."));
    await abrir();
    cambiar("Nombre", "");
    escribirMotivo();
    fireEvent.click(guardar());
    const texto = await screen.findByText("El nombre no puede quedar en blanco.");
    expect(texto.className).toContain("text-pc-bad");
    expect(texto.className).not.toContain("text-red-700");
  });
});
