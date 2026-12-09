import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import { toast } from "sonner";
import RestablecerClient from "../restablecer-client";

jest.mock("axios");
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
let mockQuery = "token=t-1";
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(mockQuery) }));

const post = axios.post as jest.Mock;

function enviar(password: string, boton = "Enviar") {
  render(<RestablecerClient />);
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
});
