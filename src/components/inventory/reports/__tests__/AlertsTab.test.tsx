import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AlertsTab from "../AlertsTab";
import { InventoryAlertsBadge } from "../InventoryAlertsBadge";
import { getInventoryAlerts, type InventoryAlerts } from "@/services/inventoryReportsService";
import { resolveOrderNumbers } from "@/services/orderNumbersService";

import { retryOrderStock } from "@/services/orderStockService";

// FEAT-24 H10-D8 — Alertas: contador, lista por tipo y enlace a la pantalla que la resuelve.

jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", company: { id: "c1" }, user: { id: "u1", role: "VENTAS" } } }) }));
jest.mock("@/services/inventoryReportsService", () => ({ getInventoryAlerts: jest.fn() }));
jest.mock("@/services/orderStockService", () => ({ retryOrderStock: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/orderNumbersService", () => ({ resolveOrderNumbers: jest.fn() }));
jest.mock("@/hooks/useCompanyWarehouses", () => ({ useCompanyWarehouses: () => ({ warehouses: [], nameOf: (id: string) => ({ w1: "Central", w2: "Olva" })[id] ?? "Almacén" }) }));
// FEAT-24 H5-L: «Vencimiento en dinero» tiene su propio test.
jest.mock("@/components/lots/ExpiryValueSection", () => ({ __esModule: true, default: () => null }));
jest.mock("@/services/variantCodesService", () => ({ fetchVariantsByIds: jest.fn().mockResolvedValue([]) }));

const DATA: InventoryAlerts = {
  generatedAt: "2026-11-18T15:00:00Z",
  total: 4,
  alerts: [
    { type: "bajo_minimo", enabled: true, count: 1, items: [{ inventoryId: "w1", inventoryName: "Central", variantId: "v1", physical: 0, reserved: 0, available: 0, minStock: 5, outOfStock: true, productName: "Polo", sku: "POL-M", attributes: { Talla: "M" } }] },
    { type: "sin_stock_con_pedidos", enabled: true, count: 1, items: [{ orderId: "o1", inventoryId: "w2", since: null, ageDays: 2, lines: [{ variantId: "v1", quantity: 1 }] }] },
    { type: "sku_por_vincular", enabled: true, count: 2, items: [] },
    { type: "lotes_por_vencer", enabled: false, dependsOn: "H5", count: 0, items: [] },
  ],
};

function renderWith(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getInventoryAlerts).mockResolvedValue(DATA);
  jest.mocked(resolveOrderNumbers).mockResolvedValue({ o1: "ORD-150300" });
});

it("lista cada alerta con su tipo, detalle y el enlace que la resuelve", async () => {
  renderWith(<AlertsTab />);
  const items = await screen.findAllByRole("listitem");
  expect(items).toHaveLength(3);
  // Lo urgente (rojo) va primero.
  expect(await within(items[0]).findByText("ORD-150300 en Olva espera 1 und hace 2 días.")).toBeInTheDocument();
  expect(within(items[1]).getByText(/Agotado/)).toBeInTheDocument();
  expect(within(items[1]).getByRole("link", { name: "Crear compra" })).toHaveAttribute("href", "/compras");
  expect(within(items[0]).getByRole("link", { name: "Gestionar" })).toHaveAttribute("href", "/inventario/pedidos-sin-stock");
  expect(within(items[2]).getByRole("link", { name: "Vincular" })).toHaveAttribute("href", "/inventario/unificacion");
  expect(screen.getByText(/^4 alertas/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "SKU por vincular 2" })).toBeInTheDocument();
  expect(screen.getByText(/Llegan con próximas versiones: Lotes por vencer/)).toBeInTheDocument();
  expect(getInventoryAlerts).toHaveBeenCalledWith(20, expect.anything());
  expect(resolveOrderNumbers).toHaveBeenCalledWith(["o1"]);
});

it("sin alertas lo dice", async () => {
  jest.mocked(getInventoryAlerts).mockResolvedValue({ generatedAt: "2026-11-18T15:00:00Z", total: 0, alerts: [] });
  renderWith(<AlertsTab />);
  expect(await screen.findByText("No hay alertas. Todo en orden.")).toBeInTheDocument();
});

it("el contador del menú muestra el total y se oculta en cero", async () => {
  const { unmount } = renderWith(<InventoryAlertsBadge />);
  expect(await screen.findByLabelText("4 alertas de inventario")).toHaveTextContent("4");
  unmount();
  jest.mocked(getInventoryAlerts).mockResolvedValue({ generatedAt: "", total: 0, alerts: [] });
  const { container } = renderWith(<InventoryAlertsBadge />);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(container).toBeEmptyDOMElement();
});

it("«Crear compra» de «Bajo mínimo» abre el pedido sugerido con los parámetros de su acción (FEAT-24 H13)", async () => {
  jest.mocked(getInventoryAlerts).mockResolvedValue({
    ...DATA,
    alerts: DATA.alerts.map((alert) => (alert.type === "bajo_minimo" ? { ...alert, action: { type: "suggested_purchase", params: { includeWithoutSales: true } } } : alert)),
  });
  renderWith(<AlertsTab />);
  const items = await screen.findAllByRole("listitem");
  expect(within(items[1]).getByRole("link", { name: "Crear compra" })).toHaveAttribute("href", "/compras/sugerido?includeWithoutSales=true");
});

it("el filtro deja un solo tipo y «Todas» vuelve a mostrar el resto (FEAT-46 T2)", async () => {
  renderWith(<AlertsTab />);
  fireEvent.click(await screen.findByRole("button", { name: "Bajo mínimo 1" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Bajo mínimo 1" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Todas" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
});

it("«Reintentar» manda el pedido trabado y recalcula las alertas (FEAT-46 T2)", async () => {
  jest.mocked(getInventoryAlerts).mockResolvedValue({
    ...DATA,
    alerts: [{ type: "pedidos_trabados", enabled: true, count: 1, items: [{ orderId: "o9", orderNumber: "ORD-9", orderStatus: "ENTREGADO", inventoryId: "w1", since: null, ageDays: 3 }] }],
  });
  jest.mocked(retryOrderStock).mockResolvedValue({ retried: 1 });
  renderWith(<AlertsTab />);
  fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  expect(jest.mocked(retryOrderStock).mock.calls[0][0]).toBe("o9");
  await waitFor(() => expect(getInventoryAlerts).toHaveBeenCalledTimes(2));

  jest.mocked(retryOrderStock).mockRejectedValue({ response: { data: { message: "No tienes permiso para esta acción." } } });
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No tienes permiso para esta acción."));
});
