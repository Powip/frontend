import { fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { toast } from "sonner";
import QuotationForm from "@/components/quotations/QuotationForm";
import axiosAuth from "@/lib/axiosAuth";
import { createQuotation, getQuotationCatalog, getQuotationInventories } from "@/services/quotationService";
import type { BundlePack } from "@/interfaces/IPack";

jest.setTimeout(15000);

const mockPack: BundlePack = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", type: "BUNDLE", name: "Kit 300 g", active: true, channels: [], schemaVersion: 2,
  items: [
    { productId: "product-complement", productKey: "Complemento", productName: "Complemento", variantId: "complement", price: 20 },
    { productId: "product-supplement", productKey: "Suplemento anterior", productName: "Suplemento anterior", variantId: "supplement-300", sku: "SKU-ANTIGUO", attributes: { Tamaño: "300 g" }, price: 99 },
  ],
  packPrice: 100, shared: true, synced: false,
};
jest.mock("@/contexts/PacksContext", () => ({ usePacks: () => ({ packs: [mockPack] }) }));
// FEAT-24 H9: los regalos los evalúa el backend con react-query; acá no se renderiza su proveedor.
jest.mock("@/hooks/usePromoGifts", () => ({ usePromoGifts: () => ({ gifts: [], loading: false, failed: false }) }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn() } }));
jest.mock("@/services/quotationService", () => ({
  createQuotation: jest.fn(), updateQuotation: jest.fn(), getQuotationCatalog: jest.fn(), getQuotationInventories: jest.fn(), searchQuotationCustomers: jest.fn(), uploadQuotationLineImage: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const complement = { productVariantId: "complement", name: "Complemento", sku: "COMP", unitPrice: 20, stockAvailable: 10 };
const small = { productVariantId: "supplement-150", name: "Suplemento actual", sku: "SUP-150", variant: "150 g", unitPrice: 49, stockAvailable: 100 };
const large = { productVariantId: "supplement-300", name: "Suplemento actual", sku: "SUP-300", variant: "300 g", unitPrice: 99, stockAvailable: 2 };

beforeAll(() => {
  Object.defineProperty(crypto, "randomUUID", { configurable: true, value: () => `line-${Math.random()}` });
});
beforeEach(() => {
  jest.resetAllMocks();
  (axiosAuth.get as jest.Mock).mockResolvedValue({ data: {
    id: "supplement-300", sku: "SUP-300", isActive: true, product: { name: "Suplemento actual", status: true },
  } });
  (getQuotationInventories as jest.Mock).mockResolvedValue([{ id: "inventory-fixture", name: "Principal", isActive: true }]);
  (getQuotationCatalog as jest.Mock).mockResolvedValue([complement, small, large]);
  (createQuotation as jest.Mock).mockResolvedValue({ id: "quotation-created" });
});

async function startBundle() {
  render(<QuotationForm storeId="store-fixture" onClose={jest.fn()} onSaved={jest.fn()} />);
  fireEvent.change(screen.getByLabelText("Nombre completo *"), { target: { value: "Cliente FICTICIO" } });
  fireEvent.change(screen.getByLabelText("Teléfono *"), { target: { value: "900000000" } });
  // The search groups variants: open the product, then add it.
  fireEvent.click(await screen.findByRole("button", { name: /^Complemento/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Agregar" }));
  fireEvent.click(await screen.findByRole("button", { name: /\+ Suplemento anterior · 300 g/ }));
}

test("quotation autofill uses exact 300 g after rename, applies bundle and saves that variant", async () => {
  await startBundle();
  const apply = await screen.findByRole("button", { name: "Aplicar bundle" });
  expect(createQuotation).not.toHaveBeenCalled();
  fireEvent.click(apply);
  expect(createQuotation).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Guardar cotización" }));
  await waitFor(() => expect(createQuotation).toHaveBeenCalledTimes(1));
  const payload = (createQuotation as jest.Mock).mock.calls[0][0];
  // The bundle is one combo line at the pack price; its components keep the exact 300 g variant.
  expect(payload.lines).toEqual([
    expect.objectContaining({ kind: "COMBO", name: "Kit 300 g", isPack: true, quantity: 1, unitPrice: 100 }),
  ]);
  expect(payload.lines[0].components).toEqual([
    { productVariantId: "complement", name: "Complemento", quantity: 1 },
    { productVariantId: "supplement-300", name: "Suplemento actual", quantity: 1 },
  ]);
  expect(getQuotationCatalog).toHaveBeenCalledWith({ storeId: "store-fixture", inventoryId: "inventory-fixture", search: "SUP-300" }, undefined);
});

test.each(["missing", "out-of-stock"])("quotation refuses %s exact 300 g without replacing it with 150 g", async (reason) => {
  (getQuotationCatalog as jest.Mock).mockImplementation(({ search }) => Promise.resolve(
    search === "SUP-300"
      ? reason === "missing" ? [small] : [{ ...large, stockAvailable: 0 }, small]
      : [complement, small, large],
  ));
  await startBundle();
  await waitFor(() => expect(toast.error).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: "Aplicar bundle" })).not.toBeInTheDocument();
  expect(screen.getAllByLabelText("Cantidad")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Guardar cotización" }));
  await waitFor(() => expect(createQuotation).toHaveBeenCalledTimes(1));
  expect((createQuotation as jest.Mock).mock.calls[0][0].lines).toEqual([
    expect.objectContaining({ productVariantId: "complement" }),
  ]);
});

// QuotationForm reads the gift promotions with React Query.
jest.mock("@/services/promotionsService", () => ({ listPromotions: async () => [] }));
function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(ui, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}
