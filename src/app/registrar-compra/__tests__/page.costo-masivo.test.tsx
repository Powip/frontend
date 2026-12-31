import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axiosAuth from "@/lib/axiosAuth";
import { createTrackedPurchase, getTrackedPurchase } from "@/services/inventoryTrackingService";
import RegistrarCompraPage from "../page";

const mockPush = jest.fn();
const mockRouter = { push: mockPush };
let mockParams = new URLSearchParams();
let mockCompany = "company-a";
jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => mockParams,
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: {
      company: { id: mockCompany },
      user: { id: "user-a", email: "owner@example.com" },
      accessToken: "token",
    },
  }),
}));
jest.mock("@/hooks/useBusinessInventories", () => {
  const inventories = [{ id: "warehouse-a", name: "Central", storeId: "store-a" }];
  return { useBusinessInventories: () => ({ inventories, isPending: false, isError: false }) };
});
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));
jest.mock("@/services/inventoryTrackingService", () => ({
  ...jest.requireActual("@/services/inventoryTrackingService"),
  createTrackedPurchase: jest.fn(),
  getTrackedPurchase: jest.fn(),
}));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() },
}));
jest.mock("@/components/ui/select", () => ({
  Select: ({
    children,
    value,
    onValueChange,
    disabled,
  }: {
    children: React.ReactNode;
    value: string;
    onValueChange: (value: string) => void;
    disabled?: boolean;
  }) => (
    <select
      value={value ?? ""}
      onChange={(event) => onValueChange(event.target.value)}
      disabled={disabled}
    >
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ children, value }: { children: React.ReactNode; value: string }) => (
    <option value={value}>{children}</option>
  ),
}));

const apiGet = jest.mocked(axiosAuth.get);
const create = jest.mocked(createTrackedPurchase);
const variants = Array.from({ length: 12 }, (_, i) => ({
  variantId: `v${i + 1}`,
  inventoryItemId: `i${i + 1}`,
  productName: `Vestido ${i + 1}`,
  sku: `SKU${i + 1}`,
  trackingMode: "NONE",
  attributes: {},
  priceVta: 25,
  physicalStock: 0,
  availableStock: 0,
}));
let uuid = 0;
beforeEach(() => {
  jest.resetAllMocks();
  mockParams = new URLSearchParams();
  mockCompany = "company-a";
  sessionStorage.clear();
  uuid = 0;
  apiGet.mockImplementation(async (url) => ({
    data: String(url).includes("/suppliers/company/")
      ? [{ id: "s1", name: "Proveedor A", isActive: true }]
      : { data: variants, meta: { total: 12, totalPages: 1 } },
  }));
  // El costo propuesto sale del promedio de Inventario.
  jest.mocked(axiosAuth.post).mockResolvedValue({ data: variants.map(({ variantId }) => ({ variantId, averageCost: 10 })) });
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: jest.fn(() => `uuid-${++uuid}`),
  });
});

async function fillCart() {
  const option = await screen.findByRole("option", { name: "Proveedor A" });
  fireEvent.change(option.closest("select")!, { target: { value: "s1" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar Productos" }));
  await screen.findByText("Vestido 1");
  for (let i = 1; i <= 12; i++) {
    const row = screen.getByText(`Vestido ${i}`).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: "Agregar" }));
  }
}

const rowCost = (n: number) => {
  const row = screen.getByText(`Vestido ${n}`, { selector: "p" }).closest("tr")!;
  return within(row).getAllByRole("spinbutton")[1] as HTMLInputElement;
};

it("aplica un mismo costo a las líneas elegidas, luego a todas, y se puede corregir a mano", async () => {
  create.mockResolvedValue({ id: "purchase" });
  render(<RegistrarCompraPage />);
  await fillCart();
  const bulk = screen.getByLabelText("Precio por unidad para todas");
  const apply = () => screen.getByRole("button", { name: /^Aplicar a/ });
  expect(apply()).toBeDisabled();

  for (const n of [1, 3, 5, 7, 9]) fireEvent.click(screen.getByLabelText(`Elegir Vestido ${n}`));
  expect(screen.getByText("5 de 12 elegidas")).toBeInTheDocument();
  fireEvent.change(bulk, { target: { value: "44.25" } });
  fireEvent.click(apply());
  for (const n of [1, 3, 5, 7, 9]) expect(rowCost(n)).toHaveValue(44.25);
  for (const n of [2, 4, 6, 8, 10, 11, 12]) expect(rowCost(n)).toHaveValue(10);
  // 5 × 44.25 + 7 × 10 = 291.25
  expect(screen.getAllByText("S/ 291.25").length).toBeGreaterThan(0);

  fireEvent.click(screen.getByLabelText("Seleccionar todas las líneas"));
  expect(screen.getByText("12 de 12 elegidas")).toBeInTheDocument();
  fireEvent.click(apply());
  for (let n = 1; n <= 12; n++) expect(rowCost(n)).toHaveValue(44.25);
  expect(screen.getAllByText("S/ 531.00").length).toBeGreaterThan(0);

  fireEvent.change(rowCost(4), { target: { value: "50" } });
  expect(rowCost(4)).toHaveValue(50);
  expect(rowCost(5)).toHaveValue(44.25);

  fireEvent.click(screen.getByRole("button", { name: "Registrar Compra" }));
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  const items = create.mock.calls[0][0].items as { variantId: string; unitCost: number }[];
  expect(items).toHaveLength(12);
  expect(items.find((i) => i.variantId === "v4")!.unitCost).toBe(50);
  expect(items.find((i) => i.variantId === "v1")!.unitCost).toBe(44.25);
});

it("rechaza costos inválidos y no cambia nada sin líneas elegidas; quitar una línea la saca de la elección", async () => {
  render(<RegistrarCompraPage />);
  await fillCart();
  const bulk = screen.getByLabelText("Precio por unidad para todas");
  fireEvent.change(bulk, { target: { value: "-5" } });
  fireEvent.click(screen.getByLabelText("Elegir Vestido 1"));
  fireEvent.click(screen.getByRole("button", { name: /^Aplicar a/ }));
  expect(rowCost(1)).toHaveValue(10);
  fireEvent.click(screen.getByRole("button", { name: "Quitar Vestido 1" }));
  expect(screen.getByText("0 de 11 elegidas")).toBeInTheDocument();
  fireEvent.change(bulk, { target: { value: "0" } });
  fireEvent.click(screen.getByLabelText("Elegir Vestido 2"));
  fireEvent.click(screen.getByRole("button", { name: /^Aplicar a/ }));
  expect(rowCost(2)).toHaveValue(0);
  expect(rowCost(3)).toHaveValue(10);
});
