import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QuotationConvertDialog, QuotationDetailDialog } from "../QuotationDialogs";
import { convertQuotation } from "@/services/quotationService";
import type { Quotation } from "@/types/quotations";

jest.mock("@/services/quotationService", () => ({
  convertQuotation: jest.fn(),
  getQuotationUnitRequirements: jest.fn().mockResolvedValue({ inventoryId: null, lines: [] }),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: null }) }));
jest.mock("@/services/leadPaymentsService", () => ({ getLeadPaymentCapabilities: jest.fn().mockResolvedValue(null) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const quote = (overrides: Partial<Quotation> = {}): Quotation => ({
  id: "quote-ship", number: "COT-0050", storeId: "store-1", customerName: "Ana", customerPhone: "999222333",
  status: "PREVENTA", paymentType: "COMPLETO", expiresAt: new Date(Date.now() + 86400000).toISOString(),
  lines: [{ id: "line", productVariantId: "variant-1", name: "Crema", quantity: 1, unitPrice: 100, stockAvailable: 4 }],
  payments: [], total: 100, pendingBalance: 118, approvedDeposit: 0, customerConfirmed: true,
  shippingTotal: 18, grandTotal: 118,
  address: { address: "Av. Ejemplo 123", department: "Lima", province: "Lima", district: "Breña" },
  publicToken: "token", publicUrl: "https://www.powip.tech/c/token", createdAt: new Date().toISOString(),
  ...overrides,
});

beforeEach(() => jest.clearAllMocks());

it("al convertir en venta, el costo de envío arranca con el flete de la cotización", async () => {
  const quotation = quote();
  jest.mocked(convertQuotation).mockResolvedValue({ ...quotation, status: "CONVERTIDA" });
  render(<QuotationConvertDialog quotation={quotation} onClose={jest.fn()} onSaved={jest.fn()} />);
  expect(screen.getByLabelText("Costo de envío (S/)")).toHaveValue(18);
  expect(screen.getByTestId("quotation-summary-shipping")).toHaveTextContent(/18\.00/);
  for (const [label, value] of [["Canal de venta", "WHATSAPP"], ["Tipo de pago", "TRANSFERENCIA"]])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar y crear venta" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Confirmar y crear venta" }));
  await waitFor(() => expect(convertQuotation).toHaveBeenCalledWith(quotation.id, expect.objectContaining({ shippingTotal: 18 })));
});

it("sin flete, el costo de envío arranca en 0", () => {
  render(<QuotationConvertDialog quotation={quote({ shippingTotal: 0, grandTotal: 100 })} onClose={jest.fn()} onSaved={jest.fn()} />);
  expect(screen.getByLabelText("Costo de envío (S/)")).toHaveValue(0);
});

it("el detalle de la cotización muestra el flete en el resumen", async () => {
  render(<QuotationDetailDialog quotation={quote()} canReviewPayments={false} onClose={jest.fn()} onUpdated={jest.fn()} onEdit={jest.fn()} onPayment={jest.fn()} onConvert={jest.fn()} onShare={jest.fn()} />);
  expect(await screen.findByTestId("quotation-summary-shipping")).toHaveTextContent(/18\.00/);
});
