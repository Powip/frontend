import type { EtiquetaCambio } from "@/services/cambiosService";
import type { RetornoEtiqueta } from "@/services/retornosService";
import { columnasCambio } from "@/components/guides-v23/cambios";
import {
  parseWhatsAppLastNotice,
  type WhatsAppLastNotice,
} from "@/features/whatsapp/utils/last-notice.util";
import { type UnitAssignmentState } from "@/services/saleTrackingService";
import { saleSourceKey } from "@/utils/saleLabels";
import { toWhatsAppDigits } from "@/lib/phone";
import { OrderHeader, OrderStatus } from "@/interfaces/IOrder";
import type { OpsPermission } from "@/config/operationsPermissions";
import { ORDER_STATUS_FLOW, getStatusLabel } from "@/utils/domain/orders-status-flow";
import { formatProductsForExport, type SaleExportData } from "@/utils/exportSalesExcel";
import { countProductUnits } from "@/components/ventas/SalesTableFilters";
import { formatGoogleMapsClipboardLine } from "@/components/shared/MapsLink";
import { operationalStatus, orderFinancialState } from "@/utils/orderState";
import { guideOrderBalance } from "@/utils/guideOrderBalance";
import type { SalesPhysicalOrderProjection } from "@/utils/commercialOrders";
import { buildTrackingUrl } from "@/lib/trackingToken";
import { normalizePlace, regionOf, type Region } from "@/features/shipping/ubigeo";

/* -----------------------------------------------------------------------
   Modelo de fila para las tablas de Pedidos.
   Es el mismo shape que usaba /operaciones viejo (mapOrderToSale) — se
   preserva tal cual para poder reusar SalesTableFilters/applyFilters sin
   tocarlos, más los campos que necesita Necesita Atención que en el viejo
   vivían solo en el OrderHeader crudo.
------------------------------------------------------------------------ */
export interface Sale extends UnitAssignmentState, Omit<SalesPhysicalOrderProjection, "stockVersion"> {
  id: string;
  waLastNotice?: WhatsAppLastNotice | null;
  storeId?: string;
  storeName?: string;
  stockStoreName?: string;
  inventoryId?: string | null;
  stockStoreId?: string | null;
  /** FEAT-24 H2: estado de stock del pedido (si el servidor lo manda). */
  stockState?: string | null;
  customerId: string;
  orderNumber: string;
  /** FEAT-44: faltantes y cambios; sin el campo, la empresa no tiene la v2.3. */
  cambios?: EtiquetaCambio[];
  retorno?: RetornoEtiqueta | null;
  parentOrderNumber?: string | null;
  externalOrderNumber?: string | null;
  clientName: string;
  phoneNumber: string;
  documentType?: string | null;
  documentNumber?: string | null;
  date: string;
  total: number;
  status: OrderStatus;
  paymentMethod: string;
  deliveryType: string;
  salesRegion: "LIMA" | "PROVINCIA";
  province?: string;
  city?: string;
  district: string;
  address: string;
  /** Referencia de la dirección de entrega del pedido (ver `orderDeliveryReference`). */
  reference?: string | null;
  googleMapsUrl?: string | null;
  advancePayment: number;
  pendingPayment: number;
  notes: string;
  courier?: string | null;
  courierId?: string | null;
  /** FEAT-39 T6 (6.9): agencia de destino de la venta (`deliverySnapshot.agency ?? shalomDestinationAgency`). */
  deliveryAgency?: string | null;
  /** FEAT-39 T6 (6.9): envío cobrado al cliente (`shippingTotal`, en soles). */
  shippingCharged?: number;
  /** FEAT-43 T2: quién paga el envío (`null` = sin definir, lo paga el negocio). */
  fletePaga?: "negocio" | "cliente" | null;
  /** FEAT-39 T3b: la regla de envío que calculó lo cobrado (o «Monto manual»). */
  shippingRule?: string | null;
  /** FEAT-39 T6 (6.9): zona calculada (Lima Metropolitana / Callao / Provincia) con el destino de la entrega. */
  deliveryZone?: string | null;
  guideNumber?: string | null;
  hasStockIssue?: boolean;
  zone?: string;
  callStatus?: "PENDING" | "NO_ANSWER" | "CONFIRMED" | "SCHEDULED" | null;
  callAttempts?: number;
  callbackAt?: string | null;
  cancellationReason?: string | null;
  hasPendingApprovalPayments: boolean;
  /** Adelanto registrado pero sin aprobar (pagos PENDING): no resta del cobro. Alimenta el aviso previo al despacho. */
  awaitingApprovalAmount?: number;
  /** Lo que cobraría el courier hoy (total − aprobado). */
  collectAmount?: number;
  sellerName: string | null;
  salesChannel?: string | null;
  externalSource?: string | null;
  shopifyCancelledAt?: string | null;
  shopifyCancelReason?: string | null;
  externalId?: string | null;
  aliclikDispatchStatus?: string | null;
  aliclikSyncedAt?: string | null;
  evaStatus?: string | null;
  evaSyncedAt?: string | null;
  shalomStatus?: string | null;
  shalomStatusAt?: string | null;
  shalomError?: string | null;
  externalTrackingNumber?: string | null;
  syncErrors?: Record<string, string> | null;
  createdAt: string;
  updatedAt: string;
  /** Cuándo llegó el pedido a su estado actual (historial de estados); respaldo: `updatedAt`. */
  statusChangedAt?: string | null;
  items: SaleItem[];
}

export interface SaleItem {
  trackingMode?: string;
  /** Identificador inequívoco del producto (filtro por producto). */
  productVariantId: string | null;
  productName: string;
  sku: string;
  attributes: Record<string, string>;
  quantity: number;
  imageUrl?: string | null;
  /** = subtotal del ítem. No hay COGS real en el modelo de datos (OrderItem
   *  no trae costo) — se usa como proxy de "valor" para Devoluciones. */
  subtotal: number;
}

export function paidAmount(order: OrderHeader): number {
  return orderFinancialState(order).totalPaid;
}

/**
 * Referencia de la dirección de entrega, con la misma regla que el recibo de
 * ms-ventas: con `deliverySnapshot` el listado ya trae en `customer` la
 * entrega aceptada del pedido (dirección y referencia); sin él manda la
 * referencia que completó Atención al cliente y, si no hay, la del cliente.
 */
export function orderDeliveryReference(
  order: Pick<OrderHeader, "deliverySnapshot" | "referenciaEntrega"> & {
    customer?: { reference?: string | null } | null;
  },
): string | null {
  const fromCustomer = order.customer?.reference?.trim() || null;
  if (order.deliverySnapshot) return fromCustomer;
  return order.referenciaEntrega?.trim() || fromCustomer;
}

export function mapOrderToSale(order: OrderHeader): Sale {
  const total = Number(order.grandTotal || 0);
  const { totalPaid: advancePayment, pendingAmount: pendingPayment } = orderFinancialState(order);
  const hasPendingApprovalPayments = (order.payments ?? []).some(
    (p) => p.status === "PENDING",
  );
  const guideBalance = guideOrderBalance(order);

  return {
    id: order.id,
    waLastNotice: parseWhatsAppLastNotice(order.waLastNotice),
    commercialStage: order.commercialStage,
    commercialLeadId: order.commercialLeadId,
    commercialStockState: order.commercialStockState,
    shopifyCommercialGate: order.shopifyCommercialGate,
    commercialCommittedAt: order.commercialCommittedAt,
    storeId: order.storeId,
    storeName: order.storeName,
    stockStoreName: order.stockStoreName,
    inventoryId: order.inventoryId,
    stockStoreId: order.stockStoreId,
    stockState: order.stockState ?? null,
    customerId: order.customer?.id,
    orderNumber: order.orderNumber,
    cambios: order.cambios,
    retorno: order.retorno,
    parentOrderNumber: order.parentOrderNumber ?? null,
    externalOrderNumber: order.externalOrderNumber ?? null,
    clientName: order.customer?.fullName ?? "—",
    phoneNumber: order.customer?.phoneNumber ?? "",
    documentType: order.customer?.documentType ?? null,
    documentNumber: order.customer?.documentNumber ?? null,
    date: order.created_at
      ? new Date(order.created_at).toLocaleDateString("es-PE")
      : "—",
    total,
    courier: order.courier ?? null,
    courierId: order.courierId ?? null,
    deliveryAgency: order.deliverySnapshot?.agency?.trim() || order.shalomDestinationAgency?.trim() || null,
    shippingCharged: Number.isFinite(Number(order.shippingTotal)) ? Number(order.shippingTotal || 0) : 0,
    fletePaga: order.fletePaga ?? null,
    shippingRule: order.shippingRule ?? null,
    // Como ms-courier: el departamento y la provincia de la entrega del pedido y, si vienen vacíos, los del cliente.
    deliveryZone: saleZoneLabel(
      order.deliverySnapshot?.department?.trim() || order.customer?.city,
      order.deliverySnapshot?.province?.trim() || order.customer?.province,
    ),
    status: operationalStatus(order.status),
    paymentMethod:
      order.payments?.length > 0 ? order.payments[0].paymentMethod : "—",
    deliveryType: (order.deliveryType ?? "").replace("_", " "),
    salesRegion: order.salesRegion,
    province: order.customer?.province ?? "",
    city: order.customer?.city ?? "",
    district: order.customer?.district ?? "",
    address: order.customer?.address ?? "",
    reference: orderDeliveryReference(order),
    googleMapsUrl: order.customer?.googleMapsUrl ?? null,
    advancePayment,
    pendingPayment,
    notes: order.notes ?? "",
    hasStockIssue: order.hasStockIssue ?? false,
    unitAssignmentStatus: order.unitAssignmentStatus,
    unitStockState: order.unitStockState,
    unitCatalogValidated: order.unitCatalogValidated,
    hasTrackedUnits: order.hasTrackedUnits,
    unitAssignmentError: order.unitAssignmentError,
    confirmedStockVersion: order.confirmedStockVersion,
    stockVersion: order.stockVersion,
    zone: order.customer?.zone ?? undefined,
    guideNumber: order.guideNumber ?? null,
    callStatus: order.callStatus,
    callAttempts: order.callAttempts ?? 0,
    callbackAt: order.callbackAt ?? null,
    cancellationReason: order.cancellationReason ?? null,
    hasPendingApprovalPayments,
    awaitingApprovalAmount: guideBalance.awaitingApproval,
    collectAmount: guideBalance.pending,
    sellerName: order.sellerName ?? null,
    salesChannel: order.salesChannel ?? null,
    externalSource: saleSourceKey(order),
    shopifyCancelledAt: order.shopifyCancelledAt ?? null,
    shopifyCancelReason: order.shopifyCancelReason ?? null,
    externalId: order.externalId ?? null,
    aliclikDispatchStatus: order.aliclikDispatchStatus ?? null,
    aliclikSyncedAt: order.aliclikSyncedAt ?? null,
    evaStatus: order.evaStatus ?? null,
    evaSyncedAt: order.evaSyncedAt ?? null,
    shalomStatus: order.shalomStatus ?? null,
    shalomStatusAt: order.shalomStatusAt ?? null,
    shalomError: order.shalomError ?? null,
    externalTrackingNumber: order.externalTrackingNumber ?? null,
    syncErrors: order.syncErrors ?? null,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    statusChangedAt: (order as { statusChangedAt?: string | null }).statusChangedAt ?? null,
    items: (order.items ?? []).map((it) => ({
      productVariantId: it.productVariantId ?? null,
      trackingMode: it.trackingMode,
      productName: it.productName,
      sku: it.sku,
      attributes: it.attributes ?? {},
      quantity: it.quantity,
      imageUrl: it.imageUrl ?? null,
      subtotal: Number(it.subtotal || 0),
    })),
  };
}

const ZONE_LABEL: Record<Region, string> = { LIMA: "Lima Metropolitana", CALLAO: "Callao", PROVINCIA: "Provincia" };

/**
 * FEAT-39 T6 (6.9) — zona calculada del pedido (D5, `regionOf`) con el departamento (`customer.city`) y la provincia.
 * Sin departamento, o «Lima» sin provincia (no se sabe si es Lima Metropolitana), no se muestra.
 */
export function saleZoneLabel(department: string | null | undefined, province: string | null | undefined): string | null {
  if (!department?.trim()) return null;
  if (!province?.trim() && normalizePlace(department) === "LIMA") return null;
  return ZONE_LABEL[regionOf(department, province)];
}

const SCHEDULED_DISPATCH_FORMAT = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/**
 * Fecha programada de despacho para el Excel (dd/mm/aaaa, hora de Lima).
 * Es `callbackAt`: la fecha comprometida o reprogramada que usa
 * Planificación para agendar el pedido. Sin fecha (o inválida) → null.
 */
export function formatScheduledDispatchDate(callbackAt?: string | null): string | null {
  if (!callbackAt) return null;
  const date = new Date(callbackAt);
  if (Number.isNaN(date.getTime())) return null;
  return SCHEDULED_DISPATCH_FORMAT.format(date);
}

/**
 * Filas del Excel de Pedidos: una por pedido, Total = total de la orden y
 * "Productos" con todos sus ítems. Con filtro por producto (`productFilter`)
 * se agregan las unidades de ese producto en cada pedido. Incluye la fecha
 * programada de despacho (`callbackAt`) y la referencia de la dirección.
 */
export function buildPedidosExportRows(sales: Sale[], productFilter?: string): SaleExportData[] {
  return sales.map((s) => ({
    orderNumber: s.orderNumber,
    ...columnasCambio(s),
    externalOrderNumber: s.externalOrderNumber,
    storeId: s.storeId,
    storeName: s.storeName,
    inventoryId: s.inventoryId,
    stockStoreId: s.stockStoreId,
    clientName: s.clientName,
    phoneNumber: s.phoneNumber,
    documentType: s.documentType,
    documentNumber: s.documentNumber,
    date: s.date,
    scheduledDispatchDate: formatScheduledDispatchDate(s.callbackAt),
    total: s.total,
    advancePayment: s.advancePayment,
    pendingPayment: s.pendingPayment,
    status: s.status,
    salesRegion: s.salesRegion,
    province: s.province,
    city: s.city,
    district: s.district,
    zone: s.zone,
    address: s.address,
    reference: s.reference ?? null,
    googleMapsUrl: s.googleMapsUrl,
    paymentMethod: s.paymentMethod,
    deliveryType: s.deliveryType,
    courier: s.courier,
    sellerName: s.sellerName,
    guideNumber: s.guideNumber,
    products: formatProductsForExport(s.items),
    ...(productFilter && { filteredProductUnits: countProductUnits(s.items, productFilter) }),
  }));
}

/**
 * Texto para copiar al portapapeles (botón "Copiar" de las tablas de
 * Pedidos/Guías) — un formato único para que se vea igual sin importar
 * desde qué pestaña se copió.
 */
export function formatSalesForClipboard(sales: Sale[]): string {
  return sales
    .map((sale) => {
      const mapsLine = formatGoogleMapsClipboardLine(sale.googleMapsUrl);
      return `Venta ${sale.orderNumber}\nCliente: ${sale.clientName}\nTeléfono: ${sale.phoneNumber}\nDistrito: ${sale.district}\nDirección: ${sale.address}${mapsLine ? `\n${mapsLine}` : ""}\nFecha: ${sale.date}\nTotal: S/ ${sale.total.toFixed(2)}\nAdelanto: S/ ${sale.advancePayment.toFixed(2)}\nPor Cobrar: S/ ${sale.pendingPayment.toFixed(2)}\nEstado: ${getStatusLabel(sale.status)}`.trim();
    })
    .join("\n\n--------------------\n\n");
}

/** "Crema x2, Serum x1" — resumen corto para columnas de tabla. */
export function formatProductsShort(items: SaleItem[]): string {
  if (!items || items.length === 0) return "—";
  return items.map((it) => `${it.productName} x${it.quantity}`).join(", ");
}

/**
 * Dígitos para WhatsApp (misma regla que el resto de la app). El nombre quedó por historia: ya no
 * asume Perú. Un celular peruano recibe el 51; un número con "+" y código de país se respeta.
 */
export function normalizePeruPhone(phoneNumber: string): string {
  return toWhatsAppDigits(phoneNumber);
}

export function buildTrackingWhatsAppMessage(
  clientName: string | undefined,
  orderNumber: string | undefined,
): string {
  let message = `Hola${clientName ? ` ${clientName}` : ""}! `;
  if (orderNumber) {
    const trackingUrl = buildTrackingUrl(orderNumber);
    message += `Te contactamos por tu pedido ${orderNumber}.\n\nPuedes rastrear tu pedido aquí: ${trackingUrl}`;
  }
  return message;
}

export function openWhatsApp(
  phoneNumber: string,
  orderNumber?: string,
  clientName?: string,
) {
  const cleanPhone = normalizePeruPhone(phoneNumber);
  const message = buildTrackingWhatsAppMessage(clientName, orderNumber);
  window.open(
    `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`,
    "_blank",
  );
}

export function daysSince(dateStr?: string | null): number {
  if (!dateStr) return 0;
  const diff = Date.now() - new Date(dateStr).getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}

/** Días en agencia de destino de Shalom; sin fecha de Shalom usa la última actualización (igual que el servidor). */
export function daysInAgency(sale: Pick<Sale, "shalomStatusAt" | "updatedAt">): number {
  return daysSince(sale.shalomStatusAt ?? sale.updatedAt);
}

export function money(n: number): string {
  return `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const ITEMS_PER_PAGE = 15;

/** Acciones masivas sobre más pedidos que una página piden confirmación con la cantidad real. */
export const BULK_CONFIRM_THRESHOLD = ITEMS_PER_PAGE;
/** Máximo de ventanas de WhatsApp que se abren por clic: más que eso no es operable ni lo permite el navegador. */
export const WHATSAPP_MAX_WINDOWS = 50;

export type SaleSource = "listos" | "reprogramado" | "vendido";

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Día (YYYY-MM-DD) al que pertenece el pedido en el cockpit de despacho: su
 *  `callbackAt` si tiene fecha comprometida, si no HOY (recién preparado). */
export function saleDayKey(sale: Sale): string {
  if (sale.callbackAt) return dayKey(new Date(sale.callbackAt));
  return dayKey(new Date());
}

export function saleSource(sale: Sale): SaleSource {
  if (sale.callStatus === "SCHEDULED") return "reprogramado";
  if (sale.callbackAt) return "vendido";
  return "listos";
}

/**
 * Acciones/handlers compartidos que la orquestadora (PedidosContent) pasa a
 * cada pestaña. Se centraliza acá para que las 5 pestañas hablen el mismo
 * contrato y toda la lógica de red / modales viva en un solo lugar.
 */
export interface PedidosActions {
  can: (permission: OpsPermission) => boolean;
  apiCouriers: string[];
  salesChannels: string[];
  isBulkLoading: boolean;
  onOpenPayment: (sale: Sale) => void;
  /** Abre el detalle de la guía del pedido (donde se aprueba). Solo necesita el id y el courier. */
  onOpenGuide: (sale: Pick<Sale, "id" | "courier">) => void;
  onReassignSeller: (sale: Sale) => void;
  onCancel: (sale: Sale) => void;
  onChangeStatus: (saleId: string, status: OrderStatus) => void | Promise<void>;
  onMarkNoAnswer: (saleId: string) => void;
  onBulkMarkNoAnswer: (ids: string[]) => void;
  onDeliveryReschedule: (sale: Sale) => void;
  /** Pide a Atención al cliente que llame antes de salir a ruta. Sin la acción, el botón no aparece (FEAT-42 T7). */
  onPedirLlamada?: (sale: Sale) => void;
  onBulkDeliveryReschedule: (ids: string[]) => void;
  onOpenCreateGuide: (selected: Sale[]) => void;
  onOpenAddToGuide: (selected: Sale[]) => void;
  onAssignCourierBulk: (selected: Sale[]) => void;
  onBulkStatusChange: (ids: string[], status: OrderStatus) => void;
  /** Devuelve cuántos pedidos atendió (máximo `WHATSAPP_MAX_WINDOWS` por clic). */
  onBulkWhatsApp: (selected: Sale[]) => number | void;
  onBulkPrint: (selected: Sale[]) => void;
  onCopySelected: (selected: Sale[]) => void;
  /** `productFilter` = clave del filtro Producto activo ("" = sin filtro) → agrega la columna de unidades. */
  onExportExcel: (selected: Sale[], tabName: string, productFilter?: string) => void;
  onWhatsApp: (sale: Sale) => void;
  onEdit: (sale: Sale) => void;
  /** Abre el formulario de la venta para cambiar el tipo de entrega. Al
   *  volver se restaura la selección (`selectedIds`) y el día; solo si se
   *  guardó, se reabre la revisión de guía. */
  onEditDeliveryType: (
    sale: Sale,
    context: { selectedIds: string[]; dayKey?: string },
  ) => void;
  onSyncCourier: () => void;
  /** Se eligió la agencia de Shalom de un pedido «Por confirmar»: recarga los pedidos. */
  onAgencySaved?: () => void;
  /** FEAT-24 H2-F: el courier devolvió el pedido (queda por recibir en Inventario › Recepciones). */
  onCourierReturn: (sale: Sale) => void;
  /** FEAT-44: registrar un faltante o cambio, o ver el caso `cambioId`. Sin la acción (sin v2.3) no aparece. */
  onCambio?: (orderId: string, cambioId?: string) => void;
  /** Pide al servidor pedidos concretos de Preparados (máx. 100 por llamada): restaurar la selección y acciones por guía. */
  loadSalesByIds: (ids: string[]) => Promise<Sale[]>;
  companyId?: string;
}

/**
 * La selección persiste entre vistas/filtros (para no perderla en acciones
 * masivas), pero exportar debe respetar lo que se ve: `visible` son los
 * seleccionados que cumplen los filtros actuales; `hiddenCount`, los que no.
 */
export function splitSelectionByFilter(
  selected: Sale[],
  filtered: Sale[],
): { visible: Sale[]; hiddenCount: number } {
  const filteredIds = new Set(filtered.map((s) => s.id));
  const visible = selected.filter((s) => filteredIds.has(s.id));
  return { visible, hiddenCount: selected.length - visible.length };
}

/**
 * Intersección de estados siguientes disponibles para una selección
 * (regla de bulk: si hay estados mixtos, solo se ofrecen los que aplican a
 * TODOS los seleccionados; si alguno está ANULADO, no se ofrece nada).
 */
export function computeBulkAvailableStatuses(selected: Sale[]): OrderStatus[] {
  if (selected.length === 0) return [];
  if (selected.some((s) => s.status === "ANULADO")) return [];

  let intersection: OrderStatus[] | null = null;
  for (const sale of selected) {
    const next: OrderStatus[] = (ORDER_STATUS_FLOW[sale.status] ?? []).filter(
      (s) => s !== "ANULADO",
    );
    intersection =
      intersection === null
        ? next
        : intersection.filter((s) => next.includes(s));
  }
  return intersection ?? [];
}
