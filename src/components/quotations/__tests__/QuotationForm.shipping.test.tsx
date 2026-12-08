import { fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import QuotationForm from "../QuotationForm";
import {
  createQuotation,
  getQuotationCatalog,
  getQuotationInventories,
  searchQuotationCustomers,
  updateQuotation,
} from "@/services/quotationService";
import type { Quotation } from "@/types/quotations";

jest.mock("@/services/quotationService", () => ({
  createQuotation: jest.fn(),
  updateQuotation: jest.fn(),
  getQuotationCatalog: jest.fn(),
  getQuotationInventories: jest.fn(),
  searchQuotationCustomers: jest.fn(),
  uploadQuotationLineImage: jest.fn(),
}));
jest.mock("@/contexts/PacksContext", () => ({ usePacks: () => ({ packs: [] }) }));
jest.mock("@/hooks/usePromoGifts", () => ({ usePromoGifts: () => ({ gifts: [], loading: false, failed: false }) }));
jest.mock("@/components/registrar-venta/SuggestionsPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const quote = (overrides: Partial<Quotation> = {}): Quotation => ({
  id: "quote-1",
  number: "COT-1",
  storeId: "store-1",
  inventoryId: "warehouse-1",
  customerName: "Ana",
  customerPhone: "999999999",
  status: "PREVENTA",
  paymentType: "COMPLETO",
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
  lines: [{ id: "line-1", productVariantId: "variant-1", name: "Crema", quantity: 2, unitPrice: 50, stockAvailable: 10 }],
  payments: [],
  total: 100,
  pendingBalance: 100,
  approvedDeposit: 0,
  publicToken: "token",
  publicUrl: "/c/token",
  customerConfirmed: false,
  createdAt: new Date().toISOString(),
  ...overrides,
});

function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(ui, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getQuotationInventories).mockResolvedValue([{ id: "warehouse-1", name: "Principal", isActive: true }]);
  jest.mocked(getQuotationCatalog).mockResolvedValue([]);
  jest.mocked(searchQuotationCustomers).mockResolvedValue([]);
  jest.mocked(updateQuotation).mockImplementation(async (_id, payload) => quote({ shippingTotal: payload.shippingTotal }));
  jest.mocked(createQuotation).mockResolvedValue(quote());
});

describe("Cotización › Flete / envío", () => {
  it("se carga en el modal, se suma al total a pagar y se guarda", async () => {
    render(<QuotationForm quotation={quote()} storeId="store-1" onClose={jest.fn()} onSaved={jest.fn()} />);
    const field = await screen.findByLabelText("Flete / envío (S/)");
    expect(field).toHaveValue("");
    expect(screen.queryByTestId("quotation-grand-total")).not.toBeInTheDocument();

    fireEvent.change(field, { target: { value: "15,50" } });
    expect(screen.getByTestId("quotation-total")).toHaveTextContent(/100\.00/);
    expect(screen.getByTestId("quotation-shipping")).toHaveTextContent(/15\.50/);
    expect(screen.getByTestId("quotation-grand-total")).toHaveTextContent(/115\.50/);
    expect(screen.getByText("Total productos")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Guardar cotización" }));
    await waitFor(() => expect(updateQuotation).toHaveBeenCalled());
    expect(jest.mocked(updateQuotation).mock.calls[0][1]).toMatchObject({ shippingTotal: 15.5 });
  });

  it("al editar arranca con el flete guardado y vaciarlo lo quita (manda 0)", async () => {
    render(<QuotationForm quotation={quote({ shippingTotal: 20, grandTotal: 120 })} storeId="store-1" onClose={jest.fn()} onSaved={jest.fn()} />);
    const field = await screen.findByLabelText("Flete / envío (S/)");
    expect(field).toHaveValue("20.00");
    expect(screen.getByTestId("quotation-grand-total")).toHaveTextContent(/120\.00/);
    fireEvent.change(field, { target: { value: "" } });
    expect(screen.queryByTestId("quotation-grand-total")).not.toBeInTheDocument();
    expect(screen.getByText("Total cotizado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cotización" }));
    await waitFor(() => expect(updateQuotation).toHaveBeenCalled());
    expect(jest.mocked(updateQuotation).mock.calls[0][1]).toMatchObject({ shippingTotal: 0 });
  });

  it("un flete inválido no se guarda", async () => {
    render(<QuotationForm quotation={quote()} storeId="store-1" onClose={jest.fn()} onSaved={jest.fn()} />);
    const field = await screen.findByLabelText("Flete / envío (S/)");
    fireEvent.change(field, { target: { value: "12.345" } });
    expect(screen.getByText("Un monto de 0 en adelante, con hasta 2 decimales.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cotización" }));
    expect(await screen.findByText(/Ingresa un flete válido/)).toBeInTheDocument();
    expect(updateQuotation).not.toHaveBeenCalled();
  });
});
