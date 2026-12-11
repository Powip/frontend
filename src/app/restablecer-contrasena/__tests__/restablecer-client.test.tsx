import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import { StrictMode } from "react";
import { toast } from "sonner";
import { inspect } from "util";
import RestablecerClient from "../restablecer-client";

jest.mock("axios");
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
let mockQuery = "token=t-1";
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(mockQuery) }));

const post = axios.post as jest.Mock;

function enviar(password: string, boton = "Enviar", estricto = false) {
  render(estricto ? <StrictMode><RestablecerClient /></StrictMode> : <RestablecerClient />);
  for (const input of screen.getAllByPlaceholderText("*******")) fireEvent.change(input, { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: boton }));
}

describe("RestablecerClient", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockQuery = "token=t-1";
    window.history.replaceState(null, "", "/restablecer-contrasena");
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("una contraseña que ms-auth rechazaría no se envía y dice la regla", () => {
    enviar("123456");
    expect(post).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("letra minúscula y un número"));
  });

  it("si ms-auth la rechaza, muestra su motivo", async () => {
    post.mockRejectedValue({ response: { status: 400, data: { message: "Motivo de ms-auth" } } });
    enviar("clave123");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Motivo de ms-auth"));
  });

  it("conTipoCrearMuestraCreaTuContrasena", async () => {
    mockQuery = "token=t-1&tipo=crear";
    post.mockResolvedValue({});
    enviar("clave123", "Crear contraseña");

    expect(screen.getByText("Creá tu contraseña")).toBeInTheDocument();
    expect(screen.queryByText("Restablezca su contraseña")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar" })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Listo. Ya podés entrar con tu correo y tu contraseña")
    );
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/reset-password"),
      { token: "t-1", newPassword: "clave123" },
      expect.anything()
    );
  });

  it("sinTipoSigueIgual", async () => {
    post.mockResolvedValue({});
    enviar("clave123");

    expect(screen.getByText("Restablezca su contraseña")).toBeInTheDocument();
    expect(screen.queryByText("Creá tu contraseña")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Contraseña actualizada!", expect.anything())
    );
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/reset-password"),
      { token: "t-1", newPassword: "clave123" },
      expect.anything()
    );
  });

  it("leeElTokenDelFragmentoYLoBorraDeLaUrl", async () => {
    mockQuery = "";
    window.location.hash = "#token=abc&tipo=crear";
    const replaceState = jest.spyOn(window.history, "replaceState");
    post.mockResolvedValue({});

    enviar("clave123", "Crear contraseña");

    expect(replaceState).toHaveBeenCalledWith(null, "", "/restablecer-contrasena");
    expect(window.location.hash).toBe("");
    expect(screen.getByText("Creá tu contraseña")).toBeInTheDocument();
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/reset-password"),
      { token: "abc", newPassword: "clave123" },
      expect.anything()
    );
  });

  it("elLinkDeRestablecerConQuerySigueAndando", async () => {
    mockQuery = "token=t-1";
    const replaceState = jest.spyOn(window.history, "replaceState");
    post.mockResolvedValue({});

    enviar("clave123");

    expect(replaceState).not.toHaveBeenCalled();
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/reset-password"),
      { token: "t-1", newPassword: "clave123" },
      expect.anything()
    );
  });

  it("fragmentoGanaSobreLaQuery", async () => {
    mockQuery = "token=de-la-query";
    window.location.hash = "#token=del-fragmento&tipo=crear";
    post.mockResolvedValue({});

    enviar("clave123", "Crear contraseña");

    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/reset-password"),
      { token: "del-fragmento", newPassword: "clave123" },
      expect.anything()
    );
  });

  it("sinTokenEnNingunLadoSigueDiciendoQueElEnlaceNoSirve", () => {
    mockQuery = "";
    enviar("clave123");

    expect(post).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("El enlace de recuperación no es válido o ha expirado.");
  });

  it("crearTerminaEnUnEstadoFijoConBotonParaEntrar", async () => {
    mockQuery = "token=t-1&tipo=crear";
    post.mockResolvedValue({});
    enviar("clave123", "Crear contraseña");

    // No es solo el toast: la pantalla queda con el mensaje y el camino al login.
    expect(await screen.findByText("Listo. Ya podés entrar con tu correo y tu contraseña")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a iniciar sesión" })).toHaveAttribute("href", "/login");
    expect(screen.queryByPlaceholderText("*******")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear contraseña" })).not.toBeInTheDocument();
  });

  it("restablecerNoCambia: sin tipo=crear el éxito sigue siendo el toast y el formulario", async () => {
    post.mockResolvedValue({});
    enviar("clave123");

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Contraseña actualizada!", expect.anything()));
    expect(screen.queryByRole("link", { name: "Ir a iniciar sesión" })).not.toBeInTheDocument();
    expect(screen.getByText("Restablezca su contraseña")).toBeInTheDocument();
  });

  it("enModoCrearElLinkInvalidoDiceLinkYNoRecuperacion", () => {
    mockQuery = "tipo=crear";
    enviar("clave123", "Crear contraseña");

    expect(post).not.toHaveBeenCalled();
    const texto = (toast.error as jest.Mock).mock.calls[0][0] as string;
    expect(texto).toContain("link");
    expect(texto).not.toContain("recuperación");
  });

  it("enModoCrearUnErrorSinMotivoDiceLinkYNoRecuperacion", async () => {
    mockQuery = "token=t-1&tipo=crear";
    post.mockRejectedValue({ response: { status: 500, data: {} } });
    enviar("clave123", "Crear contraseña");

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    const texto = (toast.error as jest.Mock).mock.calls[0][0] as string;
    expect(texto).toContain("link");
    expect(texto).not.toContain("actualizar su contraseña");
    expect(screen.queryByRole("link", { name: "Ir a iniciar sesión" })).not.toBeInTheDocument();
  });

  it("unFragmentoSinTokenQuedaIntactoYSeUsaLaQuery", async () => {
    mockQuery = "token=t-1";
    window.location.hash = "#foo";
    const replaceState = jest.spyOn(window.history, "replaceState");
    post.mockResolvedValue({});

    enviar("clave123");

    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("#foo");
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/reset-password"),
      { token: "t-1", newPassword: "clave123" },
      expect.anything()
    );
  });

  it("bajoStrictModeElTokenDelFragmentoSobreviveAlSegundoEfecto", async () => {
    mockQuery = "";
    window.location.hash = "#token=abc&tipo=crear";
    post.mockResolvedValue({});

    enviar("clave123", "Crear contraseña", true);

    // StrictMode corre el efecto dos veces: la segunda ya no ve el fragmento, pero el token no se pierde.
    expect(window.location.hash).toBe("");
    expect(screen.getByText("Creá tu contraseña")).toBeInTheDocument();
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/reset-password"),
      { token: "abc", newPassword: "clave123" },
      expect.anything()
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("unaFallaNoDejaElTokenNiLaContrasenaEnLaConsola", async () => {
    mockQuery = "token=token-secreto&tipo=crear";
    // Como el AxiosError real: el pedido entero, con el cuerpo, cuelga del error.
    post.mockRejectedValue(
      Object.assign(new Error("Request failed with status code 500"), {
        isAxiosError: true,
        response: { status: 500, data: {} },
        config: { data: JSON.stringify({ token: "token-secreto", newPassword: "clave-secreta1" }) },
      })
    );
    enviar("clave-secreta1", "Crear contraseña");

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    const registrado = inspect((console.error as jest.Mock).mock.calls, { depth: 8 });
    expect(registrado).not.toContain("token-secreto");
    expect(registrado).not.toContain("clave-secreta1");
    // Lo que sí sirve para encontrar la falla: el status.
    expect(registrado).toContain("500");
  });
});
