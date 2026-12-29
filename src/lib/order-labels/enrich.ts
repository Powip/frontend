/**
 * FEAT-40 F2 — une el pedido del servidor (`LabelOrder`) con lo que solo tiene la sesión
 * (contratos §5 y §8): nombre y logo de la tienda, datos de la empresa y el QR de rastreo.
 * Módulo puro: la URL de la landing se pasa por parámetro (nada de `process.env`).
 */
import type { LabelOrder } from "./types";

/** = la forma de `auth.company` del AuthContext (tiendas con el `logo_url` crudo de ms-company). */
export interface LabelCompanyContext {
  name: string;
  cuit?: string | null;
  billingAddress?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  stores?: { id: string; name: string; logo_url?: string | null }[];
}

export interface LabelRenderOrder extends LabelOrder {
  tienda: { nombre: string; logo_url: string | null };
  empresa: { razon: string; ruc: string | null; direccion: string | null; telefono: string | null; logo_url: string | null };
  /** `<landing>/rastreo/<numero>` sin token; "" si no hay landing (nunca un QR relativo). */
  qr_url: string;
}

/** Recorta; vacío o solo espacios (o algo que no es texto) → null. */
function clean(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * El QR apunta al seguimiento público SIN `?t=`: ese token deja ver datos del cliente a
 * cualquiera que escanee el paquete, así que no se usa `buildTrackingUrl`. El escáner del
 * picking (`orderNumberFromLabelCode`) lee este mismo formato.
 */
function trackingQr(landingUrl: string, numero: string): string {
  const base = (clean(landingUrl) ?? "").replace(/\/+$/, "");
  if (base === "" || clean(numero) === null) return "";
  return `${base}/rastreo/${encodeURIComponent(numero)}`;
}

export function enrichLabelOrder(order: LabelOrder, company: LabelCompanyContext, landingUrl: string): LabelRenderOrder {
  const razon = clean(company.name) ?? "";
  const store = order.store_id == null ? undefined : company.stores?.find((s) => s.id === order.store_id);
  return {
    ...order,
    // Tienda borrada, store_id nulo o sesión sin tiendas: la razón social hace de tienda (sin logo propio).
    tienda: { nombre: clean(store?.name) ?? razon, logo_url: clean(store?.logo_url) },
    empresa: {
      razon,
      ruc: clean(company.cuit),
      direccion: clean(company.billingAddress),
      telefono: clean(company.phone),
      logo_url: clean(company.logoUrl),
    },
    qr_url: trackingQr(landingUrl, order.numero),
  };
}
