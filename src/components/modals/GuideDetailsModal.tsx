"use client";

import type { EtiquetaCambio } from "@/services/cambiosService";
import { MarcaVinculado } from "@/components/guides-v23/EtiquetasPedido";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { useShippingKeyGate } from "@/hooks/useShippingKeyGate";
import { ClaveOEnviar } from "@/components/guides-v23/EnviarClave";
import { toWhatsAppDigits } from "@/lib/phone";
import { orderFinancialState, receiptFinancialState } from "@/utils/orderState";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { OrderDetailButton, OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import type { OrderDeliveryDetails, OrderPickupContact } from "@/interfaces/IOrder";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  ArrowLeftRight,
  Package,
  Truck,
  User,
  Calendar,
  MapPin,
  Loader2,
  ExternalLink,
  MessageSquare,
  MessageCircle,
  Phone,
  ChevronDown,
  ChevronRight,
  DollarSign,
  ShoppingBag,
  Printer,
  FileText,
  Camera,
  ImageIcon,
  CheckCircle2,
  XCircle,
  Lock,
  Trash2,
  Copy,
} from "lucide-react";
import { GoogleMapsUrlField } from "@/components/shared/GoogleMapsUrlField";
import { formatGoogleMapsClipboardLine } from "@/components/shared/MapsLink";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { mapWithLimit } from "@/lib/mapWithLimit";
import axios from "@/lib/axiosAuth";
import { toast } from "sonner";
import { ZONE_LABELS } from "@/constants/operationsDomain";
import { printShippingGuide } from "@/utils/printShippingGuide";
import { guideOrderBalance } from "@/utils/guideOrderBalance";
import { asShippingRecipient } from "@/utils/shippingRecipient";
import { useReceiptPrintScope } from "@/hooks/useReceiptPrintScope";
import { useHostedLabelPrint } from "@/components/order-labels/useHostedLabelPrint";
import type { OrderLabelRef } from "@/components/order-labels/types";
import type { LabelTipo } from "@/lib/order-labels/types";
import { canSeeDeliveryModule } from "@/config/permissions.config";
import { DeliveryLinkGuideCard } from "@/components/delivery-links/DeliveryLinkGuideCard";
import {
  type PrintableReceiptTracking,
  type PrintableReceiptItem,
} from "@/utils/receiptUnitCodes";
import PaymentVerificationModal from "./PaymentVerificationModal";
import ShalomShippingLabelsModal from "./ShalomShippingLabelsModal";
import SendToShalomModal from "@/components/shalom/SendToShalomModal";
import ShalomReRegisterButton, { useShalomReRegisterSnapshots } from "@/components/shalom/ShalomReRegisterButton";
import { canCheckReRegister, decideReRegister } from "@/components/shalom/shalomReRegister";
import SendToAliclikGuideModal from "@/components/aliclik/SendToAliclikGuideModal";
import SendToEvaGuideModal from "@/components/eva/SendToEvaGuideModal";
import SendToOlvaModal from "@/components/olva/send-to-olva/SendToOlvaModal";
import EvaStatusBadge from "@/components/eva/EvaStatusBadge";
import { OlvaOrderShipmentCell } from "@/components/olva/OlvaOrderShipmentCell";
import SendToMercourierModal from "@/components/mercourier/SendToMercourierModal";
import SendToDinsidesModal from "@/components/dinsides/SendToDinsidesModal";
import { DinsidesOrderShipmentCell } from "@/components/dinsides/DinsidesOrderShipmentCell";
import { DinsidesGuideButton } from "@/components/dinsides/DinsidesGuideButton";
import { DinsidesPullButton } from "@/components/dinsides/DinsidesPullButton";
import { samePhoneOrderIds } from "@/components/dinsides/dinsidesGuide";
import { MercourierOrderShipmentCell } from "@/components/mercourier/MercourierOrderShipmentCell";
import { MercourierGuideButton } from "@/components/mercourier/MercourierGuideButton";
import { GreBulkIssueButton } from "@/components/gre/GreBulkIssueDialog";
import { FileSpreadsheet } from "lucide-react";
import CambiarEstadoModal from "@/components/operaciones/estado-manual/CambiarEstadoModal";
import NotaMarcado from "@/components/operaciones/estado-manual/NotaMarcado";
import { puedeCambiarEstado } from "@/components/operaciones/estado-manual/estadoManual";
import { useAuth } from "@/contexts/AuthContext";
import { useCanExportGuides } from "@/components/guides-v23/useCanExportGuides";
import { shouldDisplayNote } from "@/lib/logFilters";
import {
  normalizeCourier,
  isShalomCourier,
  isAliclikCourier,
  isEvaCourier,
  isOlvaCourier,
  isMercourierCourier,
  isDinsidesCourier,
} from "@/utils/courierNormalizer";
import { buildTrackingUrl } from "@/lib/trackingToken";
import { shalomPendingOrders, shalomRegistrableOrders } from "@/app/operaciones/guias/_components/guideProviderPending";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { pendingFirst, pendingOrdersState } from "@/components/guides-v23/pendingOrders";
import { PendingOrdersNotice } from "@/components/guides-v23/PendingOrdersNotice";
import { GuiaRegistros, RegistroPorVerificar } from "@/components/guides-v23/GuiaRegistros";
import { estadoGuiaShalom, horaDeVencimiento, registroAbierto, registroVencido, useGuiaRegistros, vencidoEnServidor, vencidosConfirmados } from "@/components/guides-v23/registros";
import { RemoveFromGuideDialog } from "@/components/guides-v23/RemoveFromGuideDialog";

export interface ShippingGuide {
  id: string;
  companyId?: string;
  guideNumber: string;
  storeId: string;
  courierId?: string | null;
  courierName?: string | null;
  courierPhone?: string | null;
  orderIds: string[];
  status:
    | "CREADA"
    | "APROBADA"
    | "ASIGNADA"
    | "EN_RUTA"
    | "ENTREGADA"
    | "PARCIAL"
    | "FALLIDA"
    | "CANCELADA";
  chargeType?: "PREPAGADO" | "CONTRA_ENTREGA" | "CORTESIA" | null;
  amountToCollect?: number | null;
  scheduledDate?: string | null;
  deliveryZones?: string[];
  deliveryType?: "MOTO" | "COURIER";
  deliveryAddress?: string | null;
  shippingKey?: string | null;
  shippingOffice?: string | null;
  shippingProofUrl?: string | null;
  notes?: string | null;
  trackingUrl?: string | null;
  externalCarrierId?: string | null;
  externalGuideReference?: string | null;
  shalomTrackingData?: any | null;
  quotedAmount?: number | null;
  quotedCurrency?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderDetail extends PrintableReceiptTracking {
  companyId?: string;
  id: string;
  orderId?: string;
  orderNumber: string;
  status: string;
  grandTotal: number;
  salesChannel?: string;
  /** FEAT-44: faltantes y cambios; solo empresas con v2.3. */
  cambios?: EtiquetaCambio[];
  delivery?: OrderDeliveryDetails;
  /** Segundo contacto del pedido cuando es quien recibe. */
  pickupContact?: OrderPickupContact | null;
  /** Entrega programada de la venta («Programar venta para otra fecha»). */
  callbackAt?: string | null;
  customer: {
    fullName: string;
    phoneNumber: string;
    province?: string;
    city?: string;
    district?: string;
    address?: string;
    dni?: string | null;
    googleMapsUrl?: string | null;
  };
  payments: Array<{
    id?: string;
    amount: number;
    status: string;
  }>;
  items: Array<PrintableReceiptItem & {
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    attributes?: Record<string, string>;
    productVariantId?: string | null;
  }>;
  totals?: {
    grandTotal: number;
    totalPaid: number;
    pendingAmount: number;
    /** FEAT-44: lo que se cobra en su pedido vinculado. */
    saldoVinculado?: number;
    /** Envío ya sumado en `grandTotal`. */
    shippingTotal?: number;
    /** FEAT-43 T2: null = sin definir (lo paga el negocio). */
    fletePaga?: "negocio" | "cliente" | null;
  };

  // ✅ AGREGAR AMBAS VERSIONES (snake_case Y camelCase)
  externalTrackingNumber?: string | null;
  external_tracking_number?: string | null; // ⬅️ NUEVA

  shippingKey?: string | null;
  shipping_key?: string | null; // ⬅️ NUEVA

  trackingUrl?: string | null;
  tracking_url?: string | null; // ⬅️ NUEVA

  shippingOffice?: string | null;
  shipping_office?: string | null; // ⬅️ NUEVA

  shippingCode?: string | null;
  shipping_code?: string | null; // ⬅️ NUEVA

  shippingProofUrl?: string | null;
  shipping_proof_url?: string | null; // ⬅️ NUEVA

  carrierShippingCost?: number | null;
  carrier_shipping_cost?: number | null; // ⬅️ NUEVA

  shalomStatus?: string | null;
  shalom_status?: string | null; // ⬅️ NUEVA

  shalomError?: string | null;
  shalom_error?: string | null; // ⬅️ NUEVA

  aliclikDispatchStatus?: string | null;
  aliclik_dispatch_status?: string | null; // ⬅️ NUEVA

  evaStatus?: string | null;
  evaSyncedAt?: string | null;
  evaTrackingId?: string | null;

  trackingInfo?: {
    orderNumber: string;
    orderCode: string;
  };
}

interface GuideDetailsModalProps {
  open: boolean;
  onClose: () => void;
  orderId?: string; // Ahora opcional
  guideId?: string; // Nuevo prop
  defaultCourier?: string | null;
  onGuideUpdated?: () => void;
  isCourierView?: boolean;
  /** FEAT-39 T6 (6.10): «shalom» = al cargar, elige los pedidos que faltan y abre Shalom Pro (una vez por apertura). */
  initialAction?: "shalom";
}

const EMPTY_ORDERS: OrderDetail[] = [];

const STATUS_COLORS: Record<string, string> = {
  CREADA: "bg-gray-100 text-gray-800",
  APROBADA: "bg-teal-100 text-teal-800",
  ASIGNADA: "bg-blue-100 text-blue-800",
  EN_RUTA: "bg-amber-100 text-amber-800",
  ENTREGADA: "bg-green-100 text-green-800",
  PARCIAL: "bg-orange-100 text-orange-800",
  FALLIDA: "bg-red-100 text-red-800",
  CANCELADA: "bg-red-100 text-red-800",
};


const ORDER_STATUS_COLORS: Record<string, string> = {
  PENDIENTE: "bg-gray-100 text-gray-800",
  PREPARADO: "bg-yellow-100 text-yellow-800",
  LLAMADO: "bg-blue-100 text-blue-800",
  ASIGNADO_A_GUIA: "bg-primary/10 text-primary",
  EN_ENVIO: "bg-amber-100 text-amber-800",
  DESPACHADO: "bg-amber-100 text-amber-800",
  EN_RETORNO: "bg-amber-100 text-amber-800",
  DEVUELTO_POR_RESOLVER: "bg-amber-100 text-amber-800",
  ENTREGADO: "bg-green-100 text-green-800",
  ANULADO: "bg-red-100 text-red-800",
};

const SHALOM_STATUS_COLORS: Record<string, string> = {
  PENDIENTE: "bg-blue-100 text-blue-800 border-blue-200",
  EN_ENVIO: "bg-amber-100 text-amber-800 border-amber-200",
  DESPACHADO: "bg-amber-100 text-amber-800 border-amber-200",
  ENTREGADO: "bg-green-100 text-green-800 border-green-200",
  EXITOSO: "bg-green-100 text-green-800 border-green-200",
  FALLIDO: "bg-red-100 text-red-800 border-red-200",
};

const CHARGE_TYPE_LABELS: Record<string, string> = {
  PREPAGADO: "Prepagado",
  CONTRA_ENTREGA: "Contra entrega",
  CORTESIA: "Cortesía",
};

const COURIERS = [
  "Motorizado Propio",
  "Shalom",
  "Aliclik",
  "EVA",
  "Olva Courier",
  "Marvisur",
  "Flores",
];

export default function GuideDetailsModal({
  open,
  onClose,
  orderId,
  guideId,
  defaultCourier,
  onGuideUpdated,
  isCourierView = false,
  initialAction,
}: GuideDetailsModalProps) {
  const invalidateBusinessData = useInvalidateBusinessData();
  const { auth } = useAuth();
  const canExport = useCanExportGuides();
  const companyId = auth?.company?.id;
  const userId = auth?.user?.id;
  const token = auth?.accessToken;
  const authenticated = Boolean(auth);
  const readScope = JSON.stringify([companyId, userId, token, guideId, orderId, authenticated]);
  const beginRead = useReceiptPrintScope(readScope, open);
  const readSequence = useRef(0);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);

  // Shalom modal
  const [shalomModalOpen, setShalomModalOpen] = useState(false);
  // El envío abierto con «Volver a registrar» crea una guía nueva aunque el pedido ya tenga una.
  const [reRegisterShalom, setReRegisterShalom] = useState(false);
  const [shalomLabelsOpen, setShalomLabelsOpen] = useState(false);
  useEffect(() => setShalomLabelsOpen(false), [open, readScope]);

  // Olva modal
  const [olvaModalOpen, setOlvaModalOpen] = useState(false);
  // MERCourier modal
  const [mercourierModalOpen, setMercourierModalOpen] = useState(false);
  // Dinsides modal
  const [dinsidesModalOpen, setDinsidesModalOpen] = useState(false);

  // Aliclik modal
  const [aliclikModalOpen, setAliclikModalOpen] = useState(false);
  // EVA modal
  const [evaModalOpen, setEvaModalOpen] = useState(false);

  const [storedGuide, setGuide] = useState<ShippingGuide | null>(null);
  const [loading, setLoading] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [selectedCourier, setSelectedCourier] = useState("");
  const [storedOrders, setOrdersDetails] = useState<OrderDetail[]>([]);
  const loaded = open && loadedScope === readScope;
  const guide = loaded ? storedGuide : null;
  const ordersDetails = loaded ? storedOrders : EMPTY_ORDERS;
  const shalomSnapshots = useShalomReRegisterSnapshots(
    token,
    guide
      ? ordersDetails
          .filter((order) => canCheckReRegister(guide, order))
          .map((order) => ({ orderNumber: order.externalTrackingNumber!, orderCode: order.shippingCode! }))
      : [],
  );
  const printScope = JSON.stringify([readScope, loadedScope, guide?.id, guide?.orderIds,
    ordersDetails.map((order) => [order.id, order.stockVersion, order.confirmedStockVersion, order.unitAssignmentStatus])]);
  const beginPrint = useReceiptPrintScope(printScope, loaded);
  // FEAT-40 F5: modal de etiquetas. El alcance rastreado es el de impresión (`beginPrint`) con el que se abrió el Picking de
  // «Imprimir etiquetas» que sigue abierto: su `isCurrent` vale solo para ese. null con el rótulo (sin `isCurrent`) o sin
  // modal. `sawLoading`: desde que caducó, ya arrancó una recarga (distingue una recarga que falló de una que todavía no
  // empezó). P2(c): el modal de etiquetas (Picking o Despacho) no sobrevive a este modal ni a su guía: se cierra al cerrar
  // este modal y al cambiar de guía, empresa o usuario. No mira el token: renovarlo solo recarga la misma guía.
  const {
    labels,
    open: openLabels,
    close: closeOpenLabels,
    tracked: trackedLabels,
  } = useHostedLabelPrint<{ beginPrint: typeof beginPrint; sawLoading: boolean }>([open, companyId, userId, guideId, orderId]);

  // FEAT-26: costo de envío de los pedidos que ya están en EVA — el modal de
  // envío lo suma a los nuevos al actualizar quotedAmount de la guía.
  const alreadySentEvaShippingCost = useMemo(
    () =>
      ordersDetails
        .filter((o) => o.evaStatus)
        .reduce((sum, o) => sum + (Number(o.carrierShippingCost) || 0), 0),
    [ordersDetails],
  );
  // Módulo Repartidor (item 140): guía y pedidos estables para la tarjeta del link del repartidor.
  const deliveryLinkGuide = useMemo(
    () =>
      guide
        ? { id: guide.id, guideNumber: guide.guideNumber, courierName: guide.courierName, courierPhone: guide.courierPhone, status: guide.status }
        : null,
    [guide],
  );
  const deliveryLinkOrders = useMemo(
    () => ordersDetails.map((order) => ({ id: order.id, orderNumber: order.orderNumber, customerName: order.customer?.fullName ?? null, status: order.status })),
    [ordersDetails],
  );
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set());
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPaymentOrder, setSelectedPaymentOrder] = useState<{
    id: string;
    number: string;
  } | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(
    new Set(),
  );

  // FEAT-43 T1: aviso de los pedidos que no salieron, registrar o quitar varios, en guías aprobadas de Shalom.
  const guiasV23 = useGuiasV23(open && !isCourierView);
  // FEAT-43 T1d: «Cambiar estado» de los pedidos marcados.
  const [estadoOrderIds, setEstadoOrderIds] = useState<string[] | null>(null);
  const canChangeStatus = puedeCambiarEstado(auth?.user?.role);
  // FEAT-43 T1c: historial de guías de Shalom, registros sin resultado y vencidos.
  const shalomV23 = guiasV23 && isShalomCourier(guide?.courierName);
  const registros = useGuiaRegistros(shalomV23 ? guide : null);
  const abiertos = useMemo(
    () => new Set([...registros].filter(([, filas]) => registroAbierto(filas)).map(([id]) => id)),
    [registros],
  );
  const vencidos = useMemo(
    () =>
      new Set(
        shalomV23 && guide
          ? ordersDetails
              .filter((o) => !abiertos.has(o.id) && registroVencido(guide, o, shalomSnapshots[o.externalTrackingNumber ?? ""], Date.now(), registros.get(o.id)))
              .map((o) => o.id)
          : [],
      ),
    [shalomV23, guide, ordersDetails, abiertos, shalomSnapshots, registros],
  );
  // Los confirmados al abrir Shalom Pro: una recarga de la guía en medio del envío no los cambia.
  const [shalomVencidos, setShalomVencidos] = useState<Set<string>>(new Set());
  const [checkingVencidos, setCheckingVencidos] = useState(false);
  const pendingView = useMemo(
    () =>
      guiasV23 && guide?.status === "APROBADA" && isShalomCourier(guide.courierName)
        ? pendingOrdersState(ordersDetails, selectedOrderIds, { vencidos, abiertos })
        : null,
    [guiasV23, guide, ordersDetails, selectedOrderIds, vencidos, abiertos],
  );
  const pendingIds = useMemo(() => new Set(pendingView?.pending.map((o) => o.id)), [pendingView]);
  const listedOrders = useMemo(
    () => (pendingView ? pendingFirst(ordersDetails, pendingView.pending) : ordersDetails),
    [ordersDetails, pendingView],
  );
  // Pedidos con los que se abrió Shalom Pro desde el aviso: no toca lo marcado, así «Quitar» sigue pidiendo marcar.
  const [shalomTargets, setShalomTargets] = useState<Set<string> | null>(null);
  const [removing, setRemoving] = useState<OrderDetail[]>([]);
  const [removedCount, setRemovedCount] = useState(0);
  useEffect(() => {
    setRemoving([]);
    setRemovedCount(0);
  }, [open, guideId, orderId]);

  // Estado para tracking por pedido (key = orderId)
  const keyGate = useShippingKeyGate();
  const [orderTrackingFields, setOrderTrackingFields] = useState<
    Record<
      string,
      {
        externalTrackingNumber: string;
        shippingKey: string;
        trackingUrl: string;
        shippingOffice: string;
        shippingCode: string;
      }
    >
  >({});
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);
  // Upload de foto de entrega
  const [uploadingOrderId, setUploadingOrderId] = useState<string | null>(null);
  const fetchGuide = useCallback(async () => {
    const operation = beginRead();
    const sequence = ++readSequence.current;
    const current = () => operation.isCurrent?.() && sequence === readSequence.current;
    if (!current()) { operation.release(); return; }
    setLoadedScope(null);
    setLoading(true);
    try {
      if (authenticated && (!companyId || !userId || !token)) {
        throw new Error("La sesión no está disponible para leer comprobantes");
      }
      let url = "";
      if (guideId) {
        url = `${process.env.NEXT_PUBLIC_API_COURIER}/shipping-guides/${guideId}`;
      } else if (orderId) {
        url = `${process.env.NEXT_PUBLIC_API_COURIER}/shipping-guides/order/${orderId}`;
      } else {
        return;
      }
      const config = {
        signal: operation.signal,
        ...(authenticated ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      };
      const res = await axios.get<ShippingGuide | null>(url, config);
      if (!current()) return;
      if (res.data && ((guideId && res.data.id !== guideId) ||
        (orderId && !guideId && !res.data.orderIds.includes(orderId)) ||
        (authenticated && res.data.companyId && res.data.companyId !== companyId))) {
        throw new Error("La guía no corresponde a la consulta");
      }
      const requestedIds = res.data?.orderIds ?? [];
      if (new Set(requestedIds).size !== requestedIds.length) {
        throw new Error("La guía contiene pedidos duplicados");
      }
      const orders = await mapWithLimit(requestedIds, 4, async (id) => {
        const route = authenticated ? `manual/${id}/receipt` : `${id}/receipt`;
        const response = await axios.get<OrderDetail>(
          `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${route}`, config,
        );
        if (response.data.orderId !== id || (response.data.id && response.data.id !== id) ||
          (authenticated && response.data.companyId && response.data.companyId !== companyId)) {
          throw new Error("El comprobante no corresponde al pedido solicitado");
        }
        return {
          ...asShippingRecipient(response.data),
          id,
          // Public courier reads never become a source of private unit identities.
          items: authenticated ? response.data.items : response.data.items.map(({ unitIds: _ids, units: _units, ...item }) => item),
        };
      });
      if (!current()) return;
      setGuide(res.data);
      setOrdersDetails(orders);
      setLoadedScope(readScope);
      setSelectedOrderIds(new Set());
      setExpandedOrders(new Set());
      setSelectedCourier(normalizeCourier(res.data?.courierName || defaultCourier) || "");
      const trackingByOrder: Record<string, any> = {};
      orders.forEach((order) => {
        trackingByOrder[order.id] = {
          externalTrackingNumber: order.externalTrackingNumber || "",
          shippingKey: (order.totals ? receiptFinancialState({ totals: order.totals, payments: order.payments }) : orderFinancialState(order)).isPaid ? order.shippingKey || "" : "",
          trackingUrl: order.trackingUrl || "",
          shippingOffice: order.shippingOffice || "",
          shippingCode: order.shippingCode || "",
        };
      });
      setOrderTrackingFields(trackingByOrder);
    } catch (error) {
      if (!current()) return;
      setGuide(null);
      setOrdersDetails([]);
      console.error("Error fetching guide:", error);
      toast.error("No se pudo cargar la información de la guía");
    } finally {
      if (current()) setLoading(false);
      operation.release();
    }
  }, [guideId, orderId, defaultCourier, companyId, userId, token, authenticated, readScope, beginRead]);

  const refreshAfterGuideChange = () => {
    void fetchGuide();
    void invalidateBusinessData();
    onGuideUpdated?.();
  };

  // Los vencidos se consultan a Shalom justo antes: si el paquete ya ingresó, no se crea otra guía.
  const openPendingInShalom = async (targets: OrderDetail[]) => {
    const expired = targets.filter((o) => vencidos.has(o.id));
    let excluded = new Set<string>();
    if (expired.length > 0) {
      if (checkingVencidos) return;
      setCheckingVencidos(true);
      const { ingresados, sinConfirmar } = await vencidosConfirmados(companyId || "", expired, (o) => vencidoEnServidor(o, registros.get(o.id)));
      setCheckingVencidos(false);
      excluded = new Set([...ingresados, ...sinConfirmar].map((o) => o.id));
      const names = (orders: OrderDetail[]) => orders.map((o) => o.orderNumber).join(", ");
      if (ingresados.length > 0) toast.info(`Ya ingresó a Shalom y no se registra otra vez: ${names(ingresados)}.`);
      if (sinConfirmar.length > 0) toast.warning(`No pudimos confirmar el estado en Shalom: ${names(sinConfirmar)}. Inténtalo en unos minutos.`);
    }
    const ids = targets.filter((o) => !excluded.has(o.id)).map((o) => o.id);
    if (ids.length === 0) return;
    setShalomTargets(new Set(ids));
    setShalomVencidos(new Set(ids.filter((id) => vencidos.has(id))));
    setShalomModalOpen(true);
  };

  useEffect(() => {
    if (open && (orderId || guideId)) {
      fetchGuide();
    }
  }, [open, orderId, guideId, fetchGuide]);

  // FEAT-39 T6 (6.10): el atajo «Registrar en Shalom (N)» de Guías activas abre Shalom Pro con lo que cuenta la fila
  // (sin registrar o fallidos que todavía no salieron), una sola vez por apertura: no vuelve a abrirse al recargar la
  // guía (después de registrar o al renovarse el token). Espera una carga de esta apertura, no la de la anterior.
  const initialActionState = useRef({ done: false, sawLoading: false });
  useEffect(() => {
    const state = initialActionState.current;
    if (!open) {
      state.done = false;
      state.sawLoading = false;
      return;
    }
    if (!loaded) {
      state.sawLoading = true;
      return;
    }
    if (initialAction !== "shalom" || !guide || state.done || !state.sawLoading) return;
    state.done = true;
    if (guide.status !== "APROBADA" || normalizeCourier(guide.courierName) !== "Shalom") return;
    const pending = shalomRegistrableOrders(ordersDetails);
    if (pending.length === 0) return;
    setSelectedOrderIds(new Set(pending.map((o) => o.id)));
    setShalomModalOpen(true);
  }, [open, initialAction, loaded, guide, ordersDetails]);

  // Guardar tracking de un pedido individual
  const handleSaveOrderTracking = async (orderId: string) => {
    const trackingData = orderTrackingFields[orderId];
    if (!trackingData) return;
    const currentOrder = ordersDetails.find((order) => order.id === orderId);
    const canRevealKey = currentOrder ? (currentOrder.totals ? receiptFinancialState({ totals: currentOrder.totals, payments: currentOrder.payments }) : orderFinancialState(currentOrder)).isPaid : false;
    // Guardar metadata no revela la clave al cliente ni depende del pago.

    setSavingOrderId(orderId);
    try {
      await axios.patch(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}`,
        {
          externalTrackingNumber: trackingData.externalTrackingNumber || null,
          // Lo que esta pantalla creía tener: si otra persona ya lo cambió, el servidor responde 409 y no escribe.
          ...(currentOrder
            ? {
                expectedExternalTrackingNumber: currentOrder.externalTrackingNumber || null,
                expectedShippingCode: currentOrder.shippingCode || null,
              }
            : {}),
          // Con el candado puesto el campo va vacío porque la API oculta la clave: no se manda, o la borraría.
          ...(keyGate.isPadlocked(currentOrder) && !trackingData.shippingKey
            ? {}
            : trackingData.shippingKey || canRevealKey
              ? { shippingKey: trackingData.shippingKey || null }
              : {}),
          trackingUrl: trackingData.trackingUrl || null,
          shippingOffice: trackingData.shippingOffice || null,
          shippingCode: trackingData.shippingCode || null,
        },
      );
      // El pedido en pantalla queda con lo guardado: el basurero aparece o desaparece sin cerrar y abrir la guía,
      // y el siguiente guardado ya parte del valor nuevo.
      setOrdersDetails((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                externalTrackingNumber: trackingData.externalTrackingNumber || null,
                shippingCode: trackingData.shippingCode || null,
                shippingOffice: trackingData.shippingOffice || null,
                trackingUrl: trackingData.trackingUrl || null,
              }
            : o,
        ),
      );
      toast.success("Datos de tracking guardados");
      void invalidateBusinessData();
      onGuideUpdated?.();
    } catch (error: any) {
      const detail = error?.response?.data?.message;
      toast.error(
        (Array.isArray(detail) ? detail.join(", ") : detail) || "Error al guardar tracking",
      );
      // 409: otra persona cambió el pedido; se recarga para mostrar lo que hay de verdad.
      if (error?.response?.status === 409) void fetchGuide();
    } finally {
      setSavingOrderId(null);
    }
  };

  // Actualizar campo de tracking para un pedido
  const updateOrderTrackingField = (
    orderId: string,
    field: keyof (typeof orderTrackingFields)[string],
    value: string,
  ) => {
    setOrderTrackingFields((prev) => ({
      ...prev,
      [orderId]: {
        ...prev[orderId],
        [field]: value,
      },
    }));
  };

  const openDocument = (url: string) => {
    window.open(url, "_blank");
  };

  const handleAssignCourier = async () => {
    if (!guide || !selectedCourier) return;

    setAssigning(true);
    try {
      // Solo asignar courier a la guía, NO cambiar estado de órdenes
      // El estado de las órdenes cambiará cuando se APRUEBE la guía
      await axios.patch(
        `${process.env.NEXT_PUBLIC_API_COURIER}/shipping-guides/${guide.id}/assign-courier`,
        {
          courierId: null,
          courierName: selectedCourier,
        },
      );

      toast.success(`Courier ${selectedCourier} asignado a la guía`);
      fetchGuide();
      void invalidateBusinessData();
      onGuideUpdated?.();
    } catch (error: any) {
      const message =
        error?.response?.data?.message || "Error asignando courier";
      toast.error(message);
    } finally {
      setAssigning(false);
    }
  };

  // Aprobar guía (cambiar status de CREADA a APROBADA) y pasar órdenes a EN_ENVIO
  const handleApproveGuide = async () => {
    if (!guide) return;

    // Verificar que hay courier realmente asignado (no solo seleccionado)
    if (!guide.courierName) {
      toast.error("Debes asignar un courier antes de aprobar la guía");
      return;
    }

    setAssigning(true);
    try {
      // 1. Aprobar la guía
      await axios.patch(
        `${process.env.NEXT_PUBLIC_API_COURIER}/shipping-guides/${guide.id}`,
        {
          status: "APROBADA",
          courierName: normalizeCourier(guide.courierName), // ✅ Normalizar antes de guardar
        },
      );

      // 2. Cambiar estado de todas las órdenes a EN_ENVIO
      for (const orderId of guide.orderIds) {
        await axios.patch(
          `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}`,
          {
            status: "EN_ENVIO",
            courier: guide.courierName,
          },
        );
      }

      toast.success(
        `Guía aprobada y ${guide.orderIds.length} pedido(s) en envío, pendientes de despacho`,
      );
      fetchGuide();
      void invalidateBusinessData();
      onGuideUpdated?.();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Error al aprobar guía");
    } finally {
      setAssigning(false);
    }
  };

  // Subir foto de prueba de entrega por pedido
  const handleUploadOrderProof = async (
    orderId: string,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validar tipo de archivo
    if (!file.type.startsWith("image/")) {
      toast.error("Solo se permiten imágenes");
      return;
    }

    // Validar tamaño (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La imagen no debe superar 5MB");
      return;
    }

    setUploadingOrderId(orderId);
    try {
      // 1. Subir imagen a ms-courier (Cloudinary)
      const formData = new FormData();
      formData.append("file", file);

      const uploadRes = await axios.post<{ url: string }>(
        `${process.env.NEXT_PUBLIC_API_COURIER}/shipping-guides/upload-proof`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );

      const proofUrl = uploadRes.data.url;

      // 2. Actualizar pedido en ms-ventas
      await axios.patch(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}`,
        {
          shippingProofUrl: proofUrl,
        },
      );

      toast.success("Prueba de entrega subida correctamente");
      fetchGuide(); // Recargar datos para mostrar la imagen/link
      void invalidateBusinessData();
      onGuideUpdated?.();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Error al subir la prueba");
    } finally {
      setUploadingOrderId(null);
      e.target.value = "";
    }
  };

  // Desvincular un pedido de la guía
  const handleRemoveOrder = async (orderId: string) => {
    if (!guide) return;

    const mercourierNote = isMercourierCourier(guide.courierName)
      ? " Si MERCourier aún no lo recogió, su pedido allá también se anula (sin costo)."
      : "";
    if (
      confirm(
        `¿Estás seguro de desvincular este pedido de la guía? Se borran el courier y los datos de envío del pedido, y si ya imprimiste su ticket deja de servir.${mercourierNote}`,
      )
    ) {
      try {
        await axios.patch(
          `${process.env.NEXT_PUBLIC_API_COURIER}/shipping-guides/${guide.id}/orders/remove`,
          { orderIds: [orderId] },
        );

        toast.success("Pedido desvinculado correctamente");
        fetchGuide();
        void invalidateBusinessData();
        onGuideUpdated?.();
      } catch (error: unknown) {
        const axiosError = error as { response?: { data?: { message?: string } } };
        toast.error(
          axiosError?.response?.data?.message || "Error al desvincular pedido",
        );
      }
    }
  };

  const handleClose = () => {
    closeOpenLabels();
    ++readSequence.current;
    setLoadedScope(null);
    setGuide(null);
    setSelectedCourier("");
    setOrdersDetails([]);
    setExpandedOrders(new Set());
    setSelectedOrderIds(new Set());
    setOrderTrackingFields({});
    onClose();
    // No reseteamos el guideId u orderId aquí porque vienen de props,
    // pero si el modal se cierra, el padre debería limpiar esos estados si es necesario.
  };

  const toggleOrderExpand = (orderId: string) => {
    setExpandedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  };

  const handleWhatsApp = (
    phoneNumber: string,
    orderNumber?: string,
    clientName?: string,
    pendingPayment?: number,
  ) => {
    const cleanPhone = toWhatsAppDigits(phoneNumber);

    let message = `Hola${clientName ? ` ${clientName}` : ""}! `;
    if (orderNumber) {
      const trackingUrl = buildTrackingUrl(orderNumber);
      message += `Te contactamos por tu pedido ${orderNumber}.\n\nPuedes rastrear tu pedido aquí: ${trackingUrl}`;
    }

    if (pendingPayment && pendingPayment > 0) {
      message += `\n\n📌 Tienes un saldo pendiente de: S/ ${pendingPayment.toFixed(2)}`;
    }

    window.open(
      `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`,
      "_blank",
    );
  };

  const handleBulkWhatsApp = () => {
    const selectedOrders = ordersDetails.filter((o) =>
      selectedOrderIds.has(o.id),
    );

    if (selectedOrders.length === 0) {
      toast.warning("No hay pedidos seleccionados para enviar WhatsApp");
      return;
    }

    if (selectedOrders.length > 5) {
      toast.info(
        `Se abrirán ${selectedOrders.length} ventanas de WhatsApp. Asegúrate de permitir las ventanas emergentes (pop-ups).`,
      );
    } else {
      toast.success(
        `Preparando envío múltiple a ${selectedOrders.length} clientes...`,
      );
    }

    selectedOrders.forEach((order, index) => {
      setTimeout(() => {
        const { pending } = guideOrderBalance(order);

        handleWhatsApp(
          order.customer.phoneNumber,
          order.orderNumber,
          order.customer.fullName,
          pending,
        );
      }, index * 600);
    });
  };

  const handleCopySelected = () => {
    const selectedOrders = ordersDetails.filter((o) =>
      selectedOrderIds.has(o.id),
    );
    if (selectedOrders.length === 0) {
      toast.warning("No hay pedidos seleccionados para copiar");
      return;
    }
    const text = selectedOrders
      .map((order) => {
        const { total, paid, pending } = guideOrderBalance(order);
        const mapsLine = formatGoogleMapsClipboardLine(order.customer.googleMapsUrl);
        return `Venta ${order.orderNumber}\nCliente: ${order.customer.fullName}\nTeléfono: ${order.customer.phoneNumber}\nDistrito: ${order.customer.district || "-"}\nDirección: ${order.customer.address || "-"}${mapsLine ? `\n${mapsLine}` : ""}\nTotal: S/ ${total.toFixed(2)}\nAdelanto: S/ ${paid.toFixed(2)}\nPor Cobrar: S/ ${pending.toFixed(2)}\nEstado: ${order.status.replace("_", " ")}`;
      })
      .join("\n\n--------------------\n\n");
    navigator.clipboard.writeText(text);
    toast.success(`${selectedOrders.length} pedido(s) copiados`);
  };

  // Calcular totales
  // "Cobranza Total" = lo que cobra el courier (total − aprobado). Se desglosa en
  // lo que seguiría por cobrar aun si se aprueban los adelantos pendientes y en
  // lo cubierto por adelantos todavía sin aprobar (pagos PENDING).
  const rawCobranza = ordersDetails.reduce(
    (acc, order) => {
      const { pending, pendingAfterApproval, awaitingApproval } =
        guideOrderBalance(order);
      return {
        totalCobranza: acc.totalCobranza + pending,
        totalPending: acc.totalPending + pendingAfterApproval,
        pendingApproval: acc.pendingApproval + awaitingApproval,
      };
    },
    { totalCobranza: 0, totalPending: 0, pendingApproval: 0 },
  );
  // Suma de importes ya redondeados a centavos: se vuelve a redondear para que
  // los condicionales `> 0` del panel no vean residuos de coma flotante.
  const roundCents = (value: number) => Math.round(value * 100) / 100;
  const totalCobranza = roundCents(rawCobranza.totalCobranza);
  const cobranzaStats = {
    totalPending: roundCents(rawCobranza.totalPending),
    pendingApproval: roundCents(rawCobranza.pendingApproval),
  };

  const handleExportExcel = async () => {
    if (!guide) {
      toast.warning("No hay datos para exportar");
      return;
    }

    if (ordersDetails.length === 0) {
      toast.error("No hay pedidos cargados para exportar");
      return;
    }

    const guideNumber = guide.guideNumber;
    const courierName = guide.courierName || "-";
    const fecha = guide.created_at
      ? format(new Date(guide.created_at), "dd/MM/yyyy")
      : format(new Date(), "dd/MM/yyyy");

    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    const ws = workbook.addWorksheet("Despacho");

    const DARK_NAVY = "FF1B2A3B";
    const HEADER_FONT: any = {
      bold: true,
      color: { argb: "FFFFFFFF" },
      size: 10,
    };
    const TITLE_FONT: any = {
      bold: true,
      size: 13,
      color: { argb: "FF1B2A3B" },
    };
    const META_LABEL_FONT: any = {
      bold: true,
      size: 10,
      color: { argb: "FF555555" },
    };
    const THIN_BORDER: any = {
      top: { style: "thin", color: { argb: "FFDDDDDD" } },
      left: { style: "thin", color: { argb: "FFDDDDDD" } },
      bottom: { style: "thin", color: { argb: "FFDDDDDD" } },
      right: { style: "thin", color: { argb: "FFDDDDDD" } },
    };

    const COLUMNS = [
      { header: "Nro Orden Powip", width: 18 },
      { header: "Nro Orden Canal", width: 18 },
      { header: "Nombre Cliente", width: 24 },
      { header: "Teléfono", width: 14 },
      { header: "Departamento", width: 16 },
      { header: "Provincia", width: 16 },
      { header: "Ciudad/Distrito", width: 18 },
      { header: "Dirección", width: 30 },
      { header: "Cant. Productos", width: 16 },
      { header: "Productos", width: 40 },
      { header: "Monto Total", width: 14 },
      { header: "Adelanto", width: 14 },
      { header: "Saldo a Pagar", width: 14 },
    ];
    const numCols = COLUMNS.length;

    // Fila 1: Título
    ws.addRow([`HOJA DE DESPACHO — ${guideNumber}`]);
    ws.mergeCells(1, 1, 1, numCols);
    const titleCell = ws.getCell("A1");
    titleCell.font = TITLE_FONT;
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(1).height = 28;

    // Fila 2: Courier
    ws.addRow(["Courier:", courierName]);
    ws.getCell("A2").font = META_LABEL_FONT;

    // Fila 3: Fecha
    ws.addRow(["Fecha:", fecha]);
    ws.getCell("A3").font = META_LABEL_FONT;

    // Fila 4: vacía
    ws.addRow([]);

    // Fila 5: Headers con dark navy
    const headerRow = ws.addRow(COLUMNS.map((c) => c.header));
    headerRow.height = 22;
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: DARK_NAVY },
      };
      cell.font = HEADER_FONT;
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
      cell.border = THIN_BORDER;
    });

    // Filas de datos
    ordersDetails.forEach((order: OrderDetail) => {
      // /receipt endpoint retorna el total bajo totals.grandTotal
      const {
        total: grandTotal,
        paid: adelanto,
        pending: saldo,
      } = guideOrderBalance(order);

      const productosStr = (order.items ?? [])
        .map((item) => {
          const attrs = item.attributes
            ? Object.values(item.attributes).filter(Boolean).join("/")
            : "";
          return `${item.productName}${attrs ? ` (${attrs})` : ""} x${item.quantity}`;
        })
        .join(" | ");

      const cantProductos = (order.items ?? []).reduce(
        (sum, i) => sum + i.quantity,
        0,
      );

      const dataRow = ws.addRow([
        order.orderNumber,
        order.externalTrackingNumber || "",
        order.customer.fullName,
        order.customer.phoneNumber,
        order.customer.province || "-",
        order.customer.city || "-",
        order.customer.district || "-",
        order.customer.address || "-",
        cantProductos,
        productosStr,
        grandTotal,
        adelanto,
        saldo,
      ]);

      dataRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = THIN_BORDER;
        cell.alignment = { vertical: "middle", wrapText: false };
      });
    });

    // Ajustar ancho de columnas
    COLUMNS.forEach((col, i) => {
      ws.getColumn(i + 1).width = col.width;
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Guia_${guideNumber}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);

    toast.success("Excel exportado correctamente");
  };

  // Imprimir guía de salida — documento de despacho A4 para el courier,
  // distinto de "Imprimir etiqueta de envío" (rótulo por paquete). Plantilla
  // extraída a printShippingGuide() para poder invocarla también desde el
  // modal de éxito de "Enviar a Shalom" (SendToShalomModal.tsx) sin duplicar
  // la plantilla HTML/CSS.
  const handlePrintGuide = async () => {
    if (!guide) return;
    const operation = beginPrint();
    try {
      await printShippingGuide(guide, ordersDetails, auth?.company, operation);
    } catch {
      if (operation.isCurrent?.()) toast.error("No se pudo imprimir la guía");
    } finally {
      operation.release();
    }
  };

  // FEAT-40 F5 (P6): el courier de la guía va como pista en cada pedido; el modal la usa solo si el pedido llega sin
  // courier (p. ej. uno agregado a una guía CREADA).
  const labelRefOf = (order: OrderDetail): OrderLabelRef => ({
    id: order.id,
    orderNumber: order.orderNumber,
    courierId: guide?.courierId ?? null,
    courier: guide?.courierName ?? null,
  });

  // FEAT-40 F5: «Imprimir etiquetas» con el modal de etiquetas. Picking con los pedidos marcados, en el orden de la pantalla.
  // Sin ganchos: imprimir desde la guía no cambia el estado de ningún pedido. `isCurrent` es el alcance de impresión de
  // la guía (P2(d)); al cerrarse, la operación se libera. Abre en Picking; al reabrirlo tras una recarga, en la pestaña
  // en la que estaba el usuario.
  const openPickingLabels = (selected: OrderDetail[], initialTab: LabelTipo = "picking") => {
    const operation = beginPrint();
    openLabels(
      {
        orders: selected.map(labelRefOf),
        initialTab,
        isCurrent: () => operation.isCurrent?.() ?? false,
        onClose: () => operation.release(),
      },
      { beginPrint, sawLoading: false },
    );
  };

  // Una recarga de la misma guía (renovar el token, guardar o registrar algo) deja sin efecto el modal que abrió
  // «Imprimir etiquetas»: su `isCurrent` es el alcance de impresión (`beginPrint` cambia con cada recarga; auditoría
  // #53). Cuando la recarga termina, se vuelve a abrir en el mismo lugar, en la pestaña en la que está el usuario
  // (Picking o Despacho), con un pedido de impresión nuevo armado como lo arma «Imprimir etiquetas» con los mismos
  // pedidos (la recarga limpia la selección) y sin aviso. Si con lo recargado no se puede (la guía no cargó o un pedido
  // ya no está en ella), se cierra con el aviso de siempre. El rótulo no lleva `isCurrent` ni ganchos: una recarga no
  // lo toca. Cerrar este modal o cambiar de guía, empresa o usuario lo cierra antes (efecto P2(c), que corre primero).
  useEffect(() => {
    const entry = trackedLabels();
    const scope = entry?.scope;
    if (!entry || !scope || scope.beginPrint === beginPrint) return;
    if (loading) {
      scope.sawLoading = true;
      return;
    }
    if (!loaded && !scope.sawLoading) return; // la recarga todavía no arrancó
    scope.sawLoading = false; // esta recarga ya se atendió
    const tab = labels.currentTab();
    if (!tab) return;
    const fresh = entry.request.orders.map((ref) => ordersDetails.find((order) => order.id === ref.id));
    if (loaded && fresh.every((order): order is OrderDetail => order !== undefined)) {
      openPickingLabels(fresh, tab);
      return;
    }
    closeOpenLabels();
    toast.info("La guía se actualizó. Vuelve a abrir la vista previa para imprimir.");
    // Corre cuando cambia el alcance o la carga; la guía y sus pedidos se leen de este render (el recargado).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beginPrint, loaded, loading]);

  // «Imprimir etiquetas»: abre el modal de etiquetas en Picking con los pedidos seleccionados. El modal carga sus propios
  // datos (plantillas y pedidos); el courier de la guía va como pista (`labelRefOf`).
  const handlePrintOrderLabels = () => {
    const selected = ordersDetails.filter((o) => selectedOrderIds.has(o.id));
    if (selected.length === 0) {
      toast.warning("Selecciona al menos un pedido para imprimir");
      return;
    }
    openPickingLabels(selected);
  };

  // Imprimir etiquetas de envío (rótulo): FEAT-40 F5 abre el modal de etiquetas en Despacho con todos los pedidos de la guía,
  // sin ventana emergente y sin ganchos (no cambia el estado).
  const handlePrintShippingLabels = () => {
    if (ordersDetails.length === 0) {
      toast.warning("No hay pedidos para imprimir");
      return;
    }
    openLabels({ orders: ordersDetails.map(labelRefOf), initialTab: "despacho" });
  };

  return (
    <OrderDetailModalProvider isOperaciones showTracking onOrderUpdated={fetchGuide}>
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-5 w-5" />
              Detalles de Guía
            </DialogTitle>
          </DialogHeader>

          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : guide ? (
            <div className="min-w-0 space-y-4 py-4">
              {/* Header con número y estado */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-lg font-semibold">{guide.guideNumber}</p>
                  <p className="text-sm text-muted-foreground">
                    Creada:{" "}
                    {new Date(guide.created_at).toLocaleDateString("es-PE")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {pendingView && pendingView.pending.length > 0 && pendingView.departed > 0 && (
                    <Badge className="bg-[#fff0d2] text-[#8a3f05] dark:bg-amber-900/40 dark:text-amber-200">
                      Salieron {pendingView.departed} de {pendingView.total}
                    </Badge>
                  )}
                  <Badge className={STATUS_COLORS[guide.status]}>
                    {guide.status.replace("_", " ")}
                  </Badge>
                </div>
              </div>

              {removedCount > 0 && (
                <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[#f0cf6b] bg-[#fff7e0] px-4 py-3 text-sm text-[#6d3206] dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                  <span className="flex-[1_1_300px]">
                    {removedCount === 1
                      ? "1 pedido está en Preparados, listo para otra guía."
                      : `${removedCount} pedidos están en Preparados, listos para otra guía.`}
                  </span>
                  <Button asChild variant="outline" size="sm" className="border-primary text-primary">
                    <Link href="/operaciones/pedidos">Ver en Preparados</Link>
                  </Button>
                </div>
              )}

              {/* Resumen de la guía en grilla */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3 bg-muted/30 rounded-lg">
                {/* Zona y Tipo */}
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> Zona
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {guide.deliveryType && (
                      <Badge
                        className={
                          guide.deliveryType === "MOTO"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-orange-100 text-orange-800"
                        }
                      >
                        {guide.deliveryType === "MOTO" ? "🏍️" : "📦"}{" "}
                        {guide.deliveryType}
                      </Badge>
                    )}
                    {guide.deliveryZones?.map((zone) => (
                      <Badge key={zone} variant="outline" className="text-xs">
                        {ZONE_LABELS[zone] || zone}
                      </Badge>
                    ))}
                    {(!guide.deliveryZones ||
                      guide.deliveryZones.length === 0) &&
                      !guide.deliveryType &&
                      "-"}
                  </div>
                </div>

                {/* Fecha programada */}
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> Fecha
                  </p>
                  <p className="font-medium">
                    {guide.scheduledDate
                      ? new Date(guide.scheduledDate).toLocaleDateString(
                          "es-PE",
                        )
                      : guide.created_at
                        ? new Date(guide.created_at).toLocaleDateString("es-PE")
                        : "-"}
                  </p>
                </div>

                {/* Total pedidos */}
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <ShoppingBag className="h-3 w-3" /> Pedidos
                  </p>
                  <p className="font-medium">{guide.orderIds.length}</p>
                </div>

                {/* Cobranza total */}
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <DollarSign className="h-3 w-3" /> Cobranza Total
                  </p>
                  <p className="font-medium text-red-600">
                    S/{totalCobranza.toFixed(2)}
                  </p>
                </div>

                {/* Desglose de cobranza */}
                {cobranzaStats.totalPending > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      Pendiente Pago
                    </p>
                    <p className="font-medium text-amber-600">
                      S/{cobranzaStats.totalPending.toFixed(2)}
                    </p>
                  </div>
                )}

                {cobranzaStats.pendingApproval > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      Pend. Aprobación
                    </p>
                    <p className="font-medium text-blue-600">
                      S/{cobranzaStats.pendingApproval.toFixed(2)}
                    </p>
                  </div>
                )}
              </div>

              {/* Cobro */}
              {guide.chargeType && (
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Tipo de cobro:</span>
                  <Badge variant="outline">
                    {CHARGE_TYPE_LABELS[guide.chargeType]}
                  </Badge>
                </div>
              )}

              {/* Courier asignado */}
              <div className="border rounded-lg p-3 space-y-2">
                <Label className="flex items-center gap-2 text-sm font-medium">
                  <Truck className="h-4 w-4" />
                  Courier / Repartidor
                </Label>
                {guide.courierName ? (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 bg-primary/10 rounded-full flex items-center justify-center">
                        <User className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <p className="font-medium">{guide.courierName}</p>
                        {guide.courierPhone && (
                          <p className="text-sm text-muted-foreground flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {guide.courierPhone}
                          </p>
                        )}
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className="text-green-600 border-green-600"
                    >
                      Asignado
                    </Badge>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <select
                      className="flex-1 border rounded-md px-3 py-2 bg-background text-foreground"
                      value={selectedCourier}
                      onChange={(e) => setSelectedCourier(e.target.value)}
                    >
                      <option value="">Seleccionar courier...</option>
                      {COURIERS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <Button
                      onClick={handleAssignCourier}
                      disabled={!selectedCourier || assigning}
                      size="sm"
                    >
                      {assigning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        "Asignar"
                      )}
                    </Button>
                  </div>
                )}
                {!isCourierView && deliveryLinkGuide && canSeeDeliveryModule(auth?.user?.email) && (
                  <DeliveryLinkGuideCard guide={deliveryLinkGuide} orders={deliveryLinkOrders} guiasV23={guiasV23} />
                )}
              </div>

              {pendingView && (
                <PendingOrdersNotice
                  pending={pendingView.pending.length}
                  marked={pendingView.marked.length}
                  departed={pendingView.departed}
                  checking={checkingVencidos}
                  onRegister={() => void openPendingInShalom(pendingView.toRegister)}
                  onRemove={() => setRemoving(pendingView.marked)}
                  onToggleAll={(checked) =>
                    setSelectedOrderIds((prev) => {
                      const next = new Set(prev);
                      for (const order of pendingView.pending) {
                        if (checked) next.add(order.id);
                        else next.delete(order.id);
                      }
                      return next;
                    })
                  }
                />
              )}

              {/* Lista de pedidos con detalles */}
              <div className="border rounded-lg overflow-hidden">
                <div className="bg-muted/50 px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-medium flex items-center gap-2 whitespace-nowrap">
                    <Package className="h-4 w-4" />
                    Pedidos ({ordersDetails.length})
                    {/* ✅ AGREGAR CONTADOR DE ESTADOS */}
                    {normalizeCourier(guide?.courierName) === "Shalom" && (
                      <div className="flex items-center gap-2 ml-4">
                        {(() => {
                          const registered = ordersDetails.filter(
                            (o) =>
                              o.shalomStatus === "PENDIENTE" ||
                              o.shalomStatus === "EXITOSO",
                          ).length;
                          const failed = ordersDetails.filter(
                            (o) => o.shalomStatus === "FALLIDO",
                          ).length;
                          const pending = ordersDetails.filter(
                            (o) => !o.shalomStatus,
                          ).length;

                          return (
                            <>
                              {registered > 0 && (
                                <Badge
                                  variant="outline"
                                  className="bg-green-50 text-green-700 border-green-200 text-xs"
                                >
                                  ✅ {registered} OK
                                </Badge>
                              )}
                              {failed > 0 && (
                                <Badge
                                  variant="outline"
                                  className="bg-red-50 text-red-700 border-red-200 text-xs"
                                >
                                  ❌ {failed} Fallidos
                                </Badge>
                              )}
                              {pending > 0 && (
                                <Badge
                                  variant="outline"
                                  className="bg-gray-50 text-gray-600 border-gray-300 text-xs"
                                >
                                  ⏳ {pending} Sin enviar
                                </Badge>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                    {isAliclikCourier(guide?.courierName) && (
                      <div className="flex items-center gap-2 ml-4">
                        {(() => {
                          const sent = ordersDetails.filter(
                            (o) =>
                              o.aliclikDispatchStatus &&
                              o.aliclikDispatchStatus !== "CANCELED",
                          ).length;
                          const cancelled = ordersDetails.filter(
                            (o) => o.aliclikDispatchStatus === "CANCELED",
                          ).length;
                          const pending = ordersDetails.filter(
                            (o) => !o.aliclikDispatchStatus,
                          ).length;

                          return (
                            <>
                              {sent > 0 && (
                                <Badge
                                  variant="outline"
                                  className="bg-green-50 text-green-700 border-green-200 text-xs"
                                >
                                  ✅ {sent} OK
                                </Badge>
                              )}
                              {cancelled > 0 && (
                                <Badge
                                  variant="outline"
                                  className="bg-red-50 text-red-700 border-red-200 text-xs"
                                >
                                  ❌ {cancelled} Cancelados
                                </Badge>
                              )}
                              {pending > 0 && (
                                <Badge
                                  variant="outline"
                                  className="bg-gray-50 text-gray-600 border-gray-300 text-xs"
                                >
                                  ⏳ {pending} Sin enviar
                                </Badge>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </h4>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-gray-300 mr-2"
                      checked={
                        ordersDetails.length > 0 &&
                        selectedOrderIds.size === ordersDetails.length
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedOrderIds(
                            new Set(ordersDetails.map((o) => o.id)),
                          );
                        } else {
                          setSelectedOrderIds(new Set());
                        }
                      }}
                    />
                    <span className="text-muted-foreground mr-2 whitespace-nowrap">
                      Seleccionar todos
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="bg-green-50 text-green-700 hover:bg-green-100 border-green-200"
                      disabled={selectedOrderIds.size === 0}
                      onClick={handleBulkWhatsApp}
                    >
                      <MessageCircle className="h-4 w-4 mr-2" />
                      WhatsApp Masivo ({selectedOrderIds.size})
                    </Button>
                    {authenticated && !isCourierView ? (
                      <GreBulkIssueButton
                        guideNumber={guide?.guideNumber}
                        orders={ordersDetails
                          .filter((o) => selectedOrderIds.has(o.id))
                          .map((o) => ({ id: o.id, orderNumber: o.orderNumber, status: o.status, customerName: o.customer?.fullName, district: o.customer?.district }))}
                      />
                    ) : null}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={selectedOrderIds.size === 0}
                      onClick={handleCopySelected}
                    >
                      <Copy className="h-4 w-4 mr-2" />
                      Copiar
                    </Button>
                    {guiasV23 && guide?.status === "APROBADA" && (
                      <Button
                        size="sm"
                        disabled={selectedOrderIds.size === 0 || !canChangeStatus}
                        title={canChangeStatus ? undefined : "Solo el Administrador u Operaciones"}
                        onClick={() => setEstadoOrderIds(ordersDetails.filter((o) => selectedOrderIds.has(o.id)).map((o) => o.id))}
                      >
                        <ArrowLeftRight className="h-4 w-4 mr-2" />
                        Cambiar estado ({selectedOrderIds.size})
                      </Button>
                    )}
                  </div>
                </div>
                <div className="divide-y max-h-[300px] overflow-y-auto">
                  {listedOrders.map((order, idx) => {
                    const isExpanded = expandedOrders.has(order.id);
                    const financial = order.totals ? receiptFinancialState({ totals: order.totals, payments: order.payments }) : orderFinancialState(order);
                    const { totalPaid: paid, pendingAmount: pending } = financial;
                    const keyLocked = !financial.isPaid;
                    const estadoShalom = decideReRegister(shalomSnapshots[order.externalTrackingNumber ?? ""], Date.now()).kind;
                    const vence =
                      shalomV23 && !vencidos.has(order.id) && estadoShalom !== "moved"
                        ? horaDeVencimiento(registros.get(order.id)?.find((r) => r.estado === "vigente"), order, Date.now())
                        : null;

                    return (
                      <div key={`${order.id}-${idx}`} className="bg-background">
                        {/* Header del pedido */}
                        <div className="flex items-center justify-between px-3 py-2 hover:bg-muted/30">
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={selectedOrderIds.has(order.id)}
                              onChange={(e) => {
                                const newSelected = new Set(selectedOrderIds);
                                if (e.target.checked) newSelected.add(order.id);
                                else newSelected.delete(order.id);
                                setSelectedOrderIds(newSelected);
                              }}
                              className="h-4 w-4 rounded border-gray-300 mt-0.5"
                            />
                            <button
                              className="text-muted-foreground cursor-pointer"
                              onClick={() => toggleOrderExpand(order.id)}
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </button>
                            <div
                              className="cursor-pointer"
                              onClick={() => toggleOrderExpand(order.id)}
                            >
                              <p className="flex flex-wrap items-center gap-2 font-medium">{order.orderNumber}<MarcaVinculado cambios={order.cambios} /></p>
                              <p className="text-sm text-muted-foreground">
                                {order.customer.fullName} •{" "}
                                {order.customer.district || "-"}
                              </p>
                              {guiasV23 && (
                                <NotaMarcado order={order} orders={ordersDetails} saldo={pending} courier={guide?.courierName} />
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <p className="font-medium">
                                S/
                                {Number(
                                  order.totals?.grandTotal ??
                                    order.grandTotal ??
                                    0,
                                ).toFixed(2)}
                              </p>
                              {keyLocked && (
                                <p className="text-xs text-red-600">
                                  {Number.isFinite(pending) ? `Cobrar: S/${pending.toFixed(2)}` : "Pago por verificar"}
                                </p>
                              )}
                              {Number(order.carrierShippingCost) > 0 && (
                                <p className="text-[10px] text-blue-600 font-medium">
                                  Envío: S/
                                  {Number(order.carrierShippingCost).toFixed(2)}
                                </p>
                              )}
                              {guiasV23 && order.totals?.fletePaga === "cliente" && (
                                <p className="text-[10px] text-muted-foreground">lo paga el cliente</p>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <OrderDetailButton
                                orderId={order.id}
                                orderNumber={order.orderNumber}
                              />
                              <Button
                                size="icon"
                                variant="outline"
                                className="h-8 w-8 text-green-600 border-green-200 hover:bg-green-50"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedPaymentOrder({
                                    id: order.id,
                                    number: order.orderNumber,
                                  });
                                  setPaymentModalOpen(true);
                                }}
                                title="Gestión de Pagos"
                              >
                                <DollarSign className="h-4 w-4" />
                              </Button>
                              <Badge
                                className={
                                  ORDER_STATUS_COLORS[order.status] ||
                                  "bg-gray-100"
                                }
                              >
                                {order.status.replace("_", " ")}
                              </Badge>

                              {/* Estado Shalom - Badge mejorado */}
                              <div className="flex items-center gap-2">
                                {(() => {
                                  if (shalomV23) {
                                    const estado = estadoGuiaShalom(order, registroAbierto(registros.get(order.id)), vencidos.has(order.id));
                                    return <Badge variant="outline" className={`text-xs ${estado.clase}`}>{estado.texto}</Badge>;
                                  }

                                  // 1. No enviado
                                  if (
                                    !order.externalTrackingNumber &&
                                    !order.shalomStatus
                                  ) {
                                    return (
                                      <Badge
                                        variant="outline"
                                        className="bg-gray-50 text-gray-600 border-gray-300 text-xs"
                                      >
                                        <div className="h-1.5 w-1.5 rounded-full bg-gray-400 mr-1.5" />
                                        Sin enviar
                                      </Badge>
                                    );
                                  }

                                  // 2. Fallido
                                  if (order.shalomStatus === "FALLIDO") {
                                    return (
                                      <Badge
                                        variant="outline"
                                        className="bg-red-50 text-red-700 border-red-200 text-xs"
                                        title={
                                          order.shalomError ||
                                          "Error al enviar a Shalom"
                                        }
                                      >
                                        <XCircle className="h-3 w-3 mr-1" />
                                        Falló Shalom
                                      </Badge>
                                    );
                                  }

                                  // 3. Exitoso/Pendiente
                                  if (
                                    order.shalomStatus === "PENDIENTE" ||
                                    order.shalomStatus === "EXITOSO"
                                  ) {
                                    return (
                                      <Badge
                                        variant="outline"
                                        className="bg-green-50 text-green-700 border-green-200 text-xs"
                                        title={`Nro. Guía: ${order.externalTrackingNumber || "-"}`}
                                      >
                                        <CheckCircle2 className="h-3 w-3 mr-1" />
                                        Shalom OK{" "}
                                        {/* ⬅️ CAMBIAR de "Enviado" a "Shalom OK" */}
                                      </Badge>
                                    );
                                  }

                                  // 4. En proceso (ENTREGADO, EN_ENVIO, etc.)
                                  if (order.shalomStatus) {
                                    return (
                                      <Badge
                                        variant="outline"
                                        className="bg-blue-50 text-blue-700 border-blue-200 text-xs"
                                      >
                                        <div className="h-3 w-3 rounded-full border-2 border-blue-500 border-t-transparent animate-spin mr-1" />
                                        {order.shalomStatus}
                                      </Badge>
                                    );
                                  }

                                  return null;
                                })()}
                              </div>

                              {/* Estado EVA */}
                              <div className="flex items-center gap-2">
                                <EvaStatusBadge
                                  evaStatus={order.evaStatus}
                                  evaSyncedAt={order.evaSyncedAt}
                                />
                                {order.evaTrackingId && (
                                  <span
                                    className="text-[10px] font-mono text-slate-500 dark:text-slate-400"
                                    title={`Tracking EVA: ${order.evaTrackingId}`}
                                  >
                                    {order.evaTrackingId}
                                  </span>
                                )}
                              </div>

                              {/* Envío Olva (FEAT-35): estado, pago, reintento y descarte */}
                              {guide && isOlvaCourier(guide.courierName) && (
                                <div onClick={(e) => e.stopPropagation()}>
                                  <OlvaOrderShipmentCell guideId={guide.id} orderId={order.id} />
                                </div>
                              )}

                              {/* Envío MERCourier: número, estado y total que paga la tienda */}
                              {guide && isMercourierCourier(guide.courierName) && (
                                <div onClick={(e) => e.stopPropagation()}>
                                  <MercourierOrderShipmentCell orderIds={guide.orderIds} orderId={order.id} />
                                </div>
                              )}

                              {/* Envío Dinsides: número, estado y costo del envío */}
                              {guide && isDinsidesCourier(guide.courierName) && (
                                <div onClick={(e) => e.stopPropagation()}>
                                  <DinsidesOrderShipmentCell orderIds={guide.orderIds} orderId={order.id} />
                                </div>
                              )}

                              {/* Botón Eliminar Pedido */}
                              {guide?.status !== "ENTREGADA" &&
                                guide?.status !== "CANCELADA" &&
                                !abiertos.has(order.id) &&
                                (pendingIds.has(order.id) || (!order.externalTrackingNumber && !order.shippingCode)) && (
                                  <Button
                                    size="icon"
                                    variant="outline"
                                    className="h-8 w-8 text-red-600 border-red-200 hover:bg-red-50 ml-1"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (pendingIds.has(order.id)) setRemoving([order]);
                                      else handleRemoveOrder(order.id);
                                    }}
                                    title="Desvincular pedido de esta guía"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                              {/* Guía de Shalom sin movimiento tras 24 h: crear otra para el mismo pedido */}
                              {guide && !abiertos.has(order.id) && canCheckReRegister(guide, order) &&
                                // Vencido según el servidor, sin que lo diga el último estado: se registra desde el aviso de arriba.
                                !(vencidos.has(order.id) && estadoShalom !== "offer") && (
                                <div onClick={(e) => e.stopPropagation()}>
                                  <ShalomReRegisterButton
                                    key={order.externalTrackingNumber}
                                    snapshot={shalomSnapshots[order.externalTrackingNumber!]}
                                    companyId={companyId || ""}
                                    orderNumber={order.externalTrackingNumber!}
                                    orderCode={order.shippingCode!}
                                    orderLabel={order.orderNumber}
                                    onConfirm={() => {
                                      setReRegisterShalom(true);
                                      setSelectedOrderIds(new Set([order.id]));
                                      setShalomModalOpen(true);
                                    }}
                                  />
                                </div>
                              )}
                              {order.shalomStatus === "FALLIDO" && !abiertos.has(order.id) &&
                                isShalomCourier(guide?.courierName) && (
                                  <Button
                                    size="icon"
                                    variant="outline"
                                    className="h-8 w-8 text-blue-600 border-blue-200 hover:bg-blue-50"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedOrderIds(new Set([order.id]));
                                      setShalomModalOpen(true);
                                    }}
                                    title="Reintentar envío a Shalom"
                                  >
                                    <Truck className="h-4 w-4" />
                                  </Button>
                                )}
                            </div>
                          </div>
                        </div>

                        {pendingIds.has(order.id) && order.shalomStatus === "FALLIDO" && (
                          <p className="px-3 pb-2 pl-14 text-[13px] text-red-700 dark:text-red-400">
                            Shalom rechazó el registro: {order.shalomError?.trim() || "revisa la agencia de destino."}
                          </p>
                        )}

                        {shalomV23 && order.externalTrackingNumber && !abiertos.has(order.id) && (
                          <p className="px-3 pb-2 pl-14 text-[13px] text-muted-foreground">
                            Guía Shalom {order.externalTrackingNumber}
                            {vencidos.has(order.id) ? ". Pasaron 24 horas y Shalom eliminó este registro. Regístralo de nuevo." : vence && `. Vence ${vence}, si no ingresa antes`}
                          </p>
                        )}
                        {shalomV23 && guide && registroAbierto(registros.get(order.id))?.estado === "por_verificar" && (
                          <RegistroPorVerificar guideId={guide.id} order={order} onChanged={refreshAfterGuideChange} />
                        )}

                        {/* Items del pedido (expandible) */}
                        {isExpanded && (
                          <div className="px-3 pb-3 pl-10 space-y-2 bg-muted/20">
                            <p className="text-xs font-medium text-muted-foreground pt-2">
                              Items ({order.items?.length || 0}):
                            </p>
                            {order.items?.map((item, idx) => (
                              <div
                                key={idx}
                                className="flex justify-between items-center text-sm bg-background rounded px-2 py-1.5"
                              >
                                <div className="flex-1">
                                  <p className="font-medium">
                                    {item.productName}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {item.sku}
                                    {item.attributes &&
                                      Object.entries(item.attributes).map(
                                        ([k, v]) => ` • ${k}: ${v}`,
                                      )}
                                  </p>
                                </div>
                                <div className="text-right">
                                  <p>x{item.quantity}</p>
                                  <p className="text-muted-foreground">
                                    S/{Number(item.unitPrice).toFixed(2)}
                                  </p>
                                </div>
                              </div>
                            ))}
                            {/* Info cliente */}
                            <div className="text-xs text-muted-foreground pt-1 border-t">
                              <p>
                                <Phone className="h-3 w-3 inline mr-1" />
                                {order.customer.phoneNumber}
                              </p>
                              {order.customer.address && (
                                <p>
                                  <MapPin className="h-3 w-3 inline mr-1" />
                                  {order.customer.address}
                                </p>
                              )}
                              <GoogleMapsUrlField
                                url={order.customer.googleMapsUrl}
                              />
                            </div>

                            {shalomV23 && guide && (
                              <GuiaRegistros
                                guideId={guide.id}
                                order={order}
                                registros={registros.get(order.id) ?? []}
                                vencido={vencidos.has(order.id)}
                                vence={vence}
                                onChanged={refreshAfterGuideChange}
                              />
                            )}

                            {/* Tracking del pedido */}
                            <div className="pt-2 border-t mt-2">
                              <p className="text-xs font-medium text-orange-700 mb-2 flex items-center gap-1">
                                📦 Datos de Tracking
                              </p>
                              {shalomV23 && (
                                <p className="mb-2 text-[11px] text-muted-foreground">
                                  Solo lectura. Para corregirlos usa «Ya lo registré en Shalom» o corrige la guía a mano, arriba.
                                </p>
                              )}
                              {keyLocked && (
                                <div className="mb-2 flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
                                  <Lock className="h-3 w-3 mt-0.5 shrink-0" />
                                  <span>
                                    Hay saldo pendiente — la clave de envío
                                    permanece bloqueada hasta cancelarlo.
                                  </span>
                                </div>
                              )}
                              <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <label className="text-xs text-muted-foreground">
                                    Nro. Guía Courier
                                  </label>
                                  <input
                                    type="text"
                                    className="w-full border rounded px-2 py-1 text-xs bg-background"
                                    placeholder="Ej: OLV-123456"
                                    value={
                                      orderTrackingFields[order.id]
                                        ?.externalTrackingNumber || ""
                                    }
                                    onChange={(e) =>
                                      updateOrderTrackingField(
                                        order.id,
                                        "externalTrackingNumber",
                                        e.target.value,
                                      )
                                    }
                                    readOnly={shalomV23}
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-xs text-muted-foreground">
                                    Clave de Envío
                                  </label>
                                  {!keyLocked && keyGate.isPadlocked(order) ? (
                                    <ClaveOEnviar
                                      order={{ ...order, guideNumber: guide?.guideNumber, customerName: order.customer.fullName, phone: order.customer.phoneNumber }}
                                      listo
                                      onRevealed={(key) => {
                                        keyGate.markRevealed(order.id, key);
                                        updateOrderTrackingField(order.id, "shippingKey", key);
                                      }}
                                    />
                                  ) : (
                                  <div className="relative">
                                    <input
                                      type={keyLocked ? "password" : "text"}
                                      className={`w-full border rounded px-2 py-1 text-xs bg-background h-[34px] pr-8 disabled:cursor-not-allowed disabled:opacity-60 ${
                                        keyLocked
                                          ? "border-red-300 focus:border-red-500 bg-red-50/30 font-mono"
                                          : "focus:border-orange-500"
                                      }`}
                                      placeholder={
                                        shalomV23 ? (keyLocked ? "Oculta" : "") : keyLocked ? "Registrar nueva clave (oculta)" : "Ej: ABC123"
                                      }
                                      value={
                                        orderTrackingFields[order.id]?.shippingKey || ""
                                      }
                                      title={
                                        keyLocked && !shalomV23
                                          ? "Puedes registrar la clave; se revelará al aprobar el pago completo"
                                          : undefined
                                      }
                                      onChange={(e) =>
                                        updateOrderTrackingField(
                                          order.id,
                                          "shippingKey",
                                          e.target.value,
                                        )
                                      }
                                      readOnly={shalomV23}
                                    onClick={(e) => e.stopPropagation()}
                                    />
                                  </div>
                                  )}
                                </div>
                                <div className="space-y-1">
                                  <label className="text-xs text-muted-foreground">
                                    URL Tracking
                                  </label>
                                  <input
                                    type="text"
                                    className="w-full border rounded px-2 py-1 text-xs bg-background"
                                    placeholder="https://..."
                                    value={
                                      orderTrackingFields[order.id]
                                        ?.trackingUrl || ""
                                    }
                                    onChange={(e) =>
                                      updateOrderTrackingField(
                                        order.id,
                                        "trackingUrl",
                                        e.target.value,
                                      )
                                    }
                                    readOnly={shalomV23}
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-xs text-muted-foreground">
                                    Oficina de Retiro
                                  </label>
                                  <input
                                    type="text"
                                    className="w-full border rounded px-2 py-1 text-xs bg-background"
                                    placeholder="Ej: Olva Lima Centro"
                                    value={
                                      orderTrackingFields[order.id]
                                        ?.shippingOffice || ""
                                    }
                                    onChange={(e) =>
                                      updateOrderTrackingField(
                                        order.id,
                                        "shippingOffice",
                                        e.target.value,
                                      )
                                    }
                                    readOnly={shalomV23}
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-xs text-muted-foreground">
                                    Código
                                  </label>
                                  <input
                                    type="text"
                                    className="w-full border rounded px-2 py-1 text-xs bg-background"
                                    placeholder="Ej: COD-001"
                                    value={
                                      orderTrackingFields[order.id]
                                        ?.shippingCode || ""
                                    }
                                    onChange={(e) =>
                                      updateOrderTrackingField(
                                        order.id,
                                        "shippingCode",
                                        e.target.value,
                                      )
                                    }
                                    readOnly={shalomV23}
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                </div>
                              </div>

                              {!shalomV23 && (
                              <Button
                                size="sm"
                                className="mt-2 w-full bg-orange-600 hover:bg-orange-700 text-xs"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSaveOrderTracking(order.id);
                                }}
                                disabled={savingOrderId === order.id}
                              >
                                {savingOrderId === order.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                ) : null}
                                Guardar Tracking
                              </Button>
                              )}
                            </div>

                            {/* Prueba de Entrega por Pedido */}
                            <div className="pt-2 border-t mt-2">
                              <p className="text-xs font-medium text-green-700 mb-2 flex items-center gap-1">
                                <Camera className="h-3 w-3" /> Prueba de Entrega
                              </p>
                              {order.shippingProofUrl ? (
                                <div className="relative group w-fit">
                                  <Image
                                    src={order.shippingProofUrl}
                                    alt="Prueba"
                                    width={400}
                                    height={300}
                                    className="h-24 w-auto object-contain rounded border bg-muted"
                                  />
                                  <a
                                    href={order.shippingProofUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity text-white rounded"
                                  >
                                    <ExternalLink className="h-4 w-4" />
                                  </a>
                                  <div className="absolute top-1 right-1 bg-green-500 text-white p-0.5 rounded-full">
                                    <CheckCircle2 className="h-3 w-3" />
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  {isCourierView &&
                                  [
                                    "CREADA",
                                    "ASIGNADA",
                                    "APROBADA",
                                    "EN_RUTA",
                                    "ENTREGADA",
                                    "PARCIAL",
                                    "FALLIDA",
                                  ].includes(guide?.status || "") ? (
                                    <label className="inline-flex items-center gap-2 cursor-pointer bg-primary text-primary-foreground px-3 py-1.5 rounded-md text-xs hover:bg-primary/90 transition-colors">
                                      {uploadingOrderId === order.id ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <Camera className="h-3 w-3" />
                                      )}
                                      {uploadingOrderId === order.id
                                        ? "Subiendo..."
                                        : "Subir Foto"}
                                      <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) =>
                                          handleUploadOrderProof(order.id, e)
                                        }
                                        disabled={!!uploadingOrderId}
                                      />
                                    </label>
                                  ) : (
                                    <p className="text-xs text-muted-foreground italic flex items-center gap-1">
                                      <ImageIcon className="h-3 w-3" /> Sin
                                      prueba de entrega
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {ordersDetails.length === 0 && (
                    <div className="px-3 py-4 text-center text-muted-foreground text-sm">
                      No hay pedidos en esta guía
                    </div>
                  )}
                </div>
              </div>

              {/* Notas */}
              {guide.notes && (
                <div className="border-t pt-3 space-y-2">
                  <p className="text-sm font-medium flex items-center gap-1.5 text-muted-foreground">
                    <MessageSquare className="h-4 w-4" /> Notas / Historial:
                  </p>
                  <div className="space-y-3 max-h-[150px] overflow-y-auto pr-2">
                    {(() => {
                      try {
                        const rawNotes = JSON.parse(guide.notes || "[]");
                        if (!Array.isArray(rawNotes)) {
                          return shouldDisplayNote(guide.notes) ? (
                            <p className="text-sm">{guide.notes}</p>
                          ) : null;
                        }

                        const notes = rawNotes.filter((n: any) =>
                          shouldDisplayNote(n.text),
                        );

                        if (notes.length === 0) {
                          return (
                            <p className="text-xs text-muted-foreground italic">
                              No hay notas relevantes para mostrar
                            </p>
                          );
                        }

                        return notes.map((note: any, idx: number) => (
                          <div
                            key={idx}
                            className="bg-muted/50 rounded-lg p-2 text-sm border border-muted"
                          >
                            <div className="flex justify-between items-center mb-1">
                              <span className="font-semibold text-xs text-primary">
                                {note.user}
                              </span>
                              <span className="text-[10px] text-muted-foreground">
                                {note.date
                                  ? format(
                                      new Date(note.date),
                                      "dd/MM/yy HH:mm",
                                      { locale: es },
                                    )
                                  : "-"}
                              </span>
                            </div>
                            <p className="text-sm leading-relaxed">
                              {note.text}
                            </p>
                          </div>
                        ));
                      } catch (e) {
                        return shouldDisplayNote(guide.notes) ? (
                          <p className="text-sm">{guide.notes}</p>
                        ) : null;
                      }
                    })()}
                  </div>
                </div>
              )}

              {/* Tracking URL */}
              {guide.trackingUrl && (
                <a
                  href={guide.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sm text-blue-600 hover:underline"
                >
                  <ExternalLink className="h-4 w-4" />
                  Ver tracking
                </a>
              )}
            </div>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              No se encontró información de la guía
            </div>
          )}

          <DialogFooter className="flex flex-col gap-2">
            {/* Texto informativo encima de todos los botones */}
            {guide &&
              (guide.status === "CREADA" || guide.status === "ASIGNADA") &&
              !guide.courierName && (
                <p className="text-sm text-amber-600 flex items-center gap-1 w-full justify-center">
                  ⚠️ Primero asigna un courier usando el botón
                  &quot;Asignar&quot; antes de aprobar la guía
                </p>
              )}

            {/* Botones en fila */}
            <div className="flex flex-wrap gap-2 justify-end w-full">
              {guide &&
                (guide.status === "CREADA" || guide.status === "ASIGNADA") && (
                  <Button
                    onClick={handleApproveGuide}
                    disabled={assigning || !guide.courierName}
                    className="bg-teal-600 hover:bg-teal-700"
                  >
                    {assigning ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : null}
                    ✓ Aprobar Guía
                  </Button>
                )}
              {guide &&
                !pendingView &&
                guide.status === "APROBADA" &&
                normalizeCourier(guide.courierName) === "Shalom" &&
                (() => {
                  // ✅ Calcular cuántos pedidos necesitan envío: sin status o fallidos (FEAT-39 T6: regla compartida
                  // con «Registrar en Shalom (N)» de Guías activas).
                  const needsShalom = shalomPendingOrders(ordersDetails);

                  // ✅ Solo mostrar botón si hay pedidos pendientes
                  if (needsShalom.length === 0) return null;

                  return (
                    <div className="flex gap-2">
                      <Button
                        onClick={() => {
                          // Si no hay seleccionados, seleccionar los que necesitan envío
                          if (selectedOrderIds.size === 0) {
                            setSelectedOrderIds(
                              new Set(needsShalom.map((o) => o.id)),
                            );
                          }
                          setShalomModalOpen(true);
                        }}
                        className={
                          selectedOrderIds.size > 0
                            ? "bg-blue-600 hover:bg-blue-700 text-white"
                            : "bg-orange-500 hover:bg-orange-600 text-white"
                        }
                      >
                        <Truck className="h-4 w-4 mr-2" />
                        {selectedOrderIds.size > 0
                          ? `Enviar a Shalom (${selectedOrderIds.size})`
                          : `Registrar en Shalom (${needsShalom.length})`}
                      </Button>
                    </div>
                  );
                })()}
              {guide &&
                guide.status === "APROBADA" &&
                isAliclikCourier(guide.courierName) &&
                (() => {
                  const needsAliclik = ordersDetails.filter(
                    (o) => !o.aliclikDispatchStatus,
                  );

                  if (needsAliclik.length === 0) return null;

                  return (
                    <div className="flex gap-2">
                      <Button
                        onClick={() => {
                          if (selectedOrderIds.size === 0) {
                            setSelectedOrderIds(
                              new Set(needsAliclik.map((o) => o.id)),
                            );
                          }
                          setAliclikModalOpen(true);
                        }}
                        className={
                          selectedOrderIds.size > 0
                            ? "bg-blue-600 hover:bg-blue-700 text-white"
                            : "bg-orange-500 hover:bg-orange-600 text-white"
                        }
                      >
                        <Truck className="h-4 w-4 mr-2" />
                        {selectedOrderIds.size > 0
                          ? `Enviar a Aliclik (${selectedOrderIds.size})`
                          : `Registrar en Aliclik (${needsAliclik.length})`}
                      </Button>
                    </div>
                  );
                })()}
              {guide &&
                guide.status === "APROBADA" &&
                isEvaCourier(guide.courierName) &&
                (() => {
                  const needsEva = ordersDetails.filter((o) => !o.evaStatus);

                  if (needsEva.length === 0) return null;

                  return (
                    <div className="flex gap-2">
                      <Button
                        onClick={() => {
                          if (selectedOrderIds.size === 0) {
                            setSelectedOrderIds(
                              new Set(needsEva.map((o) => o.id)),
                            );
                          }
                          setEvaModalOpen(true);
                        }}
                        className={
                          selectedOrderIds.size > 0
                            ? "bg-blue-600 hover:bg-blue-700 text-white"
                            : "bg-orange-500 hover:bg-orange-600 text-white"
                        }
                      >
                        <Truck className="h-4 w-4 mr-2" />
                        {selectedOrderIds.size > 0
                          ? `Enviar a EVA (${selectedOrderIds.size})`
                          : `Registrar en EVA (${needsEva.length})`}
                      </Button>
                    </div>
                  );
                })()}
              {guide &&
                guide.status === "APROBADA" &&
                isOlvaCourier(guide.courierName) &&
                ordersDetails.length > 0 && (
                  <div className="flex gap-2">
                    <Button
                      onClick={() => setOlvaModalOpen(true)}
                      className={
                        selectedOrderIds.size > 0
                          ? "bg-blue-600 hover:bg-blue-700 text-white"
                          : "bg-orange-500 hover:bg-orange-600 text-white"
                      }
                    >
                      <Truck className="h-4 w-4 mr-2" />
                      {selectedOrderIds.size > 0
                        ? `Enviar a Olva (${selectedOrderIds.size})`
                        : `Registrar en Olva (${ordersDetails.length})`}
                    </Button>
                  </div>
                )}
              {guide &&
                guide.status === "APROBADA" &&
                isMercourierCourier(guide.courierName) &&
                ordersDetails.length > 0 && (
                  <div className="flex gap-2">
                    <MercourierGuideButton
                      guideOrderIds={guide.orderIds}
                      orderIds={(selectedOrderIds.size > 0 ? ordersDetails.filter((o) => selectedOrderIds.has(o.id)) : ordersDetails).map((o) => o.id)}
                      hasSelection={selectedOrderIds.size > 0}
                      onOpen={() => setMercourierModalOpen(true)}
                    />
                  </div>
                )}
              {guide &&
                guide.status === "APROBADA" &&
                isDinsidesCourier(guide.courierName) &&
                ordersDetails.length > 0 && (
                  <div className="flex gap-2">
                    <DinsidesGuideButton
                      guideOrderIds={guide.orderIds}
                      orderIds={(selectedOrderIds.size > 0 ? ordersDetails.filter((o) => selectedOrderIds.has(o.id)) : ordersDetails).map((o) => o.id)}
                      hasSelection={selectedOrderIds.size > 0}
                      onOpen={() => setDinsidesModalOpen(true)}
                    />
                    <DinsidesPullButton
                      guideOrderIds={guide.orderIds}
                      orderIds={(selectedOrderIds.size > 0 ? ordersDetails.filter((o) => selectedOrderIds.has(o.id)) : ordersDetails).map((o) => o.id)}
                      contextOrderIds={samePhoneOrderIds(ordersDetails, [...selectedOrderIds])}
                      hasSelection={selectedOrderIds.size > 0}
                      onDone={() => {
                        fetchGuide();
                        void invalidateBusinessData();
                        onGuideUpdated?.();
                      }}
                    />
                  </div>
                )}
              {guide && (
                <>
                  {authenticated && (
                    <Button variant="outline" onClick={handlePrintOrderLabels}>
                      <Printer className="h-4 w-4 mr-2" />
                      Imprimir etiquetas
                    </Button>
                  )}
                  {canExport && (
                    <Button variant="outline" onClick={handleExportExcel}>
                      <FileSpreadsheet className="h-4 w-4 mr-2" />
                      Exportar Excel
                    </Button>
                  )}
                  <Button variant="outline" onClick={handlePrintGuide}>
                    <Printer className="h-4 w-4 mr-2" />
                    Imprimir Guía
                  </Button>
                  <Button variant="outline" onClick={handlePrintShippingLabels}>
                    <FileText className="h-4 w-4 mr-2" />
                    {isShalomCourier(guide.courierName)
                      ? "Imprimir etiqueta de despacho"
                      : "Imprimir etiqueta de envío"}
                  </Button>
                  {isShalomCourier(guide.courierName) && (
                    <Button variant="outline" disabled={!token || !companyId} onClick={() => setShalomLabelsOpen(true)}>
                      <FileText className="h-4 w-4 mr-2" />
                      Etiqueta de envío Shalom
                    </Button>
                  )}
                </>
              )}
              <Button variant="outline" onClick={handleClose}>
                Cerrar
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* FEAT-40 F5: fuera de DialogContent y de la carga o el error de la guía: una recarga no lo desmonta. */}
      {labels.dialog}

      <ShalomShippingLabelsModal
        open={loaded && shalomLabelsOpen && isShalomCourier(guide?.courierName)}
        onClose={() => setShalomLabelsOpen(false)}
        orders={ordersDetails.map((order) => ({
          ...order,
          courier: "Shalom",
          externalTrackingNumber: order.externalTrackingNumber || order.external_tracking_number,
          shippingCode: order.shippingCode || order.shipping_code,
        }))}
      />

      {/* Modal de Pago / Verificación */}
      <PaymentVerificationModal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        orderId={selectedPaymentOrder?.id || ""}
        orderNumber={selectedPaymentOrder?.number || ""}
        onPaymentUpdated={() => {
          fetchGuide();
          void invalidateBusinessData();
          onGuideUpdated?.();
        }}
        canApprove={true}
      />

      {estadoOrderIds && (
        <CambiarEstadoModal
          orderIds={estadoOrderIds}
          onClose={() => setEstadoOrderIds(null)}
          onChanged={() => {
            setSelectedOrderIds(new Set());
            fetchGuide();
            void invalidateBusinessData();
            onGuideUpdated?.();
          }}
        />
      )}

      {guide && (
        <RemoveFromGuideDialog
          guide={{ id: guide.id, guideNumber: guide.guideNumber, totalOrders: guide.orderIds.length }}
          orders={removing}
          onClose={() => setRemoving([])}
          onSettled={(removed) => {
            if (removed > 0) setRemovedCount((count) => count + removed);
            fetchGuide();
            void invalidateBusinessData();
            onGuideUpdated?.();
          }}
        />
      )}

      {/* Modal de Envío a Shalom */}
      <SendToShalomModal
        open={shalomModalOpen}
        guideId={guideId || guide?.id || ""}
        companyId={companyId || ""}
        guide={guide}
        reRegister={reRegisterShalom}
        conPagador={guiasV23}
        guiasV23={
          pendingView && !reRegisterShalom
            ? { withGuide: pendingView.departed, pending: pendingView.pending.length, vencidos: shalomVencidos }
            : null
        }
        onClose={() => {
          setShalomModalOpen(false);
          setShalomTargets(null);
          setShalomVencidos(new Set());
          if (reRegisterShalom) {
            setReRegisterShalom(false);
            setSelectedOrderIds(new Set());
          }
        }}
        orders={
          shalomTargets
            ? ordersDetails.filter((o) => shalomTargets.has(o.id))
            : selectedOrderIds.size > 0
            ? ordersDetails.filter((o) => selectedOrderIds.has(o.id))
            : ordersDetails
        }
        onSuccess={() => {
          fetchGuide();
          void invalidateBusinessData();
          onGuideUpdated?.();
        }}
      />

      {/* Modal de Envío a Olva */}
      <SendToOlvaModal
        open={olvaModalOpen}
        guideId={guideId || guide?.id || ""}
        companyId={companyId || ""}
        guide={guide}
        orders={
          selectedOrderIds.size > 0
            ? ordersDetails.filter((o) => selectedOrderIds.has(o.id))
            : ordersDetails
        }
        onClose={() => setOlvaModalOpen(false)}
        onSuccess={() => {
          fetchGuide();
          void invalidateBusinessData();
          onGuideUpdated?.();
        }}
      />

      {/* Modal de Envío a MERCourier */}
      {guide && isMercourierCourier(guide.courierName) && (
        <SendToMercourierModal
          open={mercourierModalOpen}
          guide={guide}
          guideOrderIds={guide.orderIds}
          orders={
            selectedOrderIds.size > 0
              ? ordersDetails.filter((o) => selectedOrderIds.has(o.id))
              : ordersDetails
          }
          onClose={() => setMercourierModalOpen(false)}
          onSuccess={() => {
            fetchGuide();
            void invalidateBusinessData();
            onGuideUpdated?.();
          }}
        />
      )}

      {/* Modal de Envío a Dinsides */}
      {guide && isDinsidesCourier(guide.courierName) && (
        <SendToDinsidesModal
          open={dinsidesModalOpen}
          guide={guide}
          guideOrderIds={guide.orderIds}
          orders={
            selectedOrderIds.size > 0
              ? ordersDetails.filter((o) => selectedOrderIds.has(o.id))
              : ordersDetails
          }
          onClose={() => setDinsidesModalOpen(false)}
          onSuccess={() => {
            fetchGuide();
            void invalidateBusinessData();
            onGuideUpdated?.();
          }}
        />
      )}

      {/* Modal de Envío a Aliclik */}
      <SendToAliclikGuideModal
        open={aliclikModalOpen}
        guideId={guideId || guide?.id || ""}
        companyId={companyId || ""}
        orders={
          selectedOrderIds.size > 0
            ? ordersDetails.filter((o) => selectedOrderIds.has(o.id))
            : ordersDetails
        }
        onClose={() => setAliclikModalOpen(false)}
        onSuccess={() => {
          fetchGuide();
          void invalidateBusinessData();
          onGuideUpdated?.();
        }}
      />

      {/* Modal de Envío a EVA */}
      <SendToEvaGuideModal
        open={evaModalOpen}
        guideId={guideId || guide?.id || ""}
        companyId={companyId || ""}
        orders={
          selectedOrderIds.size > 0
            ? ordersDetails.filter((o) => selectedOrderIds.has(o.id))
            : ordersDetails
        }
        alreadySentShippingCost={alreadySentEvaShippingCost}
        onClose={() => setEvaModalOpen(false)}
        onSuccess={() => {
          fetchGuide();
          void invalidateBusinessData();
          onGuideUpdated?.();
        }}
      />
    </OrderDetailModalProvider>
  );
}
