import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TaxDocumentsTab } from "@/app/facturacion/components/tabs/TaxDocumentsTab";
import type { TaxDocumentRow } from "@/features/sunat/sunat-document/types/tax-document-row";
import { computeTaxDocumentKpis } from "@/features/sunat/sunat-document/utils/tax-document-kpis";

const emitirProps = jest.fn();
const loteProps = jest.fn();
const rechazadoProps = jest.fn();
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
  default: (props: unknown) => {
    loteProps(props);
    return null;
  },
}));
jest.mock("@/app/facturacion/components/modals/RechazadoModal", () => ({
  __esModule: true,
  default: (props: unknown) => {
    rechazadoProps(props);
    return null;
  },
}));
jest.mock("@/features/sunat/sunat-document/hooks/use-check-sunat-document-registered", () => ({
  useCheckSunatDocumentRegistered: () => ({ data: undefined, isLoading: false }),
}));
jest.mock("@/components/pdf/PdfPreviewDialog", () => ({ PdfPreviewDialog: () => null }));
jest.mock("@/features/sunat/sunat-document/hooks/use-sunat-document-pdf", () => ({
  useSunatDocumentPdf: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/sunat/sunat-document/hooks/use-sunat-documents-bulk-pdf", () => ({
  useSunatDocumentsBulkPdf: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock("@/features/sunat/sunat-document/hooks/use-sunat-documents-bulk-pdf-zip", () => ({
  useSunatDocumentsBulkPdfZip: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock("@/features/sunat/sunat-profile/hooks/use-sunat-profiles", () => ({
  useSunatProfiles: () => ({
    data: [
      { id: "p1", ruc: "20111111111", razonSocial: "PRINCIPAL", isDefault: true, isActive: true },
      { id: "p2", ruc: "20222222222", razonSocial: "SEGUNDA", isDefault: false, isActive: true },
    ],
  }),
}));
jest.mock("@/features/sunat/sunat-issuer-access/hooks/use-sunat-issuer-access-blocks", () => ({
  useSunatIssuerAccessBlocks: () => ({ data: [] }),
}));
jest.mock("@/features/sunat/sunat-document/hooks/use-tax-document-whatsapp", () => ({
  useTaxDocumentWhatsAppAvailability: () => ({ data: undefined, isLoading: false }),
  useSendTaxDocumentWhatsApp: () => ({ mutateAsync: jest.fn() }),
}));

function row(id: string, extra: Record<string, unknown> = {}): TaxDocumentRow {
  const { sale, ...rest } = extra as { sale?: Record<string, unknown> };

  return {
    sale: {
      id,
      orderNumber: id.toUpperCase(),
      grandTotal: 100,
      createdAt: "2026-12-30T10:00:00.000Z",
      customer: { fullName: `Cliente ${id}`, phoneNumber: "", documentNumber: "" },
      billingSunatProfileId: null,
      ...sale,
    },
    ...rest,
  } as unknown as TaxDocumentRow;
}

const acceptedPrepayment = {
  id: "ant-1",
  rucIssuer: "20222222222",
  series: "B002",
  correlative: "00000001",
  cdrStatus: "ACCEPTED",
  createdAt: "2026-12-30T10:00:00.000Z",
  taxDocumentPayload: { isPrepayment: true, totals: { grandTotal: 50 } },
};

function renderTab(rows: TaxDocumentRow[], selectedRows: TaxDocumentRow[] = []) {
  render(
    <TaxDocumentsTab
      comprobantes={
        {
          rows,
          loading: false,
          kpis: computeTaxDocumentKpis(rows),
          selectedIds: new Set(selectedRows.map((item) => item.sale.id)),
          selectedRows,
          refreshListDocuments: jest.fn(),
          toggleSelected: jest.fn(),
          clearSelection: jest.fn(),
        } as never
      }
      onGenerarNota={jest.fn()}
    />,
  );
}

async function openGestionar() {
  await userEvent.click(screen.getByRole("button", { name: /Gestionar/ }));

  return emitirProps.mock.lastCall?.[0];
}

beforeEach(() => jest.clearAllMocks());

describe("TaxDocumentsTab: elegir el RUC al emitir", () => {
  it("un pedido sin RUC elegido deja elegir el RUC, partiendo del predeterminado", async () => {
    renderTab([row("sin-ruc")]);

    const props = await openGestionar();

    expect(props).toMatchObject({ isOpen: true, lockIssuer: false });
    // Sin preferido: el modal parte del RUC predeterminado.
    expect(props.issuerProfileId).toBeUndefined();
  });

  it("un pedido con RUC elegido en «Facturar con» sigue bloqueado a ese RUC", async () => {
    renderTab([row("con-ruc", { sale: { billingSunatProfileId: "p2" } })]);

    const props = await openGestionar();

    expect(props).toMatchObject({
      lockIssuer: true,
      issuerProfileId: "p2",
      issuerLockHint: "Elegido en «Facturar con» del pedido.",
    });
  });

  it("un anticipo emitido amarra el RUC aunque el pedido no lo haya elegido", async () => {
    renderTab([row("con-anticipo", { prepayments: [acceptedPrepayment] })]);

    const props = await openGestionar();

    expect(props).toMatchObject({ lockIssuer: true, issuerProfileId: "p2" });
    expect(props.issuerLockHint).toMatch(/anticipo emitido/);
  });

  it("al reintentar un rechazado sin RUC elegido parte del RUC del rechazado, sin bloquear", () => {
    const rejected = row("rechazado", {
      taxDocument: {
        id: "d1",
        rucIssuer: "20222222222",
        cdrStatus: "REJECTED",
        series: "B002",
        correlative: "00000009",
        createdAt: "2026-12-30T10:00:00.000Z",
        taxDocumentPayload: { totals: { grandTotal: 100 } },
      },
    });
    renderTab([rejected]);

    act(() => rechazadoProps.mock.lastCall?.[0].onReintentar(rejected));

    expect(emitirProps.mock.lastCall?.[0]).toMatchObject({
      isOpen: true,
      lockIssuer: false,
      issuerProfileId: "p2",
    });
  });
});

describe("TaxDocumentsTab: lote con el RUC elegido", () => {
  const lastLote = () => loteProps.mock.lastCall?.[0];

  it("ventas sin RUC elegido: el lote deja elegir el RUC", () => {
    const rows = [row("a"), row("b")];
    renderTab(rows, rows);

    expect(lastLote()).toMatchObject({ lockIssuer: false, mixedIssuers: false });
  });

  it("si una venta ya eligió RUC, el lote entero va con ese RUC", () => {
    const rows = [row("a"), row("b", { sale: { billingSunatProfileId: "p2" } })];
    renderTab(rows, rows);

    expect(lastLote()).toMatchObject({
      lockIssuer: true,
      issuerProfileId: "p2",
      mixedIssuers: false,
    });
  });

  it("si las ventas eligieron RUC distintos, el lote no se puede emitir junto", () => {
    const rows = [
      row("a", { sale: { billingSunatProfileId: "p1" } }),
      row("b", { sale: { billingSunatProfileId: "p2" } }),
    ];
    renderTab(rows, rows);

    expect(lastLote()).toMatchObject({ mixedIssuers: true });
  });
});
