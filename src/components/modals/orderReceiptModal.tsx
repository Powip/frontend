"use client";
import SaleUnitLifecycleActions from "@/components/registrar-venta/SaleUnitLifecycleActions";
import { toWhatsAppDigits } from "@/lib/phone";
import axios from "@/lib/axiosAuth";
import Link from "next/link";
import { isCommercialLeadOrder, canOperateCommercialOrder, canPrepareDeferredManualOrder, commercialLeadHref, salesPhysicalOperationBlockReason } from "@/utils/commercialOrders";
import {
  assignmentBlockReason,
  saleMutationUrl,
} from "@/services/saleTrackingService";
import { SaleAssignmentStatus } from "@/components/registrar-venta/SaleTrackingRecovery";
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Button } from "../ui/button";
import OrderReceiptView from "./orderReceiptView";
import PaymentProofUploadModal from "./PaymentProofUploadModal";
import { toast } from "sonner";
import { Upload, Truck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useReceiptPrintScope } from "@/hooks/useReceiptPrintScope";
import { buildOrderLabelDocument } from "@/utils/printOrderLabel";
import { OrderLabelPreviewDialog } from "./OrderLabelPreviewDialog";
import { useOrderLabelPrint } from "@/components/order-labels/useOrderLabelPrint";
import { downloadNotaVentaPdf } from "@/utils/downloadNotaVentaPdf";
import { OrderHeader } from "@/interfaces/IOrder";
import { operationalStatus } from "@/utils/orderState";
import { buildTrackingUrl } from "@/lib/trackingToken";

// FEAT-40 F0: lo que se abre en la vista previa (pedido, comprobante y la
// operación de impresión que se cancela si cambia la sesión o el pedido). F5
// arma lo mismo para el modal nuevo, sin guardarlo en el estado.
type LabelPreviewState = {
  receipt: any;
  orderHeader: OrderHeader;
  operation: ReturnType<ReturnType<typeof useReceiptPrintScope>>;
  prepared: { current: boolean };
};

interface Props {
  open: boolean;
  orderId: string | null;
  onClose: () => void;
  onStatusChange?: () => void;
}
export default function OrderReceiptModal({
  open,
  orderId,
  onClose,
  onStatusChange,
}: Props) {
  const { auth } = useAuth();
  const receiptKey = `${auth?.company?.id ?? ""}:${auth?.user?.id ?? ""}:${orderId}`;
  const activeReceiptKey = useRef(receiptKey);
  activeReceiptKey.current = receiptKey;
  const [receiptRevision, setReceiptRevision] = useState(0);
  const beginPrint = useReceiptPrintScope(
    `${receiptKey}:${receiptRevision}`,
    Boolean(open && orderId && auth?.company?.id && auth?.user?.id),
  );
  const [loading, setLoading] = useState(false);
  const [loadedReceipt, setReceipt] = useState<any>(null);
  const [loadedHeader, setOrderHeader] = useState<OrderHeader | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const receipt = loadedKey === receiptKey ? loadedReceipt : null;
  const orderHeader = loadedKey === receiptKey ? loadedHeader : null;
  const [uploadOpen, setUploadOpen] = useState(false);
  const [labelPreview, setLabelPreview] = useState<LabelPreviewState | null>(null);
  // FEAT-40 F5: modal nuevo de etiquetas (con la bandera apagada, `labels.enabled` es false y se imprime como hoy).
  const labels = useOrderLabelPrint();
  const closeLabels = labels.close;
  // P2(c): el modal de etiquetas no sobrevive a su alcance de impresión. `beginPrint` cambia al cerrar el
  // comprobante, al cambiar de pedido, empresa o usuario y al recargarlo: ahí su operación ya no imprimiría.
  useEffect(() => {
    closeLabels();
  }, [beginPrint, closeLabels]);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!open) {
      setReceipt(null);
      setOrderHeader(null);
      return;
    }
    if (!orderId || !auth?.company?.id || !auth?.user?.id) {
      setReceipt(null);
      setOrderHeader(null);
      return;
    }

    const controller = new AbortController();
    const fetchReceipt = async () => {
      setReceipt(null);
      setLoading(true);
      try {
        const orderRes = await axios.get<OrderHeader>(`${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/manual/${orderId}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (orderRes.data.id !== orderId) throw new Error("El pedido no corresponde al documento solicitado.");
        setOrderHeader({ ...orderRes.data, status: operationalStatus(orderRes.data.status) });
        setLoadedKey(receiptKey);
        if (isCommercialLeadOrder(orderRes.data)) return;
        const receiptRes = await axios.get(`${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/manual/${orderId}/receipt`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (
          receiptRes.data?.orderId !== orderId ||
          orderRes.data?.id !== orderId
        )
          throw new Error(
            "El comprobante no corresponde al pedido solicitado.",
          );
        setReceipt({ ...receiptRes.data, status: operationalStatus(receiptRes.data.status) });
        setOrderHeader({ ...orderRes.data, status: operationalStatus(orderRes.data.status) });
        setLoadedKey(receiptKey);
      } catch (err) {
        if (!controller.signal.aborted)
          console.error("Error fetching receipt", err);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    fetchReceipt();
    return () => controller.abort();
  }, [
    open,
    orderId,
    receiptKey,
    receiptRevision,
    auth?.company?.id,
    auth?.user?.id,
  ]);

  const reloadReceipt = (saved?: OrderHeader) => {
    if (
      !open ||
      activeReceiptKey.current !== receiptKey ||
      (saved && saved.id !== orderId)
    )
      return;
    setReceipt(null);
    setLoadedKey("");
    setReceiptRevision((revision) => revision + 1);
  };

  // «Imprimir»: corre las guardas de hoy y abre la vista previa. Abrirla no
  // cambia el estado; el paso a PREPARADO va en `prepareBeforePrint`.
  const handlePrint = () => {
    if (!receipt || !orderHeader || !canOperateCommercialOrder(orderHeader)) { toast.error(orderHeader ? salesPhysicalOperationBlockReason(orderHeader) || "Gestiona y prepara la compra desde el Lead antes de imprimir." : "Vuelve a cargar el pedido antes de imprimir."); return; }
    const blocked = assignmentBlockReason(orderHeader, "PREPARADO");
    if (blocked) {
      toast.error(blocked);
      return;
    }
    if (labels.enabled) {
      // FEAT-40 F5: abrir no cambia el estado. El modal llama a `beforePrint` antes de imprimir picking y
      // `prepareBeforePrint` pasa a PREPARADO como hoy; al cerrarse, la operación se libera.
      const preview: LabelPreviewState = { receipt, orderHeader, operation: beginPrint(), prepared: { current: false } };
      labels.open({
        orders: [{ id: orderHeader.id, orderNumber: orderHeader.orderNumber }],
        initialTab: "picking",
        isCurrent: () => preview.operation.isCurrent?.() ?? false,
        beforePrint: () => prepareBeforePrint(preview),
        onClose: () => preview.operation.release(),
      });
      return;
    }
    labelPreview?.operation.release();
    setLabelPreview({ receipt, orderHeader, operation: beginPrint(), prepared: { current: false } });
  };

  const closeLabelPreview = () => {
    labelPreview?.operation.release();
    setLabelPreview(null);
  };

  // «Imprimir etiqueta» en la vista previa: PENDIENTE y PAGADO pasan a
  // PREPARADO antes de imprimir (PAGADO confirma el cobro, pero el paquete aún
  // debe pasar a PREPARADO al imprimir). Si falla, avisa y da false: no se
  // imprime y nunca rechaza. Lo usan la vista previa de F0 y el modal de F5.
  const prepareBeforePrint = async (preview: LabelPreviewState): Promise<boolean> => {
    const { receipt: previewReceipt, orderHeader: previewHeader, operation, prepared } = preview;
    if (!operation.isCurrent?.()) return false;
    if (prepared.current || (previewReceipt.status !== "PENDIENTE" && previewReceipt.status !== "PAGADO")) return true;
    const newStatus = "PREPARADO";
    try {
      await axios.patch(
        saleMutationUrl(
          process.env.NEXT_PUBLIC_API_VENTAS || "",
          previewHeader.id,
          previewHeader,
        ),
        { status: newStatus },
      );
      if (!operation.isCurrent?.()) return false;
      prepared.current = true;
      toast.success(`Estado actualizado a ${newStatus}`);
      onStatusChange?.();
      return true;
    } catch (error: any) {
      if (!operation.isCurrent?.()) return false;
      const backendMessage = error?.response?.data?.message;
      if (backendMessage) {
        toast.error(backendMessage, { duration: 8000 });
      } else {
        toast.error("No se pudo actualizar el estado");
      }
      // No continuar con la impresión si falla el cambio de estado por stock
      return false;
    }
  };

  const handleDownloadPdf = async () => {
    if (!receipt) return;
    const operation = beginPrint();
    try {
      await downloadNotaVentaPdf(
        receipt,
        orderHeader,
        auth?.company,
        operation,
      );
    } finally {
      operation.release();
    }
  };

  const handleWhatsapp = () => {
    if (!receipt) return;

    const cleanPhone = toWhatsAppDigits(receipt.customer.phoneNumber);

    const trackingUrl = buildTrackingUrl(receipt.orderNumber);
    const message = `Hola ${receipt.customer.fullName}, tu pedido N° ${receipt.orderNumber} se está procesando. A la brevedad se te enviará el comprobante de venta por este medio.\n\nPuedes rastrear tu pedido aquí: ${trackingUrl}`;

    window.open(
      `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`,
      "_blank",
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          onClose();
          document.body.style.overflow = "";
        }
      }}
    >
      <DialogContent
        id="order-receipt-print-area"
        className="max-w-3xl max-h-[90vh] overflow-y-auto overflow-x-hidden"
      >
        <DialogHeader>
          <DialogTitle>Comprobante de pedido</DialogTitle>
        </DialogHeader>

        {loading && <p>Cargando comprobante...</p>}
        {!loading && receipt && (
          <>
            {orderHeader && (
              <SaleAssignmentStatus
                key={`${auth?.company?.id}:${orderHeader.id}`}
                order={orderHeader}
                onRefresh={reloadReceipt}
              />
            )}
            <OrderReceiptView data={receipt} />
          </>
        )}

        {orderHeader && (
          <SaleUnitLifecycleActions
            key={`${receiptKey}:${orderHeader.id}`}
            order={orderHeader}
            onUpdated={(saved) => {
              reloadReceipt(saved);
              onStatusChange?.();
            }}
          />
        )}
        <div className="flex flex-wrap justify-end gap-2 mt-4">
          {orderHeader?.commercialLeadId && orderHeader.status !== "ANULADO" && orderHeader.commercialStockState === "DEFERRED" && !canPrepareDeferredManualOrder(orderHeader) && <Link className="text-sm font-semibold text-primary underline" href={commercialLeadHref(orderHeader.commercialLeadId)}>Compra confirmada · Preparar reserva de stock</Link>}
          <Button
            variant="outline"
            disabled={!receipt}
            onClick={() => {
              const trackingUrl = buildTrackingUrl(receipt.orderNumber);
              window.open(trackingUrl, "_blank");
            }}
          >
            <Truck className="h-4 w-4 mr-1" /> Rastreo
          </Button>
          {orderHeader?.unitAssignmentStatus &&
            orderHeader.unitAssignmentStatus !== "NONE" && (
              <Button variant="outline" asChild>
                <Link href={`/registrar-venta?orderId=${orderHeader.id}`}>
                  Revisar IMEI / series
                </Link>
              </Button>
            )}
          <Button variant="outline" onClick={handlePrint} disabled={!receipt}>
            Imprimir
          </Button>
          <Button
            variant="outline"
            onClick={handleDownloadPdf}
            disabled={!receipt}
          >
            Nota de venta
          </Button>
          <Button onClick={handleWhatsapp} disabled={!receipt}>
            Compartir
          </Button>
        </div>
      </DialogContent>

      {labelPreview && (
        <OrderLabelPreviewDialog
          open
          buildDocument={() =>
            buildOrderLabelDocument(
              [{ receipt: labelPreview.receipt, context: labelPreview.orderHeader }],
              auth?.company,
            )
          }
          onBeforePrint={() => prepareBeforePrint(labelPreview)}
          isCurrent={() => labelPreview.operation.isCurrent?.() ?? false}
          onClose={closeLabelPreview}
        />
      )}
      {/* Fuera de DialogContent: la carga o el error del comprobante no lo desmontan. */}
      {labels.dialog}

      <PaymentProofUploadModal
        open={uploadOpen}
        paymentId={selectedPaymentId}
        onClose={() => setUploadOpen(false)}
        onSuccess={() => reloadReceipt()}
      />
    </Dialog>
  );
}
