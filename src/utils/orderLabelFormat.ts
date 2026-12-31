/**
 * FEAT-40 — reglas de formato de las etiquetas de pedido que siguen en uso: las del motor de etiquetas
 * (`src/lib/order-labels`) y el editor. Funciones puras: sin DOM, sin fetch, sin estado.
 */

export interface LabelBrandCompany {
  name?: string;
  cuit?: string;
  logoUrl?: string;
  stores?: { id: string; name: string }[];
}

const clean = (value: string | null | undefined): string => (value ?? "").trim();

/** Primeras letras de las 2 primeras palabras con letras o números; `?` si no hay. */
export function labelInitials(name: string | null | undefined): string {
  const words = clean(name)
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(word));
  const initials = words
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toUpperCase())
    .join("");
  return initials || "?";
}

export interface LabelPlace {
  district?: string | null;
  province?: string | null;
  department?: string | null;
}

/** Distrito · Provincia · Departamento, sin niveles vacíos ni repetidos. */
export function formatLabelLocation(place: LabelPlace): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const raw of [place.district, place.province, place.department]) {
    const value = clean(raw);
    const key = value.toLocaleLowerCase("es");
    if (!value || seen.has(key)) continue;
    seen.add(key);
    parts.push(value);
  }
  return parts.join(" · ");
}

/**
 * Etiqueta de estado para la impresión — vocabulario de despacho, no el enum
 * crudo. Solo texto: el `.status-badge` es borde + texto negro para todos los
 * estados, porque el relleno de color no se lee en impresoras térmicas monocromas.
 */
const ORDER_LABEL_STATUS: Record<string, string> = {
  PENDIENTE: "POR DESPACHAR",
  PREPARADO: "POR DESPACHAR",
  LLAMADO: "POR DESPACHAR",
  ASIGNADO_A_GUIA: "ASIGNADO A GUÍA",
  EN_ENVIO: "EN ENVÍO",
  DESPACHADO: "DESPACHADO",
  EN_RETORNO: "EN RETORNO",
  DEVUELTO_POR_RESOLVER: "DEVUELTO",
  ENTREGADO: "ENTREGADO",
  ANULADO: "ANULADO",
};

/** Estado operativo del pedido → rótulo de la etiqueta. Un código desconocido se devuelve tal cual; nulo, `""`. */
export function orderLabelStatus(code: string | null | undefined): string {
  if (!code) return "";
  return Object.prototype.hasOwnProperty.call(ORDER_LABEL_STATUS, code) ? ORDER_LABEL_STATUS[code] : code;
}
