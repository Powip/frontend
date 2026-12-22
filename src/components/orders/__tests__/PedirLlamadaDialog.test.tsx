import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import { PedirLlamadaDialog } from "../PedirLlamadaDialog";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
const post = jest.mocked(axiosAuth.post);
const onClose = jest.fn();
beforeEach(() => { jest.clearAllMocks(); render(<PedirLlamadaDialog pedido={{ id: "o-1", orderNumber: "ORD-10" }} onClose={onClose} />); });

it("pide un motivo, lo manda y se cierra", async () => {
  const user = userEvent.setup();
  post.mockResolvedValue({ data: {} } as never);
  expect(screen.getByRole("button", { name: "Pedir llamada" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Dirección no ubicada" }));
  await user.type(screen.getByLabelText("Motivo"), ": falta el número");
  await user.click(screen.getByRole("button", { name: "Pedir llamada" }));
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/llamadas-ops$/), { pedidoId: "o-1", motivo: "Dirección no ubicada: falta el número" }, expect.objectContaining({ timeout: expect.any(Number) }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(toast.success).toHaveBeenCalled();
});
it("si ya tiene una pendiente lo dice y no se cierra", async () => {
  const user = userEvent.setup();
  post.mockRejectedValue({ response: { status: 409, data: { message: "ORD-10 ya tiene una llamada pendiente en Atención al cliente." } } });
  await user.type(screen.getByLabelText("Motivo"), "Horario");
  await user.click(screen.getByRole("button", { name: "Pedir llamada" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("ORD-10 ya tiene una llamada pendiente en Atención al cliente."));
  expect(onClose).not.toHaveBeenCalled();
});
