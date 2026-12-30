/**
 * «Mismo precio para todas»: con 2 o más variantes, un precio de venta o un costo se copia a todas de una vez.
 * El costo solo lo ven Administrador y Operaciones (igual que el campo de cada variante).
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import ProductCreateForm from "../create-product";
import axiosAuth from "@/lib/axiosAuth";

let mockRole = "ADMINISTRADOR";
// La pregunta del IGV se prueba en create-product.costs; acá no hace falta.
jest.mock("@/components/products/InitialCostIgv", () => ({ InitialCostIgv: () => null, InventoryCostHint: () => null }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { company: { id: "company-a" }, user: { id: "user-a", role: mockRole, permissions: [] }, accessToken: "token" },
  }),
}));
jest.mock("@/hooks/useCatalogCategories", () => ({ useCatalogCategories: () => ({ tree: [], isLoading: false, error: null }) }));
jest.mock("@/hooks/useBusinessInventories", () => {
  const inventories = [{ id: "warehouse", name: "Central", storeId: "store" }];
  return { useBusinessInventories: () => ({ inventories }) };
});
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
jest.mock("@/components/products/BrandSelect", () => ({ __esModule: true, default: () => null }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }));
jest.mock("@/services/uploadService", () => ({ uploadImage: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/components/ui/select", () => ({
  Select: ({ children, value, onValueChange, disabled }: { children: React.ReactNode; value: string; onValueChange: (v: string) => void; disabled?: boolean }) => (
    <select value={value ?? ""} onChange={(e) => onValueChange(e.target.value)} disabled={disabled}>
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ children, value }: { children: React.ReactNode; value: string }) => <option value={value}>{children}</option>,
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = "ADMINISTRADOR";
  jest.mocked(axiosAuth.get).mockImplementation(async (url) => ({
    data: String(url).endsWith("/categories")
      ? [{ id: "category", name: "Categoría A" }]
      : String(url).includes("/subcategories/category/")
        ? [{ id: "subcategory", name: "Subcategoría A" }]
        : String(url).endsWith("/subcategories/subcategory")
          ? { defaultAttributes: [] }
          : [],
  }));
  jest.mocked(axiosAuth.post).mockResolvedValue({ data: { productId: "product" } });
});

async function buildVariants(values: string) {
  render(<ProductCreateForm />);
  const category = await screen.findByRole("option", { name: "Categoría A" });
  fireEvent.change(category.closest("select")!, { target: { value: "category" } });
  const subcategory = await screen.findByRole("option", { name: "Subcategoría A" });
  fireEvent.change(subcategory.closest("select")!, { target: { value: "subcategory" } });
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Casaca" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar atributo" }));
  fireEvent.change(screen.getByText("Nombre del atributo").parentElement!.querySelector("input")!, { target: { value: "Talla" } });
  fireEvent.change(screen.getByPlaceholderText("Ej: S, M, L, XL"), { target: { value: values } });
  fireEvent.click(screen.getByRole("button", { name: "Generar variantes" }));
}

const values = (label: string) => screen.getAllByLabelText(label).map((input) => (input as HTMLInputElement).value);

function applySale(price: string) {
  fireEvent.change(screen.getByLabelText("Precio venta para todas"), { target: { value: price } });
  fireEvent.click(screen.getByRole("button", { name: "Aplicar precio venta a todas" }));
}

function applyCost(price: string) {
  fireEvent.change(screen.getByLabelText("Precio base para todas"), { target: { value: price } });
  fireEvent.click(screen.getByRole("button", { name: "Aplicar precio base a todas" }));
}

it("copia el precio de venta a todas las variantes", async () => {
  await buildVariants("S, M, L");
  applySale("89,90");
  expect(values("Precio venta")).toEqual(["89.9", "89.9", "89.9"]);
  expect(values("Precio base")).toEqual(["", "", ""]);
  expect(toast.success).toHaveBeenCalledWith("Precio venta S/ 89.90 aplicado a las 3 variantes.");
});

it("copia el costo y se crea el producto con los dos precios en todas", async () => {
  await buildVariants("S, M, L");
  applyCost("40");
  applySale("89.90");
  expect(values("Precio base")).toEqual(["40", "40", "40"]);
  fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
  await waitFor(() => expect(axiosAuth.post).toHaveBeenCalledTimes(1));
  const payload = jest.mocked(axiosAuth.post).mock.calls[0][1] as { variants: { priceBase: number; priceVta: number }[] };
  expect(payload.variants.map((v) => [v.priceBase, v.priceVta])).toEqual([
    [40, 89.9],
    [40, 89.9],
    [40, 89.9],
  ]);
});

it("después se puede cambiar una variante a mano", async () => {
  await buildVariants("S, M, XL");
  applyCost("40");
  applySale("80");
  fireEvent.change(screen.getAllByLabelText("Precio venta")[2], { target: { value: "95" } });
  fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
  await waitFor(() => expect(axiosAuth.post).toHaveBeenCalledTimes(1));
  const payload = jest.mocked(axiosAuth.post).mock.calls[0][1] as { variants: { priceVta: number }[] };
  expect(payload.variants.map((v) => v.priceVta)).toEqual([80, 80, 95]);
});

it("Enter en el campo aplica el precio y no crea el producto", async () => {
  await buildVariants("S, M");
  const field = screen.getByLabelText("Precio venta para todas");
  fireEvent.change(field, { target: { value: "50" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(values("Precio venta")).toEqual(["50", "50"]);
  expect(axiosAuth.post).not.toHaveBeenCalled();
});

it.each([[""], ["0"], ["12.345"], ["abc"]])("rechaza %p y no cambia nada", async (price) => {
  await buildVariants("S, M");
  applySale("30");
  jest.mocked(toast.success).mockClear();
  applySale(price);
  expect(toast.error).toHaveBeenCalledWith("Escribe un precio mayor a 0, con hasta 2 decimales.");
  expect(toast.success).not.toHaveBeenCalled();
  expect(values("Precio venta")).toEqual(["30", "30"]);
});

it("con una sola variante no aparece", async () => {
  await buildVariants("Única");
  expect(screen.queryByText("Mismo precio para todas")).not.toBeInTheDocument();
});

it("quien no ve costos solo puede copiar el precio de venta", async () => {
  mockRole = "VENTAS";
  await buildVariants("S, M");
  expect(screen.queryByLabelText("Precio base para todas")).not.toBeInTheDocument();
  applySale("45");
  expect(values("Precio venta")).toEqual(["45", "45"]);
});
