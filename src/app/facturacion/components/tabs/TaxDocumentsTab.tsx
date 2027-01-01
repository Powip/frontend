"use client";

import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  AlertCircle,
  Archive,
  ChevronDown,
  Clock,
  DollarSign,
  FileCheck,
  Loader2,
  Printer,
  Search,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ALL_ISSUERS } from "@/app/facturacion/components/IssuerFilterSelect";
import { DarDeBajaModal } from "@/app/facturacion/components/modals/DarDeBajaModal";
import DetalleComprobanteModal from "@/app/facturacion/components/modals/DetalleComprobanteModal";
import EmitirComprobanteModal from "@/app/facturacion/components/modals/EmitirComprobanteModal";
import LoteEmisionModal from "@/app/facturacion/components/modals/LoteEmisionModal";
import RechazadoModal from "@/app/facturacion/components/modals/RechazadoModal";
import { RetryExceededDialog } from "@/app/facturacion/components/modals/RetryExceededDialog";
import { PrepaymentEntry } from "@/app/facturacion/components/PrepaymentEntry";
import {
  descargarPdfYAbrirChat,
  enviarPdfPorWhatsApp,
} from "@/app/facturacion/lib/enviar-pdf-whatsapp";
import { getNumeroComprobanteEmitido } from "@/app/facturacion/lib/numero-comprobante";
import { PdfPreviewDialog } from "@/components/pdf/PdfPreviewDialog";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  TAX_DOCUMENT_STATUSES,
  type TaxDocumentStatus,
} from "@/features/sunat/shared/types/sunat.types";
import { useSunatDocumentPdf } from "@/features/sunat/sunat-document/hooks/use-sunat-document-pdf";
import { useSunatDocumentsBulkPdf } from "@/features/sunat/sunat-document/hooks/use-sunat-documents-bulk-pdf";
import { useSunatDocumentsBulkPdfZip } from "@/features/sunat/sunat-document/hooks/use-sunat-documents-bulk-pdf-zip";
import {
  useSendTaxDocumentWhatsApp,
  useTaxDocumentWhatsAppAvailability,
} from "@/features/sunat/sunat-document/hooks/use-tax-document-whatsapp";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import type { TaxDocumentRow } from "@/features/sunat/sunat-document/types/tax-document-row";
import { countsAsIssued } from "@/features/sunat/sunat-document/utils/counts-as-issued";
import { decodeHtmlEntities } from "@/features/sunat/sunat-document/utils/decode-html-entities";
import { describePendingRetry } from "@/features/sunat/sunat-document/utils/pending-retry";
import { documentNumberOf, grandTotalOf } from "@/features/sunat/sunat-document/utils/prepayments";
import {
  computeTaxDocumentKpis,
  filterRowsByIssuerRuc,
} from "@/features/sunat/sunat-document/utils/tax-document-kpis";
import {
  formatVoidDeadline,
  getVoidStatusBadge,
} from "@/features/sunat/sunat-document/utils/void-status";
import { useSunatIssuerAccessBlocks } from "@/features/sunat/sunat-issuer-access/hooks/use-sunat-issuer-access-blocks";
import { getIssuerAccessState } from "@/features/sunat/sunat-issuer-access/utils/issuer-access-status";
import { useSunatProfiles } from "@/features/sunat/sunat-profile/hooks/use-sunat-profiles";
import {
  findIssuerByRuc,
  getActiveIssuers,
  getIssuerShortName,
  resolveOrderBillingIssuer,
} from "@/features/sunat/sunat-profile/utils/issuers";
import type { useTaxDocuments } from "@/hooks/useTaxDocuments";
import { cn } from "@/lib/utils";
import type { DownloadFileResult } from "@/types/download-file.types";
import { downloadFile } from "@/utils/http/download-file";

type SentMap = Record<string, { wa?: boolean; print?: boolean }>;

const PIPELINE_ORDER: TaxDocumentStatus[] = [
  "SIN_EMITIR",
  "PENDING",
  "ACCEPTED",
  "ACCEPTED_WITH_OBSERVATION",
  "REJECTED",
  "RETRY_EXCEEDED",
];

const ITEMS_PER_PAGE = 10;

const ORDER_LOCK_HINT = "Elegido en «Facturar con» del pedido.";
const PREPAYMENT_LOCK_HINT =
  "Amarrado al RUC del anticipo emitido: la venta debe descontarlo con el mismo RUC.";

interface TaxDocumentsTabProps {
  comprobantes: ReturnType<typeof useTaxDocuments>;
  onGenerarNota: (row: TaxDocumentRow) => void;
  /**
   * Multi-RUC: `ALL_ISSUERS` or a SUNAT profile id. Emitted documents are
   * filtered by their issuer RUC; sales not emitted yet by the RUC their
   * order bills with («Facturar con», default RUC when not chosen).
   */
  issuerFilter?: string;
}

function getRowStatus(row: TaxDocumentRow): TaxDocumentStatus {
  return row.taxDocument?.cdrStatus ?? "SIN_EMITIR";
}

function isAcceptedStatus(status: TaxDocumentStatus): boolean {
  return status === "ACCEPTED" || status === "ACCEPTED_WITH_OBSERVATION";
}

function isRejectedStatus(status: TaxDocumentStatus): boolean {
  return status === "REJECTED" || status === "RETRY_EXCEEDED";
}

/**
 * A rejected anticipo can be issued again while the sale has no comprobante in
 * force and no newer anticipo of the same amount (newest first) replaced it.
 */
function canReissue(row: TaxDocumentRow, anticipoId: string): boolean {
  const prepayments = row.prepayments ?? [];
  const position = prepayments.findIndex((document) => document.id === anticipoId);
  const prepayment = prepayments[position];

  return (
    prepayment !== undefined &&
    isRejectedStatus(prepayment.cdrStatus) &&
    !(row.taxDocument && countsAsIssued(row.taxDocument)) &&
    !prepayments
      .slice(0, position)
      .some((newer) => grandTotalOf(newer) === grandTotalOf(prepayment))
  );
}

function getDocumentNumber(row: TaxDocumentRow): string | null {
  const taxDocument = row.taxDocument;

  if (!taxDocument) {
    return null;
  }

  return `${taxDocument.series}-${taxDocument.correlative}`;
}

function getDocumentTypeLabel(taxDocument: TaxDocumentRow["taxDocument"]): string {
  if (!taxDocument) {
    return "Sin definir";
  }

  switch (taxDocument.taxDocumentType) {
    case "01":
      return `Factura ${taxDocument.series}`;

    case "03":
      return `Boleta ${taxDocument.series}`;

    default:
      return taxDocument.taxDocumentType;
  }
}

function getDocumentTypeBadge(taxDocument: TaxDocumentRow["taxDocument"]) {
  if (!taxDocument) {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        Sin definir
      </Badge>
    );
  }

  switch (taxDocument.taxDocumentType) {
    case "03":
      return (
        <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-300">
          Boleta {taxDocument.series}
        </Badge>
      );

    case "01":
      return (
        <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
          Factura {taxDocument.series}
        </Badge>
      );

    default:
      return <Badge variant="outline">{getDocumentTypeLabel(taxDocument)}</Badge>;
  }
}

function getStatusBadge(status: TaxDocumentStatus) {
  const meta = TAX_DOCUMENT_STATUSES[status];

  return <Badge className={meta.badgeClassName}>{meta.label}</Badge>;
}

function buildWhatsAppUrl(phone: string | null | undefined, message?: string): string | null {
  if (!phone) return null;

  const digits = phone.replace(/\D/g, "");

  let fullNumber = "";

  if (digits.length === 9 && digits.startsWith("9")) {
    fullNumber = `51${digits}`;
  } else if (digits.length === 11 && digits.startsWith("519")) {
    fullNumber = digits;
  } else {
    return null;
  }

  const baseUrl = `https://api.whatsapp.com/send?phone=${fullNumber}`;
  return message ? `${baseUrl}&text=${encodeURIComponent(message)}` : baseUrl;
}

export function TaxDocumentsTab({
  comprobantes,
  onGenerarNota,
  issuerFilter = ALL_ISSUERS,
}: TaxDocumentsTabProps) {
  const {
    rows,
    loading,
    kpis: allIssuersKpis,
    selectedIds,
    selectedRows,
    refreshListDocuments,
    toggleSelected,
    clearSelection,
  } = comprobantes;

  const { data: sunatProfiles = [] } = useSunatProfiles();
  // RUC and document types SUNAT is refusing: their documents wait unsent.
  const { data: issuerAccessBlocks = [] } = useSunatIssuerAccessBlocks();
  const isMultiRuc = getActiveIssuers(sunatProfiles).length > 1;
  const selectedIssuer =
    issuerFilter === ALL_ISSUERS
      ? undefined
      : sunatProfiles.find((profile) => profile.id === issuerFilter);

  // RUC each sale bills with («Facturar con» of the order). An anticipo in
  // force ties an order without a choice to the anticipo's RUC.
  const billingIssuerOf = (row: TaxDocumentRow) =>
    resolveOrderBillingIssuer(
      sunatProfiles,
      row.sale.billingSunatProfileId,
      row.prepayments?.find(countsAsIssued)?.rucIssuer,
    );
  const billingRucOf = (row: TaxDocumentRow) => billingIssuerOf(row).profile?.ruc;

  /*
   * RUC to emit a pending sale with, and whether it can still change. The
   * RUC is fixed when the order chose it («Facturar con») or an anticipo in
   * force ties it (the final document must deduct it with the same RUC).
   * Otherwise the user picks any active RUC, starting on the default one or,
   * on a retry, on the RUC of the rejected document.
   */
  const emissionIssuerOf = (row: TaxDocumentRow) => {
    const billing = billingIssuerOf(row);
    const prepaymentRuc = row.prepayments?.find(countsAsIssued)?.rucIssuer;

    if (billing.chosen) {
      return {
        profileId: billing.profile?.id ?? row.sale.billingSunatProfileId ?? undefined,
        locked: true,
        lockHint: ORDER_LOCK_HINT,
      };
    }

    if (prepaymentRuc) {
      return { profileId: billing.profile?.id, locked: true, lockHint: PREPAYMENT_LOCK_HINT };
    }

    const retryProfile = sunatProfiles.find(
      (profile) => profile.isActive && profile.ruc === row.taxDocument?.rucIssuer,
    );

    return { profileId: retryProfile?.id, locked: false, lockHint: undefined };
  };

  // The summary cards follow the "RUC emisor" filter, like the table below.
  // biome-ignore lint/correctness/useExhaustiveDependencies: billingRucOf only reads sunatProfiles.
  const kpis = useMemo(
    () =>
      selectedIssuer
        ? computeTaxDocumentKpis(rows, new Date(), selectedIssuer.ruc, billingRucOf)
        : allIssuersKpis,
    [allIssuersKpis, rows, selectedIssuer, sunatProfiles],
  );

  const { mutateAsync: fetchTaxDocumentPdf } = useSunatDocumentPdf();
  const { mutateAsync: fetchBulkPdf, isPending: isBulkPdfLoading } = useSunatDocumentsBulkPdf();
  const { mutateAsync: fetchBulkZip, isPending: isBulkZipLoading } = useSunatDocumentsBulkPdfZip();

  const [loadingPdfId, setLoadingPdfId] = useState<string | null>(null);
  const [pdfPreview, setPdfPreview] = useState<DownloadFileResult | null>(null);

  const [search, setSearch] = useState("");
  const [filterEstado, setFilterEstado] = useState<TaxDocumentStatus | "">("");
  const [filterTipo, setFilterTipo] = useState("");
  const [showPipeline, setShowPipeline] = useState(false);
  const [page, setPage] = useState(1);

  const [sentMap, setSentMap] = useState<SentMap>({});

  // Own WhatsApp Business number (Cloud API) → the row icon sends the PDF, like Ver / Compartir.
  const hasAcceptedRows = rows.some((row) => isAcceptedStatus(getRowStatus(row)));
  const { data: whatsAppAvailability, isLoading: checkingWhatsApp } =
    useTaxDocumentWhatsAppAvailability(hasAcceptedRows);
  const { mutateAsync: sendTaxDocumentWhatsApp } = useSendTaxDocumentWhatsApp();
  const canSendPdf = whatsAppAvailability?.connected === true;
  // Document being sent from a row; the ref blocks a double click before React re-renders.
  const [sendingWhatsAppId, setSendingWhatsAppId] = useState<string | null>(null);
  const sendingWhatsAppRef = useRef(false);
  const [emitirRow, setEmitirRow] = useState<TaxDocumentRow | null>(null);
  // Rejected anticipo being issued again: preloads its amount and RUC.
  const [reissue, setReissue] = useState<SunatDocument | null>(null);
  // Anticipo RETRY_EXCEEDED: antes de volver a emitirlo, aviso con consulta a SUNAT.
  const [retryPrepayment, setRetryPrepayment] = useState<{
    row: TaxDocumentRow;
    prepayment: SunatDocument;
  } | null>(null);
  const [detalleRow, setDetalleRow] = useState<TaxDocumentRow | null>(null);
  const [rechazadoRow, setRechazadoRow] = useState<TaxDocumentRow | null>(null);
  const [bajaDocument, setBajaDocument] = useState<SunatDocument | null>(null);
  const [loteOpen, setLoteOpen] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: billingRucOf only reads sunatProfiles.
  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();

    return filterRowsByIssuerRuc(rows, selectedIssuer?.ruc, billingRucOf).filter((row) => {
      const status = getRowStatus(row);
      const taxDocument = row.taxDocument;

      if (filterEstado && status !== filterEstado) {
        return false;
      }

      if (filterTipo && taxDocument?.taxDocumentType !== filterTipo) {
        return false;
      }

      if (query) {
        const searchable = [
          row.sale.customer.fullName,
          row.sale.customer.documentNumber,
          row.sale.customer.phoneNumber,
          row.sale.orderNumber,
          getDocumentNumber(row),
          row.sale.id,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        if (!searchable.includes(query)) {
          return false;
        }
      }

      return true;
    });
  }, [rows, search, filterEstado, filterTipo, selectedIssuer, sunatProfiles]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / ITEMS_PER_PAGE));

  // If the result set shrinks (e.g. a background refresh resolves some
  // pending documents and the status filter narrows), don't strand the user
  // on a now out-of-range page.
  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  const pagedRows = useMemo(
    () => filteredRows.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE),
    [filteredRows, page],
  );

  const selectedPendientes = useMemo(
    () => selectedRows.filter((r) => !r.taxDocument),
    [selectedRows],
  );

  // A batch is emitted with one RUC only. Sales that already have a RUC
  // («Facturar con» or an anticipo) fix it for the whole batch; the rest
  // follow whatever RUC the batch uses. A chosen RUC that no longer exists
  // keeps its id, so the modal says it can't be found instead of using
  // another RUC.
  const loteLocks = selectedPendientes.map(emissionIssuerOf).filter((issuer) => issuer.locked);
  const loteIssuerIds = [...new Set(loteLocks.map((issuer) => issuer.profileId ?? ""))];
  const loteLockHint = loteLocks.some((issuer) => issuer.lockHint === ORDER_LOCK_HINT)
    ? "Una de las ventas ya eligió este RUC en «Facturar con»."
    : "Una de las ventas tiene un anticipo emitido con este RUC.";

  const selectedEmitidos = useMemo(
    () => selectedRows.filter((r) => r.taxDocument && isAcceptedStatus(getRowStatus(r))),
    [selectedRows],
  );

  const isBulkActionPending = isBulkPdfLoading || isBulkZipLoading;

  const allFilteredSelected =
    filteredRows.length > 0 && filteredRows.every((row) => selectedIds.has(row.sale.id));

  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      filteredRows.forEach((row) => {
        toggleSelected(row.sale.id, true);
      });
    } else {
      clearSelection();
    }
  };

  const getSelectedDocumentIds = (): string[] => {
    return selectedEmitidos
      .map((row) => row.taxDocument?.id)
      .filter((id): id is string => Boolean(id));
  };

  const handlePrint = async (row: TaxDocumentRow) => {
    if (!row.taxDocument) return;

    if (await previewPdf(row.taxDocument.id)) {
      setSentMap((previous) => ({
        ...previous,
        [row.sale.id]: {
          ...previous[row.sale.id],
          print: true,
        },
      }));
    }
  };

  /** Opens the PDF preview of a comprobante or an anticipo. False when it failed. */
  const previewPdf = async (documentId: string): Promise<boolean> => {
    setLoadingPdfId(documentId);

    try {
      const file = await fetchTaxDocumentPdf(documentId);
      setPdfPreview(file);
      return true;
    } catch (error) {
      console.error("Error fetching SUNAT document PDF:", error);
      toast.error("No se pudo obtener el PDF del comprobante");
      return false;
    } finally {
      setLoadingPdfId(null);
    }
  };

  const handleBulkPrint = async () => {
    const ids = getSelectedDocumentIds();
    if (ids.length === 0) return;

    try {
      const fileResult = await fetchBulkPdf({ ids });
      setPdfPreview(fileResult);
    } catch (error) {
      console.error("Error creating bulk PDF:", error);
      toast.error("No se pudo generar el documento concatenado para impresión");
    }
  };

  const handleBulkDownloadZip = async () => {
    const ids = getSelectedDocumentIds();
    if (ids.length === 0) return;

    try {
      const fileResult = await fetchBulkZip({ ids });
      downloadFile(fileResult);
      toast.success("Archivo ZIP descargado exitosamente");
    } catch (error) {
      console.error("Error creating bulk ZIP:", error);
      toast.error("No se pudo descargar el archivo ZIP");
    }
  };

  const markWhatsAppSent = (row: TaxDocumentRow) => {
    setSentMap((previous) => ({
      ...previous,
      [row.sale.id]: {
        ...previous[row.sale.id],
        wa: true,
      },
    }));
  };

  const openWhatsAppWithText = (row: TaxDocumentRow, whatsappUrl: string) => {
    markWhatsAppSent(row);
    window.open(whatsappUrl, "_blank", "noopener,noreferrer");
  };

  const sendPdfByWhatsApp = async (row: TaxDocumentRow, whatsappUrl: string) => {
    const taxDocument = row.taxDocument;

    if (!taxDocument || sendingWhatsAppRef.current) {
      return;
    }

    sendingWhatsAppRef.current = true;
    setSendingWhatsAppId(taxDocument.id);

    try {
      await enviarPdfPorWhatsApp({
        send: sendTaxDocumentWhatsApp,
        sunatDocumentId: taxDocument.id,
        phone: row.sale.customer.phoneNumber,
        customerName: row.sale.customer.fullName,
        onSent: () => markWhatsAppSent(row),
        onFallbackToText: () => void downloadPdfAndOpenChat(row, whatsappUrl),
      });
    } finally {
      sendingWhatsAppRef.current = false;
      setSendingWhatsAppId(null);
    }
  };

  // Without own number: download the PDF and open the chat so the seller attaches it.
  const downloadPdfAndOpenChat = async (row: TaxDocumentRow, whatsappUrl: string) => {
    if (!row.taxDocument) {
      openWhatsAppWithText(row, whatsappUrl);
      return;
    }

    await descargarPdfYAbrirChat({
      download: fetchTaxDocumentPdf,
      sunatDocumentId: row.taxDocument.id,
      openChat: () => openWhatsAppWithText(row, whatsappUrl),
    });
  };

  const handleWhatsApp = (row: TaxDocumentRow) => {
    const whatsappUrl = buildWhatsAppUrl(
      row.sale.customer.phoneNumber,
      `Hola ${row.sale.customer.fullName}, adjuntamos su comprobante ${getDocumentNumber(row)}.`,
    );

    if (!whatsappUrl) {
      toast.error("El cliente no tiene un teléfono celular válido (9 dígitos)");
      return;
    }

    if (canSendPdf && row.taxDocument) {
      void sendPdfByWhatsApp(row, whatsappUrl);
      return;
    }

    void downloadPdfAndOpenChat(row, whatsappUrl);
  };

  const getDistributionIcons = (row: TaxDocumentRow) => {
    const status = getRowStatus(row);
    const accepted = isAcceptedStatus(status);
    const rejected = isRejectedStatus(status);

    if (!accepted && !rejected) {
      return <span className="text-xs text-muted-foreground">—</span>;
    }

    const sent = sentMap[row.sale.id] ?? {};
    const isThisRowLoadingPdf = loadingPdfId === row.taxDocument?.id;
    const hasValidPhone = Boolean(buildWhatsAppUrl(row.sale.customer.phoneNumber));
    const isThisRowSendingWhatsApp =
      Boolean(row.taxDocument) && sendingWhatsAppId === row.taxDocument?.id;

    return (
      <div className="flex items-center justify-center gap-1">
        {accepted && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            title={
              !hasValidPhone
                ? "Teléfono no válido"
                : canSendPdf
                  ? "Enviar PDF por WhatsApp desde tu número"
                  : "Descargar PDF y abrir el chat del cliente (tu empresa no tiene número de WhatsApp Business conectado: adjunta el PDF en el chat)"
            }
            disabled={checkingWhatsApp || isThisRowSendingWhatsApp}
            onClick={() => handleWhatsApp(row)}
            data-testid={`fila-whatsapp-${row.sale.id}`}
          >
            {isThisRowSendingWhatsApp ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <WhatsAppIcon
                className={cn(
                  "h-4 w-4",
                  sent.wa
                    ? "text-green-600"
                    : hasValidPhone
                      ? "text-muted-foreground/50"
                      : "text-muted-foreground/20",
                )}
              />
            )}
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          title={
            rejected ? "Ver / Imprimir PDF (rechazado, no válido ante SUNAT)" : "Ver / Imprimir PDF"
          }
          disabled={isThisRowLoadingPdf}
          onClick={() => handlePrint(row)}
        >
          {isThisRowLoadingPdf ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <Printer
              className={cn(
                "h-4 w-4",
                rejected
                  ? "text-red-500"
                  : sent.print
                    ? "text-blue-600"
                    : "text-muted-foreground/50",
              )}
            />
          )}
        </Button>
      </div>
    );
  };

  /**
   * «Razón social» column (multi-RUC): the RUC of the comprobante once it
   * exists, otherwise the RUC the order bills with («Facturar con»).
   */
  const renderIssuerCell = (row: TaxDocumentRow) => {
    const billing = row.taxDocument ? undefined : billingIssuerOf(row);

    if (billing?.missing) {
      return (
        <div className="text-xs font-medium text-red-600">RUC no encontrado · edita el pedido</div>
      );
    }

    // A deleted profile keeps showing the RUC the document was issued with.
    const ruc = row.taxDocument?.rucIssuer ?? billing?.profile?.ruc;
    const profile = row.taxDocument ? findIssuerByRuc(sunatProfiles, ruc) : billing?.profile;

    if (!ruc) {
      return null;
    }

    return (
      <>
        <div className="whitespace-nowrap text-xs font-medium">
          {profile ? getIssuerShortName(profile) : `RUC ${ruc}`}
        </div>
        <div className="text-[10px] text-muted-foreground">RUC {ruc}</div>
      </>
    );
  };

  const getActionButton = (row: TaxDocumentRow) => {
    const status = getRowStatus(row);

    switch (status) {
      case "SIN_EMITIR":
        return (
          <Button
            size="sm"
            className="bg-primary text-white hover:bg-primary/90"
            onClick={() => setEmitirRow(row)}
          >
            Gestionar
          </Button>
        );

      case "PENDING": {
        // Not being processed: it waits until SUNAT authorizes the issuer.
        if (getIssuerAccessState(issuerAccessBlocks, row.taxDocument)) {
          return (
            <Button size="sm" variant="destructive" onClick={() => setRechazadoRow(row)}>
              Ver motivo
            </Button>
          );
        }

        const retryNote = describePendingRetry(row.taxDocument?.pendingRetry);

        return (
          <div className="flex flex-col items-end gap-1">
            <Button size="sm" disabled variant="secondary">
              Procesando
            </Button>
            {retryNote && (
              <span
                className="max-w-[14rem] whitespace-normal text-right text-[11px] leading-snug text-muted-foreground"
                data-testid={`reintento-${row.taxDocument?.id}`}
              >
                {retryNote}
              </span>
            )}
          </div>
        );
      }

      case "ACCEPTED":
      case "ACCEPTED_WITH_OBSERVATION": {
        const taxDocument = row.taxDocument;
        return (
          <div className="flex flex-col items-end gap-1">
            <Button size="sm" variant="outline" onClick={() => setDetalleRow(row)}>
              Ver / Compartir
            </Button>
            {taxDocument?.voidable && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950"
                  onClick={() => setBajaDocument(taxDocument)}
                  data-testid={`dar-de-baja-${taxDocument.id}`}
                >
                  Dar de baja
                </Button>
                <span className="text-[10px] text-muted-foreground">
                  Plazo hasta {formatVoidDeadline(taxDocument.voidDeadline)}
                </span>
              </>
            )}
          </div>
        );
      }

      case "REJECTED":
      case "RETRY_EXCEEDED":
        return (
          <Button size="sm" variant="destructive" onClick={() => setRechazadoRow(row)}>
            Resolver
          </Button>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <FileCheck className="h-4 w-4 text-green-600" />
              Emitidos Hoy
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.emitidosHoy}</div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Boletas + facturas aceptadas hoy
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <Clock className="h-4 w-4 text-amber-500" />
              Pendientes de Envío
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.pendientes}</div>
            <p className="mt-1 text-[11px] text-muted-foreground">Ventas por regularizar</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <AlertCircle className="h-4 w-4 text-red-500" />
              Rechazados
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.rechazados}</div>
            <p className="mt-1 text-[11px] text-muted-foreground">Requieren atención</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <DollarSign className="h-4 w-4 text-primary" />
              Facturado este mes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">S/ {kpis.facturadoMes.toFixed(2)}</div>
            <p className="mt-1 text-[11px] text-muted-foreground">Boletas + Facturas aceptadas</p>
          </CardContent>
        </Card>
      </div>

      {/* Pipeline */}
      <button
        type="button"
        onClick={() => setShowPipeline((value) => !value)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary"
      >
        <ChevronDown className={cn("h-4 w-4 transition-transform", showPipeline && "rotate-180")} />
        {showPipeline
          ? "Ocultar pipeline de facturación"
          : "Ver cómo funciona el pipeline de facturación"}
      </button>

      {showPipeline && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ciclo de vida de un comprobante</CardTitle>
            <CardDescription>
              Desde que una venta está preparada (PREPARADO) hasta que SUNAT confirma su validez. Se
              puede emitir con la venta preparada, en camino, despachada o entregada.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <div className="flex gap-2 overflow-x-auto pb-2">
              {PIPELINE_ORDER.map((status) => {
                const meta = TAX_DOCUMENT_STATUSES[status];

                return (
                  <div key={status} className="min-w-40 flex-1 rounded-lg border bg-muted/30 p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wide">
                      {meta.label}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-muted-foreground">
                      {meta.description}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Contextual Bulk Action Toolbar */}
      {selectedRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm font-semibold text-primary">
          <span>
            {selectedRows.length} seleccionado{selectedRows.length === 1 ? "" : "s"}
          </span>

          <div className="flex items-center gap-2">
            {/* Bulk Emission Button */}
            {selectedPendientes.length > 0 && (
              <Button
                size="sm"
                className="gap-1.5 bg-primary text-white hover:bg-primary/90"
                onClick={() => setLoteOpen(true)}
                disabled={isBulkActionPending}
              >
                <Zap className="h-3.5 w-3.5" />
                Emitir seleccionados ({selectedPendientes.length})
              </Button>
            )}

            {/* Bulk Print / Download Dropdown Menu */}
            {selectedEmitidos.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                    disabled={isBulkActionPending}
                  >
                    {isBulkActionPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Printer className="h-3.5 w-3.5" />
                    )}
                    Comprobantes ({selectedEmitidos.length})
                    <ChevronDown className="h-3 w-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>

                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    onClick={handleBulkPrint}
                    disabled={isBulkActionPending}
                    className="gap-2 cursor-pointer"
                  >
                    <Printer className="h-4 w-4 text-primary" />
                    <span>Ver / Imprimir en PDF</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={handleBulkDownloadZip}
                    disabled={isBulkActionPending}
                    className="gap-2 cursor-pointer"
                  >
                    <Archive className="h-4 w-4 text-blue-600" />
                    <span>Descargar Lote (.ZIP)</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      )}

      {/* Documents table */}
      <Card>
        <CardHeader>
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <CardTitle>Ventas para facturar</CardTitle>
              <CardDescription>
                Ventas desde Preparado en adelante (no aparecen las pendientes, pagadas sin preparar
                ni anuladas) y su estado ante SUNAT.
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2 md:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar cliente, correlativo, N° venta..."
                className="pl-9"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </div>

            <Select
              value={filterEstado || "all"}
              onValueChange={(value) => {
                setFilterEstado(value === "all" ? "" : (value as TaxDocumentStatus));
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full md:w-52">
                <SelectValue placeholder="Todos los estados" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los estados</SelectItem>
                {Object.entries(TAX_DOCUMENT_STATUSES).map(([status, meta]) => (
                  <SelectItem key={status} value={status}>
                    {meta.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={filterTipo || "all"}
              onValueChange={(value) => {
                setFilterTipo(value === "all" ? "" : value);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full md:w-44">
                <SelectValue placeholder="Todos los tipos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los tipos</SelectItem>
                <SelectItem value="03">Boleta</SelectItem>
                <SelectItem value="01">Factura</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">
                    <Checkbox
                      checked={allFilteredSelected}
                      onCheckedChange={(value) => handleToggleSelectAll(!!value)}
                      disabled={filteredRows.length === 0}
                    />
                  </TableHead>

                  <TableHead>Fecha</TableHead>
                  <TableHead>Venta / ID</TableHead>
                  <TableHead className="whitespace-nowrap">N° comprobante</TableHead>
                  <TableHead>Cliente</TableHead>
                  {isMultiRuc && <TableHead>Razón social</TableHead>}
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-center">Estado SUNAT</TableHead>
                  <TableHead className="text-center">Distribución</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {filteredRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={isMultiRuc ? 11 : 10}
                      className="h-40 text-center text-muted-foreground">
                      {loading
                        ? "Cargando ventas..."
                        : "No hay comprobantes que coincidan con el filtro"}
                    </TableCell>
                  </TableRow>
                ) : (
                  pagedRows.map((row) => {
                    const taxDocument = row.taxDocument;
                    const status = getRowStatus(row);

                    const displayedTotal = Number(
                      taxDocument?.taxDocumentPayload.totals.grandTotal ?? row.sale.grandTotal,
                    );

                    const documentNumber = getDocumentNumber(row);

                    return (
                      <TableRow key={row.sale.id}>
                        <TableCell>
                          <Checkbox
                            checked={selectedIds.has(row.sale.id)}
                            onCheckedChange={(value) => toggleSelected(row.sale.id, !!value)}
                          />
                        </TableCell>

                        <TableCell className="whitespace-nowrap text-xs">
                          {format(new Date(row.sale.createdAt), "dd/MM/yyyy HH:mm", { locale: es })}
                        </TableCell>

                        <TableCell>
                          <div className="font-medium">{row.sale.orderNumber}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {documentNumber ?? `ID ${row.sale.id.substring(0, 8)}`}
                          </div>
                        </TableCell>

                        <TableCell
                          className="whitespace-nowrap font-mono text-xs"
                          data-testid="numero-comprobante"
                        >
                          {getNumeroComprobanteEmitido(row)}
                          {row.cancelledDocuments?.map((cancelled) => (
                            <div
                              key={cancelled.id}
                              className="text-[10px] text-muted-foreground line-through"
                              data-testid="comprobante-anulado-nc"
                              title="Anulado por nota de crédito"
                            >
                              {documentNumberOf(cancelled)} · anulado por NC
                            </div>
                          ))}
                          {row.prepayments?.map((prepayment) => (
                            <PrepaymentEntry
                              key={prepayment.id}
                              prepayment={prepayment}
                              needsSunatAction={Boolean(
                                getIssuerAccessState(issuerAccessBlocks, prepayment),
                              )}
                              loadingPdf={loadingPdfId === prepayment.id}
                              onViewPdf={() => previewPdf(prepayment.id)}
                              onReissue={
                                canReissue(
                                  rows.find((item) => item.sale.id === row.sale.id) ?? row,
                                  prepayment.id,
                                )
                                  ? () => {
                                      if (prepayment.cdrStatus === "RETRY_EXCEEDED") {
                                        setRetryPrepayment({ row, prepayment });
                                        return;
                                      }
                                      setReissue(prepayment);
                                      setEmitirRow(row);
                                    }
                                  : undefined
                              }
                              issuerProfiles={isMultiRuc ? sunatProfiles : undefined}
                            />
                          ))}
                        </TableCell>

                        <TableCell>
                          <div className="font-medium">{row.sale.customer.fullName}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {row.sale.customer.documentNumber || "Sin documento"}
                          </div>
                        </TableCell>

                        {isMultiRuc && (
                          <TableCell data-testid="razon-social">
                            {renderIssuerCell(row)}
                          </TableCell>
                        )}

                        <TableCell>{getDocumentTypeBadge(taxDocument)}</TableCell>

                        <TableCell className="text-right font-bold">
                          S/ {displayedTotal.toFixed(2)}
                        </TableCell>

                        <TableCell className="text-center">
                          {getIssuerAccessState(issuerAccessBlocks, taxDocument) ? (
                            <Badge className="bg-red-100 text-red-700 hover:bg-red-100 dark:bg-red-950 dark:text-red-300">
                              Requiere acción en SUNAT
                            </Badge>
                          ) : (
                            getStatusBadge(status)
                          )}
                          {taxDocument && getVoidStatusBadge(taxDocument) && (
                            <div className="mt-1">
                              <Badge
                                className={getVoidStatusBadge(taxDocument)?.className}
                                title={getVoidStatusBadge(taxDocument)?.detalle}
                              >
                                {getVoidStatusBadge(taxDocument)?.label}
                              </Badge>
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="text-center">{getDistributionIcons(row)}</TableCell>

                        <TableCell className="text-right">{getActionButton(row)}</TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={filteredRows.length}
            itemsPerPage={ITEMS_PER_PAGE}
            onPageChange={setPage}
            itemName="comprobantes"
          />
        </CardContent>
      </Card>

      {/* Emit document */}
      {emitirRow && (
        <EmitirComprobanteModal
          isOpen={!!emitirRow}
          onClose={() => {
            setEmitirRow(null);
            setReissue(null);
          }}
          sale={emitirRow.sale}
          // Re-issuing a rejected anticipo keeps its RUC; anything else uses
          // the RUC the sale already has, or lets the user pick one.
          issuerProfileId={
            reissue
              ? (sunatProfiles.find(
                  (profile) => profile.ruc === reissue.rucIssuer && profile.isActive,
                )?.id ?? selectedIssuer?.id)
              : emissionIssuerOf(emitirRow).profileId
          }
          lockIssuer={!reissue && emissionIssuerOf(emitirRow).locked}
          issuerLockHint={reissue ? undefined : emissionIssuerOf(emitirRow).lockHint}
          initialPrepaymentAmount={reissue ? grandTotalOf(reissue) : undefined}
          onEmissionFinished={() => refreshListDocuments()}
        />
      )}

      {/* Document detail */}
      <DetalleComprobanteModal
        isOpen={!!detalleRow}
        onClose={() => setDetalleRow(null)}
        row={detalleRow}
        onGenerarNota={(row) => {
          setDetalleRow(null);
          onGenerarNota(row);
        }}
        onAction={(saleId, type) =>
          setSentMap((previous) => ({
            ...previous,
            [saleId]: {
              ...previous[saleId],
              [type]: true,
            },
          }))
        }
      />

      {/* PDF preview modal */}
      <PdfPreviewDialog
        open={pdfPreview !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPdfPreview(null);
          }
        }}
        file={pdfPreview}
        title={pdfPreview?.filename ?? undefined}
      />

      {/* Rejected document */}
      <RechazadoModal
        isOpen={!!rechazadoRow}
        onClose={() => setRechazadoRow(null)}
        row={rechazadoRow}
        onReintentar={(row) => setEmitirRow(row)}
      />

      {/* Anticipo RETRY_EXCEEDED: pregunta a SUNAT antes de volver a emitir */}
      {retryPrepayment && (
        <RetryExceededDialog
          isOpen
          onClose={() => setRetryPrepayment(null)}
          documentId={retryPrepayment.prepayment.id}
          documentNumber={documentNumberOf(retryPrepayment.prepayment)}
          orderNumber={retryPrepayment.row.sale.orderNumber}
          grandTotal={grandTotalOf(retryPrepayment.prepayment)}
          detail={decodeHtmlEntities(
            retryPrepayment.prepayment.observations ||
              retryPrepayment.prepayment.sunatDescription ||
              "",
          )}
          onEmitir={() => {
            setReissue(retryPrepayment.prepayment);
            setEmitirRow(retryPrepayment.row);
          }}
        />
      )}

      {/* Comunicación de baja */}
      {bajaDocument && (
        <DarDeBajaModal document={bajaDocument} onClose={() => setBajaDocument(null)} />
      )}

      {/* Bulk emission */}
      <LoteEmisionModal
        isOpen={loteOpen}
        onClose={() => setLoteOpen(false)}
        sales={selectedPendientes.map((row) => row.sale)}
        issuerProfileId={
          loteIssuerIds.length === 1 ? loteIssuerIds[0] || undefined : selectedIssuer?.id
        }
        lockIssuer={loteIssuerIds.length === 1}
        issuerLockHint={loteLockHint}
        mixedIssuers={loteIssuerIds.length > 1}
        onEmissionFinished={() => {
          clearSelection();
          refreshListDocuments();
        }}
      />
    </div>
  );
}
