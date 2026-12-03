/**
 * FEAT-39 — ficha del courier y zonas de envío (API de ms-courier). Las respuestas traen montos en CÉNTIMOS
 * (`…Cents`); lo que se envía va en SOLES (como en el formulario).
 */
import type { DistrictRef } from "./ubigeo";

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
  declaracionJurada?: boolean;
}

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
