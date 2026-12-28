// Utilidades puras de Finanzas › Validar pagos (textos de la spec v2.0, sección 15, y formatos).
import type { MotivoRechazo, PagoFinanzas } from "@/services/validarPagosService";

export const STALE_MINUTES = 240;
export const MENSAJE_SIN_PERMISO = "No tienes permiso para esta acción.";
export const MENSAJE_ERROR_APROBAR = "No se pudo aprobar. Intenta de nuevo.";
export const MENSAJE_ARCHIVO = "El archivo debe ser JPG, PNG, WEBP, HEIC o PDF de hasta 10 MB.";
export const MENSAJE_SOLO_ADMIN_LOTE = "🔒 Apruebas uno por uno. La aprobación masiva es solo del administrador.";
export const MENSAJE_VACIO = "Nada por validar aquí. Cambia el filtro o la cuenta.";
export const MENSAJE_AL_DIA = "✓ Todo al día. No quedan pagos por validar con este filtro.";
export const UNDO_MS = 6000;
export const SIN_IA = "– Sin IA conectada: no se analizó";

export const MOTIVOS: { value: MotivoRechazo; label: string }[] = [
  { value: "NO_LLEGO", label: "No llegó el pago" },
  { value: "MONTO", label: "Monto distinto" },
  { value: "REPETIDO", label: "Comprobante repetido" },
  { value: "ILEGIBLE", label: "Ilegible o incompleto" },
];

export const motivoLabel = (m: MotivoRechazo | null) => MOTIVOS.find((x) => x.value === m)?.label ?? "—";
export const motivoPreseleccionado = (p: Pick<PagoFinanzas, "repetido">): MotivoRechazo => (p.repetido ? "REPETIDO" : "NO_LLEGO");

export const soles = (n: number | null | undefined) =>
  `S/ ${Number(n ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function haceX(minutos: number): string {
  if (minutos < 1) return "hace un momento";
  if (minutos < 60) return `hace ${minutos} min`;
  const h = Math.floor(minutos / 60);
  if (h < 24) return `hace ${h} h ${minutos % 60 ? `${minutos % 60} min` : ""}`.trim();
  return `hace ${Math.floor(h / 24)} d`;
}

export const fechaLima = (iso: string | null | undefined, conHora = true) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    ...(conHora ? { hour: "2-digit", minute: "2-digit", hour12: true } : {}),
  });
};

export const cuentaLabel = (p: Pick<PagoFinanzas, "cuenta" | "entidad" | "metodo">) =>
  p.cuenta ? `${p.cuenta.alias ?? p.cuenta.entidad ?? p.metodo} · ${p.cuenta.numero}` : p.entidad ? `${p.entidad} · sin cuenta` : "Efectivo / otros";

export const ORIGEN_LABEL: Record<string, string> = {
  FINANZAS: "Finanzas",
  LINK: "POWIP Link",
  LIVE: "POWIP Live",
  PAU: "CRM · Pau",
  VENDEDOR: "Venta manual",
};

export const REVISION_LABEL: Record<string, { texto: string; clase: string }> = {
  COINCIDE: { texto: "Todo coincide", clase: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  POR_REVISAR: { texto: "Por revisar", clase: "bg-amber-50 text-amber-700 border-amber-200" },
  REPETIDO: { texto: "Repetido", clase: "bg-red-50 text-red-700 border-red-200" },
};

/** Texto del aviso de «Busca {Nº} en {cuenta}». */
export const buscaEn = (p: Pick<PagoFinanzas, "nroOperacion" | "cuenta" | "entidad" | "metodo">) =>
  p.nroOperacion ? `Busca ${p.nroOperacion} en ${cuentaLabel(p)}` : null;

/** Cuánto debe llegar de verdad al banco con la nota de «Adelanto S/ 30». */
export const ADELANTO_SUGERIDO = 30;

export function csvDownload(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

/** Mismo criterio que el backend (isValidOperationNumber): 3 a 24 caracteres contando los ceros de la izquierda (Yape da códigos de 3 dígitos). */
export const NRO_OPERACION_MIN = 3;
export function nroOperacionValido(value: string): boolean {
  const key = value.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^[A-Z]+/, "");
  return key.length >= NRO_OPERACION_MIN && key.length <= 24 && /[1-9A-Z]/.test(key);
}

/** Pago que no es efectivo y quedó sin captura (lo permite el ajuste «comprobante por perfil»). */
export function sinComprobante(p: { comprobanteUrl: string | null; metodo: string }): boolean {
  return !p.comprobanteUrl && p.metodo !== "EFECTIVO";
}

/** Mismos métodos que el backend (ENTIDADES): todo menos efectivo, contraentrega y POS exige Nº de operación y captura. */
export const METODOS_CON_COMPROBANTE = ["YAPE", "PLIN", "TRANSFERENCIA", "BCP", "BANCO_NACION", "MERCADO_PAGO"];

export function requiereNroYCaptura(method: string): boolean {
  return METODOS_CON_COMPROBANTE.includes(method);
}

/** Mensaje real del backend (400/409/…) o el de respaldo. */
export function mensajeDelServidor(error: unknown, respaldo: string): string {
  const data = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data;
  const m = data?.message;
  if (typeof m === "string" && m.trim()) return m;
  if (Array.isArray(m) && typeof m[0] === "string") return m[0];
  return respaldo;
}

/** Un voucher de varios pedidos se muestra como UN solo pago: total del voucher y la lista de sus pedidos. */
export function comoVoucher<T extends PagoFinanzas>(p: T): T {
  if (!p.voucher) return p;
  const { total, pedidos } = p.voucher;
  return {
    ...p,
    monto: total,
    montoComprobante: total,
    cliente: `Voucher de ${pedidos.length} pedidos`,
    orderNumber: pedidos.map((o) => o.orderNumber).join(", "),
  };
}

/** La API devuelve un pago por pedido: deja una sola fila por voucher. */
export function agruparVouchers<T extends PagoFinanzas>(items: T[]): T[] {
  const vistos = new Set<string>();
  return items
    .filter((p) => {
      if (!p.voucher) return true;
      if (vistos.has(p.voucher.id)) return false;
      vistos.add(p.voucher.id);
      return true;
    })
    .map(comoVoucher);
}

/** El pedido Live lleva IMEI o serie: se aprueba desde POWIP Live, donde se elige la unidad. */
export function pideUnidadesLive(e: unknown): boolean {
  return (e as { response?: { data?: { code?: string } } })?.response?.data?.code === "LIVE_UNITS_REQUIRED";
}
