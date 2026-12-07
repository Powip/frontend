import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import InvitacionClient from "../invitacion-client";

jest.mock("axios", () => {
  const actual = jest.requireActual("axios");
  return { __esModule: true, default: { ...actual, post: jest.fn(), create: actual.create } };
});
let query = "token=t-1";
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query) }));

const post = axios.post as jest.Mock;
const valid = {
  valid: true,
  email: "nuevo@example.com",
  name: "Rosa",
  surname: "Díaz Paz",
  companyName: "Tienda Uno",
  roleName: "Ventas",
};

function fill(values: Record<string, string>) {
  for (const [label, value] of Object.entries(values))
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
  jest.clearAllMocks();
  query = "token=t-1";
});

it("sin token avisa que el enlace no sirve y no llama al servidor", async () => {
  query = "";
  render(<InvitacionClient />);
  expect(await screen.findByRole("alert")).toHaveTextContent(/no es válido/);
  expect(post).not.toHaveBeenCalled();
});

it("una invitación vencida muestra el motivo", async () => {
  post.mockResolvedValueOnce({ data: { valid: false, code: "TOKEN_EXPIRED" } });
  render(<InvitacionClient />);
  expect(await screen.findByRole("alert")).toHaveTextContent(/venció \(dura 48 horas\)/);
});

it("valida la clave antes de enviar y crea el acceso", async () => {
  post.mockResolvedValueOnce({ data: valid });
  render(<InvitacionClient />);
  expect(await screen.findByText(/Tienda Uno te invitó con el rol Ventas/)).toBeInTheDocument();
  expect(screen.getByLabelText("Nombre *")).toHaveValue("Rosa");

  fill({ "DNI / CE *": "45678912", "Contraseña *": "corta1", "Confirmar contraseña *": "corta1" });
  fireEvent.click(screen.getByRole("button", { name: "Crear mi acceso" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/al menos 8 caracteres/);
  expect(post).toHaveBeenCalledTimes(1);

  post.mockResolvedValueOnce({ data: { userId: "u-1" } });
  fill({ "Contraseña *": "segura123", "Confirmar contraseña *": "segura123" });
  fireEvent.click(screen.getByRole("button", { name: "Crear mi acceso" }));
  await waitFor(() => expect(screen.getByText(/Ya puedes iniciar sesión/)).toBeInTheDocument());
  expect(post).toHaveBeenLastCalledWith(expect.stringMatching(/\/invitations\/accept$/), {
    token: "t-1",
    password: "segura123",
    name: "Rosa",
    surname: "Díaz Paz",
    identityDocument: "45678912",
    phoneNumber: undefined,
  });
});
