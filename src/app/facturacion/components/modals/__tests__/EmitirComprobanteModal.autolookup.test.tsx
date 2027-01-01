import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EmitirComprobanteModal from "@/app/facturacion/components/modals/EmitirComprobanteModal";
import { IDENTITY_LOOKUP_DOCUMENT_TYPES } from "@/features/identity-lookup/enums/identity-lookup.enums";
import { useIdentityAutoLookupEnabled } from "@/features/identity-lookup/hooks/use-identity-auto-lookup-enabled";
import type { IdentityLookupResult } from "@/features/identity-lookup/models/identity-lookup-result.model";
import { lookupIdentity } from "@/features/identity-lookup/services/lookup-identity.service";
import type { Order } from "@/features/sales/models/order";
import { useCreateSunatDocuments } from "@/features/sunat/sunat-document/hooks/use-create-sunat-documents";
import { useOrderPrepayments } from "@/features/sunat/sunat-document/hooks/use-order-prepayments";
import { useSunatDocumentSequences } from "@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences";
import { useSunatProfiles } from "@/features/sunat/sunat-profile/hooks/use-sunat-profiles";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";

jest.mock("@/features/sunat/sunat-profile/hooks/use-sunat-profiles");
jest.mock("@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences");
jest.mock("@/features/sunat/sunat-document/hooks/use-create-sunat-documents");
jest.mock("@/features/sunat/sunat-document/hooks/use-order-prepayments");
jest.mock("@/features/identity-lookup/services/lookup-identity.service");
jest.mock("@/features/identity-lookup/hooks/use-identity-auto-lookup-enabled");

const lookupMock = lookupIdentity as jest.MockedFunction<typeof lookupIdentity>;
const autoEnabledMock = useIdentityAutoLookupEnabled as jest.MockedFunction<
  typeof useIdentityAutoLookupEnabled
>;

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

// La venta ya trae un DNI válido y el nombre guardado del cliente.
const sale = {
  id: "order-1",
  orderNumber: "ORD-1",
  taxMode: "INCLUIDO",
  shippingTotal: 0,
  discountTotal: 0,
  customer: {
    fullName: "Cliente Guardado",
    documentType: "DNI",
    documentNumber: "45678912",
    address: "Av. 1",
  },
  items: [
    {
      id: "i1",
      sku: "SKU-1",
      productName: "Producto A",
      quantity: 1,
      unitPrice: 50,
      discountAmount: 0,
    },
  ],
} as unknown as Order;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  jest.clearAllMocks();
  lookupMock.mockImplementation(
    async (query) =>
      ({
        documentType: IDENTITY_LOOKUP_DOCUMENT_TYPES.DNI,
        documentNumber: query.documentNumber,
        fullName: "MARIA QUISPE ROJAS",
        tradeName: null,
        status: null,
        condition: null,
        address: null,
        ubigeo: null,
        district: null,
        province: null,
        department: null,
      }) as IdentityLookupResult,
  );
  (useSunatProfiles as jest.Mock).mockReturnValue({ data: [profile], isLoading: false });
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
    mutateAsync: jest.fn(),
    isPending: false,
  });
  (useOrderPrepayments as jest.Mock).mockReturnValue({ ready: [], waiting: [], isLoading: false });
});

async function renderModal() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EmitirComprobanteModal isOpen onClose={jest.fn()} sale={sale} issuerProfileId="p1" />
    </QueryClientProvider>,
  );
  await screen.findByText("B001-00000008");
  return screen.getByLabelText("Número Doc.");
}

describe("EmitirComprobanteModal — búsqueda automática de DNI", () => {
  it("empresa con la búsqueda encendida: el DNI precargado de la venta no busca", async () => {
    autoEnabledMock.mockReturnValue(true);
    const input = await renderModal();
    expect(input).toHaveValue("45678912");

    await wait(700);

    expect(lookupMock).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Cliente Guardado")).toBeInTheDocument();
  });

  it("empresa con la búsqueda encendida: al escribir un DNI válido llena el nombre sin clic", async () => {
    autoEnabledMock.mockReturnValue(true);
    const input = await renderModal();

    await userEvent.clear(input);
    await userEvent.type(input, "4567891");
    await wait(700);
    expect(lookupMock).not.toHaveBeenCalled();

    await userEvent.type(input, "3");

    await waitFor(() => expect(screen.getByDisplayValue("MARIA QUISPE ROJAS")).toBeInTheDocument());
    expect(lookupMock).toHaveBeenCalledTimes(1);
    expect(lookupMock.mock.calls[0][0].documentNumber).toBe("45678913");
  });

  it("empresa con la búsqueda apagada: escribir un DNI válido no busca (como hoy)", async () => {
    autoEnabledMock.mockReturnValue(false);
    const input = await renderModal();

    await userEvent.clear(input);
    await userEvent.type(input, "45678913");
    await wait(700);

    expect(lookupMock).not.toHaveBeenCalled();
  });
});
