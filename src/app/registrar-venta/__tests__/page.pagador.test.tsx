/* eslint-disable @typescript-eslint/no-require-imports */
/** FEAT-43 T2 — Registrar venta: «¿Quién paga el envío?».
 * Mismo arnés que page.saleCouriers.test.tsx: la página es real; HTTP/Auth/navegación van con mocks y datos
 * ficticios. Nada sale a ms-courier, Shalom ni ms-ventas.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// FEAT-39 T3b: la cotización del envío se controla desde cada prueba (por defecto, ninguna).
const mockUseShippingQuote = jest.fn();
jest.mock("@/features/shipping/rules/useShippingQuote", () => ({
  SALE_QUOTE_DEBOUNCE_MS: 0,
  useShippingQuote: (...args: unknown[]) => mockUseShippingQuote(...args),
}));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => true }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: {
  get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn(),
} }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() } }));
let mockSearchParams = new URLSearchParams();
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: mockReplace }),
  usePathname: () => "/registrar-venta",
  useSearchParams: () => mockSearchParams,
}));
jest.mock("@/services/clients.service", () => ({
  fetchClientByPhone: jest.fn(), createClient: jest.fn(), updateClient: jest.fn(),
}));
jest.mock("@/services/promos.service", () => ({
  listVolumePromos: jest.fn().mockResolvedValue([]), createVolumePromo: jest.fn(), updatePromo: jest.fn(), deletePromo: jest.fn(),
}));
// FEAT-24 H9 / FEAT-32 M6a: precio sugerido y motor de promociones (sin promos); no forman parte de lo que se prueba aquí.
jest.mock("@/services/promotionsService", () => ({
  resolvePrices: async () => [],
  evaluateSaleEngine: async () => ({
    lines: [], gift: null, giftOptions: [], suggestions: [],
    totals: { listSubtotal: 0, promoDiscount: 0, subtotal: 0 }, priceFallback: false,
  }),
}));
jest.mock("@/services/inventoryItems.service", () => ({
  searchInventoryItems: jest.fn(),
}));
jest.mock("@/components/ui/select", () => {
  const React = require("react");
  function text(node: any): string {
    if (node == null || typeof node === "boolean") return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    return Array.isArray(node) ? node.map(text).join("") : text(node.props?.children);
  }
  function Select({ value, onValueChange, children, disabled }: any) {
    const options: Array<{ value: string; label: string }> = [];
    let id: string | undefined;
    function visit(nodes: any) {
      React.Children.forEach(nodes, (node: any) => {
        if (!React.isValidElement(node)) return;
        if (node.props.id) id = node.props.id;
        if (node.props.value !== undefined) options.push({ value: node.props.value, label: text(node.props.children) });
        else visit(node.props.children);
      });
    }
    visit(children);
    return <select id={id} value={value ?? ""} disabled={disabled} onChange={(event) => onValueChange?.(event.target.value)}>
      <option value="">Selecciona</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>;
  }
  const Pass = ({ children }: any) => <>{children}</>;
  return { Select, SelectContent: Pass, SelectTrigger: Pass, SelectItem: Pass, SelectValue: () => null };
});
jest.mock("@/components/registrar-venta/CartLines", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/registrar-venta/SuggestionsPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/orderReceiptModal", () => ({ __esModule: true, default: () => null }));

import axiosAuth from "@/lib/axiosAuth";
import { tokenStore } from "@/lib/tokenStore";
import { useAuth } from "@/contexts/AuthContext";
import { fetchClientByPhone, updateClient } from "@/services/clients.service";
import { searchInventoryItems } from "@/services/inventoryItems.service";
import RegistrarVentaPage from "../page";

const http = axiosAuth as unknown as { get: jest.Mock; post: jest.Mock; put: jest.Mock; patch: jest.Mock };
const client = {
  id: "client-1", companyId: "company-1", fullName: "Cliente ficticio", phoneNumber: "999888777",
  clientType: "TRADICIONAL", province: "Lima", city: "Lima", district: "Miraflores", address: "Calle ficticia 123", isActive: true,
};
const channel = (id: string, label: string) => ({ id, storeId: "store-a", type: "WHATSAPP", label, identifier: null, externalId: null });
const context = {
  companyId: "company-1",
  stores: [{ id: "store-a", name: "Marca A" }, { id: "store-b", name: "Marca B" }],
  inventories: [{ id: "warehouse-a", name: "Almacén compartido A", storeId: "store-a" }],
  channels: [channel("channel-live", "TikTok Live"), channel("channel-wsp", "WhatsApp")],
};
const catalogueProduct = {
  inventoryItemId: "item-in-warehouse-a", variantId: "variant-1", productName: "Producto ficticio",
  sku: "FIXTURE-1", price: 100, availableStock: 10, physicalStock: 10, attributes: { color: "Dorado" },
};
const existingOrder = {
  id: "order-existing", orderNumber: "ORD-FIXTURE", storeId: "store-a", inventoryId: "warehouse-a",
  stockStoreId: "store-a", stockVersion: 1, companyId: "company-1", orderType: "VENTA", status: "PREPARADO",
  salesChannel: "WHATSAPP", salesChannelId: "channel-wsp", closingChannel: "WHATSAPP", deliveryType: "DOMICILIO", salesRegion: "LIMA",
  courier: "Courier Viejo", courierId: "courier-viejo", notes: "", shippingTotal: 10, shippingRule: "Lima S/ 10.00",
  taxMode: "AUTOMATICO", callStatus: null, callbackAt: null,
  customer: client as Record<string, unknown>,
  items: [{ productVariantId: "variant-1", productName: "Producto ficticio", sku: "FIXTURE-1", attributes: {},
    quantity: 1, unitPrice: 100, discountAmount: 0, imageUrl: null }],
  payments: [{ id: "payment-1", status: "PAID", paymentMethod: "EFECTIVO", amount: 110, created_at: "2026-10-01T10:00:00.000Z" }],
};
const saleCourier = (courierId: string, name: string, deliveryMode: string, tariffKind = "MANUAL", integration: string | null = null) =>
  ({ courierId, name, integration, deliveryMode, deliveryModeFrom: "NOMBRE", tariffKind });
const SHALOM = saleCourier("courier-shalom", "Shalom", "AGENCIA", "API", "SHALOM");
const MOTO = saleCourier("courier-moto", "Motorizado", "DOMICILIO", "SIN_TARIFA");
/** C1 por canal: el Live habilita Shalom y Motorizado; WhatsApp, solo Motorizado. */
const SALE_COURIERS: Record<string, ReturnType<typeof saleCourier>[]> = {
  "channel-live": [SHALOM, MOTO],
  "channel-wsp": [MOTO],
};
const shalomAgencies = [
  { ter_id: 101, nombre: "MIRAFLORES CENTRO", lugar_over: "MIRAFLORES CENTRO LIMA", lugar: "Av. Ficticia 100", ter_aereo: 0, departamento: "LIMA", provincia: "LIMA" },
];
let responseOrder: typeof existingOrder;
let saleCouriersFail: boolean;
let companyCouriersFail: boolean;
const IDLE_QUOTE = { quote: null, error: null, loading: false, fresh: false };

beforeAll(() => {
  if (!globalThis.crypto.randomUUID) Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => "fixture-cart-id" });
});
beforeEach(() => {
  jest.clearAllMocks();
  tokenStore.set("fixture-token", JSON.stringify(["seller-1", "company-1"]));
  mockSearchParams = new URLSearchParams();
  responseOrder = existingOrder;
  saleCouriersFail = false;
  companyCouriersFail = false;
  jest.mocked(useAuth).mockReturnValue({
    auth: { user: { id: "seller-1", name: "Vendedora", surname: "Ficticia", email: "fixture@example.test", role: "ADMIN", permissions: [] },
      company: { id: "company-1", name: "Empresa ficticia", stores: context.stores }, accessToken: "fixture-token", subscription: null, exp: 9999999999 },
    selectedStoreId: "store-a", setSelectedStore: jest.fn(), inventories: context.inventories,
    loading: false, hasPermission: () => true,
  } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(fetchClientByPhone).mockResolvedValue(client as any);
  jest.mocked(updateClient).mockResolvedValue(client as any);
  jest.mocked(searchInventoryItems).mockResolvedValue({
    data: [catalogueProduct], meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
  });
  http.get.mockImplementation((url: string, config?: { params?: Record<string, string> }) => {
    if (url.endsWith("/order-header/sale-context")) return Promise.resolve({ data: context });
    if (url.endsWith("/order-header/manual/order-existing")) return Promise.resolve({ data: responseOrder });
    if (url.includes("/sale-couriers")) {
      if (saleCouriersFail) return Promise.reject(Object.assign(new Error("Not Found"), { response: { status: 404 } }));
      const channelId = config?.params?.channelId;
      return Promise.resolve({ data: { ruleScope: channelId ? "CHANNEL" : null, restricted: !!channelId, couriers: channelId ? SALE_COURIERS[channelId] ?? [] : [SHALOM, MOTO] } });
    }
    if (url.includes("/couriers/company/")) {
      if (companyCouriersFail) return Promise.reject(new Error("Couriers unavailable"));
      return Promise.resolve({ data: ["Shalom", "Olva Courier", "Motorizado", "EVA"].map((name) => ({ id: `company-${name}`, name, companyId: "company-1" })) });
    }
    if (url.includes("/shalom/agencies")) return Promise.resolve({ data: { success: true, total: shalomAgencies.length, data: shalomAgencies } });
    return Promise.resolve({ data: [] });
  });
  http.post.mockResolvedValue({ data: { id: "order-created", payments: [] } });
  http.put.mockResolvedValue({ data: existingOrder });
  mockUseShippingQuote.mockImplementation(() => IDLE_QUOTE);
});

function mountPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><RegistrarVentaPage /></QueryClientProvider>);
}
function field(label: RegExp) {
  const element = screen.getByText((_text, node) => node?.tagName === "LABEL" && label.test(node.textContent ?? ""));
  return within(element.parentElement!);
}
const method = () => field(/método de envío/i).getByRole("combobox");
const methodOptions = () => within(method()).getAllByRole("option").slice(1).map((option) => option.textContent);
const submitButton = () => screen.getByRole("button", { name: /registrar pedido/i });
const postedOrder = () => http.post.mock.calls[0][1];

/** Completa todo lo obligatorio salvo la entrega, con el canal indicado. */
async function fillSale(channelValue = "channel-live") {
  const user = userEvent.setup();
  await screen.findByDisplayValue("Almacén compartido A");
  await user.type(screen.getByLabelText("Número de teléfono, nombre o DNI"), `${client.phoneNumber}{Enter}`);
  await screen.findByText(/cliente encontrado/i);
  await user.click(await screen.findByRole("button", { name: /producto ficticio FIXTURE-1/i }));
  await user.click(screen.getByRole("button", { name: /color: Dorado FIXTURE-1/i }));
  await user.selectOptions(field(/método de pago/i).getByRole("combobox"), "EFECTIVO");
  await user.selectOptions(field(/tienda de la venta/i).getByRole("combobox"), "store-a");
  await user.selectOptions(field(/canal de venta/i).getByRole("combobox"), channelValue);
  await user.selectOptions(field(/canal de cierre/i).getByRole("combobox"), "WHATSAPP");
  return user;
}

const opcion = (name: RegExp) => screen.getByRole("radio", { name });
async function conShalom() {
  mountPage();
  const user = await fillSale();
  await waitFor(() => expect(methodOptions()).toContain("Shalom"));
  await user.selectOptions(method(), "Shalom");
  const agency = field(/^agencia$/i).getByRole("combobox");
  await within(agency).findByRole("option", { name: /MIRAFLORES CENTRO/ });
  await user.selectOptions(agency, "MIRAFLORES CENTRO LIMA");
  return user;
}

describe("Registrar venta — saldo a favor del cliente (FEAT-44 T5)", () => {
  const conSaldo = (disponible: number) => {
    const base = http.get.getMockImplementation()!;
    http.get.mockImplementation((url: string, config?: unknown) => url.endsWith("/order-header/saldo-favor")
      ? Promise.resolve({ data: { disponible, saldos: [] } }) : base(url, config));
  };

  it("se ve al encontrar al cliente, se aplica con un clic y viaja en la venta", async () => {
    conSaldo(30);
    const user = await conShalom();
    await user.click(opcion(/Cliente paga al recibir/));
    expect(await screen.findByText(/Saldo a favor: S\/ 30\.00/)).toBeInTheDocument();
    expect(http.get).toHaveBeenCalledWith(expect.stringContaining("/saldo-favor"), expect.objectContaining({ params: { clienteId: "client-1", telefono: "999888777" } }));
    await user.click(screen.getByRole("checkbox", { name: /Usar su saldo a favor/ }));
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalled());
    expect(postedOrder()).toMatchObject({ saldoFavor: 30 });
    expect(postedOrder()).not.toHaveProperty("payments");
  }, 20000);

  it("si tiene más saldo que el total usa solo lo que falta pagar; sin marcarlo no se manda", async () => {
    conSaldo(500);
    const user = await conShalom();
    await user.click(opcion(/Cliente paga al recibir/));
    const casilla = await screen.findByRole("checkbox", { name: /Usar su saldo a favor/ });
    await user.click(casilla);
    expect(screen.getByText(/Se usan S\/ 100\.00\. Le quedan S\/ 400\.00\./)).toBeInTheDocument();
    await user.click(casilla);
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalled());
    expect(postedOrder()).not.toHaveProperty("saldoFavor");
  }, 20000);

  it("si se pierde la respuesta, la venta queda pendiente de confirmar y no se puede repetir", async () => {
    conSaldo(30);
    const user = await conShalom();
    await user.click(opcion(/Cliente paga al recibir/));
    await user.click(await screen.findByRole("checkbox", { name: /Usar su saldo a favor/ }));
    await waitFor(() => expect(submitButton()).toBeEnabled());
    const post = http.post.getMockImplementation();
    http.post.mockImplementation(() => Promise.reject(new Error("Network Error")));
    await user.click(submitButton());
    expect(await screen.findByText("Venta pendiente de confirmar")).toBeInTheDocument();
    expect(postedOrder().operationId).toEqual(expect.any(String));
    http.post.mockImplementation(post!);
    localStorage.clear();
    sessionStorage.clear();
  }, 20000);

  it("al editar una venta no se ofrece", async () => {
    conSaldo(30);
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Courier Viejo"));
    expect(screen.queryByRole("checkbox", { name: /Usar su saldo a favor/ })).not.toBeInTheDocument();
    expect(http.get.mock.calls.some(([u]) => String(u).endsWith("/saldo-favor"))).toBe(false);
  }, 20000);
});

describe("Registrar venta — «¿Quién paga el envío?» (FEAT-43 T2)", () => {
  it("sin regla hay que elegir; «Cliente paga» en agencia deja el envío en 0 y dice qué verá el cliente", async () => {
    const user = await conShalom();
    expect(submitButton()).toBeDisabled();
    await user.click(opcion(/Cliente paga al recibir/));
    expect(screen.getByText("Lo paga al recibir")).toBeInTheDocument();
    expect(screen.getByText("El cliente verá: «El envío se lo pagas a Shalom al recoger».")).toBeInTheDocument();
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalled());
    expect(postedOrder()).toMatchObject({ fletePaga: "cliente", shippingTotal: 0 });
  }, 20000);

  it("la regla del canal elige sola «Cliente paga»", async () => {
    mockUseShippingQuote.mockImplementation(() => ({
      quote: { status: "OK", charged: 0, payer: "cliente", rule: { kind: "MODO", label: "Cliente paga al recibir", scope: "STORE" }, couriers: [] }, error: null, loading: false, fresh: true,
    }));
    const user = await conShalom();
    await waitFor(() => expect(opcion(/Cliente paga al recibir/)).toBeChecked());
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalled());
    expect(postedOrder()).toMatchObject({ fletePaga: "cliente", shippingTotal: 0 });
  }, 20000);

  it("editar una venta vieja sin definir no obliga a elegir ni manda el dato", async () => {
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Courier Viejo"));
    const save = screen.getByRole("button", { name: /actualizar venta/i });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).not.toHaveProperty("fletePaga");
    expect(http.put.mock.calls[0][1]).toMatchObject({ shippingTotal: 10 });
  }, 20000);
});
