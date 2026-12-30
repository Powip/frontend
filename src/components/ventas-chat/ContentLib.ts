import type { Conversation } from "@/types/crm";
import type { Material, MaterialKind, ScriptStep } from "@/types/crmContent";

export const SCRIPT_MAX_STEPS = 10;
export const SCRIPT_NAME_MAX = 40;
export const SCRIPT_MESSAGE_MAX = 600;
export const SCRIPT_QUESTION_MAX = 200;
export const SCRIPT_NOTE_MAX = 200;
export const OBJECTION_NAME_MAX = 80;
export const OBJECTION_RESPONSE_MAX = 800;
export const SHEET_NAME_MAX = 120;
export const SHEET_TEXT_MAX = 1000;
export const MATERIAL_TITLE_MAX = 120;
export const MATERIAL_URL_MAX = 500;
/** Mínimo de conversaciones para mostrar «la que más termina en venta». */
export const MIN_CONVERSATIONS_FOR_RATE = 5;

export const ADMIN_ONLY_NOTICE = "Solo un administrador puede ver esta sección";

/**
 * Tipos de material del mockup 152 que ms-crm ya acepta (tabla de medidas y
 * testimonio). `MaterialKind` de types/crmContent aún no los lista; por eso
 * se declaran aquí y se pasan como MaterialKind al formulario.
 */
export type MaterialKindAll = MaterialKind | "sizes" | "testimony";

export const MATERIAL_KIND_OPTIONS: Array<{ value: MaterialKind; label: string }> = [
  { value: "photo", label: "Foto" },
  { value: "video", label: "Video" },
  { value: "audio", label: "Audio" },
  { value: "pdf", label: "PDF" },
  { value: "link", label: "Enlace" },
  { value: "sizes" as MaterialKind, label: "Tabla de medidas" },
  { value: "testimony" as MaterialKind, label: "Testimonio" },
];
export const MATERIAL_KIND_LABEL: Record<MaterialKindAll, string> = {
  photo: "Foto",
  video: "Video",
  audio: "Audio",
  pdf: "PDF",
  link: "Enlace",
  sizes: "Tabla de medidas",
  testimony: "Testimonio",
};

/** Primer nombre del contacto; vacío si el chat solo tiene teléfono. */
export function firstName(c: Pick<Conversation, "contactName">): string {
  return c.contactName?.trim().split(/\s+/)[0] ?? "";
}

/** Reemplaza `{nombre}`. Sin nombre, quita el marcador y su coma o espacio sobrante. */
export function fillName(text: string, name: string): string {
  if (name) return text.replace(/\{nombre\}/g, name);
  return text
    .replace(/^\{nombre\}[,:]?\s*/, "")
    .replace(/\s*\{nombre\}/g, "")
    .replace(/\{nombre\}/g, "");
}

/** Texto que el paso pone en la caja: mensaje y, si existe, la pregunta en otra línea. */
export function stepText(step: ScriptStep, name: string): string {
  const message = fillName(step.message, name).trim();
  const question = fillName(step.question, name).trim();
  return question ? `${message}\n${question}` : message;
}

export function materialText(m: Pick<Material, "title" | "url">): string {
  return `${m.title}: ${m.url}`;
}

/** Porcentaje (0 a 100, entero) de conversaciones que terminaron en venta; null si no hay base. */
export function wonRate(won: number, conversations: number): number | null {
  if (!conversations) return null;
  return Math.round((won / conversations) * 100);
}

export function formatRate(won: number, conversations: number): string {
  const r = wonRate(won, conversations);
  return r === null ? "—" : `${r} %`;
}

/** Intercambia dos posiciones de una lista (devuelve copia). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export const emptyStep = (): ScriptStep => ({ name: "", message: "", question: "", sellerNote: "" });

/** CRM v19 (cap. 40): tope de la «Nota para la vendedora» (igual que ms-crm). */
export const SCRIPT_SELLER_NOTE_MAX = 300;

/** Ayuda arriba de los pasos del guion general (cap. 40). */
export const GUION_HELP =
  "Qué dice la vendedora es lo único que se pone en el mensaje. Las indicaciones para ella van en Nota para la vendedora. Puedes usar {producto}, {precio}, {precio_regular} y {pack}.";

/** CRM v19 (cap. 37): ayuda visible en Objeciones, Manual, Guion y Respuestas. */
/** CRM v19 (U.9): objeción sin producto. */
export const OBJECTION_GENERAL_LABEL = "General de la tienda";

/** CRM v19 (cap. 38/39): carpetas del panel de respuestas (Tema de la objeción). */
export const OBJECTION_TOPICS: Record<string, string> = {
  uso: "Uso del producto",
  beneficios: "Beneficios y resultados",
  precio: "Precio y promociones",
  tallas: "Tallas y medidas",
  envio_pago: "Envío y pago",
  ingredientes: "Ingredientes",
};

const sameId = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/**
 * CRM v19 (U.9): en el chat salen primero las objeciones del producto de la conversación y
 * después las generales; las de otros productos no salen.
 */
export function objectionsForProduct<T extends { productId?: string | null }>(list: T[], productId?: string | null): T[] {
  const own = productId ? list.filter((o) => sameId(o.productId, productId)) : [];
  return [...own, ...list.filter((o) => !o.productId)];
}

/** Productos para elegir en «Nueva objeción»: las fichas enlazadas a un producto de Powip, sin repetir. */
export function objectionProductOptions(sheets: { coreProductId?: string | null; name: string }[]): { id: string; name: string }[] {
  const seen = new Map<string, { id: string; name: string }>();
  for (const s of sheets) if (s.coreProductId && !seen.has(s.coreProductId.toLowerCase())) seen.set(s.coreProductId.toLowerCase(), { id: s.coreProductId, name: s.name });
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export const VARIABLES_HELP =
  "Escribe {precio}, {precio_regular}, {pack} o {producto} en vez del número: se llenan solos.";

/** Aviso no bloqueante al guardar un texto con un monto escrito a mano (cap. 37). */
export const HAND_PRICE_WARNING = "Este texto tiene un precio escrito a mano. Usa {precio} para que se actualice solo.";

/** true si el texto trae un monto «S/ número» escrito a mano (S/125.30, S/ 199, s/89). */
export function hasHandPrice(text: string | null | undefined): boolean {
  return /S\/\s?\d/i.test(text ?? "");
}

/** Datos del chat para llenar las variables del cap. 37. Lo que falta queda undefined. */
export interface VariableContext {
  nombre?: string;
  producto?: string;
  precio?: number | null;
  precioRegular?: number | null;
  pack?: { name: string; price: number } | null;
  metodosPago?: string[];
}

export const PRODUCT_REQUIRED_NOTICE = "Elige el producto del chat";
export const DEFAULT_PAYMENT_METHODS_TEXT = "Puedes pagar desde tu link de pedido";

/**
 * Precio que usa {precio}. ÚNICO sitio de la regla (cap. 33.4, confirmada por el coordinador el 29-dic):
 * si hay precio de pauta y de promoción a la vez, va el menor para el cliente; sin ninguno, el de tienda.
 */
export function chatPrice(p: { pauta?: number | null; promo?: number | null; tienda?: number | null }): number | null {
  const offers = [p.pauta, p.promo].filter((v): v is number => typeof v === "number" && v > 0);
  if (offers.length) return Math.min(...offers);
  return typeof p.tienda === "number" && p.tienda > 0 ? p.tienda : null;
}

export function formatSoles(n: number): string {
  return `S/ ${n.toFixed(2)}`;
}

/**
 * Reemplaza {nombre} {producto} {precio} {precio_regular} {pack} {metodos_pago} con los datos del chat.
 * `missingProduct` = el texto pide {producto} o {precio} y el chat no tiene producto: no se puede enviar.
 */
export function fillVariables(text: string, ctx: VariableContext): { text: string; missingProduct: boolean } {
  let out = fillName(text, ctx.nombre ?? "");
  const needsProduct = /\{(producto|precio)\}/.test(out);
  const price = ctx.precio ?? ctx.precioRegular ?? null;
  const missingProduct = needsProduct && (!ctx.producto || (/\{precio\}/.test(out) && price == null));
  if (ctx.producto) out = out.replace(/\{producto\}/g, ctx.producto);
  if (price != null) out = out.replace(/\{precio\}/g, formatSoles(price));
  if (ctx.precioRegular != null) {
    out = out.replace(/\{precio_regular\}/g, formatSoles(ctx.precioRegular));
  } else {
    // [ASUMIDO] en el doc: sin precio de tienda se quita la frase entre paréntesis que lo trae.
    out = out.replace(/\s*\([^()]*\{precio_regular\}[^()]*\)/g, "").replace(/\{precio_regular\}/g, "");
  }
  out = out.replace(/\{pack\}/g, ctx.pack ? `${ctx.pack.name} a ${formatSoles(ctx.pack.price)}` : "");
  const methods = ctx.metodosPago?.filter(Boolean) ?? [];
  out = out.replace(/\{metodos_pago\}/g, methods.length ? methods.join("\n") : DEFAULT_PAYMENT_METHODS_TEXT);
  return { text: out.replace(/ {2,}/g, " "), missingProduct };
}

export function isHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}
