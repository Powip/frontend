"use client";

import { ExternalOrderNumberCell, ExternalOrderNumberHead } from "@/components/orders/ExternalOrderNumberColumn";
import { hasExternalOrderNumbers } from "@/lib/externalOrderNumber";
import { OrderOriginLabel } from "@/app/operaciones/_shared/OrderOriginLabel";

import { OperationsDataError } from "@/app/operaciones/_shared/OperationsDataError";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";
import { useBusinessGuides } from "@/hooks/useBusinessGuides";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { saveAs } from "file-saver";
import { DateRange } from "react-day-picker";
import {
  Truck,
  Search,
  RefreshCw,
  FileText,
  Printer,
  Package,
  Clock,
  MapPin,
  AlertCircle,
  Calculator,
  ArrowRight,
  User,
  CheckCircle2,
  X,
  FileSpreadsheet,
  CalendarIcon,
  ChevronDown,
  Loader2,
  Lock,
} from "lucide-react";
import PaymentVerificationModal from "@/components/modals/PaymentVerificationModal";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Pagination } from "@/components/ui/pagination";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { PickupKeysBar } from "@/components/guides-v23/PickupKeysBar";
import { useCanExportGuides } from "@/components/guides-v23/useCanExportGuides";
import axios from "@/lib/axiosAuth";
import { toast } from "sonner";
import {
  getShalomConfig,
  quoteShalom,
  trackShalomGuide,
  updateGuideQuote
} from "@/services/shalomService";
import {
  OrderDetailButton,
  OrderDetailModalProvider,
} from "@/components/orders/OrderDetailModal";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { ShippingCostCell } from "@/components/couriers/ShippingCostCell";
import ShalomDocumentModal from "@/components/modals/ShalomDocumentModal";
import ShalomOrderTrackingView from "@/components/tracking/ShalomOrderTrackingView";
import AliclikOrderTrackingView from "@/components/tracking/AliclikOrderTrackingView";
import EvaOrderTrackingView from "@/components/tracking/EvaOrderTrackingView";
import OlvaOrderTrackingView from "@/components/couriers/OlvaOrderTrackingView";
import { OLVA_SHIPMENT_STATUS_LABELS } from "@/features/olva/olva-shipment/constants/olva-shipment.constants";
import { getPendingPayment, isShippingKeyLocked, trackingUrlFor } from "@/app/centro-envios/components/shipmentUtils";
import { fetchCouriers } from "@/services/courierService";
import { getEvaCredentials } from "@/services/evaService";
import { getAliclikCredentials } from "@/services/aliclikService";
import { OrderHeader } from "@/interfaces/IOrder";
import {
  isAliclikCourier,
  isEvaCourier,
  isOlvaCourier,
  isShalomCourier,
} from "@/utils/courierNormalizer";
import { isOrderTrackable } from "@/utils/domain/courier-tracking";
import { formatShalomSyncedAt } from "@/components/tracking/shalomSyncedAt";
import { useShalomLiveStatuses, SHALOM_STEP_STYLES, SHALOM_STEP_ICONS } from "@/components/tracking/useShalomLiveStatus";
import {
  CourierStatusBadge,
  courierStatusFilterKey,
  getOrderCourierStatus,
  SHALOM_STATUS_LABELS,
  ALICLIK_STATUS_LABELS,
} from "@/components/tracking/CourierStatusBadge";
import { STATUS_LABEL as EVA_STATUS_LABEL } from "@/components/eva/EvaStatusBadge";
import { StickyColumnsFrame } from "@/components/ui/sticky-columns";
import { ClaveOEnviar } from "@/components/guides-v23/EnviarClave";
import { orderFinancialState } from "@/utils/orderState";
import { costoSinInformar, guardarGuiaEnFila, REGISTRO_VENCIDO } from "@/components/guides-v23/registros";
import { REGISTROS_RASTREO_KEY, sinGuiaVencida, useGuiasVencidas, useRegistrosRastreo } from "@/components/guides-v23/useRegistrosRastreo";
import { isValidManualGuideNumber, isValidManualTrackingCode } from "@/components/shalom/ShalomManualRegisterForm";
import { claveValida } from "@/components/guides-v23/solicitudes";
import { isCompanyOwnerAuth } from "@/lib/shippingKeyAccess";

function money(n: number): string {
  return `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// EVA/Aliclik/Shalom pueden despachar un pedido sin pasar por una guía
// propia (ver `allOrderRows`), así que `order.courier` puede venir vacío
// para esos casos — se completa con la integración detectada.
function courierLabel(order: OrderHeader): string {
  if (order.courier) return isEvaCourier(order.courier) ? "EVA Courier" : order.courier;
  if (order.evaStatus) return "EVA Courier";
  if (order.aliclikDispatchStatus) return "Aliclik";
  if (order.shalomStatus) return "Shalom";
  return "-";
}

// La fecha de despacho salía en blanco para todo pedido despachado por
// EVA/Aliclik/Shalom sin guía interna (ver comentario en `dispatchedOrders`
// más abajo) — `dispatchDateByOrderId` solo conoce fechas de guías propias
// de ms-courier. A falta de un campo real de "fecha de despacho", se usa
// `updated_at` como mejor aproximación disponible (mismo criterio que el
// fix de Cierre del Día).
function dispatchDateFor(
  order: OrderHeader,
  dispatchDateByOrderId: Map<string, string>,
): string {
  return dispatchDateByOrderId.get(order.id) ?? order.updated_at;
}

// Total de unidades del pedido (suma de cantidades de todos los items) —
// para la columna "Pedidos" del export a Excel.
function itemsQuantity(order: OrderHeader): number {
  return order.items?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
}

// Resumen legible de los productos del pedido para la columna "Productos".
function productsSummary(order: OrderHeader): string {
  if (!order.items || order.items.length === 0) return "-";
  return order.items.map((item) => `${item.productName} x${item.quantity}`).join("; ");
}

function courierTabValue(courierName: string): string {
  return `courier-${courierName.toLowerCase().replace(/\s+/g, "-")}`;
}

// "YYYY-MM-DD" en horario LOCAL — a propósito no usa toISOString(), que
// convierte a UTC y desalinea la comparación contra `created_at` (un pedido
// creado de noche en Lima puede caer en la madrugada UTC del día siguiente,
// haciendo que un pedido del 5/7 local matchee el filtro del 6/7). Se usa
// tanto para las fechas elegidas en el Calendar como para `created_at`, así
// ambos lados de la comparación quedan en el mismo horario.
function dateKey(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const ITEMS_PER_PAGE = 15;

const TRACKING_FIELDS = [
  { key: "externalTrackingNumber", label: "Nro Tracking", placeholder: "Nro Tracking..." },
  { key: "shippingCode", label: "Código", placeholder: "Código..." },
  { key: "shippingOffice", label: "Oficina", placeholder: "Oficina..." },
  { key: "shippingKey", label: "Clave", placeholder: "" },
] as const;

/**
 * Columnas congeladas de las tablas de Rastreo Courier ("Todos" y por courier específico):
 * solo N° Pedido a la izquierda y Clave/Acciones a la derecha. Todo lo demás se mueve con el
 * scroll horizontal. z-20/bg-muted para el header, z-10/bg-background para el body (fondo opaco:
 * nada se ve a través de una columna fija).
 *
 * Los offsets (left/right) NO van en clases fijas: los calcula StickyColumnsFrame con el ancho
 * real de cada columna. N° Pedido fija en todo ancho; Clave/Acciones desde sm (en un móvil de
 * 390 px no caben las tres fijas y el scroll sin espacio).
 */
/** Tabla con scroll propio (alto limitado): la barra horizontal queda a la vista y el encabezado fijo arriba. */
const TRACKING_TABLE_FRAME =
  "border-t border-border [&_[data-slot=table-container]]:max-h-[calc(100dvh-14rem)] [&_[data-slot=table-container]]:min-h-48 [&_[data-slot=table-container]]:overflow-auto";
const STICKY_FIRST_HEAD = "sticky z-20 bg-muted";
const STICKY_FIRST_BODY = "sticky z-10 bg-background";
const STICKY_RIGHT_HEAD = "sm:sticky z-20 bg-muted";
const STICKY_RIGHT_BODY = "sm:sticky z-10 bg-background";

/** Agencia de destino de un pedido de Shalom cuya oficina guardada es solo el nombre del courier. */
export function shalomDestinationOffice(order: OrderHeader): string | null {
  return isShalomCourier(order.shippingOffice) && order.shalomDestinationAgency ? order.shalomDestinationAgency : null;
}

/** Guía creada por la API (guarda la agencia de origen); una escrita a mano no la tiene. */
function isShalomApiGuide(order: OrderHeader): boolean {
  return isShalomCourier(order.courier) && !!order.externalTrackingNumber && !!order.shalomOriginAgency && order.shalomStatus !== "FALLIDO";
}

type TrackingFieldKey = (typeof TRACKING_FIELDS)[number]["key"];

function trackingValuesOf(order: OrderHeader, keyHidden: boolean, revealedKey: string | null = null): Record<TrackingFieldKey, string> {
  return {
    externalTrackingNumber: order.externalTrackingNumber || "",
    shippingCode: order.shippingCode || "",
    shippingOffice: order.shippingOffice || "",
    // Bloqueada o tras el candado: el valor nunca entra al estado ni al DOM hasta que se abre con aviso.
    shippingKey: keyHidden ? "" : revealedKey ?? (order.shippingKey || ""),
  };
}

/**
 * Campos de tracking manual (mismos 4 que "Información de Seguimiento" en
 * CustomerServiceModal) editables directo desde la fila de la tabla, para
 * couriers sin integración propia donde alguien tiene que tipear el
 * número/código/oficina/clave a mano. Autoguarda solo — sin botón: al salir
 * de cualquiera de los 4 campos (blur) guarda en un solo PATCH todos los que
 * hayan cambiado desde el último valor conocido.
 *
 * Clave: con saldo pendiente y sin comprobante de pago se muestra bloqueada
 * (no se renderiza el valor); al subir el comprobante, o sin saldo, se ve y
 * se edita. Sin clave el campo queda en blanco y editable.
 */
function TrackingInputCells({
  order,
  onSaved,
  onPaymentUpdated,
  guiasV23 = false,
  children,
}: {
  order: OrderHeader;
  /** Botones de la columna Acciones; al editar una guía a mano se suman Guardar y Deshacer. */
  children: React.ReactNode;
  /** FEAT-43: los datos de una guía registrada por la API de Shalom son de solo lectura. */
  guiasV23?: boolean;
  onSaved: (orderId: string, patch: Partial<Record<TrackingFieldKey, string | null>>) => void;
  onPaymentUpdated?: () => void;
}) {
  const { auth } = useAuth();
  const shalomOffice = shalomDestinationOffice(order);
  const readOnly = guiasV23 && isShalomApiGuide(order);
  // FEAT-43: una guía de Shalom escrita a mano no se guarda sola: queda en el historial de guías del pedido.
  const manual = guiasV23 && isShalomCourier(order.courier) && !readOnly;
  const keyLocked = isShippingKeyLocked(order);
  // Solo el dueño del negocio ve la clave sin aviso; el resto la abre con candado.
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const keyPadlocked =
    !keyLocked && !isCompanyOwnerAuth(auth) && revealedKey === null && (!!order.hasShippingKey || !!order.shippingKey);
  const valuesOf = () => {
    const base = trackingValuesOf(order, keyLocked || keyPadlocked, revealedKey);
    if (!manual) return base;
    return { ...base, shippingOffice: shalomOffice ?? (isShalomCourier(base.shippingOffice) ? "" : base.shippingOffice) };
  };
  const original = valuesOf();
  const [values, setValues] = useState<Record<TrackingFieldKey, string>>(original);
  const [saving, setSaving] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);
  useEffect(() => {
    setValues(valuesOf());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    order.id,
    order.externalTrackingNumber,
    order.shippingCode,
    order.shippingOffice,
    order.shippingKey,
    shalomOffice,
    manual,
    keyLocked,
    keyPadlocked,
    revealedKey,
  ]);

  const handleAutoSave = async () => {
    const dirty = TRACKING_FIELDS.some(({ key }) => values[key] !== original[key]);
    if (!dirty || saving) return;
    setSaving(true);
    try {
      const payload: Partial<Record<TrackingFieldKey, string | null>> = {};
      TRACKING_FIELDS.forEach(({ key }) => {
        if (values[key] !== original[key]) payload[key] = values[key] || null;
      });
      if (Object.keys(payload).length === 0) return;
      // Lo que esta pantalla creía tener: si otra persona ya lo cambió, el servidor responde 409 y no escribe.
      const expected = {
        ...("externalTrackingNumber" in payload ? { expectedExternalTrackingNumber: original.externalTrackingNumber || null } : {}),
        ...("shippingCode" in payload ? { expectedShippingCode: original.shippingCode || null } : {}),
      };
      await axios.patch(`${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${order.id}`, { ...payload, ...expected });
      toast.success("Tracking guardado");
      // Actualiza el estado local en vez de refetchear todo — un refetch acá
      // ponía la tabla entera en loading (skeleton) cada vez que se
      // autoguardaba un campo, perdiendo el foco/valores de otras filas que
      // se estuvieran editando al mismo tiempo.
      onSaved(order.id, payload);
    } catch (error) {
      const conflict = (error as { response?: { status?: number; data?: { message?: string } } })?.response;
      toast.error(conflict?.status === 409 && conflict.data?.message ? conflict.data.message : "No se pudo guardar el tracking");
    } finally {
      setSaving(false);
    }
  };

  const changed = (key: TrackingFieldKey) => values[key].trim() !== original[key];
  const dirty = manual && TRACKING_FIELDS.some(({ key }) => changed(key));
  const hadGuide = !!original.externalTrackingNumber;
  const removing = hadGuide && !values.externalTrackingNumber.trim() && !values.shippingCode.trim();
  const guideChanged =
    changed("externalTrackingNumber") || changed("shippingCode") || (hadGuide && changed("shippingOffice"));
  const problem = !dirty
    ? null
    : guideChanged && !removing && !isValidManualGuideNumber(values.externalTrackingNumber)
      ? "Escribe el número de tracking: solo números, mínimo 8."
      : guideChanged && !removing && !isValidManualTrackingCode(values.shippingCode)
        ? "Escribe el código de Shalom: 4 letras o números."
        : changed("shippingKey") && values.shippingKey.trim() !== "" && !claveValida(values.shippingKey.trim())
          ? "La clave tiene 4 números distintos y sin secuencias."
          : null;

  const handleManualSave = async () => {
    if (!dirty || problem || saving) return;
    setSaving(true);
    try {
      const guardado = await guardarGuiaEnFila(
        order.id,
        guideChanged
          ? removing
            ? "eliminar"
            : {
                numero: values.externalTrackingNumber.trim(),
                codigo: values.shippingCode.trim().toUpperCase(),
                ...(values.shippingOffice.trim() && { oficina: values.shippingOffice.trim() }),
                ...(changed("shippingKey") && values.shippingKey.trim() && { clave: values.shippingKey.trim() }),
              }
          : null,
        hadGuide,
      );
      const payload: Partial<Record<TrackingFieldKey, string | null>> = {};
      TRACKING_FIELDS.forEach(({ key }) => {
        if (changed(key)) payload[key] = values[key].trim() || null;
      });
      if (payload.shippingCode) payload.shippingCode = payload.shippingCode.toUpperCase();
      // Sin historial (guía de antes de la versión 2.3, o pedido sin guía de salida) o solo clave u oficina: directo al pedido.
      if (!guardado) {
        await axios.patch(`${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${order.id}`, {
          ...payload,
          ...("externalTrackingNumber" in payload ? { expectedExternalTrackingNumber: original.externalTrackingNumber || null } : {}),
          ...("shippingCode" in payload ? { expectedShippingCode: original.shippingCode || null } : {}),
        });
      }
      toast.success(removing ? "Número eliminado. El pedido quedó como Sin enviar" : "Guía guardada");
      onSaved(order.id, payload);
    } catch (error) {
      const message = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
      toast.error(typeof message === "string" ? message : "No se pudo guardar la guía");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {TRACKING_FIELDS.map(({ key, placeholder }, i) => {
        const isKeyCol = key === "shippingKey";
        if (isKeyCol && keyLocked) {
          return (
            <TableCell
              key={key}
              className={`${STICKY_RIGHT_BODY} w-28 min-w-28 border-l px-2 py-2`}
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 w-24 gap-1 px-1.5 text-[10px] leading-tight"
                title="Bloqueado: saldo pendiente. Sube el comprobante de pago para ver la clave."
                aria-label={`Clave bloqueada del pedido ${order.orderNumber}: saldo pendiente. Subir comprobante`}
                onClick={() => setProofOpen(true)}
              >
                <Lock className="h-3 w-3 shrink-0" />
                <span className="truncate">Bloqueado: saldo pendiente</span>
              </Button>
              {proofOpen && (
                <PaymentVerificationModal
                  open
                  onClose={() => setProofOpen(false)}
                  orderId={order.id}
                  orderNumber={order.orderNumber}
                  onPaymentUpdated={onPaymentUpdated}
                />
              )}
            </TableCell>
          );
        }
        if (isKeyCol && keyPadlocked) {
          return (
            <TableCell key={key} className={`${STICKY_RIGHT_BODY} w-28 min-w-28 border-l px-2 py-2`}>
              <ClaveOEnviar
                order={{ ...order, customerName: order.customer?.fullName ?? null, phone: order.customer?.phoneNumber ?? null }}
                listo={orderFinancialState(order).isPaid}
                onRevealed={(k) => setRevealedKey(k)}
              />
            </TableCell>
          );
        }
        // Shalom: `shippingOffice` guarda «Shalom»; la oficina del pedido es la agencia de destino.
        if (key === "shippingOffice" && shalomOffice && !manual) {
          return (
            <TableCell key={key} className="px-2 py-2">
              <span className="block w-28 truncate text-[11px]" title={shalomOffice}>{shalomOffice}</span>
            </TableCell>
          );
        }
        if (readOnly && !isKeyCol) {
          return (
            <TableCell key={key} className="px-2 py-2">
              <span className="font-mono text-[11px]" title="Lo registró Shalom: para cambiarlo, vuelve a registrar el pedido.">
                {values[key] || "-"}
              </span>
            </TableCell>
          );
        }
        return (
          <TableCell
            key={key}
            className={
              isKeyCol
                ? `${STICKY_RIGHT_BODY} w-28 min-w-28 border-l px-2 py-2`
                : "px-2 py-2"
            }
          >
            <div className="flex items-center gap-1">
              <Input
                type="text"
                aria-label={isKeyCol ? `Clave del pedido ${order.orderNumber}` : manual ? `${TRACKING_FIELDS[i].label} del pedido ${order.orderNumber}` : undefined}
                placeholder={placeholder}
                value={values[key]}
                onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
                onBlur={manual ? undefined : handleAutoSave}
                className="h-7 w-24 text-[11px]"
              />
              {i === TRACKING_FIELDS.length - 1 && saving && (
                <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
              )}
            </div>
          </TableCell>
        );
      })}
      <TableCell className={`${STICKY_RIGHT_BODY} w-28 min-w-28 px-4 py-3 text-right`}>
        <div className="flex items-center justify-end gap-1">{children}</div>
        {dirty && (
          <div className="mt-1 flex flex-col items-stretch gap-1">
            <Button
              type="button"
              size="sm"
              variant={removing ? "destructive" : "default"}
              className="h-7 px-2 text-[11px]"
              disabled={saving || !!problem}
              title={problem ?? undefined}
              onClick={() => void handleManualSave()}
            >
              {removing ? "Eliminar guía" : "Guardar"}
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" disabled={saving} onClick={() => setValues(original)}>
              Deshacer
            </Button>
            {problem && <span className="whitespace-normal text-left text-[10px] leading-tight text-muted-foreground">{problem}</span>}
          </div>
        )}
      </TableCell>
    </>
  );
}

interface TrackingGuide {
  id: string;
  guideNumber: string;
  courierName: string;
  status: string;
  created_at: string;
  originAgencyName?: string;
  destinationAgencyName?: string;
  quotedAmount?: number;
  quotedCurrency?: string;
  orders: {
    id: string;
    orderNumber: string;
    customerName: string;
    trackingInfo?: {
      orderNumber: string;
      orderCode: string;
    };
  }[];
  externalGuideReference?: string;
  externalCarrierId?: string;
  shalomTrackingData?: any;
}

/** Clave del filtro de estado para las guías vencidas (misma forma que `courierStatusFilterKey`). */
const FILTRO_VENCIDO = `shalom:${REGISTRO_VENCIDO.texto}`;

export default function CourierTrackingView({ initialSearch }: { initialSearch?: string } = {}) {
  const { auth } = useAuth();
  const guiasV23 = useGuiasV23();
  const canExport = useCanExportGuides();
  const guideQuery = useBusinessGuides<TrackingGuide>();
  const orderQuery = useBusinessOrders();
  const { guides } = guideQuery;
  const [quoteLoading, setQuoteLoading] = useState(false);
  const loading = guideQuery.loading || quoteLoading;
  const ordersLoading = orderQuery.loading;
  const error = guideQuery.error || orderQuery.error;
  const fetchGuides = guideQuery.refetch;
  const fetchOrders = orderQuery.refetch;
  const [search, setSearch] = useState(initialSearch ?? "");
  const [activeCarrierTab, setActiveCarrierTab] = useState("todos");

  // Qué couriers/integraciones tiene realmente la empresa — las pestañas de
  // arriba solo deben mostrar los que están configurados, no una lista fija.
  const [hasShalom, setHasShalom] = useState(false);
  const [hasAliclik, setHasAliclik] = useState(false);
  const [hasEva, setHasEva] = useState(false);

  // Pedidos (ms-ventas) para la pestaña "Todos" — trae los datos de cliente,
  // saldo y costo de envío que la guía de ms-courier no tiene.
  const [trackingPatches, setTrackingPatches] = useState<Record<string, Partial<OrderHeader>>>({});
  const orders = useMemo(() => orderQuery.orders.map((order) => ({ ...order, ...trackingPatches[order.id] })), [orderQuery.orders, trackingPatches]);
  // Comprobante REAL del courier (boleta de Shalom, traída por API) —
  // distinto de shippingProofUrl (foto de prueba de entrega, que casi nunca
  // existe todavía cuando el pedido recién se despacha). Se guarda la orden
  // completa porque ShalomDocumentModal la necesita para el PDF.
  const [docOrder, setDocOrder] = useState<OrderHeader | null>(null);

  // Couriers reales de la empresa (no los que aparecen sueltos en pedidos
  // viejos/importados) — mismo servicio que usa el resto de Operaciones.
  const [companyCouriers, setCompanyCouriers] = useState<string[]>([]);
  const [courierFilter, setCourierFilter] = useState("ALL");
  const [statusFilters, setStatusFilters] = useState<string[]>([]);
  const [saldoFilter, setSaldoFilter] = useState<"ALL" | "PENDING" | "PAID">("ALL");
  const [fechaRange, setFechaRange] = useState<DateRange | undefined>(undefined);
  const [fechaCalendarOpen, setFechaCalendarOpen] = useState(false);
  const [page, setPage] = useState(1);

  // Track State
  const [trackingModalOpen, setTrackingModalOpen] = useState(false);
  const [trackResult, setTrackResult] = useState<any>(null);
  const [trackLoading, setTrackLoading] = useState(false);
  const [selectedGuide, setSelectedGuide] = useState<TrackingGuide | null>(null);

  // Costo de envío cargado a mano: se actualiza el pedido en el caché de la lista
  // (sin volver a pedirla al servidor, que en cuentas grandes es pesado) para que
  // lo vean las dos tablas y también el KPI "Costo de envío" de Guías.
  const queryClient = useQueryClient();
  const companyId = auth?.company?.id;
  const applyTrackingPatch = useCallback((orderId: string, patch: Partial<Record<TrackingFieldKey, string | null>>) => {
    setTrackingPatches((prev) => ({ ...prev, [orderId]: { ...prev[orderId], ...patch } }));
    void queryClient.invalidateQueries({ queryKey: [REGISTROS_RASTREO_KEY] });
  }, [queryClient]);
  const applyShippingCostSaved = useCallback(
    (orderId: string, patch: { carrierShippingCost: number }) => {
      queryClient.setQueriesData<OrderHeader[]>({ queryKey: ["business-orders", companyId] }, (old) =>
        Array.isArray(old) ? old.map((o) => (o.id === orderId ? { ...o, ...patch } : o)) : old,
      );
    },
    [queryClient, companyId],
  );

  useEffect(() => {
    if (!auth?.company?.id) return;
    fetchCouriers(auth.company.id)
      .then((data) => {
        const names = data.map((c) => c.name);
        setCompanyCouriers(names);
      })
      .catch(() => setCompanyCouriers([]));
  }, [auth?.company?.id]);

  useEffect(() => {
    if (!auth?.company?.id || !auth?.accessToken) return;
    const companyId = auth.company.id;
    const token = auth.accessToken;
    // Mismo criterio que EVA/Aliclik: la pestaña se muestra si la
    // integración está activa (`isActive` de la config real), no si el
    // nombre de algún courier "manual" de la empresa contiene "shalom" —
    // ese heurístico dejaba la pestaña oculta para empresas con la
    // integración configurada y funcionando, solo porque su lista de
    // couriers no tenía ninguno llamado literalmente "Shalom".
    getShalomConfig(token, companyId)
      .then((cfg) => setHasShalom(!!cfg?.isActive))
      .catch(() => setHasShalom(false));
    getEvaCredentials(token, companyId)
      .then((cred) => setHasEva(!!cred?.isActive))
      .catch(() => setHasEva(false));
    getAliclikCredentials(token, companyId)
      .then((cred) => setHasAliclik(!!cred?.isActive))
      .catch(() => setHasAliclik(false));
  }, [auth?.company?.id, auth?.accessToken]);

  // Couriers registrados en la cuenta (fetchCouriers) que no tienen una
  // integración con vista propia (Shalom y EVA sí la tienen) — cada uno de
  // estos recibe su propia pestaña genérica con la tabla de pedidos filtrada.
  // Se excluye EVA en cualquier grafía ("Eva Courier", etc.) para no duplicar
  // la pestaña "EVA Courier" que ya renderiza EvaOrderTrackingView.
  const otherCouriers = useMemo(
    () =>
      companyCouriers.filter(
        (c) => !c.toLowerCase().includes("shalom") && !isEvaCourier(c),
      ),
    [companyCouriers],
  );

  // Si la pestaña activa deja de estar disponible (el courier/integración no
  // está configurado), volver a "Todos" en vez de mostrar contenido vacío.
  useEffect(() => {
    if (activeCarrierTab === "shalom" && !hasShalom) setActiveCarrierTab("todos");
    if (activeCarrierTab === "aliclik" && !hasAliclik) setActiveCarrierTab("todos");
    if (
      activeCarrierTab.startsWith("courier-") &&
      !otherCouriers.some((c) => courierTabValue(c) === activeCarrierTab)
    ) {
      setActiveCarrierTab("todos");
    }
    if (activeCarrierTab === "eva" && !hasEva) setActiveCarrierTab("todos");
  }, [activeCarrierTab, hasShalom, hasAliclik, hasEva, otherCouriers]);

  // Fecha de despacho = cuándo se creó la guía en ms-courier (no existe un
  // campo propio en la orden) — se mapea por orderId a partir de `guides`.
  const dispatchDateByOrderId = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of guides) {
      for (const o of g.orders ?? []) map.set(o.id, g.created_at);
    }
    return map;
  }, [guides]);

  // FEAT-43 C2: el número de un registro vencido no es el tracking del pedido, tampoco en el Excel ni en el filtro.
  const { vencidas, cargando: cargandoVencidas } = useGuiasVencidas(orders, guiasV23);
  const dispatchedOrders = useMemo(
    () =>
      orders.filter(
        // "Despachado" no es solo tener guía interna (ms-courier): EVA,
        // Aliclik y Shalom pueden entregar sin pasar nunca por
        // /shipping-guides, así que un pedido cuenta como despachado si tiene
        // guía propia O quedó vinculado a cualquier integración de courier.
        // Se excluyen los anulados: conservan guía/tracking de antes de
        // anularse, pero no deben listarse como pedidos despachados vigentes.
        isOrderTrackable,
      ).map((o) => sinGuiaVencida(o, vencidas.has(o.id))),
    [orders, vencidas],
  );

  // El dropdown de filtro no puede depender solo de `companyCouriers`
  // (fetchCouriers): esos son los couriers registrados para guías propias,
  // y no incluye "EVA Courier"/"Aliclik"/"Shalom" cuando el pedido se
  // despachó por esas integraciones sin guía. Se arma con todos los
  // couriers que realmente aparecen en los pedidos despachados, más los
  // registrados (por si alguno no tiene pedidos todavía).
  const courierFilterOptions = useMemo(() => {
    const normEva = (c: string) => (isEvaCourier(c) ? "EVA Courier" : c);
    const set = new Set<string>(companyCouriers.map(normEva));
    for (const o of dispatchedOrders) set.add(courierLabel(o));
    set.delete("-");
    return Array.from(set).sort();
  }, [companyCouriers, dispatchedOrders]);

  // Opciones del filtro de estado — combina Shalom/Aliclik/EVA (únicos
  // couriers con estado de envío propio). Se listan TODOS los estados
  // posibles de cada integración presente en los pedidos despachados (no
  // solo los que ya tiene algún pedido hoy), para que no "desaparezcan" del
  // filtro estados poco frecuentes como Cancelado/Devuelto/Fallido.
  const statusFilterOptions = useMemo(() => {
    const hasShalom = dispatchedOrders.some(
      (o) => isShalomCourier(o.courier) || isShalomCourier(o.shippingOffice),
    );
    const hasAliclik = dispatchedOrders.some((o) => isAliclikCourier(o.courier));
    const hasEva = dispatchedOrders.some(
      (o) => isEvaCourier(o.courier) || isEvaCourier(o.shippingOffice),
    );
    const hasOlva = dispatchedOrders.some((o) => isOlvaCourier(o.courier) && !!o.olvaStatus);

    const map = new Map<string, { key: string; sourceLabel: string; label: string }>();
    const addAll = (
      active: boolean,
      source: "shalom" | "aliclik" | "eva" | "olva",
      sourceLabel: string,
      labels: Record<string, string>,
    ) => {
      if (!active) return;
      for (const label of Object.values(labels)) {
        const key = `${source}:${label}`;
        if (!map.has(key)) map.set(key, { key, sourceLabel, label });
      }
    };
    addAll(hasShalom, "shalom", "Shalom", SHALOM_STATUS_LABELS);
    addAll(hasShalom && guiasV23, "shalom", "Shalom", { VENCIDO: REGISTRO_VENCIDO.texto });
    addAll(hasAliclik, "aliclik", "Aliclik", ALICLIK_STATUS_LABELS);
    addAll(hasEva, "eva", "EVA", EVA_STATUS_LABEL);
    addAll(hasOlva, "olva", "Olva", OLVA_SHIPMENT_STATUS_LABELS);

    return Array.from(map.values()).sort(
      (a, b) => a.sourceLabel.localeCompare(b.sourceLabel) || a.label.localeCompare(b.label),
    );
  }, [dispatchedOrders, guiasV23]);

  // Pedidos Shalom con tracking+código (elegibles para tracking en vivo),
  // sobre TODOS los despachados — no solo la página visible. Se usa para
  // que el filtro de estados matchee contra el mismo estado en vivo que
  // pinta el badge, en vez de compararlo contra `order.shalomStatus`
  // (actualizado solo por webhook, puede estar desactualizado): antes eso
  // hacía que seleccionar un estado con pedidos visibles en pantalla
  // igual mostrara la tabla vacía.
  const shalomEligibleForFilter = useMemo(
    () =>
      dispatchedOrders.filter(
        (o) =>
          (isShalomCourier(o.courier) || isShalomCourier(o.shippingOffice)) &&
          o.externalTrackingNumber &&
          o.shippingCode,
      ),
    [dispatchedOrders],
  );
  // Solo se dispara el rastreo en vivo de TODOS los pedidos Shalom (no solo
  // la página) cuando el usuario efectivamente seleccionó un estado Shalom
  // en el filtro — evitar el costo/riesgo de 429 de rastrear todo el
  // historial cuando nadie está filtrando por estado.
  const shalomFilterTrackScope = useMemo(
    () =>
      statusFilters.some((f) => f.startsWith("shalom:") && f !== FILTRO_VENCIDO)
        ? shalomEligibleForFilter
        : [],
    [statusFilters, shalomEligibleForFilter],
  );
  const {
    liveStatuses: shalomFilterLiveStatuses,
    loadingLiveStatuses: loadingShalomFilterLiveStatuses,
  } = useShalomLiveStatuses(shalomFilterTrackScope);

  // Mismo criterio date-only que Por Liquidar/Pedidos — compara contra la
  // fecha de venta (`created_at`).
  const fechaDesde = fechaRange?.from ? dateKey(fechaRange.from) : "";
  const fechaHasta = fechaRange?.to
    ? dateKey(fechaRange.to)
    : fechaRange?.from
      ? dateKey(fechaRange.from)
      : "";

  const allOrderRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dispatchedOrders
      .filter(
        (o) => courierFilter === "ALL" || courierLabel(o) === courierFilter,
      )
      .filter((o) => {
        if (statusFilters.length === 0) return true;
        if (vencidas.has(o.id)) return statusFilters.includes(FILTRO_VENCIDO);
        // Preferir el estado en vivo de Shalom (mismo que ve el usuario en
        // el badge) cuando ya se rastreó; si no, caer al estado persistido.
        const liveLabel = shalomFilterLiveStatuses[o.id];
        if (liveLabel) return statusFilters.includes(`shalom:${liveLabel}`);
        const info = getOrderCourierStatus(o);
        return !!info && statusFilters.includes(courierStatusFilterKey(info));
      })
      .filter((o) => {
        if (saldoFilter === "ALL") return true;
        const pending = getPendingPayment(o);
        return saldoFilter === "PENDING" ? pending > 0 : pending <= 0;
      })
      .filter((o) => {
        if (!fechaDesde && !fechaHasta) return true;
        const ventaDate = o.created_at ? dateKey(o.created_at) : null;
        if (!ventaDate) return false;
        if (fechaDesde && ventaDate < fechaDesde) return false;
        if (fechaHasta && ventaDate > fechaHasta) return false;
        return true;
      })
      .filter(
        (o) =>
          !q ||
          o.orderNumber?.toLowerCase().includes(q) ||
          o.externalOrderNumber?.toLowerCase().includes(q) ||
          courierLabel(o).toLowerCase().includes(q) ||
          o.customer?.fullName?.toLowerCase().includes(q),
      )
      .sort(
        (a, b) =>
          new Date(dispatchDateFor(b, dispatchDateByOrderId)).getTime() -
          new Date(dispatchDateFor(a, dispatchDateByOrderId)).getTime(),
      );
  }, [
    dispatchedOrders,
    dispatchDateByOrderId,
    search,
    courierFilter,
    statusFilters,
    vencidas,
    shalomFilterLiveStatuses,
    saldoFilter,
    fechaDesde,
    fechaHasta,
  ]);

  useEffect(() => {
    setPage(1);
  }, [search, courierFilter, statusFilters, saldoFilter, fechaDesde, fechaHasta]);

  const totalPages = Math.max(
    1,
    Math.ceil(allOrderRows.length / ITEMS_PER_PAGE),
  );
  // Memoizado (antes era un `.slice()` plano) para que `shalomPagedOrders` de
  // abajo no reciba una referencia nueva en cada render — si no, el fetch en
  // vivo de Shalom se dispararía de nuevo con cualquier estado no
  // relacionado (hover, edición de un input, etc.), no solo al cambiar de
  // página o filtro.
  const pageRows = useMemo(
    () => allOrderRows.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE),
    [allOrderRows, page],
  );
  const registros = useRegistrosRastreo(pageRows, guides, guiasV23);
  const pagedOrderRows = useMemo(() => pageRows.map((o) => sinGuiaVencida(o, !!registros.get(o.id)?.vencidoEn)), [pageRows, registros]);

  // FEAT-31: «N° Externo» solo se dibuja si algún pedido de la lista (ya filtrada) lo trae.
  const showExternalCol = hasExternalOrderNumbers(allOrderRows);
  const orderColSpan = 16 + (showExternalCol ? 1 : 0);

  // Estado en vivo de Shalom solo para la página visible — antes consultaba
  // TODOS los pedidos despachados de Shalom del historial completo en cada
  // carga, disparando cientos de llamadas en paralelo en cuentas con mucho
  // volumen. Acotado a `pagedOrderRows` (15 filas) el costo queda fijo sin
  // importar cuántos pedidos históricos haya.
  const shalomPagedOrders = useMemo(
    () => pagedOrderRows.filter((o) => isShalomCourier(o.courier) || isShalomCourier(o.shippingOffice)),
    [pagedOrderRows],
  );
  const { liveStatuses: shalomLiveStatuses, liveSyncedAt: shalomLiveSyncedAt } =
    useShalomLiveStatuses(shalomPagedOrders);

  const handleTrackShalom = async (guide: TrackingGuide) => {
    if (!auth?.accessToken || !auth?.company?.id) return;
    
    setSelectedGuide(guide);
    setTrackingModalOpen(true);
    setTrackLoading(true);
    setTrackResult(null);

    try {
      const result = await trackShalomGuide(
        auth.accessToken,
        guide.id
      );
      setTrackResult(result);
    } catch (error) {
      setTrackResult({ error: "No se pudo obtener el rastreo de Shalom" });
    } finally {
      setTrackLoading(false);
    }
  };

  const handleQuoteDirectly = async (guide: TrackingGuide) => {
    if (!auth?.accessToken) return;

    // Para cotizar necesitamos los detalles de la guía (agencia origen, destino, paquetes)
    // Pero el usuario dice que "la cotización debería de poderse calcular" si ya existe.
    // Vamos a obtener los detalles de la guía para tener los bultos reales.
    setQuoteLoading(true);
    try {
      const res = await axios.get(
        `${process.env.NEXT_PUBLIC_API_COURIER}/shipping-guides/${guide.id}`,
        { headers: { Authorization: `Bearer ${auth.accessToken}` } }
      );
      const fullGuide = res.data;

      // Necesitamos al menos una orden para sacar los datos de bultos
      // O los datos guardados en la guía si los hubiera.
      // Como no tenemos un endpoint de "re-quote", vamos a simularlo obteniendo datos del primer pedido
      // o usando valores por defecto razonables si no están.
      
      // Fetch details of orders in guide to get package info
      const orderRes = await axios.get(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${fullGuide.orderIds[0]}/receipt`,
        { headers: { Authorization: `Bearer ${auth.accessToken}` } }
      );
      const order = orderRes.data;

      // Intentar reconstruir la cotización usando el payload guardado
      const shalomPayload = fullGuide.shalomRequestPayload;
      const meta = shalomPayload?.meta;
      const shipments = Array.isArray(shalomPayload) 
        ? shalomPayload 
        : (shalomPayload?.shipments || []);
      const firstShipment = shipments[0];
      
      const h = Number(firstShipment?.height) || 10;
      const w = Number(firstShipment?.width) || 10;
      const l = Number(firstShipment?.length) || 15;

      const quoteData = {
        origin: meta?.originAgencyId || firstShipment?.origin || fullGuide.shippingOffice || "1",
        destination: meta?.orderDestinations?.[fullGuide.orderIds?.[0]] || firstShipment?.destination || order.shippingOffice || "1",
        content: firstShipment?.content || "MERCADERIA",
        // Heurística: si es >= 1, asumimos CM y dividimos por 100. Si es < 1, ya está en metros.
        height: h < 1 ? h : h / 100,
        width: w < 1 ? w : w / 100,
        length: l < 1 ? l : l / 100,
        weight: Number(firstShipment?.weight) || 1,
        quantity: Number(firstShipment?.quantity) || 1
      };

      const quoteRes = await quoteShalom(auth.accessToken, quoteData);
      
      if (quoteRes.precio) {
        await updateGuideQuote(auth.accessToken, guide.id, quoteRes.precio, quoteRes.moneda);
        toast.success(`Cotización actualizada: ${quoteRes.moneda} ${quoteRes.precio}`);
        fetchGuides(); // Recargar tabla
      }
    } catch {
      toast.error("No se pudo calcular la cotización automáticamente");
    } finally {
      setQuoteLoading(false);
    }
  };

  const handleExportExcel = () => {
    if (allOrderRows.length === 0) {
      toast.warning("No hay pedidos para exportar con los filtros aplicados");
      return;
    }
    const rows = allOrderRows.map((o) => {
      const despachoAt = dispatchDateFor(o, dispatchDateByOrderId);
      return {
        "N° Pedido": o.orderNumber,
        "N° Externo": o.externalOrderNumber ?? "",
        Tienda: o.storeName || o.storeId || "",
        Almacén: o.stockStoreName || o.inventoryId || o.stockStoreId || "",
        "Fecha de venta": new Date(o.created_at).toLocaleDateString("es-PE"),
        Despacho: despachoAt ? new Date(despachoAt).toLocaleDateString("es-PE") : "-",
        Vendedora: o.sellerName || "-",
        "Canal de venta": o.salesChannel || "-",
        Cliente: o.customer?.fullName || "-",
        Teléfono: o.customer?.phoneNumber || "-",
        Ciudad: o.customer?.city || "-",
        Distrito: o.customer?.district || "-",
        Pedidos: itemsQuantity(o),
        Productos: productsSummary(o),
        "Saldo de deuda": getPendingPayment(o),
        Courier: courierLabel(o),
        "Costo de envío": o.carrierShippingCost ? Number(o.carrierShippingCost) : 0,
        "Número de tracking": o.externalTrackingNumber || "-",
        "Código de envío": o.shippingCode || "-",
        Oficina: shalomDestinationOffice(o) ?? (o.shippingOffice || "-"),
        "Clave de envío": isShippingKeyLocked(o) ? "Bloqueada" : o.shippingKey || (o.hasShippingKey ? "Oculta" : "-"),
        "Link de rastreo": trackingUrlFor(o),
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Rastreo Courier");
    const buffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    saveAs(
      new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      `rastreo_courier_${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };

  // "Ver" de la pestaña "Todos" y de los tabs genéricos por courier: abre el
  // modal del pedido directo en Seguimiento.
  if (error) return <OperationsDataError retry={() => Promise.all([fetchGuides(), fetchOrders()])} />;

  return (
    <OrderDetailModalProvider
      onOrderUpdated={fetchOrders}
      isOperaciones
      showTracking
      initialTab="seguimiento"
    >
      <div className="space-y-6">
        {guiasV23 && <PickupKeysBar />}
        <Tabs value={activeCarrierTab} onValueChange={setActiveCarrierTab} className="w-full">
          <TabsList className="flex h-auto w-full flex-wrap gap-1.5 rounded-xl bg-muted p-1.5 mb-6">
            {hasShalom && (
              <TabsTrigger
                value="shalom"
                className="rounded-lg px-4 py-2 text-sm font-semibold text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm"
              >
                Shalom
              </TabsTrigger>
            )}
            <TabsTrigger
              value="todos"
              className="rounded-lg px-4 py-2 text-sm font-semibold text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm"
            >
              Todos
            </TabsTrigger>
            {hasAliclik && (
              <TabsTrigger
                value="aliclik"
                className="rounded-lg px-4 py-2 text-sm font-semibold text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm"
              >
                Aliclik
              </TabsTrigger>
            )}
            {hasEva && (
              <TabsTrigger
                value="eva"
                className="rounded-lg px-4 py-2 text-sm font-semibold text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm"
              >
                EVA Courier
              </TabsTrigger>
            )}
            {otherCouriers.map((c) => (
              <TabsTrigger
                key={c}
                value={courierTabValue(c)}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm"
              >
                {c}
              </TabsTrigger>
            ))}
          </TabsList>

          {hasShalom && (
            <TabsContent value="shalom">
              <Card className="border-border shadow-sm">
                <CardHeader className="pb-3 px-4">
                  <CardTitle className="text-lg">Seguimiento Detallado Shalom</CardTitle>
                  <CardDescription>Gestiona las órdenes de Shalom con información de rastreo granular.</CardDescription>
                </CardHeader>
                <CardContent>
                  <ShalomOrderTrackingView />
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {hasAliclik && (
            <TabsContent value="aliclik">
              <Card className="border-border shadow-sm">
                <CardHeader className="pb-3 px-4">
                  <CardTitle className="text-lg">Seguimiento Aliclik</CardTitle>
                  <CardDescription>Gestiona los pedidos enviados a Aliclik con información de estado y cancelación.</CardDescription>
                </CardHeader>
                <CardContent>
                  <AliclikOrderTrackingView />
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {hasEva && (
            <TabsContent value="eva">
              <Card className="border-border shadow-sm">
                <CardHeader className="pb-3 px-4">
                  <CardTitle className="text-lg">Seguimiento EVA Courier</CardTitle>
                  <CardDescription>Gestiona los pedidos enviados a EVA Courier con información de estado en tiempo real.</CardDescription>
                </CardHeader>
                <CardContent>
                  <EvaOrderTrackingView />
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {otherCouriers.map((c) => (
            <TabsContent key={c} value={courierTabValue(c)}>
              {/* FEAT-35: Olva Courier conserva su tabla (tracking y costo a mano) y suma el
                  estado de los envíos registrados desde Powip */}
              {isOlvaCourier(c) && (
                <OlvaOrderTrackingView
                  orders={dispatchedOrders.filter((o) => courierLabel(o) === c)}
                />
              )}
              <CourierOrdersTab
                courierName={c}
                dispatchedOrders={dispatchedOrders}
                dispatchDateByOrderId={dispatchDateByOrderId}
                loading={ordersLoading}
                onRefresh={fetchOrders}
                onTrackingSaved={applyTrackingPatch}
                onShippingCostSaved={applyShippingCostSaved}
                guiasV23={guiasV23}
                onViewDoc={setDocOrder}
              />
            </TabsContent>
          ))}

          <TabsContent value="todos">
            <Card className="border-border shadow-sm">
              <CardHeader className="pb-3 px-4">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <CardTitle className="text-lg">Todos los pedidos despachados</CardTitle>
                    <CardDescription>Un pedido por fila, de cualquier courier.</CardDescription>
                  </div>
                  <div className="text-muted-foreground text-xs font-medium bg-muted/50 px-2 py-1 rounded">
                    {allOrderRows.length} pedidos
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-3 pt-3">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Buscar por pedido, N° externo, cliente o courier..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-9 bg-background"
                    />
                  </div>
                  <Select value={courierFilter} onValueChange={setCourierFilter}>
                    <SelectTrigger className="w-[190px] shrink-0 bg-background">
                      <SelectValue placeholder="Courier" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Todos los couriers</SelectItem>
                      {courierFilterOptions.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 w-[190px] shrink-0 justify-between font-normal bg-background"
                      >
                        <span className="truncate">
                          {statusFilters.length === 0
                            ? "Todos los estados"
                            : statusFilters.length === 1
                              ? statusFilterOptions.find((o) => o.key === statusFilters[0])
                                  ?.label
                              : `${statusFilters.length} estados seleccionados`}
                        </span>
                        <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-64 p-2" align="start">
                      <div className="flex items-center justify-between px-1 pb-1.5 mb-1 border-b">
                        <span className="text-xs font-semibold text-muted-foreground">
                          Filtrar por estado
                        </span>
                        {statusFilters.length > 0 && (
                          <button
                            type="button"
                            className="text-xs text-primary hover:underline"
                            onClick={() => setStatusFilters([])}
                          >
                            Limpiar
                          </button>
                        )}
                      </div>
                      <div className="space-y-1 max-h-72 overflow-y-auto">
                        {statusFilterOptions.length === 0 ? (
                          <p className="text-xs text-muted-foreground px-1 py-1">
                            Sin estados disponibles
                          </p>
                        ) : (
                          statusFilterOptions.map((opt) => (
                            <label
                              key={opt.key}
                              className="flex items-center gap-2 px-1 py-1 rounded hover:bg-muted/50 cursor-pointer text-sm"
                            >
                              <Checkbox
                                checked={statusFilters.includes(opt.key)}
                                onCheckedChange={(checked) => {
                                  setStatusFilters((prev) =>
                                    checked
                                      ? [...prev, opt.key]
                                      : prev.filter((v) => v !== opt.key),
                                  );
                                }}
                              />
                              <span className="text-muted-foreground text-xs">
                                {opt.sourceLabel}:
                              </span>{" "}
                              {opt.label}
                            </label>
                          ))
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
                  <Select value={saldoFilter} onValueChange={(v) => setSaldoFilter(v as typeof saldoFilter)}>
                    <SelectTrigger className="w-[170px] shrink-0 bg-background">
                      <SelectValue placeholder="Saldo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Con y sin saldo</SelectItem>
                      <SelectItem value="PENDING">Con saldo</SelectItem>
                      <SelectItem value="PAID">Sin saldo</SelectItem>
                    </SelectContent>
                  </Select>
                  <Popover open={fechaCalendarOpen} onOpenChange={setFechaCalendarOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="sm" className="h-9 gap-2 min-w-[190px] justify-start shrink-0 bg-background">
                        <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-xs">
                          {fechaRange?.from
                            ? `${fechaRange.from.toLocaleDateString("es-PE", { day: "2-digit", month: "short" })} – ${(
                                fechaRange.to ?? fechaRange.from
                              ).toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" })}`
                            : "Fecha de venta"}
                        </span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="range"
                        selected={fechaRange}
                        onSelect={(r) => {
                          if (r?.from && !r.to) {
                            setFechaRange({ from: r.from, to: new Date() });
                            setFechaCalendarOpen(false);
                            return;
                          }
                          setFechaRange(r);
                          if (r?.from && r?.to) setFechaCalendarOpen(false);
                        }}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                  {fechaRange?.from && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      title="Quitar filtro de fecha"
                      onClick={() => setFechaRange(undefined)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button
                    onClick={() => {
                      fetchGuides();
                      fetchOrders();
                    }}
                    variant="outline"
                    size="sm"
                    className="gap-2 shrink-0"
                  >
                    <RefreshCw className={ordersLoading || loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                    Actualizar
                  </Button>
                  {canExport && (
                    <Button
                      onClick={handleExportExcel}
                      disabled={cargandoVencidas}
                      variant="outline"
                      size="sm"
                      className="gap-2 shrink-0"
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                      Exportar Excel
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                 <StickyColumnsFrame className={TRACKING_TABLE_FRAME}>
                  <Table>
                    <TableHeader className="sticky top-0 z-30 bg-muted">
                      <TableRow>
                        <TableHead className={`${STICKY_FIRST_HEAD} w-28 min-w-28 font-semibold px-4 h-10 text-xs whitespace-nowrap`}>N° Pedido</TableHead>
                {showExternalCol && (
                  <ExternalOrderNumberHead className={`w-28 min-w-28 font-semibold px-4 h-10 text-xs whitespace-nowrap`} />
                )}
                        <TableHead className={`w-24 min-w-24 font-semibold px-4 h-10 text-xs text-center whitespace-nowrap`}>Fecha de venta</TableHead>
                        <TableHead className={`w-24 min-w-24 font-semibold px-4 h-10 text-xs text-center whitespace-nowrap`}>Despacho</TableHead>
                        <TableHead className={`w-36 min-w-36 font-semibold px-4 h-10 text-xs whitespace-nowrap`}>Cliente</TableHead>
                        <TableHead className={`w-28 min-w-28 font-semibold px-4 h-10 text-xs whitespace-nowrap`}>Teléfono</TableHead>
                        <TableHead className={`w-24 min-w-24 border-r font-semibold px-4 h-10 text-xs whitespace-nowrap`}>Ciudad</TableHead>
                        <TableHead className="w-28 min-w-28 font-semibold px-4 h-10 text-xs whitespace-nowrap">Distrito</TableHead>
                        <TableHead className="font-semibold px-4 h-10 text-xs text-right whitespace-nowrap">Saldo de deuda</TableHead>
                        <TableHead className="font-semibold px-4 h-10 text-xs text-center whitespace-nowrap">Courier</TableHead>
                        <TableHead className="font-semibold px-4 h-10 text-xs text-center whitespace-nowrap">Estado</TableHead>
                        <TableHead className="font-semibold px-4 h-10 text-xs text-right whitespace-nowrap">Costo de envío</TableHead>
                        {TRACKING_FIELDS.map((f) =>
                          f.key === "shippingKey" ? (
                            <TableHead
                              key={f.key}
                              className={`${STICKY_RIGHT_HEAD} w-28 min-w-28 border-l font-semibold px-2 h-10 text-xs whitespace-nowrap`}
                            >
                              {f.label}
                            </TableHead>
                          ) : (
                            <TableHead key={f.key} className="font-semibold px-2 h-10 text-xs whitespace-nowrap">
                              {f.label}
                            </TableHead>
                          ),
                        )}
                        <TableHead className={`${STICKY_RIGHT_HEAD} w-28 min-w-28 font-semibold text-right text-xs whitespace-nowrap`}>Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ordersLoading ? (
                        <>
                          <TableRow>
                            <TableCell
                              colSpan={orderColSpan}
                              className="h-12 px-4 text-center text-sm text-muted-foreground"
                            >
                              <div className="flex items-center justify-center gap-2">
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Cargando pedidos despachados...
                              </div>
                            </TableCell>
                          </TableRow>
                          {Array.from({ length: 3 }).map((_, i) => (
                            <TableRow key={i}>
                              <TableCell colSpan={orderColSpan} className="h-16 animate-pulse bg-muted/10 px-4" />
                            </TableRow>
                          ))}
                        </>
                      ) : allOrderRows.length === 0 &&
                        loadingShalomFilterLiveStatuses ? (
                        <TableRow>
                          <TableCell
                            colSpan={orderColSpan}
                            className="h-12 px-4 text-center text-sm text-muted-foreground"
                          >
                            <div className="flex items-center justify-center gap-2">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Verificando estado en vivo con Shalom...
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : allOrderRows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={orderColSpan} className="h-32 text-center text-muted-foreground text-sm">
                            No hay pedidos despachados para mostrar.
                          </TableCell>
                        </TableRow>
                      ) : (
                        pagedOrderRows.map((order) => {
                          const despachoAt = dispatchDateFor(order, dispatchDateByOrderId);
                          return (
                            <TableRow key={order.id} className="hover:bg-muted/40 transition-colors">
                              <TableCell className={`${STICKY_FIRST_BODY} w-28 min-w-28 font-medium px-4 py-3 text-xs whitespace-nowrap`}>
                                <span>{order.orderNumber}</span><OrderOriginLabel {...order} />
                              </TableCell>
                              {showExternalCol && (
                                <ExternalOrderNumberCell
                                  value={order.externalOrderNumber}
                                  className={`w-28 min-w-28 max-w-28 px-4 py-3 truncate`}
                                />
                              )}
                              <TableCell className={`w-24 min-w-24 px-4 py-3 text-[10px] text-center whitespace-nowrap`}>
                                {new Date(order.created_at).toLocaleDateString("es-PE")}
                              </TableCell>
                              <TableCell className={`w-24 min-w-24 px-4 py-3 text-[10px] text-center whitespace-nowrap`}>
                                {despachoAt ? new Date(despachoAt).toLocaleDateString("es-PE") : "-"}
                              </TableCell>
                              <TableCell className={`w-36 min-w-36 px-4 py-3 text-xs`}>
                                {order.customer?.fullName || "-"}
                              </TableCell>
                              <TableCell className={`w-28 min-w-28 px-4 py-3 text-xs whitespace-nowrap`}>
                                {order.customer?.phoneNumber || "-"}
                              </TableCell>
                              <TableCell className={`w-24 min-w-24 border-r px-4 py-3 text-xs whitespace-nowrap`}>
                                <span className="block max-w-24 truncate" title={order.customer?.city || undefined}>{order.customer?.city || "-"}</span>
                              </TableCell>
                              <TableCell className="w-28 min-w-28 px-4 py-3 text-xs whitespace-nowrap">
                                <span className="block max-w-28 truncate" title={order.customer?.district || undefined}>{order.customer?.district || "-"}</span>
                              </TableCell>
                              <TableCell className="px-4 py-3 text-xs text-right tabular-nums whitespace-nowrap">
                                {money(getPendingPayment(order))}
                              </TableCell>
                              <TableCell className="px-4 py-3 text-center">
                                <Badge variant="outline" className="text-[10px]">
                                  {courierLabel(order)}
                                </Badge>
                              </TableCell>
                              <TableCell className="px-4 py-3 text-center">
                                {(() => {
                                  if (vencidas.has(order.id) || registros.get(order.id)?.vencidoEn) {
                                    return (
                                      <Badge
                                        variant="outline"
                                        className={`text-[10px] ${REGISTRO_VENCIDO.clase}`}
                                        title="Pasaron 24 horas y Shalom eliminó este registro. Registra una guía nueva."
                                      >
                                        {REGISTRO_VENCIDO.texto}
                                      </Badge>
                                    );
                                  }
                                  const liveLabel = shalomLiveStatuses[order.id];
                                  const live = liveLabel
                                    ? {
                                        label: liveLabel,
                                        style:
                                          SHALOM_STEP_STYLES[liveLabel] ??
                                          "bg-amber-50 text-amber-700 border-amber-200",
                                        icon: SHALOM_STEP_ICONS[liveLabel] ?? "•",
                                        title:
                                          formatShalomSyncedAt(
                                            shalomLiveSyncedAt[order.id],
                                          ) ?? undefined,
                                      }
                                    : undefined;
                                  return <CourierStatusBadge order={order} live={live} />;
                                })()}
                              </TableCell>
                              <ShippingCostCell order={order} onSaved={applyShippingCostSaved} readOnly={guiasV23 && isShalomCourier(order.courier)} nota={costoSinInformar(registros.get(order.id))} />
                              <TrackingInputCells order={order} guiasV23={guiasV23} onSaved={applyTrackingPatch} onPaymentUpdated={fetchOrders}>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 p-0"
                                  title="Ver comprobante del courier"
                                  aria-label={`Ver comprobante del courier del pedido ${order.orderNumber}`}
                                  disabled={
                                    !isShalomCourier(order.courier) ||
                                    !order.externalTrackingNumber ||
                                    !order.shippingCode
                                  }
                                  onClick={() => setDocOrder(order)}
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                </Button>
                                <OrderDetailButton
                                  orderId={order.id}
                                  ariaLabel={`Ver seguimiento del pedido ${order.orderNumber}`}
                                />
                              </TrackingInputCells>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                 </StickyColumnsFrame>
                 <Pagination
                   currentPage={page}
                   totalPages={totalPages}
                   totalItems={allOrderRows.length}
                   itemsPerPage={ITEMS_PER_PAGE}
                   onPageChange={setPage}
                   itemName="pedidos"
                 />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* MODAL DE TRACKING */}
        <Dialog open={trackingModalOpen} onOpenChange={setTrackingModalOpen}>
          <DialogContent className="max-w-xl bg-card border-border">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Truck className="h-5 w-5 text-primary" />
                Tracking en Tiempo Real - Shalom
              </DialogTitle>
            </DialogHeader>

            {trackLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-4">
                <RefreshCw className="h-8 w-8 animate-spin text-primary" />
                <p className="text-muted-foreground animate-pulse">Consultando terminal de Shalom...</p>
              </div>
            ) : trackResult?.error ? (
              <div className="py-8 text-center text-destructive flex flex-col items-center gap-2">
                <AlertCircle className="h-10 w-10" />
                <p>{trackResult.error}</p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* 1. RESUMEN DE ORDEN */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-muted/30 p-3 rounded-xl border border-border">
                  <div className="space-y-0.5">
                    <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-wider">Orden</label>
                    <p className="font-mono text-sm font-semibold">{trackResult?.search?.data?.numero_orden || "—"}</p>
                  </div>
                  <div className="space-y-0.5">
                    <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-wider">Código</label>
                    <p className="font-mono text-sm font-semibold">{trackResult?.search?.data?.codigo_orden || "—"}</p>
                  </div>
                  <div className="space-y-0.5">
                    <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-wider">Monto</label>
                    <p className="text-sm font-bold text-primary">S/ {trackResult?.search?.data?.monto || "0.00"}</p>
                  </div>
                  <div className="space-y-0.5">
                    <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-wider">Estado Actual</label>
                    <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">
                      {trackResult?.statuses?.message || "Registrado"}
                    </Badge>
                  </div>
                </div>

                {/* 2. RUTA DE ENVÍO */}
                <div className="relative p-4 bg-muted/20 border border-border rounded-xl">
                   <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2 text-primary">
                          <MapPin className="h-4 w-4" />
                          <span className="text-xs font-bold uppercase">Origen</span>
                        </div>
                        <p className="text-sm font-bold">{trackResult?.search?.data?.origen?.nombre}</p>
                        <p className="text-[10px] text-muted-foreground italic">
                          {trackResult?.search?.data?.origen?.distrito}, {trackResult?.search?.data?.origen?.provincia}
                        </p>
                      </div>

                      <div className="hidden md:flex flex-col items-center px-4">
                        <ArrowRight className="h-5 w-5 text-muted-foreground/40" />
                        <span className="text-[9px] text-muted-foreground font-medium mt-1 uppercase">{trackResult?.search?.data?.tiempo_llegada}</span>
                      </div>

                      <div className="flex-1 space-y-1 text-right">
                        <div className="flex items-center gap-2 text-green-600 justify-end">
                          <span className="text-xs font-bold uppercase">Destino</span>
                          <MapPin className="h-4 w-4" />
                        </div>
                        <p className="text-sm font-bold">{trackResult?.search?.data?.destino?.nombre}</p>
                        <p className="text-[10px] text-muted-foreground italic">
                          {trackResult?.search?.data?.destino?.distrito}, {trackResult?.search?.data?.destino?.provincia}
                        </p>
                      </div>
                   </div>
                 
                   <div className="mt-4 pt-3 border-t border-border flex justify-between text-[11px]">
                     <div className="flex items-center gap-1.5">
                       <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                       <span className="text-muted-foreground">Emisión:</span>
                       <span className="font-semibold">{trackResult?.search?.data?.fecha_emision?.split(' ')[0]}</span>
                     </div>
                     <div className="flex items-center gap-1.5">
                       <CheckCircle2 className={`h-3.5 w-3.5 ${trackResult?.search?.data?.entregado ? "text-green-500" : "text-amber-500"}`} />
                       <span className="font-semibold uppercase">{trackResult?.search?.data?.entregado ? "Entregado" : "En Camino"}</span>
                     </div>
                   </div>
                </div>

                {/* 3. PARTICIPANTES Y DETALLES */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 bg-muted/40 rounded-xl border border-border space-y-2">
                     <div className="flex items-center gap-2 text-muted-foreground">
                        <User className="h-3.5 w-3.5" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">Remitente</span>
                     </div>
                     <div>
                       <p className="text-xs font-bold truncate">{trackResult?.search?.data?.remitente?.nombre}</p>
                       <p className="text-[10px] text-muted-foreground">{trackResult?.search?.data?.remitente?.documento}</p>
                     </div>
                  </div>
                  <div className="p-3 bg-muted/40 rounded-xl border border-border space-y-2">
                     <div className="flex items-center gap-2 text-muted-foreground">
                        <User className="h-3.5 w-3.5" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">Destinatario</span>
                     </div>
                     <div>
                       <p className="text-xs font-bold truncate">{trackResult?.search?.data?.destinatario?.nombre}</p>
                       <p className="text-[10px] text-muted-foreground">{trackResult?.search?.data?.destinatario?.documento}</p>
                     </div>
                  </div>
                </div>

                {/* 4. TIMELINE DE ESTADOS SHALOM */}
                <div className="space-y-3 pt-2">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Truck className="h-4 w-4 text-primary" /> Línea de Tiempo Shalom
                  </h3>
                
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 relative pl-4 border-l-2 border-primary/20 ml-2">
                    {Object.entries(trackResult?.statuses?.data || {}).map(([key, value]: [string, any], idx) => {
                      const hasData = value && value.fecha;
                      return (
                        <div key={key} className="relative py-1">
                          <div className={`absolute -left-[23px] top-1.5 h-4 w-4 rounded-full border-2 border-background flex items-center justify-center ${hasData ? "bg-primary text-white" : "bg-muted text-muted-foreground/30"}`}>
                            {hasData && <CheckCircle2 className="h-2.5 w-2.5" />}
                          </div>
                          <div className="space-y-0.5">
                            <p className={`text-[11px] font-bold uppercase ${hasData ? "text-foreground" : "text-muted-foreground/50"}`}>
                              {key.replace('_', ' ')}
                            </p>
                            {hasData ? (
                              <p className="text-[10px] font-medium text-muted-foreground">{value.fecha}</p>
                            ) : (
                              <p className="text-[9px] italic text-muted-foreground/40">Pendiente</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button variant="outline" size="sm" onClick={() => setTrackingModalOpen(false)} className="gap-2">
                    <X className="h-4 w-4" /> Cerrar
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* MODAL "Ver comprobante del courier" — boleta + rótulo reales de
            Shalom, traídos vía API (onViewDoc={setDocOrder}), pixel-perfect
            al mockup. Distinto de shippingProofUrl (foto de prueba de
            entrega). */}
        <ShalomDocumentModal
          open={!!docOrder}
          onClose={() => setDocOrder(null)}
          order={docOrder}
        />
      </div>
    </OrderDetailModalProvider>
  );
}

/* -----------------------------------------------------------------------
   Pestaña genérica por courier — para los couriers registrados en la
   cuenta (fetchCouriers) que no tienen una integración con vista propia
   (Shalom/Aliclik/EVA). Misma tabla que "Todos" pero ya acotada a un solo
   courier, así que no necesita el selector de courier.
------------------------------------------------------------------------ */
function CourierOrdersTab({
  courierName,
  dispatchedOrders,
  dispatchDateByOrderId,
  loading,
  onRefresh,
  onTrackingSaved,
  onShippingCostSaved,
  guiasV23,
  onViewDoc,
}: {
  courierName: string;
  dispatchedOrders: OrderHeader[];
  dispatchDateByOrderId: Map<string, string>;
  loading: boolean;
  onRefresh: () => void;
  onTrackingSaved: (orderId: string, patch: Partial<Record<TrackingFieldKey, string | null>>) => void;
  onShippingCostSaved: (orderId: string, patch: { carrierShippingCost: number }) => void;
  guiasV23: boolean;
  onViewDoc: (order: OrderHeader) => void;
}) {
  const canExport = useCanExportGuides();
  const [search, setSearch] = useState("");
  const [saldoFilter, setSaldoFilter] = useState<"ALL" | "PENDING" | "PAID">("ALL");
  const [fechaRange, setFechaRange] = useState<DateRange | undefined>(undefined);
  const [fechaCalendarOpen, setFechaCalendarOpen] = useState(false);
  const [page, setPage] = useState(1);

  const fechaDesde = fechaRange?.from ? dateKey(fechaRange.from) : "";
  const fechaHasta = fechaRange?.to
    ? dateKey(fechaRange.to)
    : fechaRange?.from
      ? dateKey(fechaRange.from)
      : "";

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dispatchedOrders
      .filter((o) => courierLabel(o) === courierName)
      .filter((o) => {
        if (saldoFilter === "ALL") return true;
        const pending = getPendingPayment(o);
        return saldoFilter === "PENDING" ? pending > 0 : pending <= 0;
      })
      .filter((o) => {
        if (!fechaDesde && !fechaHasta) return true;
        const ventaDate = o.created_at ? dateKey(o.created_at) : null;
        if (!ventaDate) return false;
        if (fechaDesde && ventaDate < fechaDesde) return false;
        if (fechaHasta && ventaDate > fechaHasta) return false;
        return true;
      })
      .filter(
        (o) =>
          !q ||
          o.orderNumber?.toLowerCase().includes(q) ||
          o.externalOrderNumber?.toLowerCase().includes(q) ||
          o.customer?.fullName?.toLowerCase().includes(q),
      )
      .sort(
        (a, b) =>
          new Date(dispatchDateFor(b, dispatchDateByOrderId)).getTime() -
          new Date(dispatchDateFor(a, dispatchDateByOrderId)).getTime(),
      );
  }, [dispatchedOrders, dispatchDateByOrderId, courierName, search, saldoFilter, fechaDesde, fechaHasta]);

  useEffect(() => {
    setPage(1);
  }, [search, courierName, saldoFilter, fechaDesde, fechaHasta]);

  const totalPages = Math.max(1, Math.ceil(rows.length / ITEMS_PER_PAGE));
  const pagedRows = rows.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE,
  );

  // FEAT-31: «N° Externo» solo se dibuja si algún pedido de la lista (ya filtrada) lo trae.
  const showExternalCol = hasExternalOrderNumbers(rows);
  const tabColSpan = 14 + (showExternalCol ? 1 : 0);

  const handleExportExcel = () => {
    if (rows.length === 0) {
      toast.warning("No hay pedidos para exportar con los filtros aplicados");
      return;
    }
    const data = rows.map((o) => {
      const despachoAt = dispatchDateFor(o, dispatchDateByOrderId);
      return {
        "N° Pedido": o.orderNumber,
        "N° Externo": o.externalOrderNumber ?? "",
        Tienda: o.storeName || o.storeId || "",
        Almacén: o.stockStoreName || o.inventoryId || o.stockStoreId || "",
        "Fecha de venta": new Date(o.created_at).toLocaleDateString("es-PE"),
        Despacho: despachoAt ? new Date(despachoAt).toLocaleDateString("es-PE") : "-",
        Vendedora: o.sellerName || "-",
        "Canal de venta": o.salesChannel || "-",
        Cliente: o.customer?.fullName || "-",
        Teléfono: o.customer?.phoneNumber || "-",
        Ciudad: o.customer?.city || "-",
        Distrito: o.customer?.district || "-",
        Pedidos: itemsQuantity(o),
        Productos: productsSummary(o),
        "Saldo de deuda": getPendingPayment(o),
        "Costo de envío": o.carrierShippingCost ? Number(o.carrierShippingCost) : 0,
        "Número de tracking": o.externalTrackingNumber || "-",
        "Código de envío": o.shippingCode || "-",
        Oficina: shalomDestinationOffice(o) ?? (o.shippingOffice || "-"),
        "Clave de envío": isShippingKeyLocked(o) ? "Bloqueada" : o.shippingKey || (o.hasShippingKey ? "Oculta" : "-"),
        "Link de rastreo": trackingUrlFor(o),
      };
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, courierName.slice(0, 31));
    const buffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    saveAs(
      new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      `${courierName.replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };

  return (
    <Card className="border-border shadow-sm">
      <CardHeader className="pb-3 px-4">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div>
            <CardTitle className="text-lg">Pedidos — {courierName}</CardTitle>
            <CardDescription>Un pedido por fila, despachado con {courierName}.</CardDescription>
          </div>
          <div className="text-muted-foreground text-xs font-medium bg-muted/50 px-2 py-1 rounded">
            {rows.length} pedidos
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-3 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por pedido, N° externo o cliente..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-background"
            />
          </div>
          <Select value={saldoFilter} onValueChange={(v) => setSaldoFilter(v as typeof saldoFilter)}>
            <SelectTrigger className="w-[170px] shrink-0 bg-background">
              <SelectValue placeholder="Saldo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Con y sin saldo</SelectItem>
              <SelectItem value="PENDING">Con saldo</SelectItem>
              <SelectItem value="PAID">Sin saldo</SelectItem>
            </SelectContent>
          </Select>
          <Popover open={fechaCalendarOpen} onOpenChange={setFechaCalendarOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 gap-2 min-w-[190px] justify-start shrink-0 bg-background">
                <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs">
                  {fechaRange?.from
                    ? `${fechaRange.from.toLocaleDateString("es-PE", { day: "2-digit", month: "short" })} – ${(
                        fechaRange.to ?? fechaRange.from
                      ).toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" })}`
                    : "Fecha de venta"}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="range"
                selected={fechaRange}
                onSelect={(r) => {
                  if (r?.from && !r.to) {
                    setFechaRange({ from: r.from, to: new Date() });
                    setFechaCalendarOpen(false);
                    return;
                  }
                  setFechaRange(r);
                  if (r?.from && r?.to) setFechaCalendarOpen(false);
                }}
                initialFocus
              />
            </PopoverContent>
          </Popover>
          {fechaRange?.from && (
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0"
              title="Quitar filtro de fecha"
              onClick={() => setFechaRange(undefined)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button onClick={onRefresh} variant="outline" size="sm" className="gap-2 shrink-0">
            <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            Actualizar
          </Button>
          {canExport && (
            <Button onClick={handleExportExcel} variant="outline" size="sm" className="gap-2 shrink-0">
              <FileSpreadsheet className="h-4 w-4" />
              Exportar Excel
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <StickyColumnsFrame className={TRACKING_TABLE_FRAME}>
          <Table>
            <TableHeader className="sticky top-0 z-30 bg-muted">
              <TableRow>
                <TableHead className={`${STICKY_FIRST_HEAD} w-28 min-w-28 font-semibold px-4 h-10 text-xs whitespace-nowrap`}>N° Pedido</TableHead>
                {showExternalCol && (
                  <ExternalOrderNumberHead className={`w-28 min-w-28 font-semibold px-4 h-10 text-xs whitespace-nowrap`} />
                )}
                <TableHead className={`w-24 min-w-24 font-semibold px-4 h-10 text-xs text-center whitespace-nowrap`}>Fecha de venta</TableHead>
                <TableHead className={`w-24 min-w-24 font-semibold px-4 h-10 text-xs text-center whitespace-nowrap`}>Despacho</TableHead>
                <TableHead className={`w-36 min-w-36 font-semibold px-4 h-10 text-xs whitespace-nowrap`}>Cliente</TableHead>
                <TableHead className={`w-28 min-w-28 font-semibold px-4 h-10 text-xs whitespace-nowrap`}>Teléfono</TableHead>
                <TableHead className={`w-24 min-w-24 border-r font-semibold px-4 h-10 text-xs whitespace-nowrap`}>Ciudad</TableHead>
                <TableHead className="w-28 min-w-28 font-semibold px-4 h-10 text-xs whitespace-nowrap">Distrito</TableHead>
                <TableHead className="font-semibold px-4 h-10 text-xs text-right whitespace-nowrap">Saldo de deuda</TableHead>
                <TableHead className="font-semibold px-4 h-10 text-xs text-right whitespace-nowrap">Costo de envío</TableHead>
                {TRACKING_FIELDS.map((f) =>
                  f.key === "shippingKey" ? (
                    <TableHead
                      key={f.key}
                      className={`${STICKY_RIGHT_HEAD} w-28 min-w-28 border-l font-semibold px-2 h-10 text-xs whitespace-nowrap`}
                    >
                      {f.label}
                    </TableHead>
                  ) : (
                    <TableHead key={f.key} className="font-semibold px-2 h-10 text-xs whitespace-nowrap">
                      {f.label}
                    </TableHead>
                  ),
                )}
                <TableHead className={`${STICKY_RIGHT_HEAD} w-28 min-w-28 font-semibold text-right text-xs whitespace-nowrap`}>Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={tabColSpan} className="h-16 animate-pulse bg-muted/10 px-4" />
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={tabColSpan} className="h-32 text-center text-muted-foreground text-sm">
                    No hay pedidos despachados con {courierName}.
                  </TableCell>
                </TableRow>
              ) : (
                pagedRows.map((order) => {
                  const despachoAt = dispatchDateFor(order, dispatchDateByOrderId);
                  return (
                    <TableRow key={order.id} className="hover:bg-muted/40 transition-colors">
                      <TableCell className={`${STICKY_FIRST_BODY} w-28 min-w-28 font-medium px-4 py-3 text-xs whitespace-nowrap`}>
                        <span>{order.orderNumber}</span><OrderOriginLabel {...order} />
                      </TableCell>
                      {showExternalCol && (
                        <ExternalOrderNumberCell
                          value={order.externalOrderNumber}
                          className={`w-28 min-w-28 max-w-28 px-4 py-3 truncate`}
                        />
                      )}
                      <TableCell className={`w-24 min-w-24 px-4 py-3 text-[10px] text-center whitespace-nowrap`}>
                        {new Date(order.created_at).toLocaleDateString("es-PE")}
                      </TableCell>
                      <TableCell className={`w-24 min-w-24 px-4 py-3 text-[10px] text-center whitespace-nowrap`}>
                        {despachoAt ? new Date(despachoAt).toLocaleDateString("es-PE") : "-"}
                      </TableCell>
                      <TableCell className={`w-36 min-w-36 px-4 py-3 text-xs`}>
                        {order.customer?.fullName || "-"}
                      </TableCell>
                      <TableCell className={`w-28 min-w-28 px-4 py-3 text-xs whitespace-nowrap`}>
                        {order.customer?.phoneNumber || "-"}
                      </TableCell>
                      <TableCell className={`w-24 min-w-24 border-r px-4 py-3 text-xs whitespace-nowrap`}>
                        <span className="block max-w-24 truncate" title={order.customer?.city || undefined}>{order.customer?.city || "-"}</span>
                      </TableCell>
                      <TableCell className="w-28 min-w-28 px-4 py-3 text-xs whitespace-nowrap">
                        <span className="block max-w-28 truncate" title={order.customer?.district || undefined}>{order.customer?.district || "-"}</span>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-xs text-right tabular-nums whitespace-nowrap">
                        {money(getPendingPayment(order))}
                      </TableCell>
                      <ShippingCostCell order={order} onSaved={onShippingCostSaved} readOnly={guiasV23 && isShalomCourier(order.courier)} />
                      <TrackingInputCells order={order} guiasV23={guiasV23} onSaved={onTrackingSaved} onPaymentUpdated={onRefresh}>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0"
                          title="Ver comprobante del courier"
                          aria-label={`Ver comprobante del courier del pedido ${order.orderNumber}`}
                          disabled={
                            !isShalomCourier(order.courier) ||
                            !order.externalTrackingNumber ||
                            !order.shippingCode
                          }
                          onClick={() => onViewDoc(order)}
                        >
                          <FileText className="h-3.5 w-3.5" />
                        </Button>
                        <OrderDetailButton
                          orderId={order.id}
                          ariaLabel={`Ver seguimiento del pedido ${order.orderNumber}`}
                        />
                      </TrackingInputCells>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </StickyColumnsFrame>
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={rows.length}
          itemsPerPage={ITEMS_PER_PAGE}
          onPageChange={setPage}
          itemName="pedidos"
        />
      </CardContent>
    </Card>
  );
}
