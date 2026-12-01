import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axiosAuth from "@/lib/axiosAuth";
import { toast } from "sonner";
import DatosPersonalesPage from "../page";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn() } }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
jest.mock("@/contexts/AuthContext", () => {
  const value = { auth: { user: { id: "u-1" } }, logout: jest.fn() };
  return { useAuth: () => value };
});
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));

const post = axiosAuth.post as jest.Mock;

async function cambiar(nueva: string) {
  (axiosAuth.get as jest.Mock).mockResolvedValue({ data: { id: "u-1", name: "Ana", surname: "Pérez", email: "a@x.pe" } });
  const { container } = render(<DatosPersonalesPage />);
  const boton = await screen.findByRole("button", { name: "Cambiar contraseña" });
  const [actual, next, confirm] = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="password"]'));
  fireEvent.change(actual, { target: { value: "vieja123" } });
  fireEvent.change(next, { target: { value: nueva } });
  fireEvent.change(confirm, { target: { value: nueva } });
  fireEvent.click(boton);
}

describe("Cambiar contraseña", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("una contraseña que ms-auth rechazaría no se envía y dice la regla", async () => {
    await cambiar("123456");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("letra minúscula y un número")));
    expect(post).not.toHaveBeenCalled();
  });

  it("si ms-auth la rechaza, muestra su motivo", async () => {
    post.mockRejectedValue({ response: { status: 400, data: { error: "Contraseña actual incorrecta" } } });
    await cambiar("clave123");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Contraseña actual incorrecta"));
  });
});
