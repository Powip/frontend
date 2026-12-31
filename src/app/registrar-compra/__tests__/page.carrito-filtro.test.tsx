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
const COLORS = ["Purple", "Blue", "Starlight"];
const SIZES = ["128 GB", "256 GB", "512 GB", "1 TB"];
const variants = COLORS.flatMap((color, c) =>
  SIZES.map((size, s) => {
    const n = c * SIZES.length + s + 1;
    return {
      variantId: `v${n}`,
      inventoryItemId: `i${n}`,
      productName: "iPad Air 11",
      sku: `IPAD-${n}`,
      brandName: "Apple",
      trackingMode: "NONE",
      attributes: { Color: color, Capacidad: size },
      priceBase: 2000,
      priceVta: 3000,
      physicalStock: 0,
      availableStock: 0,
    };
  }),
);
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
      : { data: variants, meta: { total: variants.length, totalPages: 1 } },
  }));
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: jest.fn(() => `uuid-${++uuid}`),
  });
});

async function fillCart() {
  const option = await screen.findByRole("option", { name: "Proveedor A" });
  fireEvent.change(option.closest("select")!, { target: { value: "s1" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar Productos" }));
  await screen.findAllByText("IPAD-1");
  for (const variant of variants) {
    const row = screen.getAllByText(variant.sku)[0].closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: "Agregar" }));
  }
}


it("filtra el carrito por palabras sueltas, elige las que se ven y «Quitar elegidas» solo quita esas", async () => {
  render(<RegistrarCompraPage />);
  await fillCart();
  expect(screen.getByText("0 de 12 elegidas")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Filtrar el carrito"), { target: { value: "128 apple" } });
  expect(screen.getByText("0 de 12 elegidas · se ven 3")).toBeInTheDocument();

  fireEvent.click(screen.getByLabelText("Seleccionar todas las líneas"));
  expect(screen.getByText("3 de 12 elegidas · se ven 3")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Quitar elegidas \(3\)/ }));

  fireEvent.change(screen.getByLabelText("Filtrar el carrito"), { target: { value: "" } });
  expect(screen.getByText("0 de 9 elegidas")).toBeInTheDocument();
  expect(screen.getAllByLabelText(/^Cantidad de/)).toHaveLength(9);
  // Ninguna de las quitadas era de 128 GB.
  fireEvent.change(screen.getByLabelText("Filtrar el carrito"), { target: { value: "128" } });
  expect(screen.getByText("0 de 9 elegidas · se ven 0")).toBeInTheDocument();
});

it("lo elegido pero oculto por el filtro no se quita ni cuenta", async () => {
  render(<RegistrarCompraPage />);
  await fillCart();
  fireEvent.click(screen.getByLabelText("Seleccionar todas las líneas"));
  expect(screen.getByText("12 de 12 elegidas")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Filtrar el carrito"), { target: { value: "purple 1 tb" } });
  expect(screen.getByText("1 de 12 elegidas · se ven 1")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Quitar elegidas \(1\)/ }));
  fireEvent.change(screen.getByLabelText("Filtrar el carrito"), { target: { value: "" } });
  expect(screen.getByText("11 de 11 elegidas")).toBeInTheDocument();
});

it("sin coincidencias avisa y no deja quitar nada", async () => {
  render(<RegistrarCompraPage />);
  await fillCart();
  fireEvent.change(screen.getByLabelText("Filtrar el carrito"), { target: { value: "samsung" } });
  expect(screen.getByText(/Ninguna línea del carrito coincide con «samsung»/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Quitar elegidas/ })).toBeDisabled();
});
