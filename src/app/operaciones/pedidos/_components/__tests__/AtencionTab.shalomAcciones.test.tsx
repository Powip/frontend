import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import type { OrderStatus } from "@/interfaces/IOrder";
import { AtencionTab } from "../AtencionTab";
import type { PedidosActions, Sale } from "../types";

jest.mock("@/components/guides-v23/CambiosPorAtender", () => ({ CambiosPorAtender: () => null }));
jest.mock("@/components/modals/CustomerServiceModal", () => ({ __esModule: true, default: () => null }));

jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => false }));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
}));
jest.mock("@/lib/api", () => ({ API: { integrations: "http://int", courier: "http://courier", ventas: "http://ventas" } }));

const modalProps = jest.fn();
jest.mock("@/components/shalom/SendToShalomModal", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    modalProps(props);
    return <div data-testid="shalom-modal" />;
  },
}));

const sale = {
  id: "sale-reg",
  orderNumber: "ORD-REG",
  clientName: "Cliente Prueba",
  phoneNumber: "999111222",
  total: 150,
  status: "EN_ENVIO" as OrderStatus,
  pendingPayment: 0,
  guideNumber: "GE-1",
  courier: "Shalom",
  shalomStatus: "FALLIDO",
  shalomError: "Seleccione una opción válida",
  items: [],
  updatedAt: new Date().toISOString(),
} as unknown as Sale;

const actions = { can: () => true, salesChannels: [], companyId: "company-1" } as unknown as PedidosActions;

async function openSubView(onResolved = jest.fn()) {
  const user = userEvent.setup();
  render(
    <OrderDetailModalProvider>
      <AtencionTab sales={[sale]} actions={actions} onResolved={onResolved} />
    </OrderDetailModalProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Error al registrar en Shalom (1)" }));
  return { user, onResolved };
}

describe("Necesita Atención: resolver un error de Shalom desde la fila", () => {
  beforeEach(() => jest.clearAllMocks());

  it("«Ya lo registré en Shalom» guarda la guía sin enviar y recarga la lista", async () => {
    mockPost.mockResolvedValue({ data: {} });
    const { user, onResolved } = await openSubView();
    await user.click(screen.getByRole("button", { name: "Ya lo registré en Shalom" }));
    await user.type(screen.getByLabelText("Número de guía"), "12345678");
    await user.type(screen.getByLabelText("Código"), "AB12");
    await user.click(screen.getByRole("button", { name: "Guardar guía" }));

    await waitFor(() => expect(onResolved).toHaveBeenCalled());
    // Ninguna llamada de envío: solo se guarda la guía.
    expect(mockPost.mock.calls.filter(([url]) => String(url).includes("shalom"))).toHaveLength(1);
    expect(mockPost).toHaveBeenCalledWith("http://int/shalom/manual-register", {
      orderId: "sale-reg",
      orderNumber: "12345678",
      orderCode: "AB12",
    });
  });

  it("«Reintentar envío» abre el envío solo con ese pedido", async () => {
    mockGet.mockImplementation((url: string) =>
      Promise.resolve({
        data: url.includes("shipping-guides")
          ? { id: "guide-1", orderIds: ["sale-reg", "otro"] }
          : { orderId: "sale-reg", orderNumber: "ORD-REG" },
      }),
    );
    const { user } = await openSubView();
    await user.click(screen.getByRole("button", { name: "Reintentar envío" }));

    await screen.findByTestId("shalom-modal");
    const props = modalProps.mock.calls.at(-1)![0] as { guideId: string; orders: { id: string }[] };
    expect(props.guideId).toBe("guide-1");
    expect(props.orders.map((o) => o.id)).toEqual(["sale-reg"]);
    expect(mockPost).not.toHaveBeenCalled();
  });
});

describe("Necesita Atención: pedido que ya tiene número de guía escrito", () => {
  beforeEach(() => jest.clearAllMocks());

  it("lo precarga y solo pide el código", async () => {
    mockPost.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    render(
      <OrderDetailModalProvider>
        <AtencionTab sales={[{ ...sale, externalTrackingNumber: "87654321" }]} actions={actions} />
      </OrderDetailModalProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Error al registrar en Shalom (1)" }));
    await user.click(screen.getByRole("button", { name: "Ya lo registré en Shalom" }));
    expect(screen.getByLabelText("Número de guía")).toHaveValue("87654321");
    await user.type(screen.getByLabelText("Código"), "AB12");
    await user.click(screen.getByRole("button", { name: "Guardar guía" }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledWith("http://int/shalom/manual-register", {
      orderId: "sale-reg",
      orderNumber: "87654321",
      orderCode: "AB12",
    }));
  });
});
