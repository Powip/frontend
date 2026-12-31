import { fireEvent, render as renderRTL, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("@/components/guides-v23/useCanExportGuides", () => ({ useCanExportGuides: () => true }));
jest.mock("xlsx", () => ({
  utils: {
    json_to_sheet: jest.fn(() => ({})),
    book_new: jest.fn(() => ({})),
    book_append_sheet: jest.fn(),
  },
  write: jest.fn(() => new ArrayBuffer(0)),
}));

jest.mock("file-saver", () => ({ saveAs: jest.fn() }));

jest.mock(
  "lucide-react",
  () =>
    new Proxy(
      {},
      {
        get: (_target, prop) => {
          if (prop === "__esModule") return true;
          return () => null;
        },
      },
    ),
);

jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn(), info: jest.fn() },
}));

let mockV23 = false;
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => mockV23 }));

jest.mock("@/components/ui/calendar", () => ({ Calendar: () => null }));

jest.mock("@/components/ui/pagination", () => ({ Pagination: () => null }));

jest.mock("@/components/modals/CustomerServiceModal", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@/components/modals/ShalomDocumentModal", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@/components/tracking/ShalomOrderTrackingView", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@/components/tracking/AliclikOrderTrackingView", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@/components/tracking/EvaOrderTrackingView", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@/components/couriers/OlvaOrderTrackingView", () => ({
  __esModule: true,
  default: ({ orders }: { orders: { orderNumber: string }[] }) => (
    <div data-testid="olva-tracking-panel">{orders.map((o) => o.orderNumber).join(",")}</div>
  ),
}));

jest.mock("@/components/tracking/useShalomLiveStatus", () => ({
  useShalomLiveStatuses: () => ({
    liveStatuses: {},
    loadingLiveStatuses: false,
  }),
  SHALOM_STEP_STYLES: {},
  SHALOM_STEP_ICONS: {},
}));

jest.mock("@/services/shalomService", () => ({
  getShalomConfig: jest.fn(() => Promise.resolve(null)),
  quoteShalom: jest.fn(),
  trackShalomGuide: jest.fn(),
  updateGuideQuote: jest.fn(),
}));

jest.mock("@/services/evaService", () => ({
  getEvaCredentials: jest.fn(() => Promise.resolve(null)),
}));

jest.mock("@/services/aliclikService", () => ({
  getAliclikCredentials: jest.fn(() => Promise.resolve(null)),
}));

jest.mock("@/services/courierService", () => ({
  fetchCouriers: jest.fn(() => Promise.resolve([{ name: "Olva" }])),
}));

// «mock» al inicio del nombre: jest permite usarla dentro de jest.mock. Por defecto la sesión es la del dueño.
let mockCompanyOwnerId = "user-1";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: {
      accessToken: "token",
      user: { id: "user-1" },
      company: { id: "company-1", userId: mockCompanyOwnerId, stores: [{ id: "store-1", name: "Tienda Test" }] },
    },
    selectedStoreId: "store-1",
  }),
}));

jest.mock("axios", () => {
  const get = jest.fn();
  return { __esModule: true, default: { get, patch: jest.fn(), post: jest.fn() }, get };
});

import axios from "axios";
import { fetchCouriers } from "@/services/courierService";
import CourierTrackingView from "../CourierTrackingView";

const mockedGet = (axios as unknown as { get: jest.Mock }).get;
const mockedPatch = (axios as unknown as { patch: jest.Mock }).patch;
const mockedPost = (axios as unknown as { post: jest.Mock }).post;

function order(id: string, orderNumber: string, createdAt: string, updatedAt: string) {
  return {
    id,
    orderNumber,
    status: "EN_ENVIO",
    courier: "Olva",
    guideNumber: `G-${id}`,
    deliveryType: "DOMICILIO",
    created_at: createdAt,
    updated_at: updatedAt,
    grandTotal: 0,
    payments: [],
    items: [],
    customer: { fullName: `Cliente ${orderNumber}` },
  };
}

const orders = [
  order("o-old-sale", "PED-VENTA-ANTIGUA", "2026-09-01T12:00:00", "2026-09-25T12:00:00"),
  order("o-mid-sale", "PED-VENTA-MEDIA", "2026-09-10T12:00:00", "2026-09-26T12:00:00"),
  order("o-new-sale", "PED-VENTA-RECIENTE", "2026-09-15T12:00:00", "2026-09-11T12:00:00"),
];

const guides = [
  {
    id: "g-1",
    guideNumber: "G-1",
    courierName: "Olva",
    status: "EN_TRANSITO",
    created_at: "2026-09-20T12:00:00",
    orders: [{ id: "o-old-sale", orderNumber: "PED-VENTA-ANTIGUA", customerName: "" }],
  },
  {
    id: "g-2",
    guideNumber: "G-2",
    courierName: "Olva",
    status: "EN_TRANSITO",
    created_at: "2026-09-12T12:00:00",
    orders: [{ id: "o-mid-sale", orderNumber: "PED-VENTA-MEDIA", customerName: "" }],
  },
];

const EXPECTED_ORDER = ["PED-VENTA-ANTIGUA", "PED-VENTA-MEDIA", "PED-VENTA-RECIENTE"];

function renderedOrderNumbers(): string[] {
  const panel = screen.getByRole("tabpanel");
  return within(panel)
    .getAllByRole("row")
    .map((row) => within(row).queryAllByRole("cell")[0]?.textContent ?? "")
    .filter((text) => text.startsWith("PED-"));
}

beforeEach(() => {
  mockedPatch.mockReset();
  mockedPatch.mockResolvedValue({ data: {} });
  mockedGet.mockReset();
  mockedGet.mockImplementation((url: string) => {
    if (url.includes("/shipping-guides/store/")) {
      return Promise.resolve({ data: guides });
    }
    if (url.includes("/order-header/store/")) {
      return Promise.resolve({ data: orders });
    }
    return Promise.resolve({ data: [] });
  });
});

describe("CourierTrackingView — orden por fecha de despacho", () => {
  it("ordena la tabla «Todos» por fecha de despacho descendente, no por fecha de venta", async () => {
    render(<CourierTrackingView />);

    await waitFor(() => {
      expect(renderedOrderNumbers()).toHaveLength(3);
    });

    expect(renderedOrderNumbers()).toEqual(EXPECTED_ORDER);
  });

  it("ordena la pestaña individual del courier por fecha de despacho descendente", async () => {
    const user = userEvent.setup();
    render(<CourierTrackingView />);

    const olvaTab = await screen.findByRole("tab", { name: "Olva" });
    await user.click(olvaTab);

    await waitFor(() => {
      expect(screen.getByRole("tabpanel")).toHaveTextContent("PED-VENTA-RECIENTE");
    });
    expect(olvaTab).toHaveAttribute("aria-selected", "true");

    expect(renderedOrderNumbers()).toEqual(EXPECTED_ORDER);
  });
});

describe("CourierTrackingView — costo de envío editable", () => {
  const costInput = (orderNumber: string) =>
    screen.getByRole("textbox", { name: `Costo de envío del pedido ${orderNumber}` }) as HTMLInputElement;

  it("permite cargar el costo desde la tabla «Todos» y lo guarda solo en esa venta", async () => {
    const user = userEvent.setup();
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(3));

    await user.type(costInput("PED-VENTA-MEDIA"), "12.5");
    await user.tab();

    await waitFor(() => expect(mockedPatch).toHaveBeenCalledTimes(1));
    expect(mockedPatch).toHaveBeenCalledWith(expect.stringMatching(/\/order-header\/o-mid-sale$/), {
      carrierShippingCost: 12.5,
    });
    expect(costInput("PED-VENTA-ANTIGUA").value).toBe("");
    expect(costInput("PED-VENTA-RECIENTE").value).toBe("");
  });

  it("el costo cargado en «Todos» aparece también en la pestaña del courier", async () => {
    const user = userEvent.setup();
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(3));

    await user.type(costInput("PED-VENTA-MEDIA"), "12.5");
    await user.tab();
    await waitFor(() => expect(mockedPatch).toHaveBeenCalledTimes(1));

    await user.click(await screen.findByRole("tab", { name: "Olva" }));
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveTextContent("PED-VENTA-MEDIA"));

    expect(costInput("PED-VENTA-MEDIA").value).toBe("12.50");
  });

  it("permite cargar el costo desde la pestaña del courier y se ve en «Todos»", async () => {
    const user = userEvent.setup();
    render(<CourierTrackingView />);

    await user.click(await screen.findByRole("tab", { name: "Olva" }));
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveTextContent("PED-VENTA-RECIENTE"));

    await user.type(costInput("PED-VENTA-RECIENTE"), "9");
    await user.tab();
    await waitFor(() => expect(mockedPatch).toHaveBeenCalledTimes(1));
    expect(mockedPatch).toHaveBeenCalledWith(expect.stringMatching(/\/order-header\/o-new-sale$/), {
      carrierShippingCost: 9,
    });

    await user.click(screen.getByRole("tab", { name: "Todos" }));
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(3));

    expect(costInput("PED-VENTA-RECIENTE").value).toBe("9.00");
  });
});

describe("CourierTrackingView — N° externo (FEAT-31)", () => {
  const withExternal = [
    { ...order("o-ext", "PED-EXT", "2026-09-15T12:00:00", "2026-09-26T12:00:00"), externalOrderNumber: "AGPE923190" },
    order("o-plain", "PED-PLAIN", "2026-09-10T12:00:00", "2026-09-25T12:00:00"),
  ];

  function serve(list: unknown[]) {
    mockedGet.mockImplementation((url: string) => {
      if (url.includes("/shipping-guides/store/")) return Promise.resolve({ data: [] });
      if (url.includes("/order-header/store/")) return Promise.resolve({ data: list });
      return Promise.resolve({ data: [] });
    });
  }

  it("con un pedido que trae N° externo muestra la columna junto a N° Pedido", async () => {
    serve(withExternal);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(2));

    const panel = within(screen.getByRole("tabpanel"));
    const headers = panel.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers.slice(0, 2)).toEqual(["N° Pedido", "N° Externo"]);
    expect(panel.getByText("AGPE923190")).toBeInTheDocument();
  });

  it("un N° externo largo se recorta al ancho de la columna fija, en «Todos» y en la pestaña del courier", async () => {
    const user = userEvent.setup();
    serve([{ ...order("o-ext", "PED-EXT", "2026-09-15T12:00:00", "2026-09-26T12:00:00"), externalOrderNumber: "PEDIDO-WEB-000123" }]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    // jsdom no calcula layout: se fijan las clases que evitan correr las columnas fijas siguientes.
    expect(screen.getByText("PEDIDO-WEB-000123").closest("td")).toHaveClass("truncate", "max-w-28");

    await user.click(await screen.findByRole("tab", { name: "Olva" }));
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveTextContent("PED-EXT"));
    expect(screen.getByText("PEDIDO-WEB-000123").closest("td")).toHaveClass("truncate", "max-w-28");
  });

  it("el scroll de la tabla es propio: alto limitado, encabezado fijo y barra horizontal a la vista, en «Todos» y en la pestaña del courier", async () => {
    const user = userEvent.setup();
    serve(withExternal);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(2));

    // jsdom no calcula layout: se fijan las clases que dan el scroll (alto máximo + overflow en ambos ejes
    // sobre el contenedor de la tabla) y el encabezado pegado arriba de ese contenedor.
    const check = () => {
      const panel = screen.getByRole("tabpanel");
      const container = panel.querySelector("[data-slot=table-container]")!.parentElement!;
      expect(container.className).toContain("[&_[data-slot=table-container]]:max-h-[calc(100dvh-14rem)]");
      expect(container.className).toContain("[&_[data-slot=table-container]]:overflow-auto");
      expect(panel.querySelector("thead")).toHaveClass("sticky", "top-0");
    };
    check();
    await user.click(await screen.findByRole("tab", { name: "Olva" }));
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveTextContent("PED-EXT"));
    check();
  });

  it("la barra de filtros baja de línea en vez de ensanchar la tarjeta", async () => {
    serve(withExternal);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(2));

    const search = screen.getByPlaceholderText(/Buscar por pedido/);
    const box = search.closest('div[class~="min-w-[200px]"]') as HTMLElement;
    expect(box).not.toBeNull();
    expect(box.parentElement).toHaveClass("flex-wrap", "min-w-0");
  });

  it("sin ningún N° externo no dibuja la columna", async () => {
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(3));

    expect(within(screen.getByRole("tabpanel")).queryByRole("columnheader", { name: "N° Externo" })).not.toBeInTheDocument();
  });

  it("la pestaña de un courier también muestra la columna y busca por N° externo", async () => {
    const user = userEvent.setup();
    serve(withExternal);
    render(<CourierTrackingView />);

    await user.click(await screen.findByRole("tab", { name: "Olva" }));
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveTextContent("PED-EXT"));

    const panel = within(screen.getByRole("tabpanel"));
    expect(panel.getAllByRole("columnheader").map((h) => h.textContent).slice(0, 2)).toEqual(["N° Pedido", "N° Externo"]);
    expect(panel.getByText("AGPE923190")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Buscar por pedido, N° externo o cliente..."), "AGPE");
    await waitFor(() => expect(renderedOrderNumbers()).toEqual(["PED-EXT"]));
  });

  it("la búsqueda encuentra el pedido por su N° externo", async () => {
    const user = userEvent.setup();
    serve(withExternal);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(2));

    await user.type(screen.getByPlaceholderText("Buscar por pedido, N° externo, cliente o courier..."), "AGPE");

    await waitFor(() => expect(renderedOrderNumbers()).toEqual(["PED-EXT"]));
  });
});

// Exercise the shared business query with an isolated cache per render.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
jest.mock("@/lib/axiosAuth", () => { const mod = jest.requireMock("axios"); return { __esModule: true, default: mod.__esModule ? mod.default : mod }; });
jest.mock("@/contexts/BusinessScopeContext", () => ({
  useBusinessScope: () => {
    const { auth, selectedStoreId } = jest.requireMock("@/contexts/AuthContext").useAuth();
    const storeIds = auth?.company?.stores?.length ? auth.company.stores.map((store: { id: string }) => store.id) : selectedStoreId ? [selectedStoreId] : [];
    return { storeIds, scope: "business", canFetch: !!auth?.accessToken && storeIds.length > 0 };
  },
}));
function render(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return renderRTL(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

jest.mock("@/components/modals/PaymentVerificationModal", () => ({
  __esModule: true,
  default: ({ orderNumber, onPaymentUpdated }: { orderNumber: string; onPaymentUpdated?: () => void }) => {
    const React = jest.requireActual("react");
    return React.createElement(
      "div",
      { role: "dialog", "aria-label": `Pagos ${orderNumber}` },
      React.createElement("button", { onClick: onPaymentUpdated }, "simular comprobante subido"),
    );
  },
}));

describe("CourierTrackingView — columna Clave según saldo y comprobante", () => {
  const keyInput = (orderNumber: string) =>
    screen.getAllByLabelText(`Clave del pedido ${orderNumber}`)[0] as HTMLInputElement;
  const lockedKey = (orderNumber: string) =>
    screen.queryAllByLabelText(`Clave bloqueada del pedido ${orderNumber}: saldo pendiente. Subir comprobante`)[0];

  function useOrders(list: unknown[]) {
    mockedGet.mockImplementation((url: string) => {
      if (url.includes("/shipping-guides/store/")) return Promise.resolve({ data: guides });
      if (url.includes("/order-header/store/")) return Promise.resolve({ data: list });
      return Promise.resolve({ data: [] });
    });
  }
  const base = (id: string, num: string) => order(id, num, "2026-09-10T12:00:00", "2026-09-26T12:00:00");

  it("con saldo y sin comprobante la clave queda bloqueada y su valor no está en el DOM", async () => {
    useOrders([{ ...base("o-debt", "PED-CON-SALDO"), grandTotal: 45, shippingKey: "7391" }]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    expect(lockedKey("PED-CON-SALDO")).toBeTruthy();
    expect(lockedKey("PED-CON-SALDO")).toHaveTextContent("Bloqueado: saldo pendiente");
    expect(screen.queryAllByLabelText("Clave del pedido PED-CON-SALDO")).toHaveLength(0);
    expect(document.body.innerHTML).not.toContain("7391");
    expect(mockedPatch).not.toHaveBeenCalled();
  });

  it("con la clave oculta por la API (shippingKey null, hasShippingKey true) sigue bloqueada", async () => {
    useOrders([{ ...base("o-hidden", "PED-OCULTA"), grandTotal: 45, shippingKey: null, hasShippingKey: true }]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    expect(lockedKey("PED-OCULTA")).toHaveTextContent("Bloqueado: saldo pendiente");
    expect(screen.queryAllByLabelText("Clave del pedido PED-OCULTA")).toHaveLength(0);
    expect(mockedPatch).not.toHaveBeenCalled();
  });

  it("con saldo parcial pagado y sin comprobante sigue bloqueada", async () => {
    useOrders([
      {
        ...base("o-part", "PED-PARCIAL"),
        grandTotal: 45,
        shippingKey: "7391",
        payments: [{ id: "p1", status: "PAID", amount: 20, paymentProofUrl: null }],
      },
    ]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    expect(lockedKey("PED-PARCIAL")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("7391");
  });

  it("con saldo y comprobante subido la clave se ve y se edita", async () => {
    const user = userEvent.setup();
    useOrders([
      {
        ...base("o-proof", "PED-COMPROBANTE"),
        grandTotal: 45,
        shippingKey: "1111",
        payments: [{ id: "p1", status: "PENDING", amount: 45, paymentProofUrl: "https://x/voucher.png" }],
      },
    ]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    expect(lockedKey("PED-COMPROBANTE")).toBeUndefined();
    const input = keyInput("PED-COMPROBANTE");
    expect(input.type).toBe("text");
    expect(input.value).toBe("1111");

    await user.clear(input);
    await user.type(input, "4547");
    await user.tab();

    await waitFor(() => expect(mockedPatch).toHaveBeenCalledTimes(1));
    expect(mockedPatch).toHaveBeenCalledWith(expect.stringMatching(/\/order-header\/o-proof$/), {
      shippingKey: "4547",
    });
  });

  it("sin saldo la clave se ve en claro", async () => {
    useOrders([{ ...base("o-paid", "PED-PAGADO"), shippingKey: "4545" }]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    expect(lockedKey("PED-PAGADO")).toBeUndefined();
    expect(keyInput("PED-PAGADO").value).toBe("4545");
  });

  it("sin clave el campo queda en blanco, sin placeholder y editable, aun con saldo", async () => {
    const user = userEvent.setup();
    useOrders([{ ...base("o-nokey", "PED-SIN-CLAVE"), grandTotal: 45 }]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    expect(lockedKey("PED-SIN-CLAVE")).toBeUndefined();
    const input = keyInput("PED-SIN-CLAVE");
    expect(input.value).toBe("");
    expect(input).not.toHaveAttribute("placeholder", "Clave...");
    expect(screen.queryAllByPlaceholderText("Clave...")).toHaveLength(0);

    await user.type(input, "8821");
    await user.tab();

    await waitFor(() => expect(mockedPatch).toHaveBeenCalledTimes(1));
    expect(mockedPatch).toHaveBeenCalledWith(expect.stringMatching(/\/order-header\/o-nokey$/), {
      shippingKey: "8821",
    });
  });

  it("al subir el comprobante la clave se desbloquea", async () => {
    const user = userEvent.setup();
    const debt = { ...base("o-debt", "PED-CON-SALDO"), grandTotal: 45, shippingKey: "7391" };
    useOrders([debt]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    await user.click(lockedKey("PED-CON-SALDO") as HTMLElement);
    expect(screen.getByRole("dialog", { name: "Pagos PED-CON-SALDO" })).toBeInTheDocument();

    useOrders([
      { ...debt, payments: [{ id: "p1", status: "PENDING", amount: 45, paymentProofUrl: "https://x/voucher.png" }] },
    ]);
    await user.click(screen.getByRole("button", { name: "simular comprobante subido" }));

    await waitFor(() => expect(keyInput("PED-CON-SALDO").value).toBe("7391"));
    expect(lockedKey("PED-CON-SALDO")).toBeUndefined();
  });
});

describe("CourierTrackingView — Olva integrado (FEAT-35)", () => {
  const olvaOrder = {
    ...order("o-olva", "PED-OLVA-1", "2026-09-18T12:00:00", "2026-09-18T12:00:00"),
    courier: "Olva Courier",
    olvaShipmentId: "0b1f6a52-5d0e-4c8b-9c5e-3a1d2e4f5a6b",
    olvaStatus: "IN_TRANSIT",
    externalTrackingNumber: "1234567-26",
  };

  beforeEach(() => {
    (fetchCouriers as jest.Mock).mockResolvedValue([{ name: "Olva" }, { name: "Olva Courier" }]);
    mockedGet.mockImplementation((url: string) => {
      if (url.includes("/shipping-guides/store/")) return Promise.resolve({ data: guides });
      if (url.includes("/order-header/store/")) {
        return Promise.resolve({ data: [...orders, olvaOrder] });
      }
      return Promise.resolve({ data: [] });
    });
  });

  afterEach(() => {
    (fetchCouriers as jest.Mock).mockImplementation(() => Promise.resolve([{ name: "Olva" }]));
  });

  it("«Todos» muestra el estado de Olva guardado en el pedido", async () => {
    render(<CourierTrackingView />);

    await waitFor(() => expect(renderedOrderNumbers()).toContain("PED-OLVA-1"));
    const row = screen
      .getAllByRole("row")
      .find((r) => within(r).queryAllByRole("cell")[0]?.textContent === "PED-OLVA-1");
    expect(row && within(row).getByText("En tránsito")).toBeInTheDocument();
  });

  it("cada pestaña de Olva, como sea que la escriba la empresa, suma el panel con sus pedidos", async () => {
    const user = userEvent.setup();
    render(<CourierTrackingView />);

    await user.click(await screen.findByRole("tab", { name: "Olva Courier" }));
    expect(await screen.findByTestId("olva-tracking-panel")).toHaveTextContent("PED-OLVA-1");

    await user.click(screen.getByRole("tab", { name: "Olva" }));
    await waitFor(() =>
      expect(screen.getByTestId("olva-tracking-panel")).toHaveTextContent("PED-VENTA-RECIENTE"),
    );
    expect(screen.getByTestId("olva-tracking-panel")).not.toHaveTextContent("PED-OLVA-1");
  });

  it("la pestaña de otro courier no lleva el panel de Olva", async () => {
    (fetchCouriers as jest.Mock).mockResolvedValue([{ name: "Olva" }, { name: "Olvera Express" }]);
    const user = userEvent.setup();
    render(<CourierTrackingView />);

    await user.click(await screen.findByRole("tab", { name: "Olvera Express" }));
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Olvera Express" })).toHaveAttribute(
        "aria-selected",
        "true",
      ),
    );
    expect(screen.queryByTestId("olva-tracking-panel")).not.toBeInTheDocument();
  });
});

describe("CourierTrackingView — candado de la clave secreta para quien no es el dueño", () => {
  const AVISO =
    "Estás a punto de revisar la clave secreta de un pedido. Al aceptar, se notificará al administrador que estás viendo la clave.";
  const padlock = (orderNumber: string) =>
    screen.queryAllByLabelText(`Clave secreta del pedido ${orderNumber}: ver con aviso al administrador`)[0];

  function useOrders(list: unknown[]) {
    mockedGet.mockImplementation((url: string) => {
      if (url.includes("/shipping-guides/store/")) return Promise.resolve({ data: guides });
      if (url.includes("/order-header/store/")) return Promise.resolve({ data: list });
      return Promise.resolve({ data: [] });
    });
  }
  const pedido = () => ({
    ...order("o-key", "PED-CLAVE", "2026-09-10T12:00:00", "2026-09-26T12:00:00"),
    shippingKey: null,
    hasShippingKey: true,
  });

  beforeEach(() => {
    mockCompanyOwnerId = "otro-usuario";
    mockedPost.mockReset();
  });
  afterAll(() => {
    mockCompanyOwnerId = "user-1";
  });

  it("quien no es el dueño ve el candado y no la clave", async () => {
    useOrders([pedido()]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    expect(padlock("PED-CLAVE")).toBeTruthy();
    expect(screen.queryAllByLabelText("Clave del pedido PED-CLAVE")).toHaveLength(0);
  });

  it("el dueño ve la clave directo, sin candado ni aviso", async () => {
    mockCompanyOwnerId = "user-1";
    useOrders([{ ...pedido(), shippingKey: "4545" }]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    expect(padlock("PED-CLAVE")).toBeUndefined();
    expect((screen.getAllByLabelText("Clave del pedido PED-CLAVE")[0] as HTMLInputElement).value).toBe("4545");
    expect(mockedPost).not.toHaveBeenCalled();
  });

  it("Cancelar cierra el aviso sin pedir la clave", async () => {
    const user = userEvent.setup();
    useOrders([pedido()]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    await user.click(padlock("PED-CLAVE") as HTMLElement);
    expect(await screen.findByText(AVISO)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByText(AVISO)).not.toBeInTheDocument());
    expect(mockedPost).not.toHaveBeenCalled();
    expect(screen.queryAllByLabelText("Clave del pedido PED-CLAVE")).toHaveLength(0);
  });

  it("Aceptar pide la clave al servidor (que avisa al dueño) y la muestra", async () => {
    const user = userEvent.setup();
    mockedPost.mockResolvedValue({ data: { shippingKey: "9082", notified: true } });
    useOrders([pedido()]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    await user.click(padlock("PED-CLAVE") as HTMLElement);
    await user.click(await screen.findByRole("button", { name: "Aceptar" }));

    await waitFor(() =>
      expect((screen.getAllByLabelText("Clave del pedido PED-CLAVE")[0] as HTMLInputElement).value).toBe("9082"),
    );
    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedPost).toHaveBeenCalledWith(expect.stringMatching(/\/order-header\/o-key\/shipping-key\/reveal$/));
    expect(padlock("PED-CLAVE")).toBeUndefined();
  });

  it("si el servidor falla, la clave no aparece y el candado sigue", async () => {
    const user = userEvent.setup();
    mockedPost.mockRejectedValue(new Error("500"));
    useOrders([pedido()]);
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));

    await user.click(padlock("PED-CLAVE") as HTMLElement);
    await user.click(await screen.findByRole("button", { name: "Aceptar" }));

    await waitFor(() => expect(mockedPost).toHaveBeenCalled());
    expect(screen.queryAllByLabelText("Clave del pedido PED-CLAVE")).toHaveLength(0);
    expect(padlock("PED-CLAVE")).toBeTruthy();
  });
});

describe("CourierTrackingView — Shalom (FEAT-43)", () => {
  const shalom = {
    ...order("o-sh", "PED-SHALOM", "2026-09-15T12:00:00", "2026-09-26T12:00:00"),
    courier: "Shalom",
    shippingOffice: "Shalom",
    externalTrackingNumber: "96120407",
    shippingCode: "HC9W",
    shalomStatus: "PENDIENTE",
    shalomOriginAgency: "AV VENEZUELA",
    shalomDestinationAgency: "AV. GRAU",
    carrierShippingCost: 8,
  };
  const manual = { ...shalom, id: "o-man", orderNumber: "PED-MANUAL", externalTrackingNumber: "96110000", shalomOriginAgency: null, carrierShippingCost: 0 };

  beforeEach(() => {
    mockedGet.mockImplementation((url: string) =>
      Promise.resolve({ data: url.includes("/order-header/store/") ? [shalom, manual] : [] }),
    );
  });
  afterEach(() => {
    mockV23 = false;
  });

  it("la oficina es la agencia de destino, y sin la versión 2.3 el tracking se sigue editando", async () => {
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(2));
    expect(screen.getAllByText("AV. GRAU")).toHaveLength(2);
    expect(screen.getByDisplayValue("96120407")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Costo de envío del pedido PED-SHALOM" })).toBeInTheDocument();
  });

  it("con la versión 2.3 la guía de la API y su costo son de solo lectura; la manual se corrige en la fila", async () => {
    mockV23 = true;
    render(<CourierTrackingView />);
    await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(2));
    expect(screen.queryByDisplayValue("96120407")).not.toBeInTheDocument();
    expect(screen.getByText("96120407")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Costo de envío del pedido PED-SHALOM" })).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("96110000")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Costo de envío del pedido PED-MANUAL" })).toBeInTheDocument();
  });

  describe("editar en la fila (versión 2.3)", () => {
    const field = (name: string) => screen.getByRole("textbox", { name: `${name} del pedido PED-MANUAL` });
    const abrir = async (registros: object[], guide: object | null = { id: "g-1" }) => {
      mockV23 = true;
      mockedGet.mockImplementation((url: string) =>
        Promise.resolve({
          data: url.includes("/order-header/store/") ? [manual] : url.endsWith("/registros") ? { registros } : url.includes("/shipping-guides/order/") ? guide : [],
        }),
      );
      render(<CourierTrackingView />);
      await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));
    };
    const vigente = { id: "r", orderId: "o-man", estado: "vigente", origen: "manual" };

    it("no guarda al salir del campo: Guardar corrige la guía del historial y Deshacer vuelve atrás", async () => {
      mockedPatch.mockResolvedValue({ data: {} });
      await abrir([vigente]);
      expect(field("Oficina")).toHaveValue("AV. GRAU");
      expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
      fireEvent.change(field("Nro Tracking"), { target: { value: "123" } });
      fireEvent.blur(field("Nro Tracking"));
      expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
      expect(field("Nro Tracking")).toHaveValue("96110000");
      fireEvent.change(field("Nro Tracking"), { target: { value: "96119999" } });
      expect(mockedPatch).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(mockedPatch).toHaveBeenCalledWith(expect.stringContaining("/shipping-guides/g-1/registros/o-man/manual"), {
          numero: "96119999", codigo: "HC9W", oficina: "AV. GRAU",
        }),
      );
      expect(mockedPatch).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument());
      expect(field("Nro Tracking")).toHaveValue("96119999");
    });

    const conGuia = (registro: object) =>
      mockedGet.mockImplementation((url: string) =>
        Promise.resolve({
          data: url.includes("/order-header/store/")
            ? [manual]
            : url.endsWith("/registros")
              ? { registros: [{ ...vigente, numeroGuia: "96110000", costoEnvio: null, ...registro }] }
              : url.includes("/shipping-guides/order/")
                ? { id: "g-1" }
                : [{ ...guides[0], orders: [{ id: "o-man" }] }],
        }),
      );

    it("el número vencido no se muestra: la fila pide la guía nueva y la guarda en el historial", async () => {
      mockV23 = true;
      conGuia({ vencidoEn: "2026-09-27T12:00:00Z", consultaShalom: "no_encontrada" });
      render(<CourierTrackingView />);
      expect(await screen.findByText("Registro vencido")).toBeInTheDocument();
      expect(field("Nro Tracking")).toHaveValue("");
      expect(field("Código")).toHaveValue("");
      expect(screen.queryByText("No encontrada en Shalom")).not.toBeInTheDocument();

      mockedPost.mockReset();
      mockedPost.mockRejectedValueOnce({ response: { status: 409, data: { code: "REGISTRO_VENCIDO", message: "Esta guía ya venció" } } });
      mockedPost.mockResolvedValue({ data: {} });
      fireEvent.change(field("Nro Tracking"), { target: { value: "96119999" } });
      fireEvent.change(field("Código"), { target: { value: "AB12" } });
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(jest.requireMock("sonner").toast.error).toHaveBeenCalledWith("Esta guía ya venció"));
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(screen.queryByText("Registro vencido")).not.toBeInTheDocument());
      expect(mockedPost).toHaveBeenCalledWith(expect.stringContaining("/shipping-guides/g-1/registros/o-man/manual"), {
        numero: "96119999", codigo: "AB12", oficina: "AV. GRAU",
      });
      expect(field("Nro Tracking")).toHaveValue("96119999");
    });

    it("un vencido de otra página tampoco sale con su número en el Excel, y tiene su filtro de estado", async () => {
      mockV23 = true;
      const otros = Array.from({ length: 15 }, (_, i) => ({
        ...manual, id: `o-${i}`, orderNumber: `PED-${i}`, externalTrackingNumber: `9700000${i}`, shalomStatus: "PENDIENTE", created_at: "2026-09-28T12:00:00Z",
      }));
      const vencido = { ...manual, shalomStatus: "PENDIENTE", created_at: "2026-01-01T12:00:00Z" };
      mockedGet.mockImplementation((url: string) =>
        Promise.resolve({
          data: url.includes("/order-header/store/")
            ? [...otros, vencido]
            : url.endsWith("/registros/vencidos")
              ? { vencidos: [{ orderId: "o-man", numeroGuia: "96110000" }, { orderId: "o-0", numeroGuia: "11111111" }] }
              : [],
        }),
      );
      render(<CourierTrackingView />);
      await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(15));
      expect(renderedOrderNumbers()).not.toContain("PED-MANUAL");
      const exportar = screen.getByRole("button", { name: /Exportar Excel/ });
      await waitFor(() => expect(exportar).toBeEnabled());
      const { json_to_sheet } = jest.requireMock("xlsx").utils;
      json_to_sheet.mockClear();
      fireEvent.click(exportar);
      const filas = json_to_sheet.mock.calls[0][0] as Record<string, unknown>[];
      const fila = (pedido: string) => filas.find((f) => f["N° Pedido"] === pedido);
      expect(fila("PED-MANUAL")).toMatchObject({ "Número de tracking": "-", "Código de envío": "-" });
      // El vencido era otro número: el pedido ya tiene su guía nueva.
      expect(fila("PED-0")).toMatchObject({ "Número de tracking": "97000000" });

      fireEvent.click(screen.getByRole("button", { name: /Todos los estados/ }));
      fireEvent.click(await screen.findByRole("checkbox", { name: /Registro vencido/ }));
      await waitFor(() => expect(renderedOrderNumbers()).toEqual(["PED-MANUAL"]));
      fireEvent.click(screen.getByRole("checkbox", { name: /Registro vencido/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: /Registrado/ }));
      await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(15));
      expect(renderedOrderNumbers()).not.toContain("PED-MANUAL");
    });

    it("mientras Shalom no informa el costo, lo dice; sin la versión 2.3 no consulta el historial", async () => {
      mockV23 = true;
      conGuia({ consultaShalom: "pendiente" });
      const view = render(<CourierTrackingView />);
      expect(await screen.findByText("Trayendo de API")).toBeInTheDocument();
      expect(field("Nro Tracking")).toHaveValue("96110000");
      view.unmount();
      mockV23 = false;
      mockedGet.mockClear();
      render(<CourierTrackingView />);
      await waitFor(() => expect(renderedOrderNumbers()).toHaveLength(1));
      expect(mockedGet).not.toHaveBeenCalledWith(expect.stringContaining("/registros"), expect.anything());
    });

    it("una guía de antes de la versión 2.3 se corrige directo en el pedido, sin pisar cambios ajenos", async () => {
      mockedPatch.mockResolvedValue({ data: {} });
      await abrir([]);
      fireEvent.change(field("Nro Tracking"), { target: { value: "96119999" } });
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(mockedPatch).toHaveBeenCalledWith(expect.stringContaining("/order-header/o-man"), {
          externalTrackingNumber: "96119999", expectedExternalTrackingNumber: "96110000",
        }),
      );
    });
  });
});
