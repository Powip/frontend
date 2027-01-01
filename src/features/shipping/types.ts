/**
 * FEAT-39 — ficha del courier y zonas de envío (API de ms-courier). Las respuestas traen montos en CÉNTIMOS
 * (`…Cents`); lo que se envía va en SOLES (como en el formulario).
 */
import type { DistrictRef, Region } from "./ubigeo";

export type TariffModel = "API" | "FLAT" | "REGION" | "ZONES" | "VARIABLE";
export type TariffUnit = "PACKAGE" | "TRIP";
export type OutsideMode = "NONE" | "AMOUNT";
export type CodMode = "PCT" | "FIXED";
export type CourierClass = "EMPRESA" | "INDEPENDIENTE" | "OPERADOR_ALMACEN" | "MARKETPLACE";
export type DeliveryMode = "DOMICILIO" | "AGENCIA" | "AMBOS";
export type Integration = "SHALOM" | "OLVA";
export type ChargeTypeCode = "A" | "B" | "C";
export type CostCollection = "DESCUENTA" | "APARTE";
export type DestinationStatus = "ACTIVA" | "NUEVA" | "NO_DISPONIBLE";
export type SyncStatus = "EN_CURSO" | "OK" | "PARCIAL" | "ERROR";

export interface Capabilities {
  canManage: boolean;
}

export interface TariffVersion {
  id: string;
  courierId: string;
  model: TariffModel;
  perUnit: TariffUnit;
  flatCents: number | null;
  limaCents: number | null;
  callaoCents: number | null;
  provinceCents: number | null;
  outsideMode: OutsideMode;
  outsideCents: number | null;
  /** Puntos básicos (1000 = 10 %). */
  discountBp: number;
  codMode: CodMode | null;
  /** Puntos básicos si `codMode` es PCT; céntimos si es FIXED. */
  codValue: number | null;
  failedCents: number | null;
  returnCents: number | null;
  pickupCents: number | null;
  validFrom: string;
  validTo: string | null;
  zonePrices: { zoneId: string; zoneName: string; cents: number }[];
}

export interface ProDefaults {
  originAgencyId?: string;
  originAgencyName?: string;
  originDistrictKey?: string;
  content?: string;
  weightKg?: number;
  heightCm?: number;
  widthCm?: number;
  lengthCm?: number;
  aereo?: boolean;
  /** Ficha vieja (antes de T6): true = «sí» sin tipo. Se sigue leyendo; la ficha nueva guarda `declaracionTipo`. */
  declaracionJurada?: boolean;
  /** FEAT-39 T6 (C3): declaración jurada por defecto para Shalom Pro. '' = Ninguna. Enum cerrado de Shalom. */
  declaracionTipo?: ShalomDeclaracionTipo;
  /** FEAT-39 T6 (C3): sede de origen de Olva por defecto (id de `useOlvaHeadquarters`). */
  originHeadquarterId?: string;
  /** FEAT-43 T2: si el negocio asume el flete, cuándo lo paga. Sin elegir = al dejar el paquete. */
  pagoFlete?: "dejar" | "saldo" | "descuenta";
  /** FEAT-43 T2: sin dato = sí. */
  aceptaClientePaga?: boolean;
  /** FEAT-43 T2: sin dato = no. */
  dejaEnShalom?: boolean;
  /** FEAT-43 T2: días sin recoger de cada aviso (6, de menor a mayor). */
  diasNoRecogido?: number[];
  /** FEAT-48: días desde que se pidió un retorno para reclamarlo. Sin dato = 10. */
  diasReclamoRetorno?: number;
}

/**
 * Declaración jurada de Shalom Pro ('' = Ninguna). La lista la define Shalom: desde el 2026-12-04 son estos 8
 * valores con «(Uso personal)» y ya no acepta los anteriores. Copiar el texto tal como lo muestra Shalom.
 */
export type ShalomDeclaracionTipo =
  | ""
  | "Documentos (Uso personal)"
  | "Ropa (Uso personal)"
  | "Electrodomésticos (Uso personal)"
  | "Calzado (Uso personal)"
  | "Repuestos (Uso personal)"
  | "Juguetes (Uso personal)"
  | "Cosméticos / Bisutería (Uso personal)"
  | "Herramientas / Ferretería (Uso personal)";

export interface CourierProfile {
  integration: Integration | null;
  courierClass: CourierClass;
  deliveryMode: DeliveryMode;
  defaultChargeType: ChargeTypeCode | null;
  costCollection: CostCollection;
  proDefaults: ProDefaults;
  lastSyncAt: string | null;
  lastSyncStatus: SyncStatus | null;
  lastSyncMessage: string | null;
}

export interface ApiStats {
  count: number;
  minCents: number | null;
  maxCents: number | null;
}

export interface CourierCard {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  isActive: boolean;
  profile: CourierProfile;
  tariff: TariffVersion | null;
  upcoming: TariffVersion | null;
  tariffSummary: string;
  hasTariff: boolean;
  paymentTermDays: number | null;
  /** Contra entrega con adelanto: el courier cobra solo lo que falta (configuración de Liquidaciones). */
  collectDifference: boolean;
  apiStats: ApiStats;
}

export interface CourierCardList {
  couriers: CourierCard[];
  capabilities: Capabilities;
}

export interface CourierCardDetail extends CourierCard {
  history: TariffVersion[];
  capabilities: Capabilities;
}

export interface CourierProfileInput {
  courierClass: CourierClass;
  deliveryMode: DeliveryMode;
  defaultChargeType?: ChargeTypeCode | null;
  costCollection: CostCollection;
  paymentTermDays?: number | null;
  collectDifference?: boolean;
  proDefaults?: ProDefaults;
}

/** Montos en soles; vacío/null = no aplica. */
export interface TariffVersionInput {
  model: TariffModel;
  perUnit?: TariffUnit;
  flat?: number | null;
  lima?: number | null;
  callao?: number | null;
  province?: number | null;
  outsideMode?: OutsideMode;
  outside?: number | null;
  discountPct?: number;
  codMode?: CodMode | null;
  /** % si es PCT; soles si es FIXED. */
  codValue?: number | null;
  failed?: number | null;
  return?: number | null;
  pickup?: number | null;
  validFrom?: string;
  notes?: string;
  zonePrices?: { zoneId: string; amount: number }[];
}

export interface ApiDestination {
  id: string;
  destinationKey: string;
  agencyId: string | null;
  agencyName: string | null;
  department: string | null;
  province: string | null;
  district: string | null;
  apiCents: number | null;
  adjustmentCents: number | null;
  status: DestinationStatus;
  syncedAt: string | null;
  /** Lo que se usa: el ajuste, o el precio de la API con el descuento; null si no tiene precio o ya no está disponible. */
  finalCents: number | null;
}

export interface DestinationList {
  destinations: ApiDestination[];
  stats: ApiStats;
  discountBp: number;
}

export interface CostEstimate {
  status: "OK" | "SIN_TARIFA" | "NO_ATIENDE" | "POR_VIAJE";
  cents: number | null;
  source: "TARIFA" | "API" | "VIAJE" | null;
  label: string;
  tariffId: string | null;
  perTrip: boolean;
}

/** FEAT-39 T2 — de dónde sale el costo estimado de un pedido (ms-ventas `shipping_cost_source`). */
export type ShippingCostSource = "TARIFA" | "API" | "VIAJE" | "MANUAL" | "COURIER" | "HISTORICO";

export interface GuideEstimateInput {
  orderIds: string[];
  courierId?: string;
  /** Monto total del viaje en soles (obligatorio con tarifa variable). */
  tripAmount?: number | null;
  operatorCourierId?: string;
}

export interface GuideCourierCoverage {
  courierId: string;
  name: string;
  courierClass: CourierClass;
  integration: Integration | null;
  defaultChargeType: ChargeTypeCode | null;
  model: TariffModel | null;
  perUnit: TariffUnit | null;
  hasTariff: boolean;
  needsTripAmount: boolean;
  /** Pedidos que atiende de `total`. */
  served: number;
  total: number;
  /** FEAT-43 T2: de la ficha del courier; sin dato, acepta. */
  aceptaClientePaga?: boolean;
  pagoFlete?: "dejar" | "saldo" | "descuenta";
}

export interface GuideOrderEstimate {
  orderId: string;
  status: CostEstimate["status"];
  cents: number | null;
  source: "TARIFA" | "API" | "VIAJE" | null;
  label: string;
  tariffId: string | null;
  operatorCents: number | null;
  /** Lo cobrado al cliente por el envío, en céntimos. */
  chargedCents: number;
}

export interface GuideEstimate {
  day: string;
  couriers: GuideCourierCoverage[];
  operators: { courierId: string; name: string; hasTariff: boolean }[];
  selected: {
    courierId: string;
    tariff: { id: string; model: TariffModel; perUnit: TariffUnit } | null;
    needsTripAmount: boolean;
    tripCents: number | null;
    orders: GuideOrderEstimate[];
    served: number;
    total: number;
    totals: { estimatedCents: number; operatorCents: number; chargedCents: number; marginCents: number; missing: number };
  } | null;
  missingOrderIds: string[];
  /**
   * FEAT-39 T6 (C2): el courier de la venta si todos los pedidos tienen el mismo (activo, ofrecible). Opcional: un
   * ms-courier anterior a T6 no lo manda (tratar `undefined` como null).
   */
  saleCourier?: { courierId: string; name: string } | null;
  /** FEAT-39 T6 (C2): los pedidos tienen couriers distintos en la venta. */
  saleCouriersMixed?: boolean;
  /** FEAT-39 T6 (C2): datos de la venta por pedido (siempre, también sin `courierId`). */
  orders?: GuideSaleOrder[];
}

/** FEAT-39 T6 (C2): lo que la venta registró para un pedido (courier, entrega, agencia, región y cobro). */
export interface GuideSaleOrder {
  orderId: string;
  saleCourierId: string | null;
  saleCourierName: string | null;
  deliveryType: "DOMICILIO" | "PUNTO_EXTERNO" | "RETIRO_TIENDA" | null;
  /** `delivery_snapshot.agency ?? shalom_destination_agency`, p. ej. «Shalom — Trujillo Av. España». */
  agencyName: string | null;
  /** `shalom_agency_id`. */
  agencyId: string | null;
  district: string | null;
  /** D5 (`regionOf`). */
  region: "LIMA" | "CALLAO" | "PROVINCIA";
  /** Lo cobrado al cliente por el envío (`shippingTotal`), en céntimos. */
  chargedCents: number;
  shippingRule: string | null;
  /** FEAT-43 T2: quién paga el flete según la venta; null = sin definir (el negocio). */
  fletePaga?: "negocio" | "cliente" | null;
}

export interface EstimateQuery {
  department: string;
  province: string;
  district: string;
  agencyId?: string;
  date?: string;
}

export interface ZoneUser {
  kind: "COURIER";
  id: string;
  name: string;
}

export interface ShippingZone {
  id: string;
  name: string;
  position: number;
  districts: DistrictRef[];
  usedBy: ZoneUser[];
}

export interface ShippingZoneList {
  zones: ShippingZone[];
  capabilities: Capabilities;
}

export interface ShippingZoneInput {
  name: string;
  districtKeys: string[];
}

// ── FEAT-39 T3 — reglas de envío por tienda y canal (lo que cobras al cliente). Montos en SOLES (ida y vuelta). ──

export type ChargeMode = "FREE" | "FIXED" | "LIMA_PROV" | "ZONES" | "COURIER" | "COURIER_PLUS" | "MARKETPLACE" | "CUSTOMER";
export type MarketplaceMode = "DROP_OFF" | "PICKUP";
export type ExceptionKind = "DISTRICTS" | "AGENCY";
export type ExceptionAction = "CHARGE" | "NO_SHIPPING";

export interface RuleException {
  kind: ExceptionKind;
  courierId: string | null;
  districtKeys: string[];
  agencyKey: string | null;
  agencyName: string | null;
  action: ExceptionAction;
  amount: number | null;
}

export interface ShippingRule {
  mode: ChargeMode | null;
  fixedAmount: number | null;
  limaAmount: number | null;
  callaoAmount: number | null;
  provinciaAmount: number | null;
  extraAmount: number | null;
  freeFrom: number | null;
  courierIds: string[];
  zones: { zoneId: string; zoneName: string; amount: number | null }[];
  exceptions: RuleException[];
  marketplaceMode: MarketplaceMode | null;
  marketplaceCourierId: string | null;
  marketplacePoint: string | null;
  /** Distrito del punto (`DEPARTAMENTO|PROVINCIA|DISTRITO`): el despacho se cotiza hasta ahí. */
  marketplacePointKey: string | null;
  updatedAt: string;
}

export interface RuleCard {
  storeId: string;
  /** null = «Toda la tienda». */
  channelId: string | null;
  channelType: string | null;
  label: string;
  rule: ShippingRule | null;
  /** Canal sin regla propia: usa la de «Toda la tienda». */
  usesStoreRule: boolean;
}

export type RuleTariffKind = "API" | "MANUAL" | "SIN_TARIFA";

/** FEAT-39 T6 (C1): de dónde sale el tipo de entrega efectivo de un courier. */
export type DeliveryModeFrom = "FICHA" | "NOMBRE" | "DEFECTO";

/** FEAT-39 T6 (C1): un courier que la venta puede elegir en ese canal. */
export interface SaleCourier {
  courierId: string;
  name: string;
  integration: Integration | null;
  /** Efectivo, nunca null: ficha → por nombre (shalom AGENCIA, olva AMBOS) → DOMICILIO. */
  deliveryMode: DeliveryMode;
  deliveryModeFrom: DeliveryModeFrom;
  tariffKind: RuleTariffKind;
  /** FEAT-43 T2: false = no se puede elegir «Cliente paga al recibir». Un servidor anterior no lo manda (= sí). */
  aceptaClientePaga?: boolean;
}

/** FEAT-39 T6 (C1): `GET /shipping-rules/company/:companyId/sale-couriers?storeId=&channelId=`. */
export interface SaleCouriersResponse {
  /** De dónde sale la regla (null = sin regla). */
  ruleScope: "CHANNEL" | "STORE" | null;
  /** true = la regla lista couriers; false = se ofrecen todos los de la empresa. */
  restricted: boolean;
  couriers: SaleCourier[];
}

export interface ShippingRulesList {
  stores: { storeId: string; storeName: string; cards: RuleCard[] }[];
  withoutRule: { storeId: string; storeName: string; channelId: string | null; label: string }[];
  couriers: { courierId: string; name: string; integration: Integration | null; deliveryMode: DeliveryMode | null; tariffKind: RuleTariffKind; aceptaClientePaga?: boolean }[];
  zones: { zoneId: string; name: string }[];
  capabilities: { canManage: boolean; canSeeCosts: boolean };
}

export type ShippingRuleInput = Omit<ShippingRule, "updatedAt" | "zones" | "exceptions"> & {
  zones: { zoneId: string; amount: number | null }[];
  exceptions: RuleException[];
};

export interface QuoteDestination {
  department: string;
  province: string;
  district: string;
  agencyKey?: string | null;
  agencyName?: string | null;
}

export interface ShippingQuoteInput {
  storeId: string;
  channelId?: string | null;
  courierId?: string | null;
  destination: QuoteDestination;
  purchaseAmount: number;
  cod?: boolean;
  /** Simulador: lo que está en pantalla, sin guardar. */
  draft?: ShippingRuleInput;
}

export type QuoteStatus = "OK" | "POR_COORDINAR" | "NO_ENVIO";
export type QuoteCourierStatus = "OK" | "NO_ATIENDE" | "SIN_TARIFA" | "POR_VIAJE";

export interface ShippingQuote {
  status: QuoteStatus;
  /** Lo que se le cobra al cliente (null = por coordinar). */
  charged: number | null;
  rule: { kind: string; label: string; scope: "DRAFT" | "CHANNEL" | "STORE" | null };
  /** FEAT-43 T2: quién le paga el envío al courier (null = sin definir). */
  payer?: "negocio" | "cliente" | null;
  region: Region;
  zoneId: string | null;
  couriers: {
    courierId: string;
    name: string;
    integration: Integration | null;
    deliveryMode: DeliveryMode | null;
    status: QuoteCourierStatus;
    noShipping: boolean;
    label: string;
    /** Solo con permiso de costos. */
    cost?: number | null;
  }[];
  /** Solo con permiso de costos. */
  estimate?: { status: string; cost: number | null; codCommission: number | null; source: string | null; label: string };
  margin?: number | null;
}
