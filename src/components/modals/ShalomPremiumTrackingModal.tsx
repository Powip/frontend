"use client";

import { useEffect, useState, useCallback } from "react";
import {
  X,
  Package,
  Truck,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  ExternalLink,
  MapPin,
  ClipboardList,
  FileText,
  Download,
  Printer,
  RefreshCw,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { OrderHeader } from "@/interfaces/IOrder";
import {
  trackShalomShipment,
  generateShalomTicketPdf,
} from "@/services/shalomService";
import { shalomDocumentErrorMessage } from "@/components/shalom/shalomDocumentError";
import { formatShalomSyncedAt } from "@/components/tracking/shalomSyncedAt";
import { useAuth } from "@/contexts/AuthContext";
import { getPendingPayment } from "@/app/centro-envios/components/shipmentUtils";

interface ShippingGuide {
  id: string;
  guideNumber: string;
  notes?: string | null;
  created_at: string;
}

interface ShalomPremiumTrackingModalProps {
  open: boolean;
  onClose: () => void;
  order: OrderHeader | null;
  guide?: ShippingGuide | null;
}

export default function ShalomPremiumTrackingModal({
  open,
  onClose,
  order,
  guide,
}: ShalomPremiumTrackingModalProps) {
  const { auth } = useAuth();
  const [trackingData, setTrackingData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [dynamicPdfUrl, setDynamicPdfUrl] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const loadPdf = useCallback(async () => {
    if (!auth?.accessToken || !auth?.company?.id || !order?.externalTrackingNumber || !order?.shippingCode) return;

    setLoadingPdf(true);
    setDynamicPdfUrl(null);
    setPdfError(null);
    try {
      const blob = await generateShalomTicketPdf(
        auth.accessToken,
        order.externalTrackingNumber,
        order.shippingCode,
        auth.company.id,
      );
      const url = URL.createObjectURL(blob) + "#toolbar=0&navpanes=0&scrollbar=0&view=FitH";
      setDynamicPdfUrl(url);
    } catch (error: any) {
      console.error("❌ Error loading PDF:", error.response?.data ?? error);
      setPdfError((await shalomDocumentErrorMessage(error)) ?? "No se pudo cargar el comprobante de Shalom. Reintenta en unos momentos.");
    } finally {
      setLoadingPdf(false);
    }
  }, [auth?.accessToken, auth?.company?.id, order?.externalTrackingNumber, order?.shippingCode]);

  const loadTracking = useCallback(async (refresh = false) => {
    if (!auth?.accessToken || !auth?.company?.id || !order?.externalTrackingNumber || !order?.shippingCode) return;

    setLoading(true);
    try {
      const raw = await trackShalomShipment(
        auth.accessToken,
        auth.company.id,
        order.externalTrackingNumber,
        order.shippingCode,
        refresh ? { refresh: true } : undefined,
      );
      setSyncedAt(typeof raw?.syncedAt === "string" ? raw.syncedAt : null);
      let payload: any = raw;
      for (let i = 0; i < 3; i++) {
        if (payload?.search || payload?.statuses) break;
        if (payload?.data) { payload = payload.data; continue; }
        break;
      }
      setTrackingData(payload);
    } catch (error: any) {
      console.error("❌ Error loading tracking:", error.response?.data ?? error);
    } finally {
      setLoading(false);
    }
  }, [auth?.accessToken, auth?.company?.id, order?.externalTrackingNumber, order?.shippingCode]);

  useEffect(() => {
    if (!open) return;
    if (order?.externalTrackingNumber && order?.shippingCode && auth?.accessToken) {
      loadPdf();
      if (auth?.company?.id) loadTracking(false);
    }
    return () => {
      setDynamicPdfUrl((prev) => { if (prev) URL.revokeObjectURL(prev.split("#")[0]); return null; });
    };
  }, [open, order?.externalTrackingNumber, order?.shippingCode, auth?.accessToken, auth?.company?.id, loadPdf, loadTracking]);

  if (!order) return null;

  // Use shalomExternalStatus if available (from Shalom API), otherwise fallback to order.status
  const currentStatus = (order as any).shalomExternalStatus || order.status;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-7xl h-[90vh] flex flex-col p-0 overflow-hidden bg-slate-50 dark:bg-slate-950 border-none">
        <DialogHeader className="p-6 bg-white dark:bg-slate-900 border-b dark:border-slate-800 shrink-0">
          <div className="flex justify-between items-center">
            <div>
              <DialogTitle className="text-xl font-bold text-slate-800 dark:text-slate-100">
                Seguimiento del Envío
              </DialogTitle>
              <p className="text-sm text-muted-foreground mt-1">
                Orden #{order.orderNumber} • {order.customer?.fullName}
              </p>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex flex-col items-end">
                <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">
                  Estado Shalom
                </span>
                <Badge
                  className={
                    order.shalomStatus === "ENTREGADO"
                      ? "bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-950/50 border-green-200 dark:border-green-900/50"
                      : order.shalomStatus === "EN_TRANSITO"
                        ? "bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-950/50 border-blue-200 dark:border-blue-900/50"
                        : order.shalomStatus === "PENDIENTE" ||
                            order.shalomStatus === "EXITOSO"
                          ? "bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-950/50 border-green-200 dark:border-green-900/50"
                          : order.shalomStatus === "FALLIDO"
                            ? "bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/50 border-red-200 dark:border-red-900/50"
                            : "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950/50 border-amber-200 dark:border-amber-900/50"
                  }
                >
                  {order.shalomStatus || "Sin estado"}
                </Badge>
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="mt-8 px-4">
            <div className="relative flex justify-between">
              <div className="absolute top-1/2 left-0 w-full h-0.5 bg-slate-200 dark:bg-slate-800 -translate-y-1/2 z-0" />
              <div
                className="absolute top-1/2 left-0 h-0.5 bg-green-500 -translate-y-1/2 z-0 transition-[width,opacity,transform]"
                style={{
                  width:
                    order.shalomStatus === "ENTREGADO"
                      ? "100%"
                      : order.shalomStatus === "EN_TRANSITO"
                        ? "50%"
                        : order.shalomStatus === "PENDIENTE" ||
                            order.shalomStatus === "EXITOSO"
                          ? "33%"
                          : "0%",
                }}
              />

              <div className="relative z-10 flex flex-col items-center gap-2">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-colors ${
                    order.shalomStatus === "PENDIENTE" ||
                    order.shalomStatus === "EXITOSO" ||
                    order.shalomStatus === "EN_TRANSITO" ||
                    order.shalomStatus === "ENTREGADO"
                      ? "bg-green-500 border-green-500 text-white"
                      : "bg-white dark:bg-slate-900 border-green-500 text-green-500 ring-4 ring-green-50 dark:ring-green-900/20"
                  }`}
                >
                  <Clock className="h-4 w-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase">
                  Registrado
                </span>
              </div>

              <div className="relative z-10 flex flex-col items-center gap-2">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-colors ${
                    order.shalomStatus === "EN_TRANSITO" ||
                    order.shalomStatus === "ENTREGADO"
                      ? "bg-green-500 border-green-500 text-white"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500"
                  }`}
                >
                  <Truck className="h-4 w-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase">
                  En Camino
                </span>
              </div>

              <div className="relative z-10 flex flex-col items-center gap-2">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-colors ${
                    order.shalomStatus === "ENTREGADO"
                      ? "bg-green-500 border-green-500 text-white"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500"
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase">
                  Entregado
                </span>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 flex overflow-hidden">
          {/* Left Panel: Events & Products */}
          <div className="w-[45%] border-r dark:border-slate-800 flex flex-col overflow-hidden bg-white dark:bg-slate-900">
            <ScrollArea className="flex-1 min-h-0">
              <div className="p-6 space-y-8">
                {/* Tracking: Ruta */}
                {trackingData?.search && (
                  <div className="space-y-3">
                    {/* Ruta origen → destino */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border dark:border-slate-800">
                        <p className="text-[9px] uppercase font-bold text-slate-400 dark:text-slate-500 mb-1">Origen</p>
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{trackingData.search.data?.origen?.nombre || "-"}</p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">{trackingData.search.data?.origen?.direccion || ""}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border dark:border-slate-800">
                        <p className="text-[9px] uppercase font-bold text-slate-400 dark:text-slate-500 mb-1">Destino</p>
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{trackingData.search.data?.destino?.nombre || "-"}</p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">{trackingData.search.data?.destino?.direccion || ""}</p>
                      </div>
                    </div>

                    {/* Remitente → Destinatario */}
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border dark:border-slate-800">
                      <div className="flex-1 min-w-0">
                        <p className="text-[9px] uppercase font-bold text-slate-400 dark:text-slate-500 mb-0.5">Remitente</p>
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">{trackingData.search.data?.remitente?.nombre || "-"}</p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">{trackingData.search.data?.remitente?.documento || ""}</p>
                      </div>
                      <div className="text-slate-300 dark:text-slate-600 text-lg font-bold shrink-0">›</div>
                      <div className="flex-1 min-w-0 text-right">
                        <p className="text-[9px] uppercase font-bold text-slate-400 dark:text-slate-500 mb-0.5">Destinatario</p>
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">{trackingData.search.data?.destinatario?.nombre || "-"}</p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">{trackingData.search.data?.destinatario?.documento || ""}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tracking: Pipeline de estados */}
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <div className="p-1.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-lg">
                      <Truck className="h-4 w-4" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 uppercase tracking-tight">
                      Progreso del Envío
                    </h3>
                    <div className="ml-auto flex items-center gap-2">
                      {formatShalomSyncedAt(syncedAt) && (
                        <span
                          className="text-[10px] text-slate-400 dark:text-slate-500"
                          data-testid="shalom-synced-at"
                        >
                          {formatShalomSyncedAt(syncedAt)}
                        </span>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1.5"
                        disabled={loading}
                        onClick={() => void loadTracking(true)}
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                        />
                        {loading ? "Actualizando..." : "Actualizar estado"}
                      </Button>
                    </div>
                  </div>

                  {loading ? (
                    <p className="text-xs text-muted-foreground animate-pulse pl-2">Consultando Shalom...</p>
                  ) : !trackingData ? (
                    <p className="text-xs text-muted-foreground italic pl-2">Sin datos de seguimiento.</p>
                  ) : (() => {
                    const steps = [
                      { key: "registrado", label: "Registrado" },
                      { key: "origen",     label: "En origen" },
                      { key: "transito",   label: "En tránsito" },
                      { key: "destino",    label: "En destino" },
                      { key: "reparto",    label: "En reparto" },
                      { key: "entregado",  label: "Entregado" },
                    ];
                    const statuses = trackingData?.statuses?.data || {};
                    const lastDoneIdx = steps.reduce((acc, s, i) => statuses[s.key] ? i : acc, -1);
                    // Texto tal cual lo dio Shalom: si Powip no lo reconoce, el paso queda en «En tránsito»
                    // y este texto deja ver qué dijo Shalom en realidad.
                    const shalomText =
                      typeof trackingData?.statuses?.message === "string" ? trackingData.statuses.message.trim() : "";

                    return (
                      <div className="space-y-1">
                        {shalomText && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 pb-1" data-testid="shalom-status-text">
                            Shalom: «{shalomText}»
                          </p>
                        )}
                        {steps.map((step, idx) => {
                          const done = !!statuses[step.key];
                          const active = idx === lastDoneIdx;
                          return (
                            <div key={step.key} className="flex items-start gap-3">
                              <div className="flex flex-col items-center pt-0.5">
                                <div className={`w-3 h-3 rounded-full border-2 shrink-0 ${
                                  done
                                    ? active
                                      ? "bg-blue-500 border-blue-500"
                                      : "bg-green-500 border-green-500"
                                    : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600"
                                }`} />
                                {idx < steps.length - 1 && (
                                  <div className={`w-0.5 h-5 mt-0.5 ${done ? "bg-green-400" : "bg-slate-200 dark:bg-slate-700"}`} />
                                )}
                              </div>
                              <div className="pb-1">
                                <p className={`text-xs font-semibold ${done ? "text-slate-800 dark:text-slate-100" : "text-slate-400 dark:text-slate-600"}`}>
                                  {step.label}
                                </p>
                                {done && statuses[step.key]?.fecha && (
                                  <p className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-1 mt-0.5">
                                    <Clock className="h-2.5 w-2.5" />
                                    {statuses[step.key].fecha}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                  {/* Ni el intermediario ni la API oficial de Shalom permiten anular una guía desde Powip, y Shalom
                      no avisa cambios por webhook: el estado se consulta cada pocas horas o con «Actualizar estado». */}
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 pt-2" data-testid="shalom-void-hint">
                    Para anular esta guía, hazlo en Shalom Pro: Powip no anula guías de Shalom.
                  </p>
                </div>

                <Separator />

                {/* Products */}
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <div className="p-1.5 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 rounded-lg">
                      <ClipboardList className="h-4 w-4" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 uppercase tracking-tight">
                      Productos de envío
                    </h3>
                  </div>

                  <div className="space-y-3">
                    {order.items?.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-3 rounded-xl border dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-white dark:bg-slate-800 border dark:border-slate-700 flex items-center justify-center">
                            <Package className="h-5 w-5 text-slate-400 dark:text-slate-500" />
                          </div>
                          <div>
                            <p className="text-xs font-medium text-slate-700 dark:text-slate-200 line-clamp-1">
                              {item.productName}
                            </p>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500">
                              SKU: {item.sku || "N/A"}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                            x{item.quantity}
                          </p>
                          <p className="text-[10px] text-slate-400 dark:text-slate-500">
                            PEN {item.unitPrice}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </ScrollArea>
          </div>

          {/* Right Panel: PDF & Key */}
          <div className="flex-1 flex flex-col relative">
            {/* PDF action bar */}
            {dynamicPdfUrl && (
              <div className="flex items-center justify-end gap-2 px-4 py-2 bg-white dark:bg-slate-900 border-b dark:border-slate-800 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5"
                  onClick={() => {
                    const a = document.createElement("a");
                    // Crear URL sin el hash para la descarga
                    a.href = dynamicPdfUrl.split("#")[0];
                    a.download = `ticket-shalom-${order?.shippingCode || "guia"}.pdf`;
                    a.click();
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5"
                  onClick={() => {
                    const win = window.open(dynamicPdfUrl.split("#")[0], "_blank");
                    win?.focus();
                    win?.print();
                  }}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimir
                </Button>
              </div>
            )}
            <div className="flex-1 bg-slate-200 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
              {loadingPdf ? (
                <div className="flex flex-col items-center gap-3 text-blue-500 animate-pulse">
                  <Clock className="h-8 w-8 animate-spin" />
                  <p className="text-xs font-bold uppercase tracking-widest">
                    Generando Ticket...
                  </p>
                </div>
              ) : dynamicPdfUrl ? (
                <embed
                  src={dynamicPdfUrl}
                  type="application/pdf"
                  className="w-full h-full border-none"
                />
              ) : (
                <div className="flex flex-col items-center gap-3 text-slate-400 dark:text-slate-600">
                  <FileText className="h-12 w-12 opacity-20" />
                  <p className="text-xs font-medium italic">
                    Documento de agencia no disponible
                  </p>
                  {pdfError && (
                    <p className="max-w-xs text-center text-xs text-slate-500 dark:text-slate-400" data-testid="shalom-pdf-error">
                      {pdfError}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Floating Key Card */}
            <div className="absolute bottom-6 right-6 w-64 p-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-100 dark:border-slate-800 ring-1 ring-black/5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 tracking-wider">
                    Detalle del Courier
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[8px] h-4 bg-orange-50 dark:bg-orange-950/30 text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-900/50 uppercase font-black"
                  >
                    Shalom
                  </Badge>
                </div>
                <div className="flex items-center justify-between mt-1">
                  <div className="flex flex-col">
                    <span className="text-[9px] text-slate-400 dark:text-slate-500">
                      Clave de Seguridad
                    </span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-sm font-black text-slate-800 dark:text-slate-100 tracking-widest font-mono">
                        {getPendingPayment(order) > 0
                          ? "Bloqueada"
                          : showKey
                            ? order.shippingKey || "SIN CLAVE"
                            : "****"}
                      </span>
                      {getPendingPayment(order) <= 0 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                          onClick={() => setShowKey(!showKey)}
                        >
                          {showKey ? (
                            <EyeOff className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                          ) : (
                            <Eye className="h-3.5 w-3.5 text-blue-500" />
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <div className="flex flex-col items-end">
                      <span className="text-[9px] text-slate-400 dark:text-slate-500">
                        N° Guía
                      </span>
                      <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 font-mono">
                        {order.externalTrackingNumber || "-"}
                      </span>
                    </div>
                    <div className="flex flex-col items-end">
                      <span className="text-[9px] text-slate-400 dark:text-slate-500">
                        Código
                      </span>
                      <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 font-mono">
                        {order.shippingCode || "-"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
