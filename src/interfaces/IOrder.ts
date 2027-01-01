import type { RetornoEtiqueta } from "@/services/retornosService";
import type { EtiquetaCambio } from "@/services/cambiosService";
import type { InventoryUnit, TrackingMode } from "@/services/inventoryTrackingService";
import type { UnitAssignmentState } from "@/services/saleTrackingService";
import type { Client } from "./ICliente";

export interface IOrder {
  id: string;
  dateVta: string;
  dateEntrega: string;
  status: string;
  tag?: string;
  estadoPago: string;
  telefono: string;
  cliente: string;
  vendedor: string;
  courier: string;
  direccion?: string;
  distrito?: string;
  provincia?: string;
  entrega?: string;
  datosEntrega?: string;
  contactoAdicional?: string;
  telefonoAdicional?: string;
  canalVenta?: string;
  impTotal?: number;
  impPendiente?: number;
  claveRecojo?: string;
  trakking?: string;
  agente?: string;
}

export interface CartItem {
  trackingMode?: TrackingMode | "UNKNOWN";
  unitIds?: string[];
  units?: InventoryUnit[];
  id: string;
  inventoryItemId: string;
  variantId: string;
  productName: string;
  sku: string;
  imageUrl?: string | null;
  attributes?: Record<string, string>;
  quantity: number;
  price: number;
  discount: number; // Descuento por item
  pvp?: number; // Precio original antes de descuentos/packs (para mostrar ahorro)
  packId?: string | null; // Pack aplicado a esta línea (Packs & Promos, solo UI)
  isGift?: boolean; // Línea generada por un pack de regalo
  giftValue?: number; // Valor de referencia del regalo (no se cobra)
  /** Metadata del descuento manual aplicado a la línea (para mostrar el badge y
   *  prefillear el editor) — el precio de cobro real siempre es `price`. */
  discMode?: "pct" | "amt" | "man" | null;
  discValue?: number | null;
  /** FEAT-24 H9: de dónde salió el precio al agregar la línea. `catalog`/`list` = sugerido (se
   *  actualiza con la lista de precios de la tienda y el canal); `manual` = lo escribió el usuario. */
  priceSource?: "catalog" | "list" | "manual";
  /** FEAT-24 H9: si la línea es un pack, su contenido (snapshot del pedido). */
  packComponents?: PackComponentSnapshot[] | null;
  /** FEAT-32 M6a: precio del canal por unidad antes de promos (motor de la venta nueva o lo que trajo el pedido). */
  listPrice?: number | null;
  /** FEAT-32 M6a: promo aplicada a la línea (campaña, volumen o regalo). */
  promoId?: string | null;
  /** FEAT-32 M6a: descuento de promos de la línea entera (parte del descuento total). */
  promoDiscountAmount?: number | null;
  /** FEAT-32 M6a, solo líneas con precio del motor: etiquetas («Cyber Wow», «Volumen: …»). */
  promoLabels?: string[];
  /** FEAT-32 M6a, solo líneas con precio del motor: precio de promo por unidad (base del descuento manual). */
  promoUnitPrice?: number;
  /** FEAT-32 M6a, solo líneas con precio del motor: neto de la línea al céntimo (promo y descuento manual). */
  lineTotal?: number;
  /** FEAT-32 M6a, pedido cargado: cantidad y precio a los que se refiere su promo; si cambian, la promo no se reenvía. */
  promoTraceFor?: { quantity: number; price: number } | null;
  /** FEAT-32 M6b, pack «a elegir»: la variante elegida de cada componente (se manda en una línea nueva o cambiada). */
  packChoice?: PackChoiceEntry[] | null;
  /** FEAT-32 M6b, pedido cargado: clave de la combinación; se reenvía tal cual mientras no se cambie la elección. */
  packKey?: string | null;
  /** FEAT-32 M6b: la línea es de un pack «a elegir» (para reabrir «Cambiar variantes» y validar la elección). */
  choosePack?: ChoosePackRef | null;
}

/** FEAT-32 M6b — elección de un componente de un pack «a elegir» (`packChoice` de ms-ventas). */
export interface PackChoiceEntry {
  /** Posición del componente (`PackView.choiceComponents[].slot`). */
  slot: number;
  variantId: string;
  /** Unidades del componente con esta variante; las de un componente suman su cantidad. */
  quantity: number;
}

/** FEAT-32 M6b — pack «a elegir» de una línea: producto del pack y unidades de cada componente. */
export interface ChoosePackRef {
  /** Producto del pack (`PackView.id`); `null` en una línea cargada de un pedido (se busca por la variante). */
  packProductId: string | null;
  /** Componentes con sus unidades; vacío en una línea cargada (su elección es la de `packKey`). */
  slots: Array<{ slot: number; quantity: number }>;
}

/** FEAT-24 H9 — componente de un pack en una línea de pedido (`order_items.pack_components`). */
export interface PackComponentSnapshot {
  variantId: string;
  quantity: number;
  sku?: string | null;
  productName?: string | null;
}

/* -----------------------------------------
   Enums (alineados al backend)
----------------------------------------- */
export type ReceiptType = "BOLETA" | "FACTURA";

export type OrderType = "VENTA" | "RESERVA" | "PREVENTA" | "CAMBIO";

export type SalesChannel =
  | "POWIP_LIVE"
  | "POWIP_LINK"
  | "TIKTOK_LIVE"
  | "INSTAGRAM_LIVE"
  | "FACEBOOK_LIVE"
  | "YOUTUBE_LIVE"
  | "TIENDA_FISICA"
  | "WHATSAPP"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "MARKETPLACE"
  | "MERCADOLIBRE"
  | "OTRO";

export type DeliveryType = "RETIRO_TIENDA" | "DOMICILIO" | "PUNTO_EXTERNO";

export type OrderStatus =
  | "INCOMPLETE"
  | "PREVENTA"
  | "PENDIENTE"
  | "PREPARADO"
  | "LLAMADO"
  | "ASIGNADO_A_GUIA"
  | "EN_ENVIO"
  | "DESPACHADO"
  /** FEAT-48: nadie lo recogió. Solo los pone el flujo de retornos, nunca una persona. */
  | "EN_RETORNO"
  | "DEVUELTO_POR_RESOLVER"
  | "ENTREGADO"
  | "ANULADO"
  | "PAGADO";

/* -----------------------------------------
   ✅ NUEVO: Estados de Shalom
----------------------------------------- */
export type ShalomStatus =
  | "PENDIENTE" // Registrado exitosamente, esperando despacho
  | "EXITOSO" // Alternativa a PENDIENTE
  | "FALLIDO" // Registro fallido
  | "EN_TRANSITO" // En camino (del tracking de Shalom)
  | "EN_DESTINO" // Paquete en agencia destino
  | "EN_REPARTO" // En camino al destinatario final
  | "ENTREGADO" // Entregado (del tracking de Shalom)
  | "DEVUELTO" // Devuelto al remitente
  | "CANCELADO"; // Cancelado

/* -----------------------------------------
   Sub-entidades
----------------------------------------- */
export interface OrderDeliveryAddress {
  department: string;
  province: string;
  district: string;
  address: string;
  reference: string | null;
  latitude: number | null;
  longitude: number | null;
  googleMapsUrl: string | null;
  zone: string | null;
}

/** Entrega propia del pedido: los campos principales son siempre el destino elegido en la venta. */
export interface OrderDeliverySnapshot extends OrderDeliveryAddress {
  version: 1;
  type: "HOME" | "AGENCY";
  agency: string | null;
  /** La otra dirección del pedido (opcional). Solo informativa. */
  alternate?: OrderDeliveryAddress | null;
  /** El destino elegido es la segunda dirección escrita en la venta. */
  secondChosen?: boolean;
}

/** Segundo contacto del pedido. Con `receives`, el envío sale a su nombre. */
export interface OrderPickupContact {
  name: string;
  documentNumber: string | null;
  phoneNumber: string | null;
  receives?: boolean;
}

export type OrderDeliveryPatch = Partial<Omit<OrderDeliverySnapshot, "version" | "type" | "zone">>;

/** Destination accepted for this order, without internal delivery metadata. */
export type OrderDeliveryDetails = Pick<OrderDeliverySnapshot, "type" | "department" | "province" | "district" | "address" | "agency"> & {
  /** `id_agencia` de Shalom, si el pedido se creó eligiendo la agencia del catálogo. */
  agencyId?: string;
};

export interface OrderCustomer {
  id: string;
  companyId: string;
  documentType: string | null;
  documentNumber: string | null;
  fullName: string;
  phoneNumber: string;
  clientType: "TRADICIONAL" | "EMPRESA";
  province: string;
  city: string;
  district: string;
  address: string;
  reference: string | null;
  zone?: string;
  latitude: number | null;
  longitude: number | null;
  googleMapsUrl?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  trackingMode?: TrackingMode | "UNKNOWN";
  unitIds?: string[];
  units?: InventoryUnit[];
  id: string;
  productVariantId: string;
  sku: string;
  productName: string;
  attributes: Record<string, string>;
  quantity: number;
  unitPrice: string;
  subtotal: string;
  discountType: "NONE" | "PERCENTAGE" | "FIXED";
  discountAmount: string;
  imageUrl?: string;
  isPromoItem?: boolean;
  /** FEAT-24 H9: contenido del pack (null si la línea no es un pack). */
  packComponents?: PackComponentSnapshot[] | null;
  /** FEAT-24 H12: unidades ya cambiadas por otra variante. */
  exchangedQuantity?: number | null;
  /** FEAT-32 M6a: origen del precio (los decimales pueden llegar como texto). */
  listPrice?: string | number | null;
  promoId?: string | null;
  promoDiscountAmount?: string | number | null;
  /** FEAT-32 M6b: clave de la combinación de un pack «a elegir» (`null` en las demás líneas). */
  packKey?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderPayment {
  id: string;
  paymentMethod: "EFECTIVO" | "TRANSFERENCIA" | "TARJETA";
  amount: string;
  externalReference: string | null;
  paymentProofUrl: string | null;
  status: "PENDING" | "PAID" | "LOST";
  notes: string | null;
  /** Origen del pago: "DRIVER_LINK" si lo registró el repartidor desde su link. */
  sourceProvider?: string | null;
  paymentDate: string;
  created_at: string;
  updated_at: string;
}

/* -----------------------------------------
   OrderHeader (principal)
----------------------------------------- */
/** Pedido del mismo cliente ya en camino, despachado o entregado (aviso en Gestión CC). */
export interface CcPedidoPrevio {
  id: string;
  orderNumber: string;
  status: "EN_ENVIO" | "DESPACHADO" | "ENTREGADO";
  createdAt: string;
}

/**
 * Pedido de Shopify que Flujos Inteligentes confirmó por su lado (FEAT-41). Sale de la tabla de
 * vínculos de ms-ventas.
 * - `CONFIRMED`: Powip confirmó la compra solo.
 * - `REVIEW`: la asesora tiene que revisar y confirmar; `notice` dice por qué («Confirmado por Flujos…»).
 * - `ALREADY_HANDLED`: el pedido ya estaba gestionado, cancelado o anulado; solo se vinculó.
 */
export interface FlujosConfirmation {
  outcome: "CONFIRMED" | "REVIEW" | "ALREADY_HANDLED";
  notice: string | null;
  linkedAt: string;
}

export interface OrderHeader extends UnitAssignmentState {
  id: string;
  waLastNotice?: unknown;
  currency?: string | null;
  commercialStage?: "LEAD" | "SALE" | null;
  commercialLeadId?: string | null;
  commercialLead?: {
    receivedAt?: string;
    updatedAt?: string;
    status: "NUEVO" | "CONTACTADO" | "SEGUIMIENTO" | "PERDIDO" | "CONVERTIDO";
    confirmedAt: string | null;
    confirmedBy: string | null;
    confirmationBasis: "SELLER" | "WEB_PREPAID" | "LEGACY_VERIFIED" | null;
  } | null;
  commercialStockState?: "DEFERRED" | "QUEUED" | "PRESERVED" | "NOT_REQUIRED" | null;
  shopifyCommercialGate?: boolean | null;
  commercialCommittedAt?: string | null;
  receiptType: ReceiptType;
  orderType: OrderType;
  orderNumber: string;
  /** FEAT-24 H12: pedido original si este es un pedido de cambio (`orderType` CAMBIO). */
  parentOrderId?: string | null;
  parentOrderNumber?: string | null;
  /** FEAT-44: faltantes y cambios del pedido. Sin el campo, la empresa no tiene la v2.3. */
  cambios?: EtiquetaCambio[];
  /** FEAT-48: el retorno abierto o el último reenvío. */
  retorno?: RetornoEtiqueta | null;
  /** FEAT-44: lo que se cobra en su pedido vinculado, no en este. */
  saldoVinculado?: number | string | null;
  /** FEAT-31: N° con el que el cliente identifica el pedido fuera de Powip (Shopify, Excel o API). */
  externalOrderNumber?: string | null;
  storeId: string;
  storeName?: string;
  stockStoreName?: string;
  inventoryId?: string | null;
  stockStoreId?: string | null;
  stockVersion?: number;
  /** FEAT-24 H2: estado de stock del pedido (columna `stock_state`, la escribe logística). */
  stockState?: string | null;
  /** FEAT-24 H2: desde cuándo está sin stock. */
  outOfStockSince?: string | null;
  customer: Client;
  salesChannel: SalesChannel;
  salesChannelId?: string | null;
  salesChannelType?: string | null;
  closingChannel: SalesChannel;
  deliveryType: DeliveryType;
  courierId: string | null;
  courier: string | null;
  /** Contra entrega o prepago (lo usa la cotización del envío al recalcular). */
  paymentCondition?: "COD" | "PREPAID" | null;
  /** FEAT-39 T3b: la regla de envío que calculó lo cobrado (o «Monto manual»). */
  shippingRule?: string | null;
  /** FEAT-43 T2: quién paga el flete; null = sin definir (el negocio). */
  fletePaga?: "negocio" | "cliente" | null;
  guideNumber?: string | null;
  subtotal: string;
  taxTotal: string;
  shippingTotal: string;
  discountTotal: string;
  /** FEAT-32 M6a: «Descuentos por promociones» (parte de `discountTotal`; el comprobante lo trae en `totals`). */
  promoDiscountTotal?: string | number | null;
  grandTotal: string;
  status: OrderStatus;
  salesRegion: "LIMA" | "PROVINCIA";
  taxMode?: "AUTOMATICO" | "INCLUIDO";
  callStatus?: "PENDING" | "NO_ANSWER" | "CONFIRMED" | "SCHEDULED" | null;
  callbackAt?: string | null;
  /** POWIP Live, punto 18: bolsa abierta (OPEN/CLOSING) del pedido; el pedido sale como «Acumulando». */
  liveBag?: { status: string; expiresAt: string } | null;
  callAttempts?: number;
  cancellationReason: string | null;
  notes: string | null;
  customerNotes?: string | null;
  /** «Facturar con»: RUC emisor (perfil SUNAT) que factura el pedido; null = el predeterminado. */
  billingSunatProfileId?: string | null;
  items: OrderItem[];
  payments: OrderPayment[];
  hasStockIssue?: boolean;

  // ========================================
  // ✅ CAMPOS DE TRACKING EXISTENTES
  // ========================================
  externalTrackingNumber?: string | null;
  shippingCode?: string | null;
  shippingKey?: string | null;
  // true si el pedido tiene clave guardada aunque la API la oculte (clave bloqueada)
  hasShippingKey?: boolean | null;
  shippingOffice?: string | null;
  shippingProofUrl?: string | null;
  trackingUrl?: string | null;
  carrierShippingCost?: string | number | null;
  // FEAT-39 T2: real (al liquidar), operador de almacén, extra (fallido + retorno) y de dónde sale el estimado.
  shippingCostReal?: string | number | null;
  shippingCostOperator?: string | number | null;
  shippingExtraCost?: string | number | null;
  shippingCostSource?: "TARIFA" | "API" | "VIAJE" | "MANUAL" | "COURIER" | "HISTORICO" | null;
  shippingCostDetail?: Record<string, string | number | boolean | null> | null;

  // ========================================
  // ✅ CAMPOS DE ALICLIK
  // ========================================
  aliclikDispatchStatus?: string | null;
  aliclikSyncedAt?: string | null;

  // ========================================
  // ✅ CAMPOS DE EVA COURIER
  // ========================================
  evaTrackingId?: string | null;
  evaStatus?: string | null;
  evaSyncedAt?: string | null;

  // ========================================
  // ✅ CAMPOS DE OLVA (FEAT-35)
  // ========================================
  /** Envío de Olva vigente del pedido (id en ms-integrations). */
  olvaShipmentId?: string | null;
  /** Último estado avisado por ms-integrations (REGISTERED, IN_TRANSIT, DELIVERED...). */
  olvaStatus?: string | null;
  olvaSyncedAt?: string | null;

  // ========================================
  // ✅ NUEVOS CAMPOS DE SHALOM
  // ========================================
  shalomStatus?: ShalomStatus | null;
  /** Cuándo cambió el estado de Shalom (con EN_DESTINO: desde cuándo está en agencia). */
  shalomStatusAt?: string | null;
  shalomError?: string | null;
  shalomSerie?: string | null;
  shalomOriginAgency?: string | null;
  shalomDestinationAgency?: string | null;
  shalomRecipientDoc?: string | null;
  shalomRecipientPhone?: string | null;
  shalomContent?: string | null;

  // Campos existentes
  sellerName?: string | null;
  externalSource?: string | null;
  /** FEAT-21: cancelado en Shopify después del import (solo informativo). */
  shopifyCancelledAt?: string | null;
  shopifyCancelReason?: string | null;
  externalId?: string | null;
  syncErrors?: Record<string, string> | null;
  externalData?: Record<string, unknown> | null;
  deliverySnapshot?: OrderDeliverySnapshot | null;
  /** Agencia de Shalom elegida del catálogo; null = no se eligió. */
  shalomAgencyId?: string | null;
  pickupContact?: OrderPickupContact | null;
  created_at: string;
  updated_at: string;

  // ========================================
  // CC v2 — Call Center
  // ========================================
  canalOrigen?: string | null;
  subEstadoCc?: SubEstadoCc | null;
  /** Solo respuesta de Atención al cliente: venta confirmada que falta confirmar el despacho. */
  ccEtiqueta?: "compra_confirmada_pendiente_despacho" | null;
  /** Solo respuesta de Atención al cliente: el mismo cliente ya tiene un pedido en camino, despachado o entregado. */
  ccPedidoPrevio?: CcPedidoPrevio | null;
  /** Solo respuesta de Atención al cliente (lista y detalle): vínculo con Flujos; null sin vínculo y en pedidos que no son de Shopify. */
  flujosConfirmation?: FlujosConfirmation | null;
  ccAgenteId?: string | null;
  ccConfirmadoAt?: string | null;
  ccConfirmadoBy?: string | null;
  datosCompletos?: boolean;
  dniCliente?: string | null;
  referenciaEntrega?: string | null;
  horarioEntregaLima?: string | null;
}

/* -----------------------------------------
   CC v2 — Tipos auxiliares
----------------------------------------- */
export type SubEstadoCc =
  | "por_confirmar"
  | "contactado"
  | "no_contesta"
  | "anulado_cc"
  | "confirmado"
  | "reprogramado"
  | "entrega_lima"
  | "carrito_sin_contactar"
  | "carrito_contactado"
  | "carrito_recuperado";

export type TipoGestionCC = "cod" | "lima" | "carrito";

export interface CanalConfig {
  id: string;
  empresaId: string | null;
  canalNombre: string;
  canalLabel: string;
  flujoEntrada: "directo_operaciones" | "call_center_cod" | "call_center_carrito";
  requiereConfirmacionCc: boolean;
  activo: boolean;
  datosRequeridos: string[];
}

export interface KpisCC {
  [key: string]: number;
  efectividadHoy: number;
  confirmadosMes: number;
  gestionadosMes: number;
  efectividadMes: number;
  upsellHoy: number;
  upsellMensual: number;
}

export interface AgenteConKpis {
  id: string;
  nombre: string | null;
  email: string | null;
  ccActivo: boolean;
  ccRol: string | null;
  ccMaxPedidos: number;
  pedidosPendientes: number;
  gestionadosHoy: number;
  cierresHoy: number;
  totalAsignados: number;
  totalConfirmados: number;
  tasaCierre: number;
  productosVendidos: number;
}

export interface CcKpisFinancierosResponse {
  facturacionConfirmada: number;
  countConfirmados: number;
  pendienteConfirmar: number;
  countPendiente: number;
  porCobrar: number;
  countPorCobrar: number;
  ventasPerdidas: number;
  countPerdidos: number;
  ticketPromedio: number;
}

export interface AgentePerformanceKpis {
  id: string;
  nombre: string | null;
  email: string | null;
  ccActivo: boolean;
  ccRol: string | null;
  asignados: number;
  contactados: number;
  confirmados: number;
  entregados: number;
  ventasConfirmadas: number;
  ticketPromedio: number;
  pctContactados: number;
  pctConfirmados: number;
  pctEntregados: number;
  // Fase 4b — Leaderboard
  unidades: number;
  facturacionBase: number;
  upsellMonto: number;
  ticketFinal: number;
}

/* -----------------------------------------
   Fase 4 — Upsell por tienda
----------------------------------------- */
export interface CcUpsellTiendaItem {
  shop: string | null;
  pedidosConfirmados: number;
  conUpsell: number;
  pctConUpsell: number;
  facturacionBase: number;
  upsellMonto: number;
  upsellUnidades: number;
  ticketBase: number;
  ticketConUpsell: number;
  pctIncremento: number;
  promUnidadesPorPedido: number;
}

export interface CcUpsellConsolidado {
  pedidosConfirmados: number;
  conUpsell: number;
  pctConUpsell: number;
  facturacionBase: number;
  upsellMonto: number;
  upsellUnidades: number;
  ticketBase: number;
  ticketConUpsell: number;
  pctIncremento: number;
  promUnidadesPorPedido: number;
  pctSobreBase: number;
}

export interface CcUpsellResponse {
  tiendas: CcUpsellTiendaItem[];
  consolidado: CcUpsellConsolidado;
}

export interface CcKpisFunnelDistribucionBucket {
  count: number;
  percentage: number;
}

export interface CcKpisFunnelDistribucion {
  total: number;
  pendiente: CcKpisFunnelDistribucionBucket;
  confirmado: CcKpisFunnelDistribucionBucket;
  noContesta: CcKpisFunnelDistribucionBucket;
  anulado: CcKpisFunnelDistribucionBucket;
}

export interface CcKpisFunnelSubBreakdown {
  despachado: CcKpisFunnelDistribucionBucket; // % sobre confirmado
  entregado: CcKpisFunnelDistribucionBucket; // % sobre confirmado
}

export interface CcKpisFunnelResponse {
  ingresados: { count: number };
  gestionados: { count: number; percentage: number };
  confirmados: { count: number; percentage: number };
  despachados: { count: number; percentage: number };
  entregados: { count: number; percentage: number };
  conversionFinal: { percentage: number };
  // Campos opcionales — agregados aditivamente por el backend (Fase 5)
  distribucion?: CcKpisFunnelDistribucion;
  subBreakdown?: CcKpisFunnelSubBreakdown;
}

export interface CcStorePerformanceItem {
  shop: string | null;
  ingresados: number;
  confirmados: number;
  tasaConversion: number;
}

/* -----------------------------------------
   Fase 6 — Aging heatmap
----------------------------------------- */
export interface CcAgingDiasBuckets {
  d0: number;
  d1: number;
  d2: number;
  d3: number;
  d4: number;
  d5: number;
  d6plus: number;
}

export interface CcAgingEstadoRow {
  estado: "PENDIENTE" | "NO_CONTESTA" | "DESPACHADO";
  dias: CcAgingDiasBuckets;
  total: number;
}

export interface CcAgingResponse {
  estados: CcAgingEstadoRow[];
  zonaCriticaTotal: number;
}

/* -----------------------------------------
   Fase 7 — Análisis de intentos
----------------------------------------- */
export interface CcIntentoBucket {
  etiqueta: "1" | "2" | "3" | "3+";
  totalLlamadas: number;
  confirmados: number;
  noContesta: number;
  rechazados: number;
  tasaExito: number; // porcentaje 0–100
}

export interface CcIntentosResponse {
  intentos: CcIntentoBucket[]; // siempre 4 buckets en orden 1, 2, 3, 3+
}

/* -----------------------------------------
   FEAT-04 — Upsell records (tabla dedicada)
----------------------------------------- */
export interface CcUpsellRecordItem {
  id: string;
  orderNumber: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  addedByName: string | null; // quien hizo el upsell
  sellerName: string | null; // vendedor atribuido al pedido
  shop: string | null;
  createdAt: string; // ISO
}

export interface CcUpsellRecordsResponse {
  items: CcUpsellRecordItem[];
  totalMonto: number;
  totalUnidades: number;
  totalRegistros: number;
}
