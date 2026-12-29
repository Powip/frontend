import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { rememberTrackingToken, resetTrackingTokens } from "@/lib/trackingToken";
import { ClaveOEnviar } from "../EnviarClave";

const get = jest.fn();
const post = jest.fn();
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }));
let v23 = true;
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => v23 }));
let role = "VENTAS";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { user: { id: "u1", role, permissions: [] }, company: { id: "c1", name: "Mi Tienda", userId: "dueno", stores: [{ id: "s1" }] } } }),
}));
const error = jest.fn();
jest.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => error(...a), success: jest.fn(), warning: jest.fn() } }));

const mostrar = (cambios: object = {}, listo = true) =>
  render(
    <ClaveOEnviar
      order={{ id: "o1", orderNumber: "ORD-1", status: "EN_ENVIO", customerName: "Ana Paz", phone: "987654321", ...cambios }}
      listo={listo}
      onRevealed={jest.fn()}
    />,
  );
beforeEach(() => { jest.clearAllMocks(); resetTrackingTokens(); v23 = true; role = "VENTAS"; });

it("Ventas con el pedido en camino: sin candado, envía el link con token y nunca la clave", async () => {
  rememberTrackingToken("ORD-1", "tok");
  const open = jest.spyOn(window, "open").mockReturnValue(null);
  mostrar();
  expect(screen.queryByText("Ver clave")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Enviar clave de ORD-1 al cliente" }));
  const texto = (await screen.findByRole("textbox", { name: /Mensaje para ORD-1/ })) as HTMLTextAreaElement;
  expect(texto.value).toContain("/rastreo/ORD-1?t=tok");
  expect(texto.value).toContain("clave de recojo");
  await userEvent.click(screen.getByRole("button", { name: /Abrir WhatsApp/ }));
  expect(String(open.mock.calls[0][0])).toContain("wa.me/51987654321");
});

it("sin token no abre el mensaje y lo dice", async () => {
  get.mockRejectedValue(new Error("500"));
  mostrar();
  await userEvent.click(screen.getByRole("button", { name: /Enviar clave/ }));
  await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("ORD-1")));
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("con saldo por cobrar no se envía; cerrado, tampoco", () => {
  const { unmount } = mostrar({}, false);
  expect(screen.getByRole("button", { name: /Enviar clave/ })).toBeDisabled();
  unmount();
  mostrar({ status: "ENTREGADO" });
  expect(screen.queryByRole("button")).toBeNull();
});

it.each([
  ["otro rol", () => { role = "OPERACIONES"; }, {}],
  ["empresa sin la versión 2.3", () => { v23 = false; }, {}],
  ["pedido que todavía no sale", () => undefined, { status: "PREPARADO" }],
])("candado de siempre: %s", (_n, preparar, cambios) => {
  preparar();
  mostrar(cambios);
  expect(screen.getByText("Ver clave")).toBeInTheDocument();
  expect(screen.queryByText("Enviar clave")).toBeNull();
});

it("si el servidor no deja abrir la clave, muestra su motivo", async () => {
  post.mockRejectedValue({ response: { data: { code: "CLAVE_SOLO_ENVIAR", message: "La clave de un pedido que ya salió no se muestra a Ventas." } } });
  mostrar({ status: "PREPARADO" });
  await userEvent.click(screen.getByText("Ver clave"));
  await userEvent.click(await screen.findByRole("button", { name: "Aceptar" }));
  await waitFor(() => expect(error).toHaveBeenCalledWith("La clave de un pedido que ya salió no se muestra a Ventas."));
});
