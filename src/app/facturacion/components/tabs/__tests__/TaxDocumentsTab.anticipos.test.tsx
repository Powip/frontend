import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TaxDocumentsTab } from "@/app/facturacion/components/tabs/TaxDocumentsTab";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import type { TaxDocumentRow } from "@/features/sunat/sunat-document/types/tax-document-row";
import { computeTaxDocumentKpis } from "@/features/sunat/sunat-document/utils/tax-document-kpis";

const emitirProps = jest.fn();
jest.mock("@/app/facturacion/components/modals/DetalleComprobanteModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/app/facturacion/components/modals/EmitirComprobanteModal", () => ({
  __esModule: true,
  default: (props: unknown) => {
    emitirProps(props);
    return null;
  },
}));
jest.mock("@/app/facturacion/components/modals/LoteEmisionModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/app/facturacion/components/modals/RechazadoModal", () => ({
  __esModule: true,
  default: () => null,
}));
const mockCheckResult = jest.fn();
jest.mock("@/features/sunat/sunat-document/hooks/use-check-sunat-document-registered", () => ({
  useCheckSunatDocumentRegistered: () => mockCheckResult(),
}));
jest.mock("@/components/pdf/PdfPreviewDialog", () => ({ PdfPreviewDialog: () => null }));
const downloadPdfMock = jest.fn();
jest.mock("@/features/sunat/sunat-document/hooks/use-sunat-document-pdf", () => ({
  useSunatDocumentPdf: () => ({ mutateAsync: downloadPdfMock }),
}));
jest.mock("@/features/sunat/sunat-document/hooks/use-sunat-documents-bulk-pdf", () => ({
  useSunatDocumentsBulkPdf: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock("@/features/sunat/sunat-document/hooks/use-sunat-documents-bulk-pdf-zip", () => ({
  useSunatDocumentsBulkPdfZip: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock("@/features/sunat/sunat-profile/hooks/use-sunat-profiles", () => ({
  useSunatProfiles: () => ({ data: [] }),
}));
jest.mock("@/features/sunat/sunat-issuer-access/hooks/use-sunat-issuer-access-blocks", () => ({
  useSunatIssuerAccessBlocks: () => ({ data: [] }),
}));
jest.mock("@/features/sunat/sunat-document/hooks/use-tax-document-whatsapp", () => ({
  useTaxDocumentWhatsAppAvailability: () => ({ data: undefined, isLoading: false }),
  useSendTaxDocumentWhatsApp: () => ({ mutateAsync: jest.fn() }),
}));

function anticipo(id: string, correlative: string, overrides: Partial<SunatDocument> = {}) {
  return {
    id,
    rucIssuer: "20111111111",
    series: "B003",
    correlative,
    cdrStatus: "ACCEPTED",
    createdAt: "2026-11-25T10:00:00.000Z",
    sunatCode: null,
    sunatDescription: null,
    observations: null,
    taxDocumentPayload: { isPrepayment: true, totals: { grandTotal: 95 } },
    ...overrides,
  } as unknown as SunatDocument;
}

function renderTab(...prepayments: SunatDocument[]) {
  const rows = [
    {
      sale: {
        id: "sale-1",
        orderNumber: "ORD-1",
        grandTotal: 300,
        createdAt: "2026-11-25T10:00:00.000Z",
        customer: { fullName: "Cliente Demo", phoneNumber: "", documentNumber: "" },
      },
      prepayments,
    },
  ] as unknown as TaxDocumentRow[];

  render(
    <TaxDocumentsTab
      comprobantes={
        {
          rows,
          loading: false,
          kpis: computeTaxDocumentKpis(rows),
          selectedIds: new Set<string>(),
          selectedRows: [],
          refreshListDocuments: jest.fn(),
          toggleSelected: jest.fn(),
          clearSelection: jest.fn(),
        } as never
      }
      onGenerarNota={jest.fn()}
    />,
  );
}

const rejected = () =>
  anticipo("ant-r", "00000017", {
    cdrStatus: "REJECTED",
    sunatCode: "soap-env:Client.0130",
    sunatDescription: "no se pudo obtener ticket",
  });

beforeEach(() => jest.clearAllMocks());

describe("TaxDocumentsTab: anticipos en la lista", () => {
  it("el aceptado muestra su estado y abre su documento", async () => {
    downloadPdfMock.mockResolvedValue({ blob: new Blob(["%PDF"]), filename: "a.pdf" });
    renderTab(anticipo("ant-ok", "00000018"));

    expect(screen.getByText("Aceptado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Volver a emitir" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /PDF del anticipo B003-00000018/ }));
    await waitFor(() => expect(downloadPdfMock).toHaveBeenCalledWith("ant-ok"));
  });

  it("el rechazado se ve no válido, con motivo, y se vuelve a emitir con su monto", async () => {
    renderTab(rejected());

    expect(screen.getByText("Rechazado")).toBeInTheDocument();
    expect(screen.getByText(/No válido:/)).toHaveTextContent(/ticket/i);
    expect(screen.getByRole("button", { name: /PDF del anticipo/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Volver a emitir" }));
    expect(emitirProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ isOpen: true, initialPrepaymentAmount: 95 }),
    );
  });

  it("un anticipo RETRY_EXCEEDED pregunta a SUNAT: si ya figura, no deja volver a emitir", async () => {
    mockCheckResult.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        documentId: "ant-retry",
        documentNumber: "B003-00000017",
        status: "REGISTERED",
        sunatState: "1",
        detail: "ACEPTADO",
      },
    });
    renderTab(
      anticipo("ant-retry", "00000017", {
        cdrStatus: "RETRY_EXCEEDED",
        sunatCode: "soap-env:Client.0130",
        sunatDescription: "no se pudo obtener ticket",
      }),
    );

    await userEvent.click(screen.getByRole("button", { name: "Volver a emitir" }));

    expect(screen.getByText("SUNAT no respondió")).toBeInTheDocument();
    expect(screen.getByTestId("retry-exceeded-registered")).toHaveTextContent("B003-00000017");
    expect(
      screen.queryByRole("button", { name: "Emitir con número nuevo" }),
    ).not.toBeInTheDocument();
    expect(emitirProps).not.toHaveBeenCalledWith(expect.objectContaining({ isOpen: true }));
  });

  it("un anticipo RETRY_EXCEEDED que SUNAT no tiene se vuelve a emitir con su monto tras la casilla", async () => {
    mockCheckResult.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        documentId: "ant-retry",
        documentNumber: "B003-00000017",
        status: "NOT_REGISTERED",
        sunatState: "0",
        detail: "NO EXISTE",
      },
    });
    renderTab(
      anticipo("ant-retry", "00000017", {
        cdrStatus: "RETRY_EXCEEDED",
        sunatCode: "soap-env:Client.0130",
        sunatDescription: "no se pudo obtener ticket",
      }),
    );

    await userEvent.click(screen.getByRole("button", { name: "Volver a emitir" }));
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Emitir con número nuevo" }));

    expect(emitirProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ isOpen: true, initialPrepaymentAmount: 95 }),
    );
  });

  it("el que está en proceso no ofrece documento ni volver a emitir", () => {
    renderTab(anticipo("ant-p", "00000019", { cdrStatus: "PENDING" }));

    expect(screen.getByText("Enviado a SUNAT")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /PDF del anticipo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Volver a emitir" })).not.toBeInTheDocument();
  });

  it("no ofrece volver a emitir si ya hay uno nuevo por el mismo monto", () => {
    renderTab(anticipo("ant-new", "00000018"), rejected());

    expect(screen.queryByRole("button", { name: "Volver a emitir" })).not.toBeInTheDocument();
  });
});
