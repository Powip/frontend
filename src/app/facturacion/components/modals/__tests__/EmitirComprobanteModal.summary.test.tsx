import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EmitirComprobanteModal from "@/app/facturacion/components/modals/EmitirComprobanteModal";
import type { Order } from "@/features/sales/models/order";
import { useCreateSunatDocuments } from "@/features/sunat/sunat-document/hooks/use-create-sunat-documents";
import { useOrderPrepayments } from "@/features/sunat/sunat-document/hooks/use-order-prepayments";
import { useSunatDocumentSequences } from "@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences";
import { useSunatProfiles } from "@/features/sunat/sunat-profile/hooks/use-sunat-profiles";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";

jest.mock("@/features/sunat/sunat-profile/hooks/use-sunat-profiles");
jest.mock(
  "@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences",
);
jest.mock("@/features/sunat/sunat-document/hooks/use-create-sunat-documents");
jest.mock("@/features/sunat/sunat-document/hooks/use-order-prepayments");

const profile = {
  id: "p1",
  companyId: "c1",
  name: "Perfil",
  description: null,
  ruc: "20123456789",
  razonSocial: "EMPRESA DE PRUEBA S.A.C.",
  countryCode: "PE",
  ubigeo: "150101",
  address: "Av. 1",
  establishmentCode: "0000",
  logoUrl: null,
  certificateSubject: null,
  certificateSerial: null,
  certificateValidFrom: new Date("2026-01-01"),
  certificateValidUntil: new Date(Date.now() + 200 * 24 * 60 * 60 * 1000),
  isDefault: true,
  isActive: true,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
} as SunatProfile;

const sale = {
  id: "order-1",
  orderNumber: "ORD-1",
  taxMode: "INCLUIDO",
  shippingTotal: 0,
  discountTotal: 5,
  customer: {
    fullName: "Cliente",
    documentType: "DNI",
    documentNumber: "12345678",
    address: "Av. 1",
  },
  // Same shape as the 1-dic receipt: two discounted lines, total S/ 120.00.
  items: [
    {
      id: "i1",
      sku: "SKU-1",
      productName: "Producto A",
      quantity: 1,
      unitPrice: 70,
      discountAmount: 2.8,
    },
    {
      id: "i2",
      sku: "SKU-2",
      productName: "Producto B",
      quantity: 1,
      unitPrice: 55,
      discountAmount: 2.2,
    },
  ],
} as unknown as Order;

const mutateAsync = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mutateAsync.mockResolvedValue({ documents: [{ id: "doc-1" }], errors: [] });
  (useSunatProfiles as jest.Mock).mockReturnValue({
    data: [profile],
    isLoading: false,
  });
  (useSunatDocumentSequences as jest.Mock).mockReturnValue({
    data: [
      {
        companyId: "c1",
        rucIssuer: "20123456789",
        taxDocumentType: "03",
        series: "B001",
        nextCorrelative: 8,
        isDefault: true,
      },
    ],
    isLoading: false,
  });
  (useCreateSunatDocuments as jest.Mock).mockReturnValue({
    mutateAsync,
    isPending: false,
  });
  (useOrderPrepayments as jest.Mock).mockReturnValue({
    ready: [],
    waiting: [],
    isLoading: false,
  });
});

function renderModal() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <EmitirComprobanteModal
        isOpen
        onClose={jest.fn()}
        sale={sale}
        issuerProfileId="p1"
      />
    </QueryClientProvider>,
  );
}

describe("EmitirComprobanteModal — resumen", () => {
  it("muestra el subtotal antes del descuento para que la suma cuadre", async () => {
    renderModal();
    await screen.findByText("B001-00000008");

    const amount = (label: string) =>
      screen.getByText(label, { selector: "span" }).parentElement
        ?.lastElementChild?.textContent;
    const toNumber = (value: string | null | undefined) =>
      Number((value ?? "").replace(/[^0-9.]/g, ""));

    const subtotal = toNumber(amount("Subtotal"));
    const discount = toNumber(amount("Descuento"));
    const igv = toNumber(amount("IGV (18%)"));
    const total = toNumber(amount("Total"));

    expect(total).toBe(120);
    expect(subtotal).toBe(105.93);
    expect(Math.round((subtotal - discount + igv) * 100) / 100).toBe(total);
  });

  it("no cambia los montos que se envían a SUNAT", async () => {
    renderModal();
    await screen.findByText("B001-00000008");

    await userEvent.click(screen.getByRole("button", { name: /Emitir/i }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const [document] = mutateAsync.mock.calls[0][0].documents;
    expect(document.totals).toMatchObject({
      subtotal: 101.69,
      discountTotal: 4.24,
      taxTotal: 18.31,
      grandTotal: 120,
    });
  });
});
