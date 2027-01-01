import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import NotaCreditoModal from "@/app/facturacion/components/modals/NotaCreditoModal";
import { NotasTab } from "@/app/facturacion/components/tabs/NotasTab";
import { getMotivoDetalleError } from "@/app/facturacion/lib/motivos-nota-credito";
import type { Order } from "@/features/sales/models/order";
import { useCreateSunatDocuments } from "@/features/sunat/sunat-document/hooks/use-create-sunat-documents";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import { useSunatDocumentSequences } from "@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";

jest.mock("@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences");
jest.mock("@/features/sunat/sunat-document/hooks/use-create-sunat-documents");
const mockInitializeMutate = jest.fn();
jest.mock("@/features/sunat/sunat-document-sequence/hooks/use-initialize-sunat-document-sequence", () => ({
  useInitializeSunatDocumentSequence: () => ({ mutate: mockInitializeMutate, isPending: false }),
}));
jest.mock("@/features/sunat/credit-note-request/use-credit-note-requests", () => ({
  useCreateCreditNoteRequest: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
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
  sunatCode: "0",
  sunatDescription: null,
  observations: null,
  signedXmlStoragePath: null,
  cdrStoragePath: null,
  digestValue: null,
  referenceDocumentId: null,
  createdAt: "2026-11-19T10:00:00Z",
  updatedAt: "2026-11-19T10:00:00Z",
  taxDocumentPayload: {
    customer: {
      name: "DRASANVI PERU S.A.C.",
      identityDocumentType: "6",
      identityDocumentNumber: "20100070970",
    },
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
} as SunatDocument;

const nota = {
  ...factura,
  id: "nc-1",
  taxDocumentType: "07",
  series: "FC01",
  correlative: "00000001",
  referenceDocumentId: "inv-1",
  taxDocumentPayload: {
    ...factura.taxDocumentPayload,
    discrepancyResponse: { reasonCode: "06", reasonDescription: "Devolución total" },
  },
} as SunatDocument;

const profile = { id: "p1", ruc: "20111111111", isActive: true } as SunatProfile;
const sale = { id: "order-1", customer: { fullName: "DRASANVI PERU S.A.C." } } as unknown as Order;

describe("NotasTab con notas reales", () => {
  it("muestra número, comprobante original, motivo con código y estado de SUNAT", () => {
    render(
      <NotasTab
        notas={[nota]}
        documents={[factura, nota]}
        hasAceptados
        onNuevaNota={jest.fn()}
        onImprimir={jest.fn()}
      />,
    );

    expect(screen.getByText("FC01-00000001")).toBeInTheDocument();
    expect(screen.getByText("F002-00000012")).toBeInTheDocument();
    expect(screen.getByText("06 · Devolución total")).toBeInTheDocument();
    expect(screen.getByText("Aceptado")).toBeInTheDocument();
    expect(screen.getByText("19/11/2026")).toBeInTheDocument();
  });

  it("imprime el PDF real de la nota aceptada", async () => {
    const onImprimir = jest.fn().mockResolvedValue(undefined);
    render(
      <NotasTab
        notas={[nota]}
        documents={[factura, nota]}
        hasAceptados
        onNuevaNota={jest.fn()}
        onImprimir={onImprimir}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /imprimir pdf/i }));
    await waitFor(() => expect(onImprimir).toHaveBeenCalledWith(nota));
  });

  it("no deja imprimir mientras la nota sigue en envío a SUNAT", () => {
    const pendiente = { ...nota, cdrStatus: "PENDING" } as SunatDocument;
    render(
      <NotasTab
        notas={[pendiente]}
        documents={[factura, pendiente]}
        hasAceptados
        onNuevaNota={jest.fn()}
        onImprimir={jest.fn()}
      />,
    );

    expect(screen.getByText("Enviando a SUNAT")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /imprimir pdf/i })).toBeDisabled();
  });
});

describe("NotaCreditoModal emite al backend", () => {
  const mutateAsync = jest.fn();

  beforeEach(() => {
    mutateAsync.mockReset().mockResolvedValue({ documents: [nota], errors: [] });
    jest
      .mocked(useCreateSunatDocuments)
      .mockReturnValue({ mutateAsync, isPending: false } as never);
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

  function renderModal(documents: SunatDocument[] = [factura], quedaEnNegocio?: number) {
    const onEmitida = jest.fn();
    const onClose = jest.fn();
    render(
      <NotaCreditoModal
        isOpen
        onClose={onClose}
        aceptados={[{ sale, taxDocument: factura }]}
        documents={documents}
        profiles={[profile]}
        preselectId={quedaEnNegocio === undefined ? undefined : "order-1"}
        quedaEnNegocio={quedaEnNegocio}
        onEmitida={onEmitida}
      />,
    );
    return { onEmitida, onClose };
  }

  it("envía una nota 07 ligada a la factura, con serie FC01 y motivo 06", async () => {
    const { onEmitida, onClose } = renderModal();

    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const [{ documents }] = mutateAsync.mock.calls[0];
    expect(documents[0]).toMatchObject({
      orderId: "order-1",
      taxDocumentType: "07",
      series: "FC01",
      referenceDocumentId: "inv-1",
      reason: { code: "06", description: "Devolución total" },
      totals: { grandTotal: 118 },
    });
    expect(onEmitida).toHaveBeenCalledWith(nota);
    expect(onClose).toHaveBeenCalled();
  });

  it("de un pedido anulado con todo devuelto propone la nota por el total", async () => {
    renderModal([factura], 0);
    expect(screen.getByTestId("nc-pedido-anulado")).toHaveTextContent("todo el comprobante");
    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync.mock.calls[0][0].documents[0]).toMatchObject({
      reason: { code: "06" },
      totals: { grandTotal: 118 },
    });
  });

  it("si una parte se quedó en el negocio propone acreditar solo el resto", async () => {
    renderModal([factura], 16);
    expect(screen.getByTestId("nc-pedido-anulado")).toHaveTextContent("S/ 16.00 se quedaron en el negocio");
    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync.mock.calls[0][0].documents[0]).toMatchObject({
      reason: { code: "04" },
      totals: { grandTotal: 102 },
    });
  });

  it("doble clic en Emitir envía una sola nota", async () => {
    let resolve: (value: unknown) => void = () => {};
    mutateAsync.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    renderModal();

    const button = screen.getByRole("button", { name: /emitir nota de crédito/i });
    fireEvent.click(button);
    fireEvent.click(button);
    resolve({ documents: [nota], errors: [] });

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledTimes(1);
  });

  it("muestra el aviso en español si el backend frena la nota por saldo", async () => {
    mutateAsync.mockResolvedValue({
      documents: [],
      errors: [
        {
          orderId: "order-1",
          error: { code: "SUNAT_CREDIT_NOTE_EXCEEDS_BALANCE", message: "backend" },
        },
      ],
    });
    const { onEmitida } = renderModal();

    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/supera el saldo por acreditar/),
      ),
    );
    expect(onEmitida).not.toHaveBeenCalled();
  });

  it("no envía devolución total si la factura ya tiene una nota", async () => {
    renderModal([
      factura,
      {
        ...nota,
        taxDocumentPayload: {
          ...nota.taxDocumentPayload,
          totals: { ...nota.taxDocumentPayload.totals, grandTotal: 18 },
        },
      } as SunatDocument,
    ]);

    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));

    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("no envía si el RUC no tiene serie de nota con prefijo F", async () => {
    jest.mocked(useSunatDocumentSequences).mockReturnValue({ data: [], isLoading: false } as never);
    renderModal();

    expect(screen.getByText(/falta una serie FC01/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("boleta sin serie BC: ofrece crear BC01 en el RUC de la boleta", async () => {
    jest.mocked(useSunatDocumentSequences).mockReturnValue({
      data: [{ taxDocumentType: "07", series: "FC01", isDefault: true }],
      isLoading: false,
    } as never);
    const boleta = { ...factura, id: "bol-1", taxDocumentType: "03", series: "B002" } as SunatDocument;
    render(
      <NotaCreditoModal
        isOpen
        onClose={jest.fn()}
        aceptados={[{ sale, taxDocument: boleta }]}
        documents={[boleta]}
        profiles={[profile]}
      />,
    );

    expect(screen.getByText(/falta una serie BC01/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /crear serie BC01/i }));
    expect(mockInitializeMutate).toHaveBeenCalledWith({
      taxDocumentType: "07",
      series: "BC01",
      lastCorrelative: 0,
      sunatProfileId: "p1",
    });
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  const detalle = () => screen.getByLabelText("Detalle del motivo (sale en la nota)");
  const elegirMotivo = async (opcion: string) => {
    await userEvent.click(screen.getByText("06 · Devolución total").closest("button") as HTMLElement);
    await userEvent.click(await screen.findByRole("option", { name: opcion }));
  };

  it("llena el detalle con la etiqueta del motivo y envía el texto propio con código 04", async () => {
    Element.prototype.scrollIntoView = jest.fn();
    Element.prototype.hasPointerCapture = jest.fn(() => false);
    renderModal();
    expect(detalle()).toHaveValue("Devolución total");

    await elegirMotivo("04 · Descuento global");
    expect(detalle()).toHaveValue("Descuento global");

    await userEvent.clear(detalle());
    await userEvent.type(detalle(), "  Descuento comercial ");
    await userEvent.type(screen.getByRole("spinbutton"), "59");
    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const [{ documents }] = mutateAsync.mock.calls[0];
    expect(documents[0].reason).toEqual({ code: "04", description: "Descuento comercial" });
  });

  it("no envía si el detalle queda vacío", async () => {
    renderModal();

    await userEvent.clear(detalle());
    await userEvent.type(detalle(), "   ");
    expect(screen.getByText("Escribe el detalle del motivo")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /emitir nota de crédito/i }));

    expect(toast.error).toHaveBeenCalledWith("Escribe el detalle del motivo");
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("limita el detalle a 250 caracteres", () => {
    renderModal();
    expect(detalle()).toHaveAttribute("maxlength", "250");
  });

  it("conserva el texto escrito cuando la página vuelve a renderizar", async () => {
    const props = {
      isOpen: true,
      onClose: jest.fn(),
      documents: [factura],
      profiles: [profile],
      onEmitida: jest.fn(),
    };
    const { rerender } = render(
      <NotaCreditoModal {...props} aceptados={[{ sale, taxDocument: factura }]} />,
    );
    await userEvent.clear(detalle());
    await userEvent.type(detalle(), "Descuento comercial");

    rerender(<NotaCreditoModal {...props} aceptados={[{ sale, taxDocument: factura }]} />);

    expect(detalle()).toHaveValue("Descuento comercial");
  });
});

describe("getMotivoDetalleError", () => {
  it("rechaza vacío, más de 250 caracteres y saltos de línea", () => {
    expect(getMotivoDetalleError("  ")).not.toBeNull();
    expect(getMotivoDetalleError("a".repeat(251))).not.toBeNull();
    expect(getMotivoDetalleError("Descuento\ncomercial")).not.toBeNull();
    expect(getMotivoDetalleError("a".repeat(250))).toBeNull();
  });
});

describe("NotasTab con detalle escrito por la empresa", () => {
  it("muestra el texto de la nota junto a su código", () => {
    const propia = {
      ...nota,
      taxDocumentPayload: {
        ...nota.taxDocumentPayload,
        discrepancyResponse: { reasonCode: "04", reasonDescription: "Descuento comercial" },
      },
    } as SunatDocument;
    render(
      <NotasTab
        notas={[propia]}
        documents={[factura, propia]}
        hasAceptados
        onNuevaNota={jest.fn()}
        onImprimir={jest.fn()}
      />,
    );

    expect(screen.getByText("04 · Descuento comercial")).toBeInTheDocument();
  });
});
