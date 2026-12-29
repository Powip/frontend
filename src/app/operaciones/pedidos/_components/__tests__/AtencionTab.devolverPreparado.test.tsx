import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import type { OrderStatus } from "@/interfaces/IOrder";
import axiosAuth from "@/lib/axiosAuth";
import { AtencionTab } from "../AtencionTab";
import type { PedidosActions, Sale } from "../types";

jest.mock("@/components/guides-v23/CambiosPorAtender", () => ({ CambiosPorAtender: () => null }));
jest.mock("@/components/modals/CustomerServiceModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() } }));
jest.mock("@/lib/api", () => ({ API: { courier: "", ventas: "" } }));

const http = axiosAuth as unknown as { get: jest.Mock; patch: jest.Mock };
const PHONE = { phoneNumber: "Pedido sin teléfono — completar antes de despachar" };

function makeSale(overrides: Partial<Sale> = {}): Sale {
  const nowIso = new Date().toISOString();
  return {
    id: "sale-1",
    customerId: "cust-1",
    orderNumber: "ORD-0001",
    clientName: "Cliente",
    phoneNumber: "999111222",
    date: "01/01/2026",
    total: 100,
    status: "EN_ENVIO" as OrderStatus,
    paymentMethod: "EFECTIVO",
    deliveryType: "DOMICILIO",
    salesRegion: "LIMA",
    district: "Miraflores",
    address: "Av. Test 123",
    advancePayment: 100,
    pendingPayment: 0,
    notes: "",
    guideNumber: "GE-1",
    courier: "Motorizado",
    hasPendingApprovalPayments: false,
    sellerName: "Vendedor",
    createdAt: nowIso,
    updatedAt: nowIso,
    callbackAt: null,
    items: [],
    syncErrors: PHONE,
    ...overrides,
  } as Sale;
}

// Los cuatro casos de Amagreen (sin datos reales) más uno que sí se puede.
const despachado = makeSale({ id: "s-173405", orderNumber: "ORD-173405", status: "DESPACHADO" as OrderStatus, stockState: "dispatched", shalomStatus: "PENDIENTE", courier: "Shalom" });
const enDestino = makeSale({ id: "s-171033", orderNumber: "ORD-171033", shalomStatus: "EN_DESTINO", courier: "Shalom", externalTrackingNumber: "S-1" });
const dinsides = makeSale({ id: "s-165424", orderNumber: "ORD-165424", courier: "DINSIDES" });
const libre = makeSale({ id: "s-ok", orderNumber: "ORD-OK" });

function renderTab(sales: Sale[], { canManageGuides = true, onResolved = jest.fn() } = {}) {
  const actions = {
    can: () => canManageGuides,
    salesChannels: [],
    onBulkDeliveryReschedule: jest.fn(),
    onBulkWhatsApp: jest.fn(),
    onCopySelected: jest.fn(),
  } as unknown as PedidosActions;
  render(
    <OrderDetailModalProvider>
      <AtencionTab sales={sales} actions={actions} onResolved={onResolved} />
    </OrderDetailModalProvider>,
  );
  return { onResolved };
}

async function selectAll(user: ReturnType<typeof userEvent.setup>) {
  const [header] = screen.getAllByRole("checkbox");
  await user.click(header);
}

const SHALOM_WARNING = "La orden sigue viva en Shalom (OSE 112444927, flete S/ 8). Anúlala a mano en Shalom Pro o se cobrará.";
let previews: Record<string, unknown>;

beforeEach(() => {
  http.get.mockReset();
  http.patch.mockReset();
  previews = {
    "s-173405": {
      allowed: false,
      undoDispatch: true,
      reason: "Shalom ya movió el paquete (guía 108974029) (estado transito): no se puede devolver a Preparado. Registra su entrega o su devolución.",
      warning: null,
    },
  };
  http.get.mockImplementation(async (url: string) => {
    const preview = url.match(/order-header\/([^/]+)\/return-to-prepared-preview$/);
    if (preview) return { data: previews[preview[1]] };
    return { data: { id: `guide-of-${url.split("/").pop()}` } };
  });
  http.patch.mockImplementation(async (url: string) => {
    if (url.includes("guide-of-s-165424")) {
      throw {
        response: {
          status: 409,
          data: {
            message:
              "No se pudo quitar de la guía: ORD-165424. El pedido tiene el envío de Dinsides DIN-9 registrado y no se puede liberar de la guía. Anula primero ese envío en Dinsides para no pagar dos envíos.",
          },
        },
      };
    }
    return { data: {} };
  });
});

describe("Necesita atención › Trabados: Devolver a Preparado", () => {
  it("un pedido con solo el aviso de teléfono dice «Falta un dato del pedido», no «Entrega fallida»", () => {
    renderTab([libre]);
    const badge = screen.getByTestId("missing-data-badge");
    expect(badge).toHaveTextContent("Falta un dato del pedido");
    expect(badge).toHaveTextContent("Falta el teléfono del cliente");
    expect(screen.queryByText("Entrega fallida")).not.toBeInTheDocument();
    expect(screen.queryByText("Otro motivo")).not.toBeInTheDocument();
  });

  it("solo aparece en Trabados con algo seleccionado y con permiso de guías", async () => {
    const user = userEvent.setup();
    renderTab([libre]);
    expect(screen.queryByRole("button", { name: /Devolver a Preparado/ })).not.toBeInTheDocument();
    await selectAll(user);
    expect(screen.getByRole("button", { name: /Devolver a Preparado/ })).toBeInTheDocument();
  });

  it("sin permiso de gestionar guías no se ofrece", async () => {
    const user = userEvent.setup();
    renderTab([libre], { canManageGuides: false });
    await selectAll(user);
    expect(screen.queryByRole("button", { name: /Devolver a Preparado/ })).not.toBeInTheDocument();
  });

  it("avisa antes, intenta solo los que se pueden y muestra el resultado de cada pedido", async () => {
    const user = userEvent.setup();
    const { onResolved } = renderTab([despachado, enDestino, dinsides, libre]);
    await selectAll(user);
    await user.click(screen.getByRole("button", { name: /Devolver a Preparado/ }));

    const dialog = screen.getByTestId("return-to-prepared-dialog");
    expect(within(dialog).getByTestId("return-to-prepared-shalom-warning")).toHaveTextContent(
      "1 pedido ya está en Shalom y no se moverá.",
    );
    // El Despachado lo decide ms-ventas: aquí Shalom ya lo movió (tránsito) y sigue bloqueado.
    expect(await within(dialog).findByTestId("return-blocked-s-173405")).toHaveTextContent(/Shalom ya movió el paquete/);
    expect(within(dialog).getByTestId("return-blocked-s-171033")).toHaveTextContent(/agencia de destino de Shalom/);
    expect(http.patch).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Devolver 2 pedidos a Preparado" }));

    const results = await screen.findByTestId("return-to-prepared-results");
    expect(within(results).getByTestId("return-ok-s-ok")).toHaveTextContent("ORD-OK");
    expect(within(results).getByTestId("return-failed-s-165424")).toHaveTextContent(
      "El pedido tiene el envío de Dinsides DIN-9 registrado y no se puede liberar de la guía. Anula primero ese envío en Dinsides para no pagar dos envíos.",
    );
    expect(within(results).getByTestId("return-failed-s-173405")).toBeInTheDocument();
    expect(within(results).getByTestId("return-failed-s-171033")).toBeInTheDocument();
    expect(screen.getByText("1 pedido volvió a Preparado")).toBeInTheDocument();

    // Nunca se tocan los bloqueados; cada pedido sale de su propia guía.
    expect(http.get).toHaveBeenCalledWith("/order-header/s-173405/return-to-prepared-preview");
    expect(http.patch.mock.calls.map(([url, body]) => [url, body])).toEqual([
      ["/shipping-guides/guide-of-s-165424/orders/remove", { orderIds: ["s-165424"] }],
      ["/shipping-guides/guide-of-s-ok/orders/remove", { orderIds: ["s-ok"] }],
    ]);
    expect(onResolved).toHaveBeenCalledTimes(1);
  });

  it("si ninguno se puede, no ofrece devolver ni intenta sacarlo de la guía", async () => {
    const user = userEvent.setup();
    const { onResolved } = renderTab([despachado, enDestino]);
    await selectAll(user);
    await user.click(screen.getByRole("button", { name: /Devolver a Preparado/ }));
    const dialog = screen.getByTestId("return-to-prepared-dialog");
    await within(dialog).findByTestId("return-blocked-s-173405");
    expect(within(dialog).queryByRole("button", { name: /^Devolver \d/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(http.get.mock.calls.map(([url]) => url)).toEqual(["/order-header/s-173405/return-to-prepared-preview"]);
    expect(http.patch).not.toHaveBeenCalled();
    expect(onResolved).not.toHaveBeenCalled();
  });

  it("Despachado aún en origen de Shalom: aviso fuerte con la OSE, hay que marcar «Entiendo» y el aviso queda en el resultado", async () => {
    previews["s-173405"] = { allowed: true, reason: null, undoDispatch: true, warning: SHALOM_WARNING };
    const user = userEvent.setup();
    const { onResolved } = renderTab([despachado]);
    await selectAll(user);
    await user.click(screen.getByRole("button", { name: /Devolver a Preparado/ }));
    const dialog = screen.getByTestId("return-to-prepared-dialog");

    const warningBox = await within(dialog).findByTestId("return-to-prepared-undo-warning");
    expect(warningBox).toHaveTextContent("1 pedido sigue vivo en Shalom. Shalom no lo anula solo.");
    expect(within(warningBox).getByTestId("return-undo-warning-s-173405")).toHaveTextContent(`ORD-173405: ${SHALOM_WARNING}`);
    expect(dialog).toHaveTextContent("su stock regresa a reservado en el almacén");

    const confirm = within(dialog).getByRole("button", { name: "Devolver 1 pedido a Preparado" });
    expect(confirm).toBeDisabled();
    await user.click(within(warningBox).getByRole("checkbox", { name: /Entiendo: anularé esas órdenes a mano en Shalom Pro/ }));
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    const results = await screen.findByTestId("return-to-prepared-results");
    expect(within(results).getByTestId("return-ok-s-173405")).toHaveTextContent("Salió de su guía; el stock volvió a reservado");
    expect(within(results).getByTestId("return-ok-warning-s-173405")).toHaveTextContent(SHALOM_WARNING);
    expect(http.patch.mock.calls).toEqual([["/shipping-guides/guide-of-s-173405/orders/remove", { orderIds: ["s-173405"] }]]);
    expect(onResolved).toHaveBeenCalledTimes(1);
  });

  it("si no se puede revisar con ms-ventas, el Despachado queda bloqueado con el motivo", async () => {
    http.get.mockImplementation(async () => {
      throw new Error("Network Error");
    });
    const user = userEvent.setup();
    renderTab([despachado]);
    await selectAll(user);
    await user.click(screen.getByRole("button", { name: /Devolver a Preparado/ }));
    const dialog = screen.getByTestId("return-to-prepared-dialog");
    expect(await within(dialog).findByTestId("return-blocked-s-173405")).toHaveTextContent(/No hubo respuesta del servidor/);
    expect(within(dialog).queryByRole("button", { name: /^Devolver \d/ })).not.toBeInTheDocument();
  });
});
