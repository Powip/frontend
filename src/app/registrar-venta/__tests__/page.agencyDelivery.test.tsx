/* eslint-disable @typescript-eslint/no-require-imports */
/** Registrar venta — «Recojo en agencia» (PUNTO_EXTERNO), buscador de agencias Shalom y envío cobrado.
 * FEAT-39 T6: el tipo de entrega sale del courier de «Método de envío» (C1, `sale-couriers`).
 * Mismo arnés que page.sale-origin.test.tsx: la página, el formulario y el buscador de agencias son
 * reales; HTTP/Auth/navegación van con mocks y datos ficticios. Nada sale a Shalom ni a ms-ventas.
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
import { toast } from "sonner";
import RegistrarVentaPage from "../page";

const http = axiosAuth as unknown as { get: jest.Mock; post: jest.Mock; put: jest.Mock; patch: jest.Mock };
const mockSetNavigationStore = jest.fn();
const client = {
  id: "client-1", companyId: "company-1", fullName: "Cliente ficticio", phoneNumber: "999888777",
  clientType: "TRADICIONAL", province: "Lima", city: "Lima", district: "Miraflores", address: "Calle ficticia 123", isActive: true,
};
const context = {
  companyId: "company-1",
  stores: [{ id: "store-a", name: "Marca A" }, { id: "store-b", name: "Marca B" }],
  inventories: [{ id: "warehouse-a", name: "Almacén compartido A", storeId: "store-a" }],
};
const catalogueProduct = {
  inventoryItemId: "item-in-warehouse-a", variantId: "variant-1", productName: "Producto ficticio",
  sku: "FIXTURE-1", price: 100, availableStock: 10, physicalStock: 10, attributes: { color: "Dorado" },
};
const existingOrder = {
  id: "order-existing", orderNumber: "ORD-FIXTURE", storeId: "store-b", inventoryId: "warehouse-a",
  stockStoreId: "store-a", stockVersion: 1, companyId: "company-1", orderType: "VENTA", status: "PREPARADO",
  salesChannel: "WHATSAPP", closingChannel: "WHATSAPP", deliveryType: "RETIRO_TIENDA", salesRegion: "LIMA",
  courier: null, notes: "", shippingTotal: 0, taxMode: "AUTOMATICO", callStatus: null, callbackAt: null,
  customer: client,
  items: [{ productVariantId: "variant-1", productName: "Producto ficticio", sku: "FIXTURE-1", attributes: {},
    quantity: 1, unitPrice: 100, discountAmount: 0, imageUrl: null }],
  payments: [{ id: "payment-1", status: "PAID", paymentMethod: "EFECTIVO", amount: 100, created_at: "2026-10-01T10:00:00.000Z" }],
};
let responseContext: typeof context;
let responseOrder: typeof existingOrder | (Omit<typeof existingOrder, "inventoryId" | "stockStoreId"> & { inventoryId: null; stockStoreId: null });
let contextFails: boolean;
let orderFails: boolean;
const shalomAgencies = [
  { ter_id: 101, nombre: "MIRAFLORES CENTRO", lugar_over: "MIRAFLORES CENTRO LIMA", lugar: "Av. Ficticia 100", ter_aereo: 0, departamento: "LIMA", provincia: "LIMA" },
  { ter_id: 102, nombre: "MIRAFLORES OVALO", lugar_over: "MIRAFLORES OVALO LIMA", lugar: "Calle Ficticia 200", ter_aereo: 1, departamento: "LIMA", provincia: "LIMA" },
  { ter_id: 103, nombre: "SURCO CHACARILLA", lugar_over: "SURCO CHACARILLA LIMA", lugar: "Jr. Ficticio 300", ter_aereo: 0, departamento: "LIMA", provincia: "LIMA" },
  { ter_id: 104, nombre: "CUSCO WANCHAQ", lugar_over: "CUSCO WANCHAQ", lugar: "Av. Ficticia 400", ter_aereo: 1, departamento: "CUSCO", provincia: "CUSCO" },
];
/** Dirección de la ficha del cliente de prueba: la que el pedido nuevo se lleva consigo. */
const OWN_ADDRESS = { department: client.city, province: client.province, district: client.district, address: client.address, alternate: null, secondChosen: false };
let courierRecords: { id: string; name: string; companyId: string }[];
const IDLE_QUOTE = { quote: null, error: null, loading: false, fresh: false };
const saleCourier = (courierId: string, name: string, deliveryMode: string, integration: string | null = null, deliveryModeFrom = "NOMBRE") =>
  ({ courierId, name, integration, deliveryMode, deliveryModeFrom, tariffKind: "MANUAL" });
const SHALOM = saleCourier("courier-shalom", "Shalom", "AGENCIA", "SHALOM");
const MOTO = saleCourier("courier-moto", "Motorizado", "DOMICILIO", null, "DEFECTO");
// FEAT-39 T6 (C1): los couriers habilitados en la tienda y el canal.
let saleCouriers: { ruleScope: string | null; restricted: boolean; couriers: ReturnType<typeof saleCourier>[] };

beforeAll(() => {
  if (!globalThis.crypto.randomUUID) Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => "fixture-cart-id" });
});
beforeEach(() => {
  jest.clearAllMocks();
  tokenStore.set("fixture-token", JSON.stringify(["seller-1", "company-1"]));
  mockSearchParams = new URLSearchParams();
  responseContext = context;
  responseOrder = existingOrder;
  contextFails = false;
  orderFails = false;
  courierRecords = [{ id: "courier-shalom", name: "Shalom", companyId: "company-1" }, { id: "courier-moto", name: "Motorizado", companyId: "company-1" }];
  saleCouriers = { ruleScope: "STORE", restricted: false, couriers: [SHALOM, MOTO] };
  jest.mocked(useAuth).mockReturnValue({
    auth: { user: { id: "seller-1", name: "Vendedora", surname: "Ficticia", email: "fixture@example.test", role: "ADMIN", permissions: [] },
      company: { id: "company-1", name: "Empresa ficticia", stores: context.stores }, accessToken: "fixture-token", subscription: null, exp: 9999999999 },
    selectedStoreId: "store-a", setSelectedStore: mockSetNavigationStore, inventories: context.inventories,
    loading: false, hasPermission: () => true,
  } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(fetchClientByPhone).mockResolvedValue(client as any);
  jest.mocked(updateClient).mockResolvedValue(client as any);
  jest.mocked(searchInventoryItems).mockResolvedValue({
    data: [catalogueProduct], meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
  });
  http.get.mockImplementation((url: string) => {
    if (url.endsWith("/order-header/sale-context")) return contextFails ? Promise.reject(new Error("Context unavailable")) : Promise.resolve({ data: responseContext });
    if (url.endsWith("/order-header/manual/order-existing")) return orderFails ? Promise.reject(new Error("Order unavailable")) : Promise.resolve({ data: responseOrder });
    if (url.includes("/sale-couriers")) return Promise.resolve({ data: saleCouriers });
    if (url.includes("/couriers/company/")) return Promise.resolve({ data: courierRecords });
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
const submitButton = () => screen.getByRole("button", { name: /registrar pedido/i });
const agencyCalls = () => http.get.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("/shalom/agencies"));
const postedOrder = () => http.post.mock.calls[0][1];

/** Completa todo lo obligatorio salvo la entrega. */
async function fillSale() {
  const user = userEvent.setup();
  await screen.findByDisplayValue("Almacén compartido A");
  await user.type(screen.getByLabelText("Número de teléfono, nombre o DNI"), `${client.phoneNumber}{Enter}`);
  await screen.findByText(/cliente encontrado/i);
  await user.click(await screen.findByRole("button", { name: /producto ficticio FIXTURE-1/i }));
  await user.click(screen.getByRole("button", { name: /color: Dorado FIXTURE-1/i }));
  await user.selectOptions(field(/método de pago/i).getByRole("combobox"), "EFECTIVO");
  await user.selectOptions(field(/tienda de la venta/i).getByRole("combobox"), "store-a");
  await user.selectOptions(field(/canal de venta/i).getByRole("combobox"), "legacy:WHATSAPP");
  await user.selectOptions(field(/canal de cierre/i).getByRole("combobox"), "WHATSAPP");
  return user;
}
async function chooseShalomAgency(user: ReturnType<typeof userEvent.setup>, apiName = "MIRAFLORES CENTRO LIMA") {
  const agency = field(/^agencia$/i).getByRole("combobox");
  await within(agency).findByRole("option", { name: /MIRAFLORES CENTRO/ });
  await user.selectOptions(agency, apiName);
}

describe("Registrar venta — recojo en agencia al registrar una venta nueva", () => {
  it("«Método de envío» lista los couriers del canal, «Otros» y «Retira en la tienda»; no hay select de tipo de entrega", async () => {
    mountPage();
    await screen.findByDisplayValue("Almacén compartido A");
    await waitFor(() => expect(within(method()).getAllByRole("option").map((option) => option.textContent))
      .toEqual(["Selecciona", "Shalom", "Motorizado", "Otros", "Retira en la tienda (sin envío)"]));
    expect(screen.queryByText((_text, node) => node?.tagName === "LABEL" && /tipo de entrega/i.test(node.textContent ?? ""))).not.toBeInTheDocument();
    // La venta nueva arranca sin tipo de entrega: se elige el método.
    expect(screen.getByText("Elige el método de envío")).toBeInTheDocument();
  });

  it("con Shalom el tipo pasa a «Recojo en agencia»: carga el catálogo, lo filtra por el distrito y guarda la agencia", async () => {
    http.post.mockResolvedValue({ data: { id: "order-created", payments: [], deliverySnapshot: { type: "AGENCY", agency: "Shalom — MIRAFLORES CENTRO" } } });
    mountPage();
    const user = await fillSale();
    expect(submitButton()).toBeDisabled();
    await user.selectOptions(method(), "Shalom");
    expect(screen.getByText("Recojo en agencia")).toBeInTheDocument();
    // La agencia es opcional: sin elegirla la venta queda «Por confirmar» y ya se puede registrar.
    expect(screen.getByText("Agencia de Shalom (destino) (opcional)")).toBeInTheDocument();
    expect(screen.queryByText("FALTANTE")).not.toBeInTheDocument();
    expect(screen.getByTestId("shalom-agencia-por-confirmar")).toHaveTextContent("Por confirmar");
    await waitFor(() => expect(submitButton()).toBeEnabled());

    const agency = field(/^agencia$/i).getByRole("combobox");
    await within(agency).findByRole("option", { name: /MIRAFLORES CENTRO/ });
    // Cliente en Lima / Lima / Miraflores: solo las agencias de su distrito.
    expect(within(agency).getAllByRole("option").slice(1).map((option) => option.getAttribute("value")))
      .toEqual(["MIRAFLORES CENTRO LIMA", "MIRAFLORES OVALO LIMA"]);
    expect(screen.getByText("Mostrando las agencias del distrito Miraflores (2).")).toBeInTheDocument();
    await chooseShalomAgency(user);
    expect(agencyCalls()).toHaveLength(1);
    expect(agencyCalls()[0]).toMatch(/\/shalom\/agencies$/);
    expect(screen.getByText("Shalom — MIRAFLORES CENTRO")).toBeInTheDocument();
    expect(screen.queryByTestId("shalom-agencia-por-confirmar")).not.toBeInTheDocument();

    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({
      deliveryType: "PUNTO_EXTERNO", courier: "Shalom", courierId: "courier-shalom",
      // El pedido nace con su propia dirección, además de la agencia.
      delivery: expect.objectContaining({ ...OWN_ADDRESS, agency: "Shalom — MIRAFLORES CENTRO", agencyId: "101" }),
    }));
    expect(toast.warning).not.toHaveBeenCalled();
  }, 20000);

  it("Shalom sin agencia registra la venta «Por confirmar»: manda la dirección del pedido sin agencia", async () => {
    http.post.mockResolvedValue({ data: { id: "order-created", payments: [], deliverySnapshot: null } });
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Shalom");
    await within(field(/^agencia$/i).getByRole("combobox")).findByRole("option", { name: /MIRAFLORES CENTRO/ });
    expect(screen.queryByRole("button", { name: "A domicilio" })).not.toBeInTheDocument();
    await waitFor(() => expect(submitButton()).toBeEnabled());
    // La lista de pasos no pide una agencia que es opcional.
    expect(screen.getByText("Agencia de Shalom por confirmar")).toBeInTheDocument();
    expect(screen.queryByText("Elige la agencia de destino")).not.toBeInTheDocument();
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ deliveryType: "PUNTO_EXTERNO", courier: "Shalom", courierId: "courier-shalom" }));
    expect(postedOrder().delivery).toEqual(expect.objectContaining(OWN_ADDRESS));
    expect(postedOrder().delivery).not.toHaveProperty("agency");
  }, 20000);

  it("otro courier a agencia sigue pidiendo la agencia (no es opcional)", async () => {
    saleCouriers = { ...saleCouriers, couriers: [saleCourier("courier-shalom", "Shalom", "AMBOS", "SHALOM", "FICHA"), saleCourier("courier-olva", "Olva Courier", "AMBOS", "OLVA", "FICHA"), MOTO] };
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Olva Courier");
    await user.click(screen.getByRole("button", { name: "Recojo en agencia" }));
    expect(screen.getByText("Elige la agencia de destino")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  }, 20000);

  it("Shalom con ficha «Ambos»: a domicilio sin agencia, o «Recojo en agencia» con la agencia opcional", async () => {
    saleCouriers = { ...saleCouriers, couriers: [saleCourier("courier-shalom", "Shalom", "AMBOS", "SHALOM", "FICHA"), MOTO] };
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Shalom");
    expect(screen.getByRole("button", { name: "A domicilio" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Agencia de Shalom (destino) (opcional)")).not.toBeInTheDocument();
    await waitFor(() => expect(submitButton()).toBeEnabled());

    await user.click(screen.getByRole("button", { name: "Recojo en agencia" }));
    expect(screen.getByText("Agencia de Shalom (destino) (opcional)")).toBeInTheDocument();
    await chooseShalomAgency(user, "MIRAFLORES OVALO LIMA");
    await user.click(screen.getByRole("button", { name: "A domicilio" }));
    // Volver a domicilio descarta la agencia.
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ deliveryType: "DOMICILIO", courier: "Shalom" }));
    expect(postedOrder().delivery).toEqual(expect.objectContaining(OWN_ADDRESS));
    expect(postedOrder().delivery).not.toHaveProperty("agency");
  }, 20000);

  it("«Ver todas las agencias» deja elegir una agencia fuera de la ubicación del cliente", async () => {
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Shalom");
    const agency = field(/^agencia$/i).getByRole("combobox");
    await within(agency).findByRole("option", { name: /MIRAFLORES CENTRO/ });
    expect(within(agency).queryByRole("option", { name: /CUSCO WANCHAQ/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver todas las agencias" }));
    await user.selectOptions(agency, "CUSCO WANCHAQ");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder().delivery).toEqual(expect.objectContaining({ agency: "Shalom — CUSCO WANCHAQ", agencyId: "104" }));
    expect(agencyCalls()).toHaveLength(1);
  }, 20000);

  it("si el catálogo de Shalom no carga, la agencia se escribe a mano y la venta se registra", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const get = http.get.getMockImplementation()!;
    http.get.mockImplementation((url: string, ...rest: unknown[]) =>
      url.includes("/shalom/agencies") ? Promise.reject(new Error("Shalom 522")) : get(url, ...rest));
    http.post.mockResolvedValue({ data: { id: "order-created", payments: [], deliverySnapshot: { type: "AGENCY", agency: "Shalom — Trujillo Av. España" } } });
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Shalom");
    const text = await screen.findByLabelText("Agencia de Shalom (destino) (opcional)");
    expect(screen.getByText("Escribe la agencia (no se pudo cargar el catálogo de Shalom).")).toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
    await user.type(text, "Trujillo Av. España");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({
      deliveryType: "PUNTO_EXTERNO", courier: "Shalom", delivery: expect.objectContaining({ agency: "Shalom — Trujillo Av. España" }),
    }));
    expect(postedOrder().delivery).not.toHaveProperty("agencyId");
    error.mockRestore();
  }, 20000);

  it("con «Otros» y «Recojo en agencia» pide la agencia a mano y no consulta el catálogo de Shalom", async () => {
    http.post.mockResolvedValue({ data: { id: "order-created", payments: [], deliverySnapshot: { type: "AGENCY", agency: "Olva — Sucursal Centro" } } });
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "OTROS");
    // «Otros» = los dos tipos, a domicilio por defecto.
    expect(screen.getByRole("button", { name: "A domicilio" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Recojo en agencia" }));
    expect(submitButton()).toBeDisabled();
    await user.type(screen.getByLabelText("Agencia y sucursal de este pedido"), "  Olva — Sucursal Centro ");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({
      deliveryType: "PUNTO_EXTERNO", courier: "OTROS", delivery: expect.objectContaining({ agency: "Olva — Sucursal Centro" }),
    }));
    expect(agencyCalls()).toHaveLength(0);
  }, 20000);

  it("con «Otros» y «SHALOM» escrito a mano ofrece la lista de agencias de Shalom", async () => {
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "OTROS");
    await user.click(screen.getByRole("button", { name: "Recojo en agencia" }));
    expect(screen.queryByText(/¿Va por Shalom\?/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Agencia y sucursal de este pedido"), "SHALOM");
    expect(screen.getByText(/¿Va por Shalom\?/)).toBeInTheDocument();
    await waitFor(() => expect(agencyCalls().length).toBeGreaterThan(0));
    await waitFor(() => expect(submitButton()).toBeEnabled());
  }, 20000);

  it("«A domicilio» con una agencia de Shalom escrita como dirección ofrece pasar a «Recojo en agencia»", async () => {
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "OTROS");
    expect(screen.queryByText(/parece una agencia de Shalom/)).not.toBeInTheDocument();
    const address = screen.getAllByPlaceholderText("Dirección exacta")[0];
    await user.clear(address);
    await user.type(address, "AGENCIA SHALOM MAZUKO");
    expect(screen.getByText(/parece una agencia de Shalom/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pasar a «Recojo en agencia»" }));
    expect(screen.getByLabelText("Agencia y sucursal de este pedido")).toHaveValue("AGENCIA SHALOM MAZUKO");
    expect(screen.getByText(/¿Va por Shalom\?/)).toBeInTheDocument();
    expect(screen.queryByText(/parece una agencia de Shalom/)).not.toBeInTheDocument();
  }, 20000);

  it("cambiar de Shalom a otro método descarta también el id: la agencia escrita a mano no lo lleva", async () => {
    http.post.mockResolvedValue({ data: { id: "order-created", payments: [], deliverySnapshot: { type: "AGENCY", agency: "Olva — Sucursal Centro" } } });
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Shalom");
    await chooseShalomAgency(user);
    await user.selectOptions(method(), "OTROS");
    expect(screen.getByRole("button", { name: "Recojo en agencia" })).toHaveAttribute("aria-pressed", "true");
    await user.type(screen.getByLabelText("Agencia y sucursal de este pedido"), "Olva — Sucursal Centro");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder().delivery).toEqual(expect.objectContaining({ agency: "Olva — Sucursal Centro" }));
    expect(postedOrder().delivery).not.toHaveProperty("agencyId");
  }, 20000);

  it("cambiar de método de envío descarta la agencia Shalom ya elegida", async () => {
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Shalom");
    await chooseShalomAgency(user);
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.selectOptions(method(), "OTROS");
    expect(screen.getByLabelText("Agencia y sucursal de este pedido")).toHaveValue("");
    expect(submitButton()).toBeDisabled();
  }, 20000);

  it("avisa si el servidor registró la venta sin guardar la agencia", async () => {
    http.post.mockResolvedValue({ data: { id: "order-created", payments: [], deliverySnapshot: null } });
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Shalom");
    await chooseShalomAgency(user);
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/la agencia de recojo no se guardó/)));
  }, 20000);

  it("un pedido antiguo en «Retira en la tienda» puede pasar a agencia: se guarda la entrega en el pedido", async () => {
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await screen.findByDisplayValue("Almacén compartido A");
    await waitFor(() => expect(method()).toHaveValue("RETIRO_TIENDA"));
    expect(screen.getByText("Retira en la tienda del negocio")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.selectOptions(method(), "Shalom");
    expect(screen.getByText("Recojo en agencia")).toBeInTheDocument();
    await chooseShalomAgency(user);
    expect(screen.queryByText(/Pedido anterior a la entrega por agencia/)).not.toBeInTheDocument();
  }, 20000);

  it("un pedido guardado con la segunda dirección elegida muestra cada una en su sitio", async () => {
    const other = { department: client.city, province: client.province, district: client.district, address: "Primera guardada 100" };
    responseOrder = {
      ...existingOrder, deliveryType: "DOMICILIO", courier: "Motorizado",
      customer: { ...client, address: "Segunda elegida 200" },
      deliverySnapshot: { ...other, address: "Segunda elegida 200", alternate: other, secondChosen: true },
    } as unknown as typeof existingOrder;
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Motorizado"));
    await waitFor(() => expect(screen.getByLabelText("Segunda dirección exacta")).toHaveValue("Segunda elegida 200"));
    expect(screen.getAllByPlaceholderText("Dirección exacta")[0]).toHaveValue("Primera guardada 100");
  });

  it("un pedido a domicilio guardado con Shalom no muestra la nota de pedido anterior (no se forzó nada)", async () => {
    responseOrder = { ...existingOrder, deliveryType: "DOMICILIO", courier: "Shalom" } as unknown as typeof existingOrder;
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Shalom"));
    // Sigue a domicilio, y ahora se puede pasar a agencia sin perder la entrega del pedido.
    expect(screen.getByRole("button", { name: "A domicilio" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Recojo en agencia" })).toBeInTheDocument();
    expect(screen.queryByText(/Pedido anterior a la entrega por agencia/)).not.toBeInTheDocument();
  });

  it("un pedido antiguo en agencia sin entrega propia ya permite escribir su agencia", async () => {
    responseOrder = { ...existingOrder, deliveryType: "PUNTO_EXTERNO", courier: "Motorizado" } as unknown as typeof existingOrder;
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    await waitFor(() => expect(method()).toHaveValue("Motorizado"));
    expect(screen.getByLabelText("Agencia y sucursal de este pedido")).toBeInTheDocument();
    expect(screen.queryByText(/no admite recojo en agencia/)).not.toBeInTheDocument();
  });
});

/** FEAT-39 T3b/T6 (spec §6.4) — el envío cobrado lo calcula la regla de la tienda y el canal (ms-courier). */
describe("Registrar venta — envío cobrado según la regla de envío", () => {
  const quoteState = (patch: Record<string, unknown>) => ({
    loading: false, error: null, fresh: true,
    quote: {
      status: "OK", charged: 12, region: "LIMA", zoneId: null,
      rule: { kind: "MODO", label: "Lima S/ 12.00", scope: "STORE" },
      couriers: [{ courierId: "courier-moto", name: "Motorizado", integration: null, deliveryMode: "DOMICILIO", status: "SIN_TARIFA", noShipping: false, label: "Sin tarifa" }],
      estimate: { status: "OK", cost: 8, codCommission: 0, source: "TARIFA", label: "Tarifa" },
      margin: 4,
      ...patch,
    },
  });
  /** Como el hook real: sin datos para cotizar no hay cotización. */
  const quoting = (state: ReturnType<typeof quoteState> | typeof IDLE_QUOTE) =>
    mockUseShippingQuote.mockImplementation((_companyId: unknown, input: unknown) => (input ? state : IDLE_QUOTE));
  const shippingBox = () => field(/^envío cobrado al cliente$/i);
  const shippingField = () => shippingBox().getByRole("textbox");
  const changeAmount = (user: ReturnType<typeof userEvent.setup>) => user.click(shippingBox().getByRole("button", { name: "Cambiar monto" }));
  const lastQuoteInput = () => mockUseShippingQuote.mock.calls.at(-1)?.[1];

  it("llena lo que dice la regla y guarda la regla, el courier y el monto", async () => {
    quoting(quoteState({}));
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Motorizado");
    expect(await shippingBox().findByText("S/ 12.00")).toBeInTheDocument();
    expect(screen.getByText("Regla: Lima S/ 12.00")).toBeInTheDocument();
    expect(screen.getByText("Costo estimado de Motorizado: S/ 8.00 · Margen de envío: S/ 4.00")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Motorizado — sin tarifa" })).toBeInTheDocument();
    expect(lastQuoteInput()).toEqual(expect.objectContaining({
      storeId: "store-a", courierId: "courier-moto", cod: false,
      destination: expect.objectContaining({ district: "Miraflores" }),
    }));
    expect(lastQuoteInput().purchaseAmount).toBeGreaterThan(0);
    // Resumen: «Envío cobrado al cliente».
    expect(screen.getByText("Envío cobrado al cliente", { selector: "span" }).parentElement).toHaveTextContent("S/ 12.00");

    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({
      deliveryType: "DOMICILIO", shippingTotal: 12, courier: "Motorizado", courierId: "courier-moto", shippingRule: "Lima S/ 12.00",
    }));
  }, 20000);

  it("pasar a «Retira en la tienda» no cobra lo que había puesto la regla", async () => {
    quoting(quoteState({}));
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Motorizado");
    expect(await shippingBox().findByText("S/ 12.00")).toBeInTheDocument();
    await user.selectOptions(method(), "RETIRO_TIENDA");
    expect(screen.queryByText(/^envío cobrado al cliente$/i, { selector: "label" })).not.toBeInTheDocument();
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ deliveryType: "RETIRO_TIENDA", shippingTotal: 0, courier: null }));
    expect(postedOrder()).not.toHaveProperty("shippingRule");
  }, 20000);

  it("pasar a «Retira en la tienda» pone el envío en 0 aunque se haya escrito a mano", async () => {
    quoting(quoteState({}));
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Motorizado");
    await changeAmount(user);
    await user.clear(shippingField());
    await user.type(shippingField(), "25");
    expect(screen.getByText("Total", { exact: true }).parentElement).toHaveTextContent("S/ 125.00");
    await user.selectOptions(method(), "RETIRO_TIENDA");
    expect(screen.getByText("Total", { exact: true }).parentElement).toHaveTextContent("S/ 100.00");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder().shippingTotal).toBe(0);
    expect(postedOrder()).not.toHaveProperty("shippingRule");
  }, 20000);

  it("lo escrito a mano manda: «Monto manual» y «Volver al calculado»", async () => {
    quoting(quoteState({}));
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Motorizado");
    await shippingBox().findByText("S/ 12.00");
    await changeAmount(user);
    expect(shippingField()).toHaveValue("12");
    await user.clear(shippingField());
    await user.type(shippingField(), "20");
    expect(screen.getByText("Monto manual")).toBeInTheDocument();
    expect(screen.getByText("Costo estimado de Motorizado: S/ 8.00 · Margen de envío: S/ 12.00")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Volver al calculado (S/ 12.00)" }));
    expect(shippingBox().queryByRole("textbox")).not.toBeInTheDocument();
    expect(shippingBox().getByText("S/ 12.00")).toBeInTheDocument();

    await changeAmount(user);
    await user.clear(shippingField());
    await user.type(shippingField(), "25");
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ shippingTotal: 25, shippingRule: "Monto manual" }));
  }, 20000);

  it("V5: borrar el monto en «Cambiar monto» vuelve a lo calculado (no guarda 0 como «Monto manual»)", async () => {
    quoting(quoteState({}));
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Motorizado");
    await shippingBox().findByText("S/ 12.00");
    await changeAmount(user);
    await user.clear(shippingField());
    await user.tab();
    expect(shippingBox().queryByRole("textbox")).not.toBeInTheDocument();
    expect(shippingBox().getByText("S/ 12.00")).toBeInTheDocument();
    expect(screen.queryByText("Monto manual")).not.toBeInTheDocument();
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ shippingTotal: 12, shippingRule: "Lima S/ 12.00" }));
  }, 20000);

  it("V5 al editar: borrar el monto vuelve al guardado; con «por coordinar» se sigue pidiendo", async () => {
    responseOrder = {
      ...existingOrder, deliveryType: "DOMICILIO", courier: "Motorizado", courierId: "courier-moto", shippingTotal: 9, shippingRule: "Lima S/ 9.00",
    } as unknown as typeof existingOrder;
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    const view = mountPage();
    const user = userEvent.setup();
    expect(await screen.findByText("Regla guardada: Lima S/ 9.00")).toBeInTheDocument();
    await changeAmount(user);
    await user.clear(shippingField());
    await user.tab();
    expect(shippingBox().queryByRole("textbox")).not.toBeInTheDocument();
    expect(shippingBox().getByText("S/ 9.00")).toBeInTheDocument();
    const save = screen.getByRole("button", { name: /actualizar venta/i });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual(expect.objectContaining({ shippingTotal: 9 }));
    expect(http.put.mock.calls[0][1]).not.toHaveProperty("shippingRule");
    view.unmount();

    // Venta nueva con «por coordinar»: borrar lo escrito no lo da por pagado.
    mockSearchParams = new URLSearchParams();
    quoting(quoteState({ status: "POR_COORDINAR", charged: null, rule: { kind: "MODO", label: "Envío por coordinar", scope: "STORE" }, estimate: undefined, margin: undefined }));
    mountPage();
    const seller = await fillSale();
    await seller.selectOptions(method(), "Motorizado");
    expect(await screen.findByText("Por coordinar")).toBeInTheDocument();
    await seller.type(shippingField(), "5");
    await seller.clear(shippingField());
    await seller.tab();
    expect(shippingField()).toHaveValue("");
    expect(screen.getByText("Escribe el envío cobrado al cliente (la regla dice «por coordinar»)")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  }, 30000);

  it("«no envío» no deja registrar hasta que se escribe el monto a mano", async () => {
    quoting(quoteState({ status: "NO_ENVIO", charged: null, rule: { kind: "EXCEPCION_DISTRITO", label: "Excepción de distrito: no hay envío", scope: "STORE" } }));
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Motorizado");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No disponible");
    expect(alert).toHaveTextContent("Excepción de distrito: no hay envío. Elige otro courier o escribe el monto.");
    expect(screen.getByText(/La regla de envío no envía a este destino/)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    // Escribir y borrar no cuenta como monto.
    await changeAmount(user);
    await user.type(shippingField(), "1");
    await user.clear(shippingField());
    expect(submitButton()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("no hay envío");

    await user.type(shippingField(), "15");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ shippingTotal: 15, shippingRule: "Monto manual" }));
  }, 20000);

  it("mientras calcula no deja registrar; «por coordinar» abre el campo vacío y pide el monto (un 0 vale)", async () => {
    quoting({ ...IDLE_QUOTE, loading: true });
    const view = mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Motorizado");
    expect(screen.getAllByText("Calculando el envío…").length).toBeGreaterThan(0);
    expect(submitButton()).toBeDisabled();

    quoting(quoteState({ status: "POR_COORDINAR", charged: null, rule: { kind: "MODO", label: "Envío por coordinar", scope: "STORE" }, estimate: undefined, margin: undefined }));
    view.rerender(<QueryClientProvider client={new QueryClient()}><RegistrarVentaPage /></QueryClientProvider>);
    expect(await screen.findByText("Por coordinar")).toBeInTheDocument();
    expect(screen.getByText("Escribe el monto acordado (0 si es gratis).")).toBeInTheDocument();
    expect(shippingField()).toHaveValue("");
    expect(screen.queryByText(/Costo estimado/)).not.toBeInTheDocument();
    // D-B: sin monto no se registra.
    expect(screen.getByText("Escribe el envío cobrado al cliente (la regla dice «por coordinar»)")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    await user.click(submitButton());
    expect(http.post).not.toHaveBeenCalled();

    await user.type(shippingField(), "0");
    await user.tab();
    expect(shippingField()).toHaveValue("0");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ shippingTotal: 0, shippingRule: "Monto manual" }));
  }, 20000);

  it("al editar no recalcula solo: muestra la regla guardada y «Recalcular» la vuelve a aplicar", async () => {
    responseOrder = {
      ...existingOrder, deliveryType: "DOMICILIO", courier: "Shalom", courierId: "courier-shalom", shippingTotal: 9,
      shippingRule: "Lima S/ 9.00", paymentCondition: "COD",
    } as unknown as typeof existingOrder;
    quoting(quoteState({}));
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    const user = userEvent.setup();
    expect(await screen.findByText("Regla guardada: Lima S/ 9.00")).toBeInTheDocument();
    expect(shippingBox().getByText("S/ 9.00")).toBeInTheDocument();
    expect(mockUseShippingQuote.mock.calls.every(([, input]) => input === null)).toBe(true);

    await user.click(screen.getByRole("button", { name: "Recalcular" }));
    expect(await shippingBox().findByText("S/ 12.00")).toBeInTheDocument();
    expect(lastQuoteInput()).toEqual(expect.objectContaining({ courierId: "courier-shalom", cod: true }));
    const save = screen.getByRole("button", { name: /actualizar venta/i });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual(expect.objectContaining({ shippingTotal: 12, shippingRule: "Lima S/ 12.00" }));
    // Sin cambiar de courier no se manda su id.
    expect(http.put.mock.calls[0][1]).not.toHaveProperty("courierId");
  }, 20000);

  it("al editar, cambiar de courier manda su id (Otros = sin id); si «Recalcular» falla pide el monto", async () => {
    responseOrder = {
      ...existingOrder, deliveryType: "DOMICILIO", courier: "Shalom", courierId: "courier-shalom", shippingTotal: 9,
    } as unknown as typeof existingOrder;
    quoting(quoteState({}));
    mockSearchParams = new URLSearchParams({ orderId: "order-existing" });
    mountPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Recalcular" }));
    expect(await shippingBox().findByText("S/ 12.00")).toBeInTheDocument();
    quoting({ ...IDLE_QUOTE, error: "No se pudo calcular el envío" });
    await user.selectOptions(method(), "OTROS");
    expect(await screen.findByText("No se pudo calcular el envío")).toBeInTheDocument();
    const save = screen.getByRole("button", { name: /actualizar venta/i });
    expect(save).toBeDisabled();
    expect(screen.getByText("Escribe el envío cobrado al cliente (no se pudo calcular el envío)")).toBeInTheDocument();
    await user.type(shippingField(), "9");
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual(expect.objectContaining({ courier: "OTROS", courierId: null, shippingTotal: 9, shippingRule: "Monto manual" }));
  }, 20000);

  it("si la cotización falla después de haber llenado el monto, ese monto se saca y se pide escribirlo", async () => {
    quoting(quoteState({}));
    mountPage();
    const user = await fillSale();
    await user.selectOptions(method(), "Motorizado");
    await shippingBox().findByText("S/ 12.00");
    quoting({ ...IDLE_QUOTE, error: "No se pudo calcular el envío" });
    await user.selectOptions(field(/método de pago/i).getByRole("combobox"), "CONTRA_ENTREGA");
    expect(await screen.findByText("No se pudo calcular el envío")).toBeInTheDocument();
    expect(shippingField()).toHaveValue("");
    expect(screen.getByText("Total", { exact: true }).parentElement).toHaveTextContent("S/ 100.00");
    expect(lastQuoteInput()).toEqual(expect.objectContaining({ cod: true }));
    expect(submitButton()).toBeDisabled();
    await user.type(shippingField(), "12");
    await waitFor(() => expect(submitButton()).toBeEnabled());
    await user.click(submitButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(postedOrder()).toEqual(expect.objectContaining({ shippingTotal: 12, shippingRule: "Monto manual" }));
  }, 20000);
});
