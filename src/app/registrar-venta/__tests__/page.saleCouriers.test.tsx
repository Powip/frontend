/* eslint-disable @typescript-eslint/no-require-imports */
/** FEAT-39 T6 — Registrar venta: couriers del canal (6.1), comportamiento degradado y zona calculada (6.6).
 * Mismo arnés que page.agencyDelivery.test.tsx: la página es real; HTTP/Auth/navegación van con mocks y datos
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
const saleCourierCalls = () => http.get.mock.calls.filter(([url]) => String(url).includes("/sale-couriers"));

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

describe("Registrar venta — «Método de envío» con los couriers del canal (6.1)", () => {
  it("lista solo los couriers habilitados en el canal (sin operadores ni los de otros canales) y marca «sin tarifa»", async () => {
    mountPage();
    await fillSale();
    await waitFor(() => expect(methodOptions()).toEqual(["Shalom", "Motorizado — sin tarifa", "Otros", "Retira en la tienda (sin envío)"]));
    expect(saleCourierCalls().at(-1)).toEqual([
      expect.stringMatching(/\/shipping-rules\/company\/company-1\/sale-couriers$/),
      expect.objectContaining({ params: { storeId: "store-a", channelId: "channel-live" } }),
    ]);
    expect(screen.queryByText(/No se pudo leer la regla del canal/)).not.toBeInTheDocument();
  }, 20000);

  it("venta nueva: al cambiar de canal, el courier que ya no está habilitado se saca con la agencia y se avisa", async () => {
    mountPage();
    const user = await fillSale();
    await waitFor(() => expect(methodOptions()).toContain("Shalom"));
    await user.selectOptions(method(), "Shalom");
    const agency = field(/^agencia$/i).getByRole("combobox");
    await within(agency).findByRole("option", { name: /MIRAFLORES CENTRO/ });
    await user.selectOptions(agency, "MIRAFLORES CENTRO LIMA");
    expect(screen.getByText("Shalom — MIRAFLORES CENTRO")).toBeInTheDocument();

    await user.selectOptions(field(/canal de venta/i).getByRole("combobox"), "channel-wsp");
    expect(await screen.findByText("Shalom no está habilitado en este canal: elige otro método de envío.")).toBeInTheDocument();
    expect(method()).toHaveValue("");
    expect(methodOptions()).toEqual(["Motorizado — sin tarifa", "Otros", "Retira en la tienda (sin envío)"]);
    expect(screen.queryByText("Shalom — MIRAFLORES CENTRO")).not.toBeInTheDocument();
    expect(screen.getByText("Elige el método de envío")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();

    // Un courier que sigue habilitado no se toca.
    await user.selectOptions(method(), "Motorizado");
    expect(screen.queryByText(/no está habilitado en este canal/)).not.toBeInTheDocument();
    await user.selectOptions(field(/canal de venta/i).getByRole("combobox"), "channel-live");
    await waitFor(() => expect(methodOptions()).toContain("Shalom"));
    expect(method()).toHaveValue("Motorizado");
  }, 20000);

  it("venta nueva: mientras llega la lista del canal nuevo no deja registrar con la del canal anterior", async () => {
    mountPage();
    const user = await fillSale();
    await waitFor(() => expect(methodOptions()).toContain("Shalom"));
    await user.selectOptions(method(), "Shalom");
    const agency = field(/^agencia$/i).getByRole("combobox");
    await within(agency).findByRole("option", { name: /MIRAFLORES CENTRO/ });
    await user.selectOptions(agency, "MIRAFLORES CENTRO LIMA");
    await waitFor(() => expect(submitButton()).toBeEnabled());

    // La lista de WhatsApp tarda: se sigue viendo la del Live, pero no se puede registrar con ella.
    let answerWsp: (value: unknown) => void = () => {};
    const usual = http.get.getMockImplementation()!;
    http.get.mockImplementation((url: string, config?: { params?: Record<string, string> }) =>
      String(url).includes("/sale-couriers") && config?.params?.channelId === "channel-wsp"
        ? new Promise((resolve) => { answerWsp = resolve; })
        : usual(url, config));
    await user.selectOptions(field(/canal de venta/i).getByRole("combobox"), "channel-wsp");
    expect(await screen.findByText("Cargando los couriers del canal…")).toBeInTheDocument();
    expect(method()).toHaveValue("Shalom");
    expect(submitButton()).toBeDisabled();

    answerWsp({ data: { ruleScope: "CHANNEL", restricted: true, couriers: [MOTO] } });
    expect(await screen.findByText("Shalom no está habilitado en este canal: elige otro método de envío.")).toBeInTheDocument();
    expect(screen.queryByText("Cargando los couriers del canal…")).not.toBeInTheDocument();
    await user.selectOptions(method(), "Motorizado");
    await waitFor(() => expect(submitButton()).toBeEnabled());
  }, 20000);

  it("edición: el courier guardado se muestra aunque ya no esté habilitado y no se cambia", async () => {
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Courier Viejo"));
    await waitFor(() => expect(methodOptions()).toEqual(["Motorizado — sin tarifa", "Courier Viejo — no habilitado en este canal", "Otros", "Retira en la tienda (sin envío)"]));
    expect(screen.getByText("Envío a domicilio")).toBeInTheDocument();
    expect(screen.queryByText(/no está habilitado en este canal: elige otro/)).not.toBeInTheDocument();
    const save = screen.getByRole("button", { name: /actualizar venta/i });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual(expect.objectContaining({ courier: "Courier Viejo", deliveryType: "DOMICILIO", shippingTotal: 10 }));
    expect(http.put.mock.calls[0][1]).not.toHaveProperty("courierId");
    expect(http.put.mock.calls[0][1]).not.toHaveProperty("shippingRule");
  }, 20000);

  it("edición: pasar a «Retira en la tienda» guarda el envío en 0 y sin regla", async () => {
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Courier Viejo"));
    await userEvent.selectOptions(method(), "RETIRO_TIENDA");
    const save = screen.getByRole("button", { name: /actualizar venta/i });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual(expect.objectContaining({ deliveryType: "RETIRO_TIENDA", courier: null, shippingTotal: 0, shippingRule: null }));
  }, 20000);

  it("edición: volver de «Retira en la tienda» a un courier recupera el envío y la regla guardados", async () => {
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Courier Viejo"));
    await userEvent.selectOptions(method(), "RETIRO_TIENDA");
    await userEvent.selectOptions(method(), "Motorizado");
    expect(screen.getByText("Regla guardada: Lima S/ 10.00")).toBeInTheDocument();
    const save = screen.getByRole("button", { name: /actualizar venta/i });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual(expect.objectContaining({ courier: "Motorizado", deliveryType: "DOMICILIO", shippingTotal: 10 }));
    expect(http.put.mock.calls[0][1]).not.toHaveProperty("shippingRule");
  }, 20000);
});

/** plan-T6, «Comportamiento degradado de Registrar venta»: nada impide vender si ms-courier no responde. */
describe("Registrar venta — comportamiento degradado", () => {
  it("si sale-couriers falla (o da 404): todos los couriers de la empresa, el aviso y el tipo de entrega por nombre", async () => {
    saleCouriersFail = true;
    mountPage();
    const user = await fillSale();
    expect(await screen.findByText("No se pudo leer la regla del canal: se muestran todos los couriers de la empresa.")).toBeInTheDocument();
    expect(methodOptions()).toEqual(["Shalom", "Olva Courier", "Motorizado", "EVA", "Otros", "Retira en la tienda (sin envío)"]);
    // Olva sin ficha = los dos tipos (V3), a domicilio por defecto.
    await user.selectOptions(method(), "Olva Courier");
    expect(screen.getByRole("button", { name: "A domicilio" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Recojo en agencia" })).toBeInTheDocument();
    // Shalom sin ficha = recojo en agencia.
    await user.selectOptions(method(), "Shalom");
    expect(screen.getByText("Recojo en agencia")).toBeInTheDocument();
    expect(screen.getByText("Agencia de Shalom (destino) (opcional)")).toBeInTheDocument();
    // El resto, a domicilio; el id sale de la lista de la empresa.
    await user.selectOptions(method(), "Motorizado");
    expect(screen.getByText("Envío a domicilio")).toBeInTheDocument();
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ deliveryType: "DOMICILIO", courier: "Motorizado", courierId: "company-Motorizado" }));
  }, 20000);

  it("si también falla la lista de la empresa: «Otros» y «Retira en la tienda», y se vende", async () => {
    saleCouriersFail = true;
    companyCouriersFail = true;
    mountPage();
    const user = await fillSale();
    expect(await screen.findByText("No se pudieron cargar los métodos de envío.")).toBeInTheDocument();
    expect(methodOptions()).toEqual(["Otros", "Retira en la tienda (sin envío)"]);
    await user.selectOptions(method(), "RETIRO_TIENDA");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ deliveryType: "RETIRO_TIENDA", shippingTotal: 0 }));
  }, 20000);

  it("con ms-courier caído (couriers y cotización) se vende con «Otros» escribiendo el monto: un 0 vale", async () => {
    saleCouriersFail = true;
    mockUseShippingQuote.mockImplementation((_companyId: unknown, input: unknown) =>
      input ? { ...IDLE_QUOTE, error: "No se pudo calcular el envío" } : IDLE_QUOTE);
    mountPage();
    const user = await fillSale();
    await screen.findByText(/No se pudo leer la regla del canal/);
    await user.selectOptions(method(), "OTROS");
    expect(screen.getByText("No se pudo calcular el envío")).toBeInTheDocument();
    expect(screen.getByText("Escribe el envío cobrado al cliente (no se pudo calcular el envío)")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    await user.type(screen.getByLabelText("Envío cobrado al cliente"), "0");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ courier: "OTROS", deliveryType: "DOMICILIO", shippingTotal: 0, shippingRule: "Monto manual" }));
  }, 20000);
});

describe("Registrar venta — zona calculada sin botón Lima/Provincia (6.6)", () => {
  const clientIn = (department: string, province: string, district: string) =>
    jest.mocked(fetchClientByPhone).mockResolvedValue({ ...client, city: department, province, district } as any);

  it("no hay botones Lima/Provincia; Huaral es Provincia y pide el documento", async () => {
    clientIn("Lima", "Huaral", "Huaral");
    mountPage();
    const user = await fillSale();
    expect(screen.getByText("Zona calculada: Provincia")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lima" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Provincia" })).not.toBeInTheDocument();
    expect(screen.getByText(/Venta de provincia detectada/)).toBeInTheDocument();
    await user.selectOptions(method(), "RETIRO_TIENDA");
    expect(screen.getByText("Completa el documento de identidad del cliente (obligatorio para ventas de provincia)")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  }, 20000);

  it("Callao es Callao y la venta queda como Lima", async () => {
    clientIn("Callao", "Callao", "Bellavista");
    mountPage();
    const user = await fillSale();
    expect(screen.getByText("Zona calculada: Callao")).toBeInTheDocument();
    expect(screen.queryByText(/Venta de provincia detectada/)).not.toBeInTheDocument();
    await user.selectOptions(method(), "RETIRO_TIENDA");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ salesRegion: "LIMA" }));
  }, 20000);

  it("edición: un cliente viejo sin departamento conserva la región guardada", async () => {
    responseOrder = {
      ...existingOrder, salesRegion: "PROVINCIA",
      customer: { ...client, city: null, province: null, district: "Centro", documentType: "DNI", documentNumber: "12345678" },
    };
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    expect(await screen.findByText("Zona guardada: Provincia")).toBeInTheDocument();
    expect(screen.queryByText(/Zona calculada/)).not.toBeInTheDocument();
    const save = screen.getByRole("button", { name: /actualizar venta/i });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual(expect.objectContaining({ salesRegion: "PROVINCIA" }));
  }, 20000);

  it("edición: un pedido viejo de Huaral guardado como Lima conserva la región si no cambia el lugar", async () => {
    responseOrder = { ...existingOrder, salesRegion: "LIMA", customer: { ...client, city: "Lima", province: "Huaral", district: "Huaral" } };
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Courier Viejo"));
    expect(screen.getByText("Zona guardada: Lima")).toBeInTheDocument();
    expect(screen.queryByText(/Venta de provincia detectada/)).not.toBeInTheDocument();
    const save = screen.getByRole("button", { name: /actualizar venta/i });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual(expect.objectContaining({ salesRegion: "LIMA" }));
  }, 20000);

  it("edición: si se cambia la provincia, la zona se vuelve a calcular", async () => {
    // El desplegable de provincias (Radix ScrollArea) necesita ResizeObserver, que jsdom no trae.
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    responseOrder = { ...existingOrder, salesRegion: "LIMA", customer: { ...client, city: "Lima", province: "Huaral", district: "Huaral" } };
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Courier Viejo"));
    expect(screen.getByText("Zona guardada: Lima")).toBeInTheDocument();
    // Departamento, provincia y distrito (en ese orden): la provincia es el primero que dice «Huaral».
    await userEvent.click(screen.getAllByRole("combobox").filter((box) => box.textContent === "Huaral")[0]);
    await userEvent.click(await screen.findByText("Cañete"));
    expect(await screen.findByText("Zona calculada: Provincia")).toBeInTheDocument();
    expect(screen.getByText(/Venta de provincia detectada/)).toBeInTheDocument();
  }, 20000);
});
