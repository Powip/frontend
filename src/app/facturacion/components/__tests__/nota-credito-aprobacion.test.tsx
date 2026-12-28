import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { toast } from "sonner";
import NotaCreditoModal from "@/app/facturacion/components/modals/NotaCreditoModal";
import { SolicitudesNotaCredito } from "@/app/facturacion/components/SolicitudesNotaCredito";
import { NotasTab } from "@/app/facturacion/components/tabs/NotasTab";
import { notificationHref } from "@/components/whatsapp/WhatsAppNotificationsPanel";
import type { Order } from "@/features/sales/models/order";
import type { CreditNoteRequest } from "@/features/sunat/credit-note-request/credit-note-request.api";
import {
  useApproveCreditNoteRequest,
  useCreateCreditNoteRequest,
  useCreditNoteRequests,
  useRejectCreditNoteRequest,
} from "@/features/sunat/credit-note-request/use-credit-note-requests";
import { useCreateSunatDocuments } from "@/features/sunat/sunat-document/hooks/use-create-sunat-documents";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import { useSunatDocumentSequences } from "@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";

jest.mock("@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences");
jest.mock("@/features/sunat/sunat-document/hooks/use-create-sunat-documents");
jest.mock("@/features/sunat/sunat-document-sequence/hooks/use-initialize-sunat-document-sequence", () => ({
  useInitializeSunatDocumentSequence: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("@/features/sunat/credit-note-request/use-credit-note-requests");
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const factura = {
  id: "inv-1",
  orderId: "order-1",
  companyId: "c1",
  rucIssuer: "20111111111",
  taxDocumentType: "01",
  series: "F002",
  correlative: "00000012",
  issueDate: "2026-11-19",
  cdrStatus: "ACCEPTED",
  referenceDocumentId: null,
  taxDocumentPayload: {
    customer: { name: "DRASANVI PERU S.A.C." },
    totals: {
      currency: "PEN",
      subtotal: 100,
      discountTotal: 0,
      shippingTotal: 0,
      taxTotal: 18,
      grandTotal: 118,
    },
    items: [
      {
        sku: "A",
        productName: "Chompa",
        quantity: 1,
        unitPrice: 100,
        subtotal: 100,
        discountAmount: 0,
        unitCode: "NIU",
        taxType: "10",
      },
    ],
  },
} as unknown as SunatDocument;

const profile = { id: "p1", ruc: "20111111111", isActive: true } as SunatProfile;
const sale = { id: "order-1", customer: { fullName: "DRASANVI PERU S.A.C." } } as unknown as Order;

function solicitud(overrides: Partial<CreditNoteRequest> = {}): CreditNoteRequest {
  return {
    id: "req-1",
    referenceDocumentId: "inv-1",
    orderId: "order-1",
    series: "FC01",
    reasonCode: "06",
    reasonDescription: "Devolución total",
    currency: "PEN",
    grandTotal: 118,
    items: [{ sku: "A", productName: "Chompa", quantity: 1 }],
    status: "PENDING",
    requestedBy: { userId: "seller-1", email: "vendedora@tienda.pe" },
    requestedAt: "2026-12-03T15:00:00Z",
    resolvedBy: null,
    resolvedAt: null,
    rejectionReason: null,
    creditNoteDocumentId: null,
    lastError: null,
    ...overrides,
  };
}

const createDocuments = jest.fn();
const createRequest = jest.fn();
const approve = jest.fn();
const reject = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  createDocuments.mockResolvedValue({ documents: [], errors: [] });
  createRequest.mockResolvedValue(solicitud());
  approve.mockResolvedValue(solicitud({ status: "APPROVED" }));
  reject.mockResolvedValue(solicitud({ status: "REJECTED" }));
  jest
    .mocked(useCreateSunatDocuments)
    .mockReturnValue({ mutateAsync: createDocuments, isPending: false } as never);
  jest
    .mocked(useCreateCreditNoteRequest)
    .mockReturnValue({ mutateAsync: createRequest, isPending: false } as never);
  jest
    .mocked(useApproveCreditNoteRequest)
    .mockReturnValue({ mutateAsync: approve, isPending: false } as never);
  jest
    .mocked(useRejectCreditNoteRequest)
    .mockReturnValue({ mutateAsync: reject, isPending: false } as never);
  jest.mocked(useCreditNoteRequests).mockReturnValue({
    data: [solicitud()],
    isLoading: false,
    isError: false,
  } as never);
  jest.mocked(useSunatDocumentSequences).mockReturnValue({
    data: [
      {
        companyId: "c1",
        rucIssuer: "20111111111",
        taxDocumentType: "07",
        series: "FC01",
        nextCorrelative: 1,
        isDefault: true,
      },
    ],
    isLoading: false,
  } as never);
});

function renderModal(needsApproval: boolean) {
  const onEmitida = jest.fn();
  const onSolicitada = jest.fn();
  const onClose = jest.fn();
  render(
    <NotaCreditoModal
      isOpen
      onClose={onClose}
      aceptados={[{ sale, taxDocument: factura }]}
      documents={[factura]}
      profiles={[profile]}
      onEmitida={onEmitida}
      needsApproval={needsApproval}
      onSolicitada={onSolicitada}
    />,
  );
  return { onEmitida, onSolicitada, onClose };
}

describe("NotaCreditoModal con aprobación de la dueña", () => {
  it("quien no es dueña envía una solicitud con motivo, monto e ítems y no emite nada", async () => {
    const { onSolicitada, onEmitida, onClose } = renderModal(true);

    expect(screen.getByTestId("nc-requiere-aprobacion")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Solicitar aprobación" }));

    await waitFor(() => expect(createRequest).toHaveBeenCalledTimes(1));
    expect(createRequest.mock.calls[0][0]).toMatchObject({
      taxDocumentType: "07",
      series: "FC01",
      referenceDocumentId: "inv-1",
      reason: { code: "06", description: "Devolución total" },
      totals: { grandTotal: 118 },
    });
    expect(createDocuments).not.toHaveBeenCalled();
    expect(onEmitida).not.toHaveBeenCalled();
    expect(onSolicitada).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/Solicitud enviada/));
  });

  it("muestra en español si el comprobante ya tiene una solicitud pendiente", async () => {
    createRequest.mockRejectedValue(
      new AxiosError("409", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 409,
        statusText: "Conflict",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { code: "CREDIT_NOTE_REQUEST_ALREADY_OPEN", message: "x" },
      }),
    );
    const { onClose } = renderModal(true);

    await userEvent.click(screen.getByRole("button", { name: "Solicitar aprobación" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Ese comprobante ya tiene una solicitud pendiente."),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("sin aprobación (opción apagada o dueña) emite como siempre", async () => {
    renderModal(false);

    expect(screen.queryByTestId("nc-requiere-aprobacion")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));

    await waitFor(() => expect(createDocuments).toHaveBeenCalledTimes(1));
    expect(createRequest).not.toHaveBeenCalled();
  });

  it("si el servidor frena la emisión directa, lo explica en español", async () => {
    createDocuments.mockRejectedValue(
      new AxiosError("403", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 403,
        statusText: "Forbidden",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { code: "CREDIT_NOTE_APPROVAL_REQUIRED", message: "x" },
      }),
    );
    renderModal(false);

    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/pide aprobación de la dueña/),
      ),
    );
  });
});

describe("SolicitudesNotaCredito", () => {
  it("la dueña ve la solicitud y la aprueba", async () => {
    render(<SolicitudesNotaCredito isOwner documents={[factura]} />);

    const fila = screen.getByTestId("solicitud-req-1");
    expect(within(fila).getByText("F002-00000012")).toBeInTheDocument();
    expect(within(fila).getByText("06 · Devolución total")).toBeInTheDocument();
    expect(within(fila).getByText("1 × Chompa")).toBeInTheDocument();
    expect(within(fila).getByText("S/ 118.00")).toBeInTheDocument();
    expect(within(fila).getByText("vendedora@tienda.pe")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("aprobar-req-1"));

    await waitFor(() => expect(approve).toHaveBeenCalledWith("req-1"));
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/Solicitud aprobada/));
  });

  it("rechazar pide motivo y lo envía", async () => {
    render(<SolicitudesNotaCredito isOwner documents={[factura]} />);

    await userEvent.click(screen.getByTestId("rechazar-req-1"));
    const confirmar = screen.getByTestId("confirmar-rechazo");
    expect(confirmar).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Motivo del rechazo"), "  No devolvió el producto ");
    await userEvent.click(confirmar);

    await waitFor(() =>
      expect(reject).toHaveBeenCalledWith({ id: "req-1", reason: "No devolvió el producto" }),
    );
    expect(approve).not.toHaveBeenCalled();
  });

  it("quien pidió ve el estado y el motivo del rechazo, sin botones", () => {
    jest.mocked(useCreditNoteRequests).mockReturnValue({
      data: [
        solicitud({
          status: "REJECTED",
          resolvedBy: { userId: "owner-1", email: "duena@tienda.pe" },
          resolvedAt: "2026-12-03T16:00:00Z",
          rejectionReason: "No devolvió el producto",
        }),
      ],
      isLoading: false,
      isError: false,
    } as never);
    render(<SolicitudesNotaCredito isOwner={false} documents={[factura]} />);

    expect(screen.getByText("Rechazada")).toBeInTheDocument();
    expect(screen.getByText("Motivo: No devolvió el producto")).toBeInTheDocument();
    expect(screen.queryByTestId("aprobar-req-1")).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).not.toBeInTheDocument();
  });
});

describe("NotasTab con solicitudes", () => {
  it("muestra la tarjeta de solicitudes y el texto del botón", () => {
    render(
      <NotasTab
        notas={[]}
        documents={[factura]}
        hasAceptados
        onNuevaNota={jest.fn()}
        onImprimir={jest.fn()}
        nuevaNotaLabel="Solicitar Nota de Crédito"
        solicitudes={<div data-testid="slot-solicitudes" />}
      />,
    );

    expect(screen.getByRole("button", { name: /Solicitar Nota de Crédito/ })).toBeInTheDocument();
    expect(screen.getByTestId("slot-solicitudes")).toBeInTheDocument();
  });
});

describe("notificationHref (campanita)", () => {
  it("usa la pestaña de WhatsApp o, si no la hay, la ruta interna del aviso", () => {
    expect(notificationHref({ relatedTab: "conversaciones", link: null })).toBe(
      "/configuracion/whatsapp?tab=conversaciones",
    );
    expect(notificationHref({ relatedTab: "nc", link: "/facturacion?tab=nc" })).toBe(
      "/facturacion?tab=nc",
    );
    expect(notificationHref({ relatedTab: null, link: "https://malo.test" })).toBeNull();
    expect(notificationHref({ relatedTab: null, link: "//malo.test" })).toBeNull();
    expect(notificationHref({ relatedTab: null })).toBeNull();
  });
});
