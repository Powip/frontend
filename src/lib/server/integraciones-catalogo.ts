/**
 * FEAT-37 T4-3 — catálogo fijo de la pestaña Integraciones (tanda-4-diseno §7.2). El orden, los nombres y los emojis
 * son los del dibujo del jefe. No hay botones Aprobar ni Reconectar y tampoco las notas de pie del dibujo: dicen cosas
 * que ya no son ciertas.
 *
 * `integradaDesde` es el primer commit del módulo en `main` (día de Lima): una fila es «Nuevo» durante los 30 días
 * siguientes. Shopify, Live y Mercado Pago son viejos («2026-01-01»). WhatsApp API y Meta no traen fecha: nunca son nuevos.
 */

export type GrupoIntegracion = "CANALES" | "COURIERS" | "PAGOS" | "APPS";

/**
 * Proveedor del que sale el uptime. Los códigos son los de ms-integrations (`ProviderCode`); `mercadopago` lo mide
 * ms-ventas. WhatsApp API y Meta comparten `meta`: la Graph API es un solo host.
 */
export type ProveedorUptime =
  | "shopify"
  | "shalom"
  | "olva"
  | "mercourier"
  | "dinsides"
  | "aliclik"
  | "eva"
  | "gmoney"
  | "meta"
  | "yavendio"
  | "google"
  | "mercadopago";

export interface FilaIntegracion {
  grupo: GrupoIntegracion;
  codigo: string;
  nombre: string;
  emoji: string;
  /** `PROXIMAMENTE`: no existe todavía; se muestra atenuada y con «—» en todos los números. */
  base: "ACTIVA" | "PROXIMAMENTE";
  /** Día (`YYYY-MM-DD`) en que se integró. Sin fecha, la fila nunca es «Nuevo». */
  integradaDesde?: string;
  uptime?: ProveedorUptime;
  /** Solo las apps: el texto del dibujo. */
  queHace?: string;
}

const VIEJA = "2026-01-01";

export const CATALOGO: readonly FilaIntegracion[] = [
  // Canales / Ecommerce
  { grupo: "CANALES", codigo: "shopify", nombre: "Shopify", emoji: "🛍️", base: "ACTIVA", integradaDesde: VIEJA, uptime: "shopify" },
  { grupo: "CANALES", codigo: "tiktok", nombre: "TikTok Shop", emoji: "🎵", base: "PROXIMAMENTE" },
  { grupo: "CANALES", codigo: "whatsapp", nombre: "WhatsApp API", emoji: "💬", base: "ACTIVA", uptime: "meta" },
  { grupo: "CANALES", codigo: "mercadolibre", nombre: "Mercado Libre", emoji: "🛒", base: "PROXIMAMENTE" },
  { grupo: "CANALES", codigo: "meta", nombre: "Meta (FB/IG)", emoji: "📱", base: "ACTIVA", uptime: "meta" },
  { grupo: "CANALES", codigo: "live", nombre: "Powip Live", emoji: "🔴", base: "ACTIVA", integradaDesde: VIEJA },
  { grupo: "CANALES", codigo: "yavendio", nombre: "YaVendió", emoji: "🤖", base: "ACTIVA", integradaDesde: "2026-08-19", uptime: "yavendio" },
  { grupo: "CANALES", codigo: "google_sheets", nombre: "Google Sheets", emoji: "📊", base: "ACTIVA", integradaDesde: "2026-04-24", uptime: "google" },
  // Couriers
  { grupo: "COURIERS", codigo: "shalom", nombre: "Shalom", emoji: "🚚", base: "ACTIVA", integradaDesde: "2026-04-24", uptime: "shalom" },
  { grupo: "COURIERS", codigo: "olva", nombre: "Olva Courier", emoji: "📦", base: "ACTIVA", integradaDesde: "2026-11-04", uptime: "olva" },
  { grupo: "COURIERS", codigo: "mercourier", nombre: "Mercourier", emoji: "🏍️", base: "ACTIVA", integradaDesde: "2026-11-30", uptime: "mercourier" },
  { grupo: "COURIERS", codigo: "dinsides", nombre: "Dinsides", emoji: "📮", base: "ACTIVA", integradaDesde: "2026-12-04", uptime: "dinsides" },
  { grupo: "COURIERS", codigo: "aliclik", nombre: "Aliclik", emoji: "🚛", base: "ACTIVA", integradaDesde: "2026-06-18", uptime: "aliclik" },
  { grupo: "COURIERS", codigo: "indriver", nombre: "Indriver", emoji: "🛵", base: "PROXIMAMENTE" },
  // Pasarelas de pago
  { grupo: "PAGOS", codigo: "powip_payment", nombre: "POWIP Payment", emoji: "⚡", base: "PROXIMAMENTE" },
  { grupo: "PAGOS", codigo: "mercadopago", nombre: "Mercado Pago", emoji: "💳", base: "ACTIVA", integradaDesde: VIEJA, uptime: "mercadopago" },
  { grupo: "PAGOS", codigo: "culqi", nombre: "Culqi", emoji: "💳", base: "PROXIMAMENTE" },
  { grupo: "PAGOS", codigo: "yape", nombre: "Yape / Plin (QR)", emoji: "📲", base: "ACTIVA", integradaDesde: "2026-11-27", uptime: "gmoney" },
  // Partners y apps
  { grupo: "APPS", codigo: "releasit", nombre: "Releasit COD", emoji: "✅", base: "PROXIMAMENTE", queHace: "Formulario COD para Shopify" },
  { grupo: "APPS", codigo: "klaviyo", nombre: "Klaviyo", emoji: "📧", base: "PROXIMAMENTE", queHace: "Email & SMS marketing" },
  { grupo: "APPS", codigo: "eva", nombre: "EVA Courier", emoji: "🛵", base: "ACTIVA", integradaDesde: "2026-07-22", uptime: "eva", queHace: "Courier partner (same-day Lima)" },
  { grupo: "APPS", codigo: "notion", nombre: "Notion CRM", emoji: "📝", base: "PROXIMAMENTE", queHace: "Export de leads y pedidos" },
];
