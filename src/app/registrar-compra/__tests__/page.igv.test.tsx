import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axiosAuth from "@/lib/axiosAuth";
import { createTrackedPurchase } from "@/services/inventoryTrackingService";
import RegistrarCompraPage from "../page";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { company: { id: "company-a" }, user: { id: "user-a", email: "owner@example.com" }, accessToken: "token" },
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
    <select value={value ?? ""} onChange={(event) => onValueChange(event.target.value)} disabled={disabled}>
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
const variants = [
  {
    variantId: "v1",
    inventoryItemId: "i1",
    productName: "Tablet",
    sku: "TAB1",
    trackingMode: "NONE",
    attributes: {},
    priceBase: 100,
    priceVta: 200,
    physicalStock: 0,
    availableStock: 0,
  },
];

function mockApi(igvAffected: boolean) {
  apiGet.mockImplementation(async (url) => {
    const path = String(url);
    if (path.includes("/inventory-rules")) {
      return { data: { releaseAfterDays: null, pickingRequired: false, igvAffected, allowPurchaseToCourier: false } };
    }
    if (path.includes("/suppliers/company/")) return { data: [{ id: "s1", name: "Proveedor A", isActive: true }] };
    return { data: { data: variants, meta: { total: 1, totalPages: 1 } } };
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  sessionStorage.clear();
  let uuid = 0;
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: jest.fn(() => `uuid-${++uuid}`),
  });
});

async function fillCart() {
  const option = await screen.findByRole("option", { name: "Proveedor A" });
  fireEvent.change(option.closest("select")!, { target: { value: "s1" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar Productos" }));
  await screen.findByText("Tablet");
  const row = screen.getByText("Tablet").closest("tr")!;
  fireEvent.click(within(row).getByRole("button", { name: "Agregar" }));
}

const costInput = () => screen.getByLabelText(/Costo unitario de Tablet/) as HTMLInputElement;

it("por defecto los precios son SIN IGV: suma el 18 % al total y manda pricesIncludeIgv=false", async () => {
  mockApi(true);
  create.mockResolvedValue({ id: "purchase" });
  render(<RegistrarCompraPage />);
  await fillCart();
  expect(screen.getByRole("radio", { name: "Sin IGV" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Con IGV" })).not.toBeChecked();
  expect(screen.getByText("Los precios que escribes no incluyen IGV: se suma el 18 %")).toBeInTheDocument();
  fireEvent.change(costInput(), { target: { value: "1000" } });
  await waitFor(() => expect(screen.getByTestId("compra-total")).toHaveTextContent(/1,180\.00/));
  expect(screen.getByTestId("compra-subtotal")).toHaveTextContent(/1,000\.00/);
  expect(screen.getByTestId("compra-igv")).toHaveTextContent(/180\.00/);
  fireEvent.click(screen.getByRole("button", { name: "Registrar Compra" }));
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  expect(create.mock.calls[0][0]).toEqual(expect.objectContaining({ pricesIncludeIgv: false }));
});

it("con «Con IGV»: el total es lo escrito y el subtotal sale sin IGV", async () => {
  mockApi(true);
  create.mockResolvedValue({ id: "purchase" });
  render(<RegistrarCompraPage />);
  await fillCart();
  fireEvent.change(costInput(), { target: { value: "118" } });
  fireEvent.click(screen.getByRole("radio", { name: "Con IGV" }));
  expect(screen.getByRole("radio", { name: "Con IGV" })).toBeChecked();
  expect(screen.getByText("Los precios ya incluyen IGV: se separa el 18 %")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByTestId("compra-subtotal")).toHaveTextContent(/100\.00/));
  expect(screen.getByTestId("compra-igv")).toHaveTextContent(/18\.00/);
  expect(screen.getByTestId("compra-total")).toHaveTextContent(/118\.00/);
  fireEvent.click(screen.getByRole("button", { name: "Registrar Compra" }));
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  expect(create.mock.calls[0][0]).toEqual(expect.objectContaining({ pricesIncludeIgv: true }));
});

it("empresa no afecta al IGV: el selector queda fijo en «Sin IGV» y no hay filas de IGV", async () => {
  mockApi(false);
  render(<RegistrarCompraPage />);
  await fillCart();
  await waitFor(() => expect(screen.getByRole("radio", { name: "Con IGV" })).toBeDisabled());
  expect(screen.getByRole("radio", { name: "Sin IGV" })).toBeDisabled();
  expect(screen.getByRole("radio", { name: "Sin IGV" })).toBeChecked();
  expect(screen.getByText(/no está afecta al IGV/)).toBeInTheDocument();
  expect(screen.queryByTestId("compra-igv")).not.toBeInTheDocument();
});

it("costo negativo avisa y no deja registrar; costo 0 avisa pero deja registrar", async () => {
  mockApi(true);
  create.mockResolvedValue({ id: "purchase" });
  render(<RegistrarCompraPage />);
  await fillCart();
  fireEvent.change(costInput(), { target: { value: "-5" } });
  expect(await screen.findByText("El costo no puede ser negativo.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Registrar Compra" })).toBeDisabled();
  fireEvent.change(costInput(), { target: { value: "0" } });
  expect(await screen.findByText("Costo 0: revisa antes de registrar.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Registrar Compra" })).toBeEnabled();
});

describe("costo propuesto al agregar", () => {
  const initial = { priceBase: variants[0].priceBase, priceVta: variants[0].priceVta };
  afterEach(() => Object.assign(variants[0], initial));
  const mockAverage = (averageCost: number | null) =>
    jest.mocked(axiosAuth.post).mockResolvedValue({ data: [{ variantId: "v1", averageCost }] });

  it("propone el costo promedio de Inventario antes que el escrito al crear", async () => {
    mockApi(true);
    mockAverage(40.5);
    render(<RegistrarCompraPage />);
    await fillCart();
    expect(costInput()).toHaveValue(40.5);
  });

  const setIgv = (name: "Con IGV" | "Sin IGV") => fireEvent.click(screen.getByRole("radio", { name }));

  it("al cambiar el selector con la línea puesta, el promedio propuesto se recalcula y así se registra", async () => {
    mockApi(true);
    mockAverage(100);
    create.mockResolvedValue({ id: "purchase" });
    render(<RegistrarCompraPage />);
    await fillCart();
    setIgv("Con IGV");
    await waitFor(() => expect(costInput()).toHaveValue(118));
    setIgv("Sin IGV");
    await waitFor(() => expect(costInput()).toHaveValue(100));
    setIgv("Con IGV");
    await waitFor(() => expect(costInput()).toHaveValue(118));
    fireEvent.click(screen.getByRole("button", { name: "Registrar Compra" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({ pricesIncludeIgv: true, items: [{ unitCost: 118 }] });
  });

  it("agregada con «Con IGV» ya elegido, propone el promedio con el IGV sumado", async () => {
    mockApi(true);
    mockAverage(100);
    render(<RegistrarCompraPage />);
    await fillCart();
    setIgv("Con IGV");
    fireEvent.click(screen.getByRole("button", { name: "Quitar Tablet" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    // El carrito vacío esconde el selector, pero la elección se conserva.
    expect(costInput()).toHaveValue(118);
  });

  it("un costo escrito a mano no cambia con el selector, aunque sea igual al propuesto", async () => {
    mockApi(true);
    mockAverage(100);
    render(<RegistrarCompraPage />);
    await fillCart();
    fireEvent.change(costInput(), { target: { value: "90" } });
    fireEvent.change(costInput(), { target: { value: "100" } });
    setIgv("Con IGV");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Con IGV" })).toBeChecked());
    expect(costInput()).toHaveValue(100);
  });

  it("un costo puesto con el costo masivo tampoco cambia", async () => {
    mockApi(true);
    mockAverage(100);
    render(<RegistrarCompraPage />);
    await fillCart();
    fireEvent.click(screen.getByLabelText(/Seleccionar todas/));
    fireEvent.change(screen.getByLabelText("Precio por unidad para todas"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: /Aplicar/ }));
    expect(costInput()).toHaveValue(50);
    setIgv("Con IGV");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Con IGV" })).toBeChecked());
    expect(costInput()).toHaveValue(50);
  });

  it("el costo escrito al crear (no se sabe si incluye IGV) no se convierte", async () => {
    mockApi(true);
    mockAverage(null);
    render(<RegistrarCompraPage />);
    await fillCart();
    expect(costInput()).toHaveValue(100);
    setIgv("Con IGV");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Con IGV" })).toBeChecked());
    expect(costInput()).toHaveValue(100);
  });

  it.each([
    ["sin costo escrito (Shopify)", { priceBase: 0, priceVta: 79 }],
    ["con el precio de venta copiado como costo", { priceBase: 79, priceVta: 79 }],
  ])("%s y sin promedio: deja el costo vacío y no deja registrar hasta escribirlo", async (_caso, prices) => {
    Object.assign(variants[0], prices);
    mockApi(true);
    mockAverage(null);
    create.mockResolvedValue({ id: "purchase" });
    render(<RegistrarCompraPage />);
    await fillCart();
    expect(costInput()).toHaveValue(null);
    expect(screen.getByText("Falta el costo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar Compra" })).toBeDisabled();
    fireEvent.change(costInput(), { target: { value: "35" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar Compra" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0].items[0]).toHaveProperty("unitCost", 35);
  });
});
