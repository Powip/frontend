/**
 * FEAT-40 F2 — formato de los datos del pedido para la etiqueta (contratos §8). Módulo puro.
 * Lo usan el renderer (picking y despacho), los campos propios y el editor.
 */
import { formatLabelLocation } from "@/utils/orderLabelFormat";
import { PAYMENT_METHOD_LABELS } from "@/utils/paymentMethodLabel";
import type { LabelOrder } from "./types";

const MINUS = "−";

/** Céntimos enteros → «S/ 1,234.50» (es-PE, 2 decimales). No finito → cero. Un negativo lleva «− » delante de «S/». */
export function money(cents: number): string {
  const rounded = Number.isFinite(cents) ? Math.round(cents) : 0;
  const body = `S/ ${(Math.abs(rounded) / 100).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return rounded < 0 ? `${MINUS} ${body}` : body;
}

/** Un monto que se resta (descuento): «− S/ 68.00». El cero no lleva signo. */
export function negativeMoney(cents: number): string {
  const rounded = Number.isFinite(cents) ? Math.round(cents) : 0;
  return rounded === 0 ? money(0) : `${MINUS} ${money(Math.abs(rounded))}`;
}

/** Hay algo para imprimir: texto que no es vacío ni solo espacios. */
export function hasText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * Distrito · Provincia · Departamento (`dpd`) o al revés (`dpr`), sin niveles vacíos ni repetidos.
 * `dpr` invierte los extremos y deja la provincia en el medio.
 */
export function labelLocation(
  o: Pick<LabelOrder, "distrito" | "provincia" | "departamento">,
  loc: "dpd" | "dpr",
): string {
  return loc === "dpr"
    ? formatLabelLocation({ district: o.departamento, province: o.provincia, department: o.distrito })
    : formatLabelLocation({ district: o.distrito, province: o.provincia, department: o.departamento });
}

/** Minúsculas, sin tildes y sin espacios en los bordes. */
const fold = (value: string | null | undefined): string =>
  (value ?? "").trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * «Lima» si departamento y provincia son Lima; si no, «Provincias» (doc §7, Zona). Si falta cualquiera
 * de los dos datos no se sabe (no se adivina): `null`, y quien imprime omite la zona.
 */
export function labelZona(o: Pick<LabelOrder, "provincia" | "departamento">): "Lima" | "Provincias" | null {
  const provincia = fold(o.provincia);
  const departamento = fold(o.departamento);
  if (provincia === "" || departamento === "") return null;
  return provincia === "lima" && departamento === "lima" ? "Lima" : "Provincias";
}

/**
 * Retiro en la tienda del negocio (adenda de la auditoría, punto 1): la dirección del cliente no es destino, así que la
 * etiqueta no imprime dirección, referencia, ubicación ni zona, aunque el pedido las trajera.
 */
export const isStorePickup = (o: Pick<LabelOrder, "modalidad">): boolean => o.modalidad === "tienda";

export function modalidadText(o: Pick<LabelOrder, "modalidad">): string {
  if (o.modalidad === "agencia") return "Recojo en agencia";
  return isStorePickup(o) ? "Retiro en tienda" : "Envío a domicilio";
}

/**
 * La agencia (recojo en agencia) o la dirección (domicilio): una sola, nunca courier + agencia. El retiro en tienda no
 * tiene. Vacío o en blanco → `null`.
 */
export function addressText(o: Pick<LabelOrder, "modalidad" | "agencia" | "direccion">): string | null {
  if (isStorePickup(o)) return null;
  const value = o.modalidad === "agencia" ? o.agencia : o.direccion;
  return hasText(value) ? value.trim() : null;
}

/** Nombres de los canales de venta de ms-ventas (`SalesChannel`). */
const SALES_CHANNEL_NAMES: Readonly<Record<string, string>> = Object.freeze({
  TIENDA_FISICA: "Tienda física",
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  MARKETPLACE: "Marketplace",
  MERCADOLIBRE: "Mercado Libre",
  WEB: "Web",
  SHEETS: "Google Sheets",
  OTRO: "Otro",
});

/** El nombre del código (sin distinguir mayúsculas); uno que el mapa no conoce, recortado y tal cual; vacío → `null`. */
function readableName(code: string | null | undefined, names: Readonly<Record<string, string>>): string | null {
  if (!hasText(code)) return null;
  const trimmed = code.trim();
  const key = trimmed.toUpperCase();
  return Object.prototype.hasOwnProperty.call(names, key) ? names[key] : trimmed;
}

/**
 * Medio de pago con su nombre (`MERCADO_PAGO` → «Mercado Pago»): ms-ventas manda el código (adenda punto 7). Mismo mapa
 * que el panel de medios de pago del pedido. Varios medios llegan unidos con « / » («YAPE / PLIN»): cada uno se rotula
 * por separado («Yape / Plin»), el desconocido tal cual, y las partes vacías se descartan.
 */
export function paymentMethodName(code: string | null | undefined): string | null {
  if (!hasText(code)) return null;
  const names = code.split("/").map((part) => readableName(part, PAYMENT_METHOD_LABELS)).filter((name): name is string => name !== null);
  return names.length ? names.join(" / ") : null;
}

/** Canal de venta con su nombre (`WHATSAPP` → «WhatsApp», `TIENDA_FISICA` → «Tienda física»). */
export const salesChannelName = (code: string | null | undefined): string | null => readableName(code, SALES_CHANNEL_NAMES);

/**
 * Imágenes que la etiqueta acepta: `https:`, `http:`, `blob:` y `data:image/png|jpeg`. Nada de `javascript:`,
 * `data:text/html` ni SVG; tampoco espacios ni caracteres de control (no se recorta: lo que no es una URL
 * limpia no pasa).
 */
export function isSafeImageUrl(url: string | null | undefined): url is string {
  if (typeof url !== "string") return false;
  return /^(?:https?:\/\/|blob:)[^\s\p{Cc}]+$/iu.test(url) || /^data:image\/(?:png|jpeg)(?:;base64)?,[^\s\p{Cc}]+$/iu.test(url);
}
