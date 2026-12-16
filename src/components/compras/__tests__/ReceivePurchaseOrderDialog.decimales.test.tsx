/**
 * Tests: «Recibir OC» muestra el costo unitario con 2 decimales (caso TechMood: 2000 con IGV ÷ 1.18 = 1694.9153).
 */

import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PurchaseOrder } from "@/services/purchasesService";
import { fetchVariantsByIds } from "@/services/variantCodesService";
import ReceivePurchaseOrderDialog from "../ReceivePurchaseOrderDialog";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
jest.mock("@/lib/errorBeep", () => ({ playErrorBeep: jest.fn() }));
jest.mock("@/services/purchasesService", () => ({ receivePurchaseOrder: jest.fn() }));
jest.mock("@/services/variantCodesService", () => ({ lookupVariantsByCodes: jest.fn(), fetchVariantsByIds: jest.fn() }));

const order = {
  id: "oc-2",
  number: "OC-0002",
  status: "PEDIDA",
  supplierName: "Importadora",
  document: "F001-2",
  pricesIncludeIgv: true,
  lines: [
    {
      id: "item-1",
      variantId: "v-1",
      sku: "IPAD-1",
      productName: "iPad Air 11",
      attributes: null,
      supplierId: "s-1",
      supplierName: "Importadora",
      purchaseUnit: null,
      purchaseFactor: 1,
      purchaseQuantity: 4,
      quantity: 4,
      receivedQuantity: 0,
      returnedQuantity: 0,
      pendingQuantity: 4,
      unitCostNet: 1694.9153,
      entryCost: 1694.9153,
    },
  ],
} as unknown as PurchaseOrder;

it("el costo unitario de la línea se ve con 2 decimales, no con 4", async () => {
  jest.mocked(fetchVariantsByIds).mockResolvedValue([]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ReceivePurchaseOrderDialog order={order} companyId="c-1" showCosts onClose={jest.fn()} onReceived={jest.fn()} onConflict={jest.fn()} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.queryByText("Revisando qué productos manejan lotes…")).not.toBeInTheDocument());
  const line = screen.getByTestId("receive-line-item-1");
  expect(line).toHaveTextContent(/costo unit\.\s*S\/\s?1,694\.92(?!\d)/);
  expect(line).not.toHaveTextContent("1,694.9153");
});
