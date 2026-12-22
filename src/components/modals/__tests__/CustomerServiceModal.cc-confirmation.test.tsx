import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CustomerServiceModal from "../CustomerServiceModal";
import { useAuth } from "@/contexts/AuthContext";
import { useSaleLifecycleRouting } from "@/hooks/useSaleLifecycleRouting";
import axiosAuth from "@/lib/axiosAuth";
import axios from "axios";
import {
  confirmCommercialOrderPurchase,
  getCommercialLeadConfirmationCapabilities,
} from "@/services/commercialLeadsService";
import {
  updateDatosClienteCC,
  updateSubEstadoCC,
  getCcOrderConfirmationCapabilities,
  confirmarVentaCc,
  confirmarDespacho,
} from "@/services/atencionClienteService";
import PaymentVerificationModal from "../PaymentVerificationModal";
import type { OrderHeader } from "@/interfaces/IOrder";
import type { LeadConfirmationResponse } from "@/types/leads";
import { buildPendingOrderDetail } from "../customerServiceOrderDetail";


jest.mock("@/hooks/useSaleLifecycleRouting", () => ({ useSaleLifecycleRouting: jest.fn(() => async () => false) }));
jest.mock("@/hooks/useReceiptPrintScope", () => ({ useReceiptPrintScope: () => () => undefined }));
jest.mock("@/components/registrar-venta/SaleUnitLifecycleModal", () => ({ __esModule: true, default: ({ open, action, orderId }: { open: boolean; action: string; orderId: string }) => open ? <div data-testid="cc-unit-lifecycle">{action} · {orderId}</div> : null }));
jest.mock("@/components/registrar-venta/SaleUnitLifecycleActions", () => ({ SaleUnitLifecycleButtons: () => null }));
jest.mock("@/components/registrar-venta/SaleUnitSelection", () => ({ UnitAssignmentNotice: () => null }));

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("axios", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock("@/services/commercialLeadsService", () => ({
  confirmCommercialOrderPurchase: jest.fn(),
  getCommercialLeadConfirmationCapabilities: jest.fn(),
  commercialLeadError: (error: unknown) => error instanceof Error ? error.message : "Error de confirmación",
}));
jest.mock("@/services/atencionClienteService", () => ({
  updateDatosClienteCC: jest.fn(),
  updateSubEstadoCC: jest.fn(),
  getCcOrderConfirmationCapabilities: jest.fn(),
  confirmarVentaCc: jest.fn(),
  confirmarDespacho: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
jest.mock("@/hooks/useQrCode", () => ({ useQRCode: () => "" }));
jest.mock("@/utils/downloadNotaVentaPdf", () => ({ downloadNotaVentaPdf: jest.fn() }));
jest.mock("../CancellationModal", () => ({ __esModule: true, default: () => null }));
jest.mock("../AddProductsModal", () => ({ __esModule: true, default: () => null }));
jest.mock("../PaymentVerificationModal", () => ({
  __esModule: true,
  default: jest.fn(({ open, orderId, orderNumber }: { open: boolean; orderId: string; orderNumber: string }) =>
    open ? <div data-testid="cc-payment-modal">Pagos de {orderNumber} · {orderId}</div> : null),
}));
jest.mock("../GuideDetailsModal", () => ({ __esModule: true, default: () => null }));
jest.mock("../ShalomDocumentModal", () => ({ ShalomDocumentCard: () => null }));
jest.mock("@/app/centro-envios/components/ReassignDeliveryModal", () => ({ __esModule: true, default: () => null }));
jest.mock("../ScheduledDeliverySection", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/ui/calendar", () => ({ Calendar: () => null }));
jest.mock("@/components/atencion-cliente/cc-v2/CcScriptPanel", () => ({ CcScriptPanel: () => null }));
jest.mock("@/components/orders/OrderEvidenceSection", () => ({ OrderEvidenceSection: () => null }));


function authSession(session: ReturnType<typeof useAuth>) {
  return { ...session, hasPermission: (permission: string) => session.auth?.user.permissions?.includes(permission) ?? false };
}

const ORDER_UPDATED_AT = "2026-10-22T22:20:00.000Z";
const SAVED_UPDATED_AT = "2026-10-22T22:21:00.000Z";
const clients: QueryClient[] = [];
let currentOrder: OrderHeader;

function order(overrides: Partial<OrderHeader> = {}): OrderHeader {
  return {
    id: "order-cc-1",
    commercialStage: "LEAD",
    commercialLeadId: "lead-cc-1",
    commercialStockState: "DEFERRED",
    orderNumber: "ORD-CC-001",
    storeId: "store-1",
    currency: "PEN",
    grandTotal: "79.90",
    datosCompletos: true,
    dniCliente: "45678912",
    updated_at: ORDER_UPDATED_AT,
    customer: {
      id: "customer-1",
      fullName: "María Pérez",
      phoneNumber: "999111222",
      province: "Lima",
      city: "Lima",
      district: "Miraflores",
      address: "Av. Flores 123",
    },
    items: [{ id: "item-1", quantity: 1, productName: "Audífonos Bluetooth", unitPrice: "79.90", subtotal: "79.90" }],
    payments: [],
    ...overrides,
  } as OrderHeader;
}

const DISPATCH_CHECKLIST = [
  "DNI del cliente verificado",
  "Dirección de entrega confirmada",
  "Productos del pedido correctos",
  "Precio total acordado con el cliente",
];

/** Gestión CC: «Confirmar despacho» + checklist confirma la compra pendiente y su despacho en un paso. */
async function confirmPurchaseAndDispatch(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Confirmar despacho" }));
  for (const label of DISPATCH_CHECKLIST) await user.click(screen.getByRole("checkbox", { name: label }));
  await user.click(screen.getByRole("button", { name: "Confirmar" }));
}

function renderModal(props: Partial<Parameters<typeof CustomerServiceModal>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const onOrderUpdated = jest.fn();
  render(
    <QueryClientProvider client={client}>
      <CustomerServiceModal open orderId="order-cc-1" onClose={jest.fn()} onOrderUpdated={onOrderUpdated} shippingGuide={null} {...props} />
    </QueryClientProvider>,
  );
  return { onOrderUpdated };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSaleLifecycleRouting).mockReturnValue(async () => false);
  currentOrder = order();
  jest.mocked(useAuth).mockReturnValue(authSession({
    auth: {
      company: { id: "company-1", stores: [] },
      user: {
        id: "cc-user-1", name: "Ana", authorizationVerified: true,
        authorizationCompanyId: "company-1", permissions: ["MANAGE_CUSTOMER_SERVICE", "CONFIRM_SALE"],
      },
    },
  } as unknown as ReturnType<typeof useAuth>));
  jest.mocked(axios.get).mockResolvedValue({ data: [] });
  jest.mocked(axiosAuth.get).mockImplementation(async (url) => {
    if (String(url).endsWith("/order-header/order-cc-1")) return { data: currentOrder };
    if (String(url).endsWith("/log-ventas/order-cc-1")) return { data: [] };
    throw new Error(`Petición inesperada: ${String(url)}`);
  });
  jest.mocked(axiosAuth.post).mockResolvedValue({ data: {} });
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  jest.mocked(confirmarVentaCc).mockResolvedValue({
    lead: { id: "lead-cc-1" }, order: { id: "order-cc-1", commercialStage: "SALE" }, replayed: false,
  } as LeadConfirmationResponse);
  jest.mocked(confirmarDespacho).mockReset().mockResolvedValue(undefined);
  jest.mocked(getCommercialLeadConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  jest.mocked(confirmCommercialOrderPurchase).mockResolvedValue({
    lead: { id: "lead-cc-1" }, order: { id: "order-cc-1", commercialStage: "SALE" }, replayed: false,
  } as LeadConfirmationResponse);
});

afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
});

it.each(["LEAD", "SALE"] as const)("shows the saved order comments next to products for a %s", async (commercialStage) => {
  const notes = "Shampoo personalizado\nIngredientes: romero y aloe vera.\nSin perfume.";
  currentOrder = order({ commercialStage, customerNotes: notes, notes: "Observación de devolución para el equipo" });
  const receipt = buildPendingOrderDetail(currentOrder);
  jest.mocked(axiosAuth.get).mockImplementation(async (url) => {
    if (String(url).endsWith("/order-header/order-cc-1")) return { data: currentOrder };
    if (String(url).endsWith("/receipt")) return { data: receipt };
    if (String(url).endsWith("/log-ventas/order-cc-1")) return { data: [] };
    throw new Error(`Petición inesperada: ${String(url)}`);
  });
  renderModal();

  const section = await screen.findByRole("region", { name: "Comentarios del pedido" });
  expect(section.querySelector("p")?.textContent).toBe(notes);
  expect(within(section).getByText("Visible para el cliente en Powip Link")).toBeInTheDocument();
  expect(within(section).getByText(/Ingredientes:/)).toHaveClass("whitespace-pre-wrap");
  expect(screen.getByText("Audífonos Bluetooth")).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Observaciones internas" })).getByText("Observación de devolución para el equipo")).toBeInTheDocument();
});

it("keeps legacy registration notes visible to the team", async () => {
  currentOrder = order({ notes: "Ingredientes de un pedido anterior: romero y aloe vera" });
  renderModal();
  const section = await screen.findByRole("region", { name: "Comentarios del pedido" });
  expect(within(section).getByText(currentOrder.notes!)).toBeInTheDocument();
  expect(within(section).getByText("Solo visible para el equipo")).toBeInTheDocument();
});

it.each([null, "", " \n "])("omits the order comments section when notes are %p", async (notes) => {
  currentOrder = order({ notes });
  renderModal();
  await screen.findByText("Audífonos Bluetooth");
  expect(screen.queryByRole("region", { name: "Comentarios del pedido" })).not.toBeInTheDocument();
});

it("shows the Flujos notice in the order detail when Flujos confirmed with changes (REVIEW)", async () => {
  const notice = "Confirmado por Flujos con cambios: total S/ 120,00 (Shopify S/ 110,00).";
  currentOrder = order({ flujosConfirmation: { outcome: "REVIEW", notice, linkedAt: "2026-12-20T15:00:00.000Z" } });
  renderModal();

  expect(await screen.findByTestId("cc-flujos-aviso")).toHaveTextContent(notice);
});

it.each([null, { outcome: "CONFIRMED", notice: null, linkedAt: "2026-12-20T15:00:00.000Z" }] as const)(
  "omits the Flujos notice when there is nothing to review (%p)",
  async (flujosConfirmation) => {
    currentOrder = order({ flujosConfirmation });
    renderModal();

    await screen.findByText("Audífonos Bluetooth");
    expect(screen.queryByTestId("cc-flujos-aviso")).not.toBeInTheDocument();
  },
);

it("reviews and confirms the Lead from CC without requesting a sale receipt", async () => {
  const { onOrderUpdated } = renderModal();
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Confirmar venta" }));
  expect(screen.getByText("María Pérez")).toBeInTheDocument();
  expect(screen.getByText("Audífonos Bluetooth")).toBeInTheDocument();
  expect(screen.getAllByText("S/ 79.90").length).toBeGreaterThan(0);
  await user.click(screen.getByRole("checkbox", { name: "El cliente aceptó los productos y el total del pedido" }));
  await user.click(screen.getByRole("button", { name: "Confirmar y continuar aquí" }));

  await waitFor(() => expect(onOrderUpdated).toHaveBeenCalledTimes(1));
  expect(confirmCommercialOrderPurchase).toHaveBeenCalledWith("order-cc-1", {
    commandId: expect.any(String), leadId: "lead-cc-1", expectedOrderUpdatedAt: ORDER_UPDATED_AT,
  });
  expect(jest.mocked(axiosAuth.get).mock.calls.every(([url]) => !String(url).endsWith("/receipt"))).toBe(true);
});

it("confirms the sale without a DNI when the delivery address is complete: the DNI is asked at dispatch", async () => {
  currentOrder = order({ dniCliente: null, datosCompletos: false });
  const { onOrderUpdated } = renderModal();
  const user = userEvent.setup();

  expect(await screen.findByRole("button", { name: "Confirmar venta" })).toBeEnabled();
  expect(screen.getAllByText(/no hace falta para confirmar la venta, pero sí para confirmar el despacho/).length).toBeGreaterThan(0);
  await user.click(screen.getByRole("button", { name: "Confirmar venta" }));
  await user.click(screen.getByRole("checkbox", { name: "El cliente aceptó los productos y el total del pedido" }));
  await user.click(screen.getByRole("button", { name: "Confirmar y continuar aquí" }));

  await waitFor(() => expect(onOrderUpdated).toHaveBeenCalledTimes(1));
  expect(confirmCommercialOrderPurchase).toHaveBeenCalledWith("order-cc-1", {
    commandId: expect.any(String), leadId: "lead-cc-1", expectedOrderUpdatedAt: ORDER_UPDATED_AT,
  });
  expect(updateDatosClienteCC).not.toHaveBeenCalled();
});

it("saves the DNI before confirming and confirms with the reloaded order", async () => {
  currentOrder = order({ dniCliente: null, datosCompletos: false });
  jest.mocked(updateDatosClienteCC).mockImplementation(async () => {
    currentOrder = order({ dniCliente: "45678912", datosCompletos: true, updated_at: SAVED_UPDATED_AT });
    return currentOrder;
  });
  const { onOrderUpdated } = renderModal();
  const user = userEvent.setup();

  expect(await screen.findByRole("button", { name: "Confirmar venta" })).toBeEnabled();
  await user.type(screen.getByRole("textbox", { name: "DNI del cliente" }), "45678912");
  await user.click(screen.getByRole("button", { name: "Actualizar Datos" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar venta" })).toBeEnabled());
  expect(updateDatosClienteCC).toHaveBeenCalledWith("order-cc-1", { dniCliente: "45678912" });
  await user.click(screen.getByRole("button", { name: "Confirmar venta" }));
  await user.click(screen.getByRole("checkbox", { name: "El cliente aceptó los productos y el total del pedido" }));
  await user.click(screen.getByRole("button", { name: "Confirmar y continuar aquí" }));

  await waitFor(() => expect(onOrderUpdated).toHaveBeenCalledTimes(2));
  expect(confirmCommercialOrderPurchase).toHaveBeenCalledWith("order-cc-1", {
    commandId: expect.any(String), leadId: "lead-cc-1", expectedOrderUpdatedAt: SAVED_UPDATED_AT,
  });
  expect(jest.mocked(axiosAuth.get).mock.calls.every(([url]) => !String(url).endsWith("/receipt"))).toBe(true);
});

it("keeps blocking the sale without DNI when the delivery address is incomplete", async () => {
  currentOrder = order({
    dniCliente: null,
    datosCompletos: false,
    customer: { ...order().customer, address: "POR COMPLETAR" },
  });
  renderModal();

  expect(await screen.findByRole("button", { name: "Confirmar venta" })).toBeDisabled();
  expect(screen.getByText("Completa y guarda los datos del cliente antes de confirmar la venta.")).toBeInTheDocument();
  expect(confirmCommercialOrderPurchase).not.toHaveBeenCalled();
});

it("judges the address by the delivery snapshot, like the backend, not by the customer record", async () => {
  currentOrder = order({
    dniCliente: null,
    datosCompletos: false,
    customer: { ...order().customer, province: "", city: "", district: "", address: "" },
    deliverySnapshot: {
      version: 1, type: "HOME", department: "Lima", province: "Lima", district: "Surco",
      address: "Av. Caminos del Inca 100", agency: null, reference: null,
      latitude: null, longitude: null, googleMapsUrl: null, zone: null,
    },
  });
  renderModal();

  expect(await screen.findByRole("button", { name: "Confirmar venta" })).toBeEnabled();
});

it("shows a readonly Lead without CC editor or confirmation action", async () => {
  jest.mocked(useAuth).mockReturnValue(authSession({
    auth: {
      company: { id: "company-1", stores: [] },
      user: { id: "reader-1", authorizationVerified: true, authorizationCompanyId: "company-1", permissions: ["VIEW_CUSTOMER_SERVICE"] },
    },
  } as unknown as ReturnType<typeof useAuth>));
  currentOrder = order({ dniCliente: null, datosCompletos: false });
  renderModal();

  expect(await screen.findByText("Necesitas el permiso Confirmar compras para confirmar esta venta.")).toBeInTheDocument();
  expect(screen.getByText("Audífonos Bluetooth")).toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "DNI del cliente" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Confirmar venta" })).not.toBeInTheDocument();
  expect(updateDatosClienteCC).not.toHaveBeenCalled();
  expect(confirmCommercialOrderPurchase).not.toHaveBeenCalled();
  expect(getCommercialLeadConfirmationCapabilities).not.toHaveBeenCalled();
});

it("keeps Shopify COD contacts in CC and confirms the purchase and its dispatch in one step for a CC operator", async () => {
  jest.mocked(useAuth).mockReturnValue(authSession({
    auth: {
      company: { id: "company-1", stores: [] },
      user: {
        id: "cc-user-1", name: "Ana", authorizationVerified: true,
        authorizationCompanyId: "company-1", permissions: ["MANAGE_CUSTOMER_SERVICE"],
      },
    },
  } as unknown as ReturnType<typeof useAuth>));
  currentOrder = order({ canalOrigen: "shopify_cod", subEstadoCc: "por_confirmar", callAttempts: 0 });
  jest.mocked(updateSubEstadoCC).mockImplementation(async (_orderId, subEstadoCc) => {
    currentOrder = { ...currentOrder, subEstadoCc, updated_at: SAVED_UPDATED_AT };
    return { autoCanceled: false };
  });
  const { onOrderUpdated } = renderModal();
  const user = userEvent.setup();

  expect(await screen.findByRole("button", { name: "Confirmar despacho" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Confirmar venta" })).not.toBeInTheDocument();
  expect(getCcOrderConfirmationCapabilities).toHaveBeenCalledWith("order-cc-1");
  expect(getCommercialLeadConfirmationCapabilities).not.toHaveBeenCalled();
  expect(screen.queryByRole("link", { name: /Lead/i })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Contactado" }));
  await waitFor(() => expect(onOrderUpdated).toHaveBeenCalledTimes(1));
  await user.click(await screen.findByRole("button", { name: "No contesta (1/3)" }));
  await waitFor(() => expect(onOrderUpdated).toHaveBeenCalledTimes(2));
  expect(updateSubEstadoCC).toHaveBeenNthCalledWith(1, "order-cc-1", "contactado", expect.any(String));
  expect(updateSubEstadoCC).toHaveBeenNthCalledWith(2, "order-cc-1", "no_contesta", expect.any(String));
  await confirmPurchaseAndDispatch(user);

  await waitFor(() => expect(onOrderUpdated).toHaveBeenCalledTimes(3));
  expect(confirmarVentaCc).toHaveBeenCalledWith("order-cc-1", {
    commandId: expect.any(String), leadId: "lead-cc-1", expectedOrderUpdatedAt: SAVED_UPDATED_AT,
  });
  expect(confirmarDespacho).toHaveBeenCalledWith("order-cc-1");
  expect(confirmCommercialOrderPurchase).not.toHaveBeenCalled();
  expect(jest.mocked(axiosAuth.get).mock.calls.every(([url]) => !String(url).endsWith("/receipt"))).toBe(true);
});

it("opens the same Shopify COD order payments from its CC detail without approving or redirecting", async () => {
  currentOrder = order({ canalOrigen: "shopify_cod", subEstadoCc: "por_confirmar" });
  renderModal();
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Gestionar adelantos y comprobantes" }));
  expect(screen.getByTestId("cc-payment-modal")).toHaveTextContent("ORD-CC-001 · order-cc-1");
  expect(jest.mocked(PaymentVerificationModal).mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({
    open: true, orderId: "order-cc-1", orderNumber: "ORD-CC-001", canApprove: false,
  }));
  expect(screen.queryByRole("link", { name: /Lead/i })).not.toBeInTheDocument();
});

it("saves the CC history comment with the authenticated client while a Shopify COD purchase is pending", async () => {
  currentOrder = order({ canalOrigen: "shopify_cod", subEstadoCc: "por_confirmar" });
  renderModal();
  const user = userEvent.setup();

  await user.type(await screen.findByRole("textbox", { name: "Comentario de Gestión COD" }), "Cliente confirma contacto por WhatsApp");
  await user.click(screen.getByRole("button", { name: "Guardar comentario" }));
  await waitFor(() => expect(axiosAuth.post).toHaveBeenCalledTimes(1));
  expect(axiosAuth.post).toHaveBeenCalledWith(expect.stringMatching(/\/log-ventas$/), expect.objectContaining({
    orderId: "order-cc-1", comentarios: "Cliente confirma contacto por WhatsApp", operacion: "COMMENT",
  }));
  expect(axios.post).not.toHaveBeenCalled();
});

it("combines editing an imported DNI, keeping an advance with proof and confirming the same Shopify COD order in CC", async () => {
  currentOrder = order({ canalOrigen: "shopify_cod", subEstadoCc: "por_confirmar" });
  jest.mocked(updateDatosClienteCC).mockImplementation(async (_id, data) => {
    currentOrder = {
      ...currentOrder,
      dniCliente: data.dniCliente ?? null,
      updated_at: SAVED_UPDATED_AT,
    };
    return currentOrder;
  });
  const { onOrderUpdated } = renderModal();
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Editar DNI y dirección" }));
  await user.clear(screen.getByRole("textbox", { name: "DNI del cliente" }));
  await user.type(screen.getByRole("textbox", { name: "DNI del cliente" }), "46789123");
  await user.click(screen.getByRole("button", { name: "Actualizar Datos" }));
  await waitFor(() => expect(onOrderUpdated).toHaveBeenCalledTimes(1));
  expect(updateDatosClienteCC).toHaveBeenCalledWith("order-cc-1", {
    dniCliente: "46789123", province: "Lima", city: "Lima",
    district: "Miraflores", address: "Av. Flores 123",
  });

  await user.click(await screen.findByRole("button", { name: "Gestionar adelantos y comprobantes" }));
  const paymentProps = jest.mocked(PaymentVerificationModal).mock.calls.at(-1)![0];
  const paymentTimestamp = "2026-10-22T22:22:00.000Z";
  currentOrder = {
    ...currentOrder,
    updated_at: paymentTimestamp,
    payments: [{
      id: "advance-cc-1", amount: "20.00", paymentMethod: "TRANSFERENCIA",
      status: "PENDING", paymentProofUrl: "https://example.test/advance-cc-1.pdf",
    }] as OrderHeader["payments"],
  };
  await act(async () => {
    paymentProps.onPaymentUpdated?.();
    paymentProps.onClose();
  });
  await waitFor(() => expect(screen.getByRole("button", { name: "Gestionar adelantos y comprobantes" })).toBeEnabled());
  await user.click(screen.getByRole("tab", { name: "Pagos" }));
  expect(screen.getByText("Método registrado en recaudo: TRANSFERENCIA")).toBeInTheDocument();
  expect(screen.getByText("PENDING")).toBeInTheDocument();
  expect(screen.getByText("S/ 20.00")).toBeInTheDocument();
  await user.click(screen.getByRole("tab", { name: "Resumen" }));
  await confirmPurchaseAndDispatch(user);

  await waitFor(() => expect(confirmarDespacho).toHaveBeenCalledWith("order-cc-1"));
  expect(confirmarVentaCc).toHaveBeenCalledWith("order-cc-1", {
    commandId: expect.any(String), leadId: "lead-cc-1", expectedOrderUpdatedAt: paymentTimestamp,
  });
  expect(currentOrder.dniCliente).toBe("46789123");
  expect(currentOrder.payments).toEqual([expect.objectContaining({
    id: "advance-cc-1", status: "PENDING", paymentProofUrl: "https://example.test/advance-cc-1.pdf",
  })]);
  expect(confirmCommercialOrderPurchase).not.toHaveBeenCalled();
  expect(screen.queryByRole("link", { name: /Lead/i })).not.toBeInTheDocument();
});

it("keeps the current unit return modal reachable before cancelling a historical COD Lead with physical stock", async () => {
  currentOrder = order({ canalOrigen: "shopify_cod", subEstadoCc: "por_confirmar", commercialStockState: "PRESERVED" });
  jest.mocked(useSaleLifecycleRouting).mockReturnValue(async (_order, _target, onTracked) => {
    onTracked("return");
    return true;
  });
  renderModal();
  await userEvent.click(await screen.findByRole("button", { name: "Anular pedido" }));
  expect(await screen.findByTestId("cc-unit-lifecycle")).toHaveTextContent("return · order-cc-1");
  expect(updateSubEstadoCC).not.toHaveBeenCalled();
});

it("keeps the original order layout and current CC buttons for a pending Shopify purchase", async () => {
  currentOrder = order({ canalOrigen: "shopify_cod", subEstadoCc: "por_confirmar" });
  renderModal();
  const user = userEvent.setup();

  expect(await screen.findByRole("heading", { name: "Productos" })).toBeInTheDocument();
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveClass("sm:max-w-6xl", "w-[95vw]");
  const products = screen.getByRole("heading", { name: "Productos" }).parentElement!;
  const client = screen.getByRole("heading", { name: "Cliente" }).parentElement!.parentElement!;
  expect(products.parentElement!.parentElement).toHaveClass("lg:grid-cols-2");
  expect(products.parentElement!.parentElement).toContainElement(client);
  expect(screen.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tab", { name: "Pagos" })).toBeEnabled();
  expect(screen.getByRole("tab", { name: "Seguimiento" })).toBeDisabled();
  expect(screen.getByRole("tab", { name: "Reasignación" })).toBeDisabled();
  expect(await screen.findByRole("button", { name: "Confirmar despacho" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Contactado" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "No contesta (1/3)" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Anular pedido" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Confirmar venta" })).not.toBeInTheDocument();
  expect(screen.getByTitle("Imprimir")).toBeDisabled();
  expect(screen.getByTitle("Descargar PDF")).toBeDisabled();
  expect(screen.getByTitle("Editar Pedido")).toBeDisabled();
  const history = screen.getByRole("heading", { name: "Historial / Comentarios" }).parentElement!.parentElement!;
  expect(history.parentElement).toHaveClass("lg:grid-cols-2");
  expect(within(history).getByRole("textbox", { name: "Comentario de Gestión COD" })).toBeInTheDocument();
  await user.click(screen.getByRole("tab", { name: "Pagos" }));
  expect(screen.getByText("Sin pagos registrados")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Gestionar pagos" }));
  expect(screen.getByTestId("cc-payment-modal")).toHaveTextContent("ORD-CC-001 · order-cc-1");
});

function mockSaleReceipt(status = "PENDIENTE", logs: unknown[] = []) {
  const get = jest.mocked(axiosAuth.get).getMockImplementation()!;
  jest.mocked(axiosAuth.get).mockImplementation(async (url, config) => {
    if (String(url).endsWith("/log-ventas/order-cc-1")) return { data: logs };
    if (String(url).endsWith("/receipt")) return { data: {
      orderId: currentOrder.id, orderNumber: currentOrder.orderNumber, status,
      customer: currentOrder.customer,
      items: [{ productName: "Audífonos Bluetooth", quantity: 1, unitPrice: 79.9, subtotal: 79.9 }],
      payments: [], totals: { productsTotal: 79.9, grandTotal: 79.9, taxTotal: 0, shippingTotal: 0, discountTotal: 0, totalPaid: 0, pendingAmount: 79.9 },
    } };
    return get(url, config);
  });
}

it("confirms the purchase and its dispatch in one step: the order leaves CC without reopening it", async () => {
  currentOrder = order({ canalOrigen: "shopify_cod", subEstadoCc: "por_confirmar" });
  jest.mocked(confirmarVentaCc).mockImplementation(async () => {
    currentOrder = { ...currentOrder, commercialStage: "SALE", updated_at: SAVED_UPDATED_AT };
    return { lead: { id: "lead-cc-1" }, order: currentOrder, replayed: false } as LeadConfirmationResponse;
  });
  jest.mocked(confirmarDespacho).mockImplementation(async () => {
    currentOrder = { ...currentOrder, subEstadoCc: null, commercialStockState: "QUEUED" };
  });
  mockSaleReceipt();
  const { onOrderUpdated } = renderModal();
  const user = userEvent.setup();
  await confirmPurchaseAndDispatch(user);

  // ORD-172753 (21-12): con la llamada de Operaciones a la vista, «CONFIRMA ENTREGA» lo saltaba a LLAMADO.
  expect(await screen.findByRole("heading", { name: "Confirmado por Atención al cliente" })).toBeInTheDocument();
  expect(screen.getByText(/está en Ventas como Pendiente/)).toBeInTheDocument();
  expect(confirmarVentaCc).toHaveBeenCalledTimes(1);
  expect(confirmarDespacho).toHaveBeenCalledTimes(1);
  expect(onOrderUpdated).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "Confirmar despacho" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Gestión COD" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Gestión de llamada" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /CONFIRMA ENTREGA/ })).not.toBeInTheDocument();
});

it("keeps the same layout and offers only the dispatch again when it fails after confirming the purchase", async () => {
  currentOrder = order({ canalOrigen: "shopify_cod", subEstadoCc: "por_confirmar" });
  jest.mocked(confirmarVentaCc).mockImplementation(async () => {
    currentOrder = { ...currentOrder, commercialStage: "SALE", subEstadoCc: "confirmado", updated_at: SAVED_UPDATED_AT };
    return { lead: { id: "lead-cc-1" }, order: currentOrder, replayed: false } as LeadConfirmationResponse;
  });
  jest.mocked(confirmarDespacho)
    .mockRejectedValueOnce({ response: { data: { message: "Selecciona un almacén antes de confirmar." } } })
    .mockResolvedValueOnce(undefined);
  mockSaleReceipt();
  renderModal();
  const user = userEvent.setup();
  await confirmPurchaseAndDispatch(user);

  expect(await screen.findByText(/Ya puedes confirmar el despacho aquí/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar despacho" })).toBeEnabled();
  expect(screen.getByRole("dialog")).toHaveClass("sm:max-w-6xl");
  expect(screen.getByRole("tab", { name: "Seguimiento" })).toBeEnabled();
  expect(screen.getByTitle("Imprimir")).toBeEnabled();
  expect(axiosAuth.get).toHaveBeenCalledWith(expect.stringMatching(/\/receipt$/));

  await confirmPurchaseAndDispatch(user);
  await waitFor(() => expect(confirmarDespacho).toHaveBeenCalledTimes(2));
  expect(confirmarVentaCc).toHaveBeenCalledTimes(1);
});


it("lets a Shopify sale confirmer manage the order using only its actual permission grants", async () => {
  jest.mocked(useAuth).mockReturnValue(authSession({
    auth: {
      company: { id: "company-1", stores: [] },
      user: {
        id: "admin-1", name: "Ana", role: "ADMINISTRADOR",
        authorizationVerified: true, authorizationCompanyId: "company-1",
        permissions: ["CONFIRM_SALE", "EDIT_SALE"],
      },
    },
  } as unknown as ReturnType<typeof useAuth>));
  currentOrder = order({ canalOrigen: "shopify_cod", subEstadoCc: null });
  const onEditOrder = jest.fn();
  renderModal({ onEditOrder });

  // Sin sub-estado real no está en la cola CC: el backend no lo despacharía, así que solo se confirma la venta.
  expect(await screen.findByRole("button", { name: "Confirmar venta" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Confirmar despacho" })).not.toBeInTheDocument();
  expect(screen.getByTitle("Editar Pedido")).toBeEnabled();
  await userEvent.click(screen.getByTitle("Editar Pedido"));
  expect(onEditOrder).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole("heading", { name: "Gestión COD" })).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Editar DNI y dirección" })).toBeEnabled();
  expect(screen.queryByRole("link", { name: /Lead/i })).not.toBeInTheDocument();
  expect(getCcOrderConfirmationCapabilities).toHaveBeenCalledWith("order-cc-1");
  expect(getCommercialLeadConfirmationCapabilities).not.toHaveBeenCalled();
});

it("does not offer to confirm the dispatch again once a Shopify COD sale has left CC", async () => {
  // confirmarDespacho (and a paid Shopify order) clear sub_estado_cc: null means the
  // order already left CC, not a contact still waiting for confirmation.
  currentOrder = order({ canalOrigen: "shopify_cod", commercialStage: "SALE", commercialStockState: "QUEUED", subEstadoCc: null });
  mockSaleReceipt();
  renderModal();

  expect(await screen.findByText("Audífonos Bluetooth")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Confirmar despacho" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Gestión COD" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Confirmado por Atención al cliente" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /CONFIRMA ENTREGA/ })).not.toBeInTheDocument();
});

it("keeps the Operaciones delivery call once the COD sale CC sent to Ventas is prepared", async () => {
  currentOrder = order({ canalOrigen: "shopify_cod", commercialStage: "SALE", commercialStockState: "QUEUED", subEstadoCc: null });
  mockSaleReceipt("PREPARADO");
  renderModal();

  expect(await screen.findByRole("heading", { name: "Gestión de llamada" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /CONFIRMA ENTREGA/ })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Confirmado por Atención al cliente" })).not.toBeInTheDocument();
});

it("recognizes a Shopify deposit sale CC sent to Ventas by its dispatch confirmation in the history", async () => {
  // Depósito, Yape o Plin (#574): sin canalOrigen, lo único que dice que pasó por CC es el log.
  currentOrder = order({ externalSource: "shopify", canalOrigen: null, commercialStage: "SALE", commercialStockState: "QUEUED", subEstadoCc: null });
  mockSaleReceipt("PENDIENTE", [{
    id: 1, orderId: "order-cc-1", operacion: "UPDATE", timestamp: "2026-12-21T17:04:03.907Z", userId: "cc-user-1",
    comentarios: "Compra previamente confirmada: pedido preparado para despacho desde CC",
    data: { tipo: "CC_CONFIRMAR_DESPACHO", nuevoEstado: "PENDIENTE" },
  }]);
  renderModal();

  expect(await screen.findByRole("heading", { name: "Confirmado por Atención al cliente" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /CONFIRMA ENTREGA/ })).not.toBeInTheDocument();
});

it("keeps the delivery call for a pending Shopify sale that never went through CC", async () => {
  currentOrder = order({ externalSource: "shopify", canalOrigen: null, commercialStage: "SALE", commercialStockState: "QUEUED", subEstadoCc: null });
  mockSaleReceipt();
  renderModal();

  expect(await screen.findByRole("heading", { name: "Gestión de llamada" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /CONFIRMA ENTREGA/ })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Confirmado por Atención al cliente" })).not.toBeInTheDocument();
});

it("opens the Lead editor in place from the pencil in Gestión COD, with its data loaded", async () => {
  currentOrder = order();
  const session = jest.mocked(useAuth)();
  jest.mocked(useAuth).mockReturnValue(authSession({
    ...session,
    auth: { ...session.auth, user: { ...session.auth?.user, permissions: ["MANAGE_CUSTOMER_SERVICE", "CONFIRM_SALE", "EDIT_SALE"] } },
  } as ReturnType<typeof useAuth>));
  const receipt = buildPendingOrderDetail(currentOrder);
  jest.mocked(axiosAuth.get).mockImplementation(async (url) => {
    if (String(url).endsWith("/order-header/order-cc-1")) return { data: currentOrder };
    if (String(url).endsWith("/receipt")) return { data: receipt };
    if (String(url).endsWith("/log-ventas/order-cc-1")) return { data: [] };
    throw new Error(`Petición inesperada: ${String(url)}`);
  });
  const onEditOrder = jest.fn();
  renderModal({ editLeadInPlace: true, onEditOrder });
  const user = userEvent.setup();

  await user.click(await screen.findByTitle("Editar Lead"));

  const dialog = await screen.findByRole("dialog", { name: /Editar Lead/ });
  expect(await within(dialog).findByLabelText("Dirección")).toHaveValue("Av. Flores 123");
  expect(within(dialog).getByLabelText("Teléfono")).toHaveValue("999111222");
  expect(within(dialog).getByRole("button", { name: "Subir comprobante de pago" })).toBeEnabled();
  expect(within(dialog).getByRole("button", { name: "Confirmar venta" })).toBeEnabled();
  expect(onEditOrder).not.toHaveBeenCalled();
});
