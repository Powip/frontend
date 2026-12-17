/**
 * FEAT-40 F0 — reglas de formato que comparten las etiquetas de pedido
 * (picking: `printOrderLabel.ts`; despacho: `guideShippingLabels.ts`).
 * Funciones puras: sin DOM, sin fetch, sin estado.
 */

export interface LabelBrandCompany {
  name?: string;
  cuit?: string;
  logoUrl?: string;
  stores?: { id: string; name: string }[];
}

export interface LabelBrand {
  /** Marca de la tienda del pedido; si no se encuentra, la razón social. */
  name: string;
  logoUrl: string | null;
  initials: string;
  fromStore: boolean;
  /** Solo cuando el encabezado cae a la razón social (como hoy). */
  ruc: string | null;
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

/** Encabezado de la etiqueta: marca de la tienda del pedido → razón social con RUC. */
export function labelBrand(
  company: LabelBrandCompany | null | undefined,
  storeId: string | null | undefined,
): LabelBrand {
  const store = storeId ? company?.stores?.find((s) => s.id === storeId) : undefined;
  const storeName = clean(store?.name);
  const logoUrl = clean(company?.logoUrl) || null;
  if (storeName) {
    return { name: storeName, logoUrl, initials: labelInitials(storeName), fromStore: true, ruc: null };
  }
  const name = clean(company?.name);
  return {
    name,
    logoUrl,
    initials: labelInitials(name),
    fromStore: false,
    ruc: clean(company?.cuit) || null,
  };
}

/** Rellenos que la ruta vieja ponía donde faltaba un dato: nunca se imprimen como si fueran el dato. */
const PLACEHOLDERS = new Set(["-", "–", "—"]);

/**
 * Valor imprimible de un campo de la ruta vieja (FEAT-40 auditoría #78): recortado, y `""` si está vacío, en blanco o
 * es un relleno («-», «–», «—»). Con `""` la línea del campo no se imprime (doc L76–78: «si un campo está vacío, no
 * imprimir la línea»).
 */
export function printableText(value: string | number | null | undefined): string {
  const text = clean(value == null ? "" : String(value));
  return PLACEHOLDERS.has(text) ? "" : text;
}

/** «CONTRAENTREGA», «CONTRA_ENTREGA», «contra entrega»…: el cobro contra entrega, sin importar cómo venga escrito. */
const isCashOnDelivery = (method: string) => method.toUpperCase().replace(/[\s_-]/g, "") === "CONTRAENTREGA";

/**
 * Medios del «Pago:» de la etiqueta vieja: en orden, sin repetidos, sin vacíos ni rellenos y sin contra entrega (la
 * etiqueta ya dice «Por cobrar contra entrega»; doc L534: «no repetir contra entrega»). Los códigos salen tal cual
 * (la etiqueta vieja no los traduce). `""` si no queda ninguno: la línea «Pago:» no se imprime.
 */
export function printablePaymentMethods(methods: ReadonlyArray<string | null | undefined> | null | undefined): string {
  const seen = new Set<string>();
  for (const method of methods ?? []) {
    const value = printableText(method);
    if (value && !isCashOnDelivery(value)) seen.add(value);
  }
  return Array.from(seen).join(" / ");
}

/** Shopify guarda «S/SKU» cuando el producto no tiene SKU: eso no se imprime. */
export function printableSku(sku: string | null | undefined): string | null {
  const value = clean(sku);
  if (!value || value === "-" || value.toUpperCase() === "S/SKU") return null;
  return value;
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
  ENTREGADO: "ENTREGADO",
  ANULADO: "ANULADO",
};

/** Estado operativo del pedido → rótulo de la etiqueta. Un código desconocido se devuelve tal cual; nulo, `""`. */
export function orderLabelStatus(code: string | null | undefined): string {
  if (!code) return "";
  return Object.prototype.hasOwnProperty.call(ORDER_LABEL_STATUS, code) ? ORDER_LABEL_STATUS[code] : code;
}

export interface LabelDelivery {
  type?: string | null;
  agency?: string | null;
}

/**
 * Agencia de recojo, una sola vez y sin anteponer el courier (antes salía
 * «Shalom Shalom Nazca»). A domicilio no hay agencia.
 */
export function labelAgency(
  delivery: LabelDelivery | null | undefined,
  shippingOffice?: string | null,
): string | null {
  if (delivery?.type === "HOME") return null;
  return clean(delivery?.agency) || clean(shippingOffice) || null;
}

export interface LabelTotalsInput {
  productsTotal: number;
  taxTotal: number;
  shippingTotal: number;
  discountTotal: number;
}

export interface LabelTotalsSegment {
  label: "Productos" | "IGV" | "Envío" | "Desc";
  amount: number;
  negative: boolean;
}

/** Desglose de la línea de totales sin los montos en cero. */
export function nonZeroTotalsSegments(totals: LabelTotalsInput): LabelTotalsSegment[] {
  const segments: LabelTotalsSegment[] = [
    { label: "Productos", amount: Number(totals.productsTotal), negative: false },
    { label: "IGV", amount: Number(totals.taxTotal), negative: false },
    { label: "Envío", amount: Number(totals.shippingTotal), negative: false },
    { label: "Desc", amount: Number(totals.discountTotal), negative: true },
  ];
  return segments.filter((segment) => Number.isFinite(segment.amount) && segment.amount !== 0);
}
