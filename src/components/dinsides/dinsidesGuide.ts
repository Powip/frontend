import type { DinsidesDraft } from "@/app/configuracion/integraciones/dinsides/_components/DinsidesShipmentForm";
import { indicacionRecojo, recojoDe } from "@/components/guides-v23/cambios";
import { pendingAmount } from "@/components/mercourier/mercourierGuide";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import type {
  DinsidesDistrict,
  DinsidesPullItem,
  DinsidesShipmentRow,
} from "@/services/dinsidesService";

/** Envíos de Dinsides de una guía: una sola consulta por guía, compartida por todas sus filas. */
export const dinsidesGuideShipmentsKey = (orderIds: string[]) => [
  "dinsides",
  "guide-shipments",
  [...orderIds].sort().join(","),
];

const plain = (value: string | null | undefined) =>
  (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const STOP_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y"]);

/** Palabras del nombre sin tildes, signos ni artículos: «Santiago de Surco» y «santiago  surco.» dan lo mismo. */
const districtWords = (value: string | null | undefined): string[] =>
  plain(value)
    .replace(/[^a-z0-9ñ]+/g, " ")
    .split(" ")
    .filter((word) => word && !STOP_WORDS.has(word));

/** Cómo se escribe de verdad en las ventas: siglas y nombres cortos de distritos de Lima. */
const DISTRICT_ALIASES: Record<string, string[]> = {
  surco: ["santiago surco"],
  smp: ["san martin porres"],
  sjl: ["san juan lurigancho"],
  chosica: ["lurigancho chosica", "lurigancho"],
  sjm: ["san juan miraflores"],
  ves: ["villa salvador"],
  vmt: ["villa maria triunfo"],
  magdalena: ["magdalena mar"],
  "cercado lima": ["lima"],
  "lima cercado": ["cercado lima", "lima"],
  "callao cercado": ["callao"],
  lurigancho: ["lurigancho chosica", "chosica"],
  "lurigancho chosica": ["lurigancho", "chosica"],
};

/** «Lima» sola es la ciudad, no un distrito: no se adivina cuál es. */
export const isGenericLima = (district: string | null | undefined): boolean => {
  const words = districtWords(district);
  return words.length === 1 && words[0] === "lima";
};

/** Distrito que se ofrece con un clic cuando la venta dice solo «Lima». "" si Dinsides no llega ahí. */
export const limaSuggestion = (districts: DinsidesDistrict[]): string =>
  matchDinsidesDistrict(
    districts.filter((item) => item.hasCoverage),
    "Cercado de Lima",
  );

/** Palabras de relleno que los clientes agregan detrás del distrito («Miraflores, Lima, Perú»). */
const TRAILING_NOISE = new Set(["lima", "peru", "provincia", "distrito"]);

/**
 * Distrito del cliente tal como lo nombra Dinsides, o "" si no está en su lista o no se puede saber cuál es.
 * Acepta tildes, mayúsculas, puntos, «de/del», siglas comunes (SMP, SJL, Surco…) y el distrito con la ciudad
 * pegada («Miraflores, Lima»). Si hay dos distritos posibles no elige ninguno: mejor que la persona lo elija.
 */
export function matchDinsidesDistrict(
  districts: DinsidesDistrict[],
  district: string | null | undefined,
): string {
  const raw = (district ?? "").trim();
  if (!raw) return "";
  const index = districts.map((item) => ({ name: item.name, key: districtWords(item.name).join(" ") }));
  const find = (key: string) => {
    const hits = index.filter((item) => item.key === key);
    return hits.length === 1 ? hits[0].name : "";
  };

  // Primero el nombre completo; luego cada tramo separado por coma, guion, barra o paréntesis.
  const pieces = [raw, ...raw.split(/[,;/()\-–]+/)].map((piece) => piece.trim()).filter(Boolean);
  for (const piece of pieces) {
    let words = districtWords(piece);
    while (words.length > 1 && TRAILING_NOISE.has(words[words.length - 1]))
      words = words.slice(0, -1);
    while (words.length > 1 && (words[0] === "distrito" || words[0] === "dist"))
      words = words.slice(1);
    const key = words.join(" ");
    if (!key) continue;
    const exact = find(key);
    if (exact) return exact;
    for (const target of DISTRICT_ALIASES[key] ?? []) {
      const viaAlias = find(target);
      if (viaAlias) return viaAlias;
    }
  }

  // Sin coincidencia: el cliente agregó algo detrás del distrito («Ate Vitarte», «Chorrillos 2da etapa»).
  // Solo vale si UN distrito de la lista es el comienzo del texto; «Lima» sola nunca se adivina.
  const words = districtWords(raw.split(/[,;/()\-–]+/)[0]);
  if (words.length < 2) return "";
  const key = words.join(" ");
  const startsWith = index.filter(
    (item) => item.key !== "lima" && item.key.length >= 3 && ` ${key} `.startsWith(` ${item.key} `),
  );
  if (startsWith.length === 0) return "";
  // Si hay varios («San Juan» y «San Juan de Lurigancho»), gana el más largo y solo si no empata.
  const longest = Math.max(...startsWith.map((item) => item.key.length));
  const best = startsWith.filter((item) => item.key.length === longest);
  return best.length === 1 ? best[0].name : "";
}

/** Celular de 9 dígitos: quita espacios, «+51» y otros signos. */
export function dinsidesPhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length > 9 && digits.startsWith("51") ? digits.slice(-9) : digits;
}

/** Largo máximo que acepta Dinsides para «qué lleva el paquete». */
export const MAX_CONTENT = 200;
export const DEFAULT_CONTENT = "Pedido de la tienda";

/**
 * Qué lleva el paquete, según los productos de la venta: «Polo (Negro/M) x2, Gorra x1». Si no entran todos, corta entre
 * productos y dice cuántos faltan. Sin productos (p. ej. un recojo) queda el texto genérico.
 */
export function packageContent(order: Pick<OrderDetail, "items">): string {
  const products = (order.items ?? [])
    .filter((item) => item.productName?.trim())
    .map((item) => {
      const attrs = Object.values(item.attributes ?? {}).filter(Boolean).join("/");
      return `${item.productName.trim()}${attrs ? ` (${attrs})` : ""} x${item.quantity}`;
    });
  if (!products.length) return DEFAULT_CONTENT;
  const full = products.join(", ");
  if (full.length <= MAX_CONTENT) return full;
  for (let shown = products.length - 1; shown > 0; shown--) {
    const text = `${products.slice(0, shown).join(", ")} y ${products.length - shown} más`;
    if (text.length <= MAX_CONTENT) return text;
  }
  // Ni el primero entra: se recorta su nombre, pero se conserva cuántos productos más van.
  const rest = products.length > 1 ? ` y ${products.length - 1} más` : "";
  return `${products[0].slice(0, MAX_CONTENT - rest.length - 1)}…${rest}`;
}

/** FEAT-44 §5: un cambio con recojo va con el servicio de Dinsides para eso y la indicación en observaciones. */
export function recojoDinsides(order: Pick<OrderDetail, "cambios">): Pick<DinsidesDraft, "servicio" | "observaciones"> {
  const r = recojoDe(order.cambios);
  return r ? { servicio: r.entrega.length ? "cambio" : "recojo", observaciones: indicacionRecojo(order.cambios, 200) } : {};
}

/** Datos del envío a partir de la venta. Cuánto se cobra se decide con quién paga el envío (`dinsidesCharge`). */
export function buildDinsidesDraft(
  order: OrderDetail,
  districts: DinsidesDistrict[],
): DinsidesDraft {
  const pending = pendingAmount(order);
  return {
    orderId: order.id,
    referenciaExterna: order.orderNumber,
    nombre: order.customer?.fullName?.trim() ?? "",
    telefono: dinsidesPhone(order.customer?.phoneNumber),
    documento: order.customer?.dni?.trim() ?? "",
    linea: order.customer?.address?.trim() ?? "",
    distrito: matchDinsidesDistrict(districts, order.customer?.district),
    saldo: pending,
    envioEnVenta: Number(order.totals?.shippingTotal ?? 0) || 0,
    fletePaga: order.totals?.fletePaga ?? null,
    esLima: isGenericLima(order.customer?.district),
    contenido: packageContent(order),
    ...recojoDinsides(order),
  };
}

/**
 * Ventas de la guía que no se traen pero tienen el mismo celular que alguna que sí (al traer solo las seleccionadas).
 * Ms-integrations las cuenta para no enlazar por celular un envío del portal a la venta equivocada.
 */
export function samePhoneOrderIds(orders: OrderDetail[], pulledIds: string[]): string[] {
  const pulled = new Set(pulledIds);
  const phones = new Set(
    orders
      .filter((order) => pulled.has(order.id))
      .map((order) => dinsidesPhone(order.customer?.phoneNumber))
      .filter((phone) => phone.length === 9),
  );
  return orders
    .filter((order) => !pulled.has(order.id) && phones.has(dinsidesPhone(order.customer?.phoneNumber)))
    .map((order) => order.id);
}

/** Envío vigente de cada venta (el anulado solo se muestra si no hay otro). */
export function shipmentsByOrder(rows: DinsidesShipmentRow[]): Map<string, DinsidesShipmentRow> {
  const byOrder = new Map<string, DinsidesShipmentRow>();
  for (const row of rows) {
    if (!row.orderId) continue;
    const current = byOrder.get(row.orderId);
    if (!current || (current.status === "anulado" && row.status !== "anulado"))
      byOrder.set(row.orderId, row);
  }
  return byOrder;
}

/**
 * Ventas de la guía que todavía se pueden registrar en Dinsides: sin envío o con el último anulado.
 * `null` = aún no se sabe (la lista de Dinsides no llegó).
 */
export function registrableOrderIds(
  orderIds: string[],
  shipments: Map<string, DinsidesShipmentRow> | undefined,
): string[] | null {
  if (!shipments) return null;
  return orderIds.filter((orderId) => {
    const row = shipments.get(orderId);
    return !row || row.status === "anulado";
  });
}

/** Aviso corto de «Traer de Dinsides»: qué se enlazó o actualizó y qué quedó sin envío o por revisar. */
export function pullSummary(items: DinsidesPullItem[]): {
  tone: "success" | "info" | "warning";
  text: string;
} {
  const count = (outcome: DinsidesPullItem["outcome"]) =>
    items.filter((i) => i.outcome === outcome).length;
  const linked = count("enlazado");
  const updated = count("actualizado");
  const missing = count("sin_envio");
  const review =
    count("ambiguo") + count("ya_enlazado") + count("otro_numero") + count("venta_no_disponible");
  const quoted = items.filter((i) => i.costSource === "cotizado").length;
  const parts: string[] = [];
  if (linked) parts.push(`${linked} ${linked === 1 ? "envío enlazado" : "envíos enlazados"}`);
  if (updated) parts.push(`${updated} al día`);
  if (quoted)
    parts.push(`${quoted} con costo cotizado (Dinsides no da el precio de los envíos del portal)`);
  if (missing) parts.push(`${missing} sin envío en Dinsides con ese número de venta`);
  if (review)
    parts.push(
      `${review} por revisar a mano (varios envíos, ya enlazado a otra venta, otra guía o venta no disponible)`,
    );
  const text = parts.join(" · ") || "Sin cambios.";
  if (review) return { tone: "warning", text };
  return { tone: linked + updated > 0 ? "success" : "info", text };
}
