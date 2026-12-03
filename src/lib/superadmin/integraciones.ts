// Superadmin > Ingresos por integraciones: lo que Powip cobra por pedido entregado a los couriers integrados
// (convenio por courier) y la comisión de Powip en los cobros con Mercado Pago del rastreo.
// Las formas son las de ms-ventas `superadmin/integration-revenue`.

export interface ConvenioCourier {
  id: string;
  courier: string;
  amountPerDelivery: number;
  startDate: string;
  active: boolean;
  notes: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CourierIntegrado {
  code: string;
  name: string;
  agreements: ConvenioCourier[];
}

export interface TiendaLiquidacion {
  key: string;
  companyId: string | null;
  companyName: string | null;
  storeId: string | null;
  storeName: string | null;
  deliveries: number;
  amount: number;
}

export interface PedidoLiquidacion {
  shipmentId: string;
  trackingCode: string;
  orderNumber: string | null;
  deliveredDay: string;
  companyName: string | null;
  storeName: string | null;
  /** null = entregado sin convenio vigente ese día (no suma). */
  amount: number | null;
}

export interface LiquidacionCourier {
  courier: string;
  courierName: string;
  from: string;
  to: string;
  deliveries: number;
  amount: number;
  /** Entregas del periodo sin convenio vigente ese día. */
  uncovered: number;
  stores: TiendaLiquidacion[];
  orders: PedidoLiquidacion[];
}

export type EstadoLiquidacion = "PRELIQUIDACION" | "LIQUIDADA";

export interface LiquidacionGuardada {
  id: string;
  courier: string;
  from: string;
  to: string;
  status: EstadoLiquidacion;
  deliveries: number;
  amount: number;
  detail: LiquidacionCourier;
  createdBy: string | null;
  createdAt: string;
  liquidatedBy: string | null;
  liquidatedAt: string | null;
}

export interface TiendaComisionMp {
  storeId: string;
  storeName: string | null;
  companyId: string;
  companyName: string | null;
  payments: number;
  charged: number;
  commission: number;
}

export interface PagoComisionMp {
  paymentId: string;
  approvedAt: string;
  status: string;
  orderNumber: string | null;
  companyName: string | null;
  storeName: string | null;
  charged: number;
  refunded: number;
  feePercent: number;
  commission: number;
  /** El pago es anterior a guardar la comisión: se calculó con el porcentaje vigente. */
  estimated: boolean;
}

export interface ComisionesMp {
  from: string;
  to: string;
  percentNow: number;
  payments: number;
  charged: number;
  commission: number;
  estimated: number;
  stores: TiendaComisionMp[];
  detail: PagoComisionMp[];
}

export interface Periodo {
  from: string;
  to: string;
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Primer y último día del mes de `hoy` ("yyyy-MM-dd"). */
export function mesDe(hoy: string): Periodo {
  const [anio, mes] = hoy.slice(0, 7).split("-").map(Number);
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const mm = String(mes).padStart(2, "0");
  return { from: `${anio}-${mm}-01`, to: `${anio}-${mm}-${String(ultimo).padStart(2, "0")}` };
}

/** Mensaje si el periodo no sirve; null si está bien. Igual que la validación de ms-ventas. */
export function problemaPeriodo({ from, to }: Periodo): string | null {
  if (!DIA.test(from) || !DIA.test(to)) return "Elige las dos fechas del periodo.";
  if (from > to) return "La fecha «desde» no puede ser posterior a «hasta».";
  const dias = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (dias > 366) return "El periodo no puede pasar de un año.";
  return null;
}

/** Monto por pedido válido: número ≥ 0 con hasta 2 decimales y no más de S/ 1000. */
export function esMontoConvenio(valor: string): boolean {
  const limpio = valor.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return false;
  return Number(limpio) <= 1000;
}

export function montoConvenio(valor: string): number {
  return Math.round(Number(valor.trim().replace(",", ".")) * 100) / 100;
}

/** Convenio que cubre un día: el activo con la fecha de inicio más reciente que no pase de ese día. */
export function convenioVigente(convenios: ConvenioCourier[], dia: string): ConvenioCourier | null {
  return (
    convenios
      .filter((c) => c.active && c.startDate <= dia)
      .sort((a, b) => (a.startDate < b.startDate ? 1 : -1))[0] ?? null
  );
}

export const ESTADO_LIQUIDACION: Record<EstadoLiquidacion, { texto: string; tono: "warn" | "ok" }> = {
  PRELIQUIDACION: { texto: "Pre-liquidación", tono: "warn" },
  LIQUIDADA: { texto: "Liquidada", tono: "ok" },
};

const ESTADO_PAGO: Record<string, string> = {
  APPROVED: "Aprobado",
  PARTIALLY_REFUNDED: "Devuelto en parte",
  REFUNDED: "Devuelto",
  CHARGED_BACK: "Contracargo",
};

export function estadoPagoMp(status: string): string {
  return ESTADO_PAGO[status] ?? status;
}

/** Mensaje de un error de ms-ventas (Nest: `message` texto o lista). */
export function mensajeApi(error: unknown): string {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response;
  if (!response) return "No se pudo conectar. Prueba de nuevo.";
  if (response.status === 401) return "La sesión venció. Vuelve a entrar.";
  if (response.status === 403) return "Tu cuenta no tiene permiso para esta acción.";
  const data = (typeof response.data === "object" && response.data !== null ? response.data : {}) as { message?: unknown };
  if (typeof data.message === "string" && data.message.trim()) return data.message;
  if (Array.isArray(data.message) && data.message.length > 0) return data.message.map(String).join(" ");
  return `No se pudo completar (error ${response.status ?? "desconocido"}).`;
}
