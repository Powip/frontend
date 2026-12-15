/**
 * Tests: Picking › escanear la etiqueta de despacho para abrir el pedido (modo almacén).
 *
 * 1. La etiqueta (código de barras = número de pedido, o QR = link de rastreo) abre ese pedido.
 * 2. Se exige el número EXACTO: VT-1 no abre VT-10.
 * 3. Un código que no es de ninguno de los pedidos de la empresa avisa y deja la cámara abierta.
 * 4. Un pedido que ya salió (despachado/entregado) explica en qué estado está.
 * 5. Sin señal se busca en la lista descargada.
 * 6. Un error de red avisa y no abre nada.
 */

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WarehouseQueueProvider } from "@/components/almacen/WarehouseQueueContext";
import { scanFeedback } from "@/lib/barcodeScanner";
import { getOperationsPedidosPage } from "@/services/operationsPedidosService";
import MobilePickingScreen from "../_components/MobilePickingScreen";

const mockAuth = { user: { id: "u-1", role: "ALMACEN", permissions: [] as string[], companyId: "c-1" }, company: { id: "c-1" } };
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: mockAuth, hasPermission: () => true }),
}));
jest.mock("@/contexts/BusinessScopeContext", () => ({
  useBusinessScope: () => ({ storeIds: ["s-1"], canFetch: true }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
jest.mock("@/lib/barcodeScanner", () => ({
  ...jest.requireActual("@/lib/barcodeScanner"),
  scanFeedback: jest.fn(),
}));
jest.mock("@/lib/errorBeep", () => ({ playErrorBeep: jest.fn(), playSuccessBeep: jest.fn() }));
jest.mock("@/services/purchasesService", () => ({}));
jest.mock("@/services/variantCodesService", () => ({}));
jest.mock("@/services/warehousesService", () => ({}));
jest.mock("@/services/warehouseOpsService", () => ({}));
jest.mock("@/services/orderStockService", () => ({ getPicking: jest.fn() }));
jest.mock("@/services/inventoryItems.service", () => ({}));
jest.mock("@/services/operationsPedidosService", () => ({
  OPERATIONS_PAGE_SIZE: 15,
  getOperationsPedidosPage: jest.fn(),
}));
// La lista de la pantalla: dos pedidos con números parecidos (VT-1 y VT-10).
jest.mock("@/hooks/useOperationsPedidos", () => ({
  OPERATIONS_PEDIDOS_QUERY_KEY: "operations-pedidos",
  useOperationsPedidos: () => ({
    data: {
      data: [
        { id: "o-1", orderNumber: "VT-1", status: "ASIGNADO_A_GUIA", stockState: null, customer: { fullName: "Ana" } },
        { id: "o-10", orderNumber: "VT-10", status: "ASIGNADO_A_GUIA", stockState: null, customer: { fullName: "Beto" } },
      ],
      totalPages: 1,
      counts: { enCamino: 2, preparados: 0 },
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));
// La cámara real no existe en jest: este botón hace de "lector que leyó este código".
jest.mock("@/components/almacen/CameraScanner", () => ({
  __esModule: true,
  default: ({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) => (
    <div data-testid="camera-scanner">
      {["VT-10", "vt-10 ", "https://landing.test/rastreo/VT-10?x=1", "VT-1", "ZZ-999", "VT-5", "VT-8"].map((code) => (
        <button key={code} type="button" onClick={() => onCode(code)}>
          leer [{code}]
        </button>
      ))}
      <button type="button" onClick={onClose}>
        Cerrar cámara
      </button>
    </div>
  ),
}));
jest.mock("@/components/picking/PickingPanel", () => ({
  __esModule: true,
  default: ({ orderNumber }: { orderNumber: string }) => <div data-testid="picking-panel">picking de {orderNumber}</div>,
}));

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => value });
}

type Row = { id: string; orderNumber: string; status: string };
const emptyPage = { data: [] as Row[], total: 0, page: 1, totalPages: 1, window: { days: 30, from: null, to: null, explicit: false } };

/** El backend de verdad busca "contiene": VT-1 devuelve también VT-10, VT-11… */
function serverWith(byTab: Record<string, Row[]>) {
  jest.mocked(getOperationsPedidosPage).mockImplementation(async (_stores, query) => {
    const search = String(query.filters.search ?? "").toUpperCase();
    const data = (byTab[query.tab] ?? []).filter((row) => row.orderNumber.toUpperCase().includes(search));
    return { ...emptyPage, data, total: data.length } as never;
  });
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <WarehouseQueueProvider>
        <MobilePickingScreen />
      </WarehouseQueueProvider>
    </QueryClientProvider>,
  );
}

async function openCamera(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Escanear etiqueta con la cámara" }));
  expect(await screen.findByTestId("camera-scanner")).toBeInTheDocument();
}

beforeEach(() => {
  jest.clearAllMocks();
  setOnline(true);
  serverWith({
    "en-camino": [
      { id: "o-1", orderNumber: "VT-1", status: "ASIGNADO_A_GUIA" },
      { id: "o-10", orderNumber: "VT-10", status: "ASIGNADO_A_GUIA" },
    ],
    despachados: [{ id: "o-5", orderNumber: "VT-5", status: "DESPACHADO" }],
    historial: [{ id: "o-8", orderNumber: "VT-8", status: "ENTREGADO" }],
  });
});

afterEach(() => setOnline(true));

describe("Picking › escanear etiqueta", () => {
  it("el botón de cámara está junto al buscador y la cámara se abre y se cierra", async () => {
    const user = userEvent.setup();
    setup();
    expect(await screen.findByLabelText("Buscar pedido")).toBeInTheDocument();
    expect(screen.queryByTestId("camera-scanner")).not.toBeInTheDocument();
    await openCamera(user);
    await user.click(screen.getByRole("button", { name: "Cerrar cámara" }));
    expect(screen.queryByTestId("camera-scanner")).not.toBeInTheDocument();
  });

  it("el código de barras de la etiqueta abre el pedido exacto (VT-10, no VT-1)", async () => {
    const user = userEvent.setup();
    setup();
    await openCamera(user);
    await user.click(screen.getByRole("button", { name: "leer [VT-10]" }));
    expect(await screen.findByText("picking de VT-10")).toBeInTheDocument();
    expect(scanFeedback).toHaveBeenCalledWith("ok");
    expect(screen.queryByTestId("camera-scanner")).not.toBeInTheDocument();
  });

  it("acepta minúsculas y espacios, y el QR con el link de rastreo", async () => {
    const user = userEvent.setup();
    setup();
    await openCamera(user);
    await user.click(screen.getByRole("button", { name: "leer [vt-10 ]" }));
    expect(await screen.findByText("picking de VT-10")).toBeInTheDocument();
  });

  it("el QR de la etiqueta (link de rastreo) abre el mismo pedido", async () => {
    const user = userEvent.setup();
    setup();
    await openCamera(user);
    await user.click(screen.getByRole("button", { name: "leer [https://landing.test/rastreo/VT-10?x=1]" }));
    expect(await screen.findByText("picking de VT-10")).toBeInTheDocument();
  });

  it("VT-1 abre VT-1 aunque la búsqueda del servidor también devuelva VT-10", async () => {
    const user = userEvent.setup();
    setup();
    await openCamera(user);
    await user.click(screen.getByRole("button", { name: "leer [VT-1]" }));
    expect(await screen.findByText("picking de VT-1")).toBeInTheDocument();
  });

  it("un código desconocido avisa claro y deja la cámara abierta para reintentar", async () => {
    const user = userEvent.setup();
    setup();
    await openCamera(user);
    await user.click(screen.getByRole("button", { name: "leer [ZZ-999]" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No encontré un pedido con el código ZZ-999");
    expect(scanFeedback).toHaveBeenCalledWith("error");
    expect(screen.getByTestId("camera-scanner")).toBeInTheDocument();
    expect(screen.queryByTestId("picking-panel")).not.toBeInTheDocument();
  });

  it("un pedido ya despachado o entregado dice en qué estado está y no se abre", async () => {
    const user = userEvent.setup();
    setup();
    await openCamera(user);
    await user.click(screen.getByRole("button", { name: "leer [VT-5]" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/VT-5.*ya no se prepara desde Picking/);
    await user.click(screen.getByRole("button", { name: "leer [VT-8]" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/VT-8.*ya no se prepara desde Picking/));
    expect(screen.queryByTestId("picking-panel")).not.toBeInTheDocument();
  });

  it("un error de red avisa y no abre ningún pedido", async () => {
    const user = userEvent.setup();
    jest.mocked(getOperationsPedidosPage).mockRejectedValue(Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" }));
    setup();
    await openCamera(user);
    await user.click(screen.getByRole("button", { name: "leer [VT-10]" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo buscar el pedido");
    expect(screen.queryByTestId("picking-panel")).not.toBeInTheDocument();
  });

  it("sin señal busca en la lista descargada: lo que está se abre, lo que no avisa", async () => {
    const user = userEvent.setup();
    setup();
    // Con señal la lista se guarda en el celular (vale para la lista de En camino).
    await screen.findByLabelText("Buscar pedido");
    await waitFor(() => expect(screen.getByRole("button", { name: "Abrir picking de VT-10" })).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 50));
    setOnline(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    await screen.findByText(/Sin señal/);
    await openCamera(user);
    await user.click(screen.getByRole("button", { name: "leer [ZZ-999]" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sin señal: el pedido ZZ-999 no está en la lista descargada");
    expect(getOperationsPedidosPage).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "leer [VT-10]" }));
    expect(await screen.findByText("picking de VT-10")).toBeInTheDocument();
  });
});
