import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as rtlRender, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { getQuotationInventories, searchQuotationCustomers } from "@/services/quotationService";
import { getQuotationSettings } from "@/services/quotationSettingsService";
import QuotationForm from "../QuotationForm";

jest.mock("@/services/quotationService", () => ({
  createQuotation: jest.fn(),
  updateQuotation: jest.fn(),
  getQuotationCatalog: jest.fn(async () => []),
  getQuotationInventories: jest.fn(),
  searchQuotationCustomers: jest.fn(),
  uploadQuotationLineImage: jest.fn(),
}));
jest.mock("@/services/quotationSettingsService", () => ({ getQuotationSettings: jest.fn() }));
jest.mock("@/services/promotionsService", () => ({ listPromotions: async () => [] }));
jest.mock("@/contexts/PacksContext", () => ({ usePacks: () => ({ packs: [] }) }));
jest.mock("@/hooks/usePromoGifts", () => ({
  usePromoGifts: () => ({ gifts: [], loading: false, failed: false }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

const settings = (layawayAvailable?: boolean) => ({
  storeId: "store-1",
  destinations: [],
  layawayDays: 90,
  version: 0,
  canManage: true,
  ...(layawayAvailable === undefined ? {} : { layawayAvailable }),
});

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(getQuotationInventories)
    .mockResolvedValue([{ id: "warehouse-1", name: "Principal", isActive: true }]);
  jest.mocked(searchQuotationCustomers).mockResolvedValue([]);
});

it("offers layaway when the backend reports it available", async () => {
  jest.mocked(getQuotationSettings).mockResolvedValue(settings(true));
  render(<QuotationForm storeId="store-1" onClose={jest.fn()} onSaved={jest.fn()} />);
  expect(await screen.findByRole("button", { name: "Anticipo (abonos)" })).toBeInTheDocument();
});

it("hides layaway while the lead payments bridge is on", async () => {
  jest.mocked(getQuotationSettings).mockResolvedValue(settings(false));
  render(<QuotationForm storeId="store-1" onClose={jest.fn()} onSaved={jest.fn()} />);
  expect(await screen.findByRole("button", { name: "Con adelanto (COD)" })).toBeInTheDocument();
  await waitFor(() =>
    expect(getQuotationSettings).toHaveBeenCalledWith("store-1", expect.anything()),
  );
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Anticipo (abonos)" })).not.toBeInTheDocument(),
  );
});
