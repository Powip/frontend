import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { rememberTrackingToken } from "@/lib/trackingToken";
import { PickupKeysBar } from "../PickupKeysBar";

const getPickupKeys = jest.fn();
const logWhatsapp = jest.fn();
const get = jest.fn();
const getPage = jest.fn();
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: (...a: unknown[]) => get(...a) } }));
jest.mock("@/services/operationsPedidosService", () => ({ OPERATIONS_MAX_PAGE_SIZE: 100, getOperationsPedidosPage: (...a: unknown[]) => getPage(...a) }));
jest.mock("@/services/courierLiquidationsService", () => ({
  getPickupKeys: (...a: unknown[]) => getPickupKeys(...a),
  logWhatsapp: (...a: unknown[]) => logWhatsapp(...a),
  liquidationErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { company: { id: "c1", name: "Mi Tienda", stores: [{ id: "s1" }] } } }) }));
const error = jest.fn();
jest.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => error(...a), success: jest.fn() } }));

const row = (orderId: string, estado: string, shippingKey: string | null) => ({
  guideId: "g1", guideNumber: "GE-1", courierName: "Shalom", orderId, orderNumber: orderId.toUpperCase(), customerName: "Ana Paz",
  customerPhone: "987654321", agencyName: "Chiclayo", hasShippingKey: true, shippingKey, pickupKeySentAt: null,
  clave: { estado, label: "x", enviar: estado === "lista" },
});
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PickupKeysBar />
    </QueryClientProvider>,
  );
beforeEach(() => jest.clearAllMocks());

it("envía solo las claves listas y avisa si el servidor la rechaza", async () => {
  getPickupKeys.mockResolvedValue({ listas: 1, orders: [row("o1", "lista", "1234"), row("o2", "debe_saldo", null)] });
  logWhatsapp.mockRejectedValue(new Error("409"));
  const open = jest.spyOn(window, "open").mockReturnValue(null);
  show();
  expect(await screen.findByText("Clave de recojo de Shalom: 1 lista para enviar.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Enviar claves (1)" }));
  expect((screen.getByRole("textbox", { name: /Mensaje para O1/ }) as HTMLTextAreaElement).value).toContain("1234");
  await userEvent.click(screen.getByRole("button", { name: /Abrir WhatsApp/ }));
  expect(open).toHaveBeenCalled();
  expect(logWhatsapp).toHaveBeenCalledWith("c1", { kind: "clave_recojo", guideId: "g1", orderIds: ["o1"] });
  await waitFor(() => expect(error).toHaveBeenCalled());
});

it("quien no ve la clave envía el link de rastreo; el que quedó sin link no se envía", async () => {
  getPickupKeys.mockResolvedValue({ listas: 2, orders: [row("o1", "lista", null), row("o2", "lista", null), row("o3", "falta_validar", null)] });
  getPage.mockResolvedValue({ data: [] });
  rememberTrackingToken("O1", "tok");
  get.mockRejectedValue(new Error("500"));
  show();
  await userEvent.click(await screen.findByRole("button", { name: "Enviar claves (2)" }));
  const texto = (await screen.findByRole("textbox", { name: /Mensaje para O1/ })) as HTMLTextAreaElement;
  expect(texto.value).toContain("/rastreo/O1?t=tok");
  expect(screen.queryByRole("textbox", { name: /Mensaje para O2/ })).toBeNull();
  expect(screen.queryByText(/Solo el dueño/)).toBeNull();
  expect(error).toHaveBeenCalledWith(expect.stringContaining("O2"));
});

it("con el interruptor apagado (404) no se muestra", async () => {
  getPickupKeys.mockRejectedValue(new Error("404"));
  const { container } = show();
  await waitFor(() => expect(getPickupKeys).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});
