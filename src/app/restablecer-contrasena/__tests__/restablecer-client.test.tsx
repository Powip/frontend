import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import { toast } from "sonner";
import RestablecerClient from "../restablecer-client";

jest.mock("axios");
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("token=t-1") }));

const post = axios.post as jest.Mock;

function enviar(password: string) {
  render(<RestablecerClient />);
  for (const input of screen.getAllByPlaceholderText("*******")) fireEvent.change(input, { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
}

describe("RestablecerClient", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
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
});
