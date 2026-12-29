/**
 * FEAT-33 A6/A7: cómo se lee una venta en las listas y el detalle.
 * Solo texto: los valores guardados (deliveryType, externalSource, canales) no cambian.
 */
type OriginInput = { externalSource?: string | null; closingChannel?: string | null };

/** Clave de origen para filtrar: un pedido Live que cerró por el link de WhatsApp o de una creadora es POWIP_LINK. */
export function saleSourceKey(order: OriginInput): string | null {
  if (order.externalSource === "POWIP_LIVE" && order.closingChannel === "POWIP_LINK")
    return "POWIP_LINK";
  return order.externalSource ?? null;
}

/** «POWIP Live» / «POWIP Link» para los pedidos que entraron por Live; null para el resto. */
export function saleOriginLabel(order: OriginInput): string | null {
  const key = saleSourceKey(order);
  if (key === "POWIP_LIVE") return "POWIP Live";
  if (key === "POWIP_LINK") return "POWIP Link";
  return null;
}

/**
 * Origen en el detalle del pedido. /receipt devuelve closingChannel pero no externalSource, así que la fuente sale del
 * encabezado del pedido; si ninguno la trae, el canal de cierre POWIP_LIVE/POWIP_LINK basta (igual que isLiveSale).
 */
export function orderOriginLabel(
  receipt: OriginInput,
  header?: { externalSource?: string | null } | null,
): string | null {
  const byOrder = saleOriginLabel({
    externalSource: receipt.externalSource ?? header?.externalSource,
    closingChannel: receipt.closingChannel,
  });
  if (byOrder) return byOrder;
  if (receipt.closingChannel === "POWIP_LIVE") return "POWIP Live";
  if (receipt.closingChannel === "POWIP_LINK") return "POWIP Link";
  return null;
}

/** «TIKTOK_LIVE» → «TIKTOK LIVE». */
export function channelLabel(value?: string | null): string {
  const text = (value ?? "").trim();
  if (text.toUpperCase() === "COTIZACION_POWIP_LINK") return "COTIZACIÓN · POWIP LINK";
  return text ? text.replace(/_/g, " ").toUpperCase() : "—";
}

const CHIP_LABELS: Record<string, string> = {
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  TIENDA_FISICA: "Tienda física",
  MARKETPLACE: "Marketplace",
  MERCADOLIBRE: "Mercado Libre",
  WEB: "Web",
  OTRO: "Otro",
  TIKTOK_LIVE: "TikTok Live",
  LIVE_TIKTOK: "TikTok Live",
};

/** Canal legible para el chip de la lista de Ventas: «TIKTOK_LIVE» → «TikTok Live», nunca el texto crudo. */
export function channelChipLabel(value?: string | null): string {
  const text = (value ?? "").trim();
  if (!text) return "—";
  const key = text.toUpperCase().replace(/\s+/g, "_");
  if (CHIP_LABELS[key]) return CHIP_LABELS[key];
  return key
    .split("_")
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(" ");
}

/** «AGENCIA SHALOM», «AGENCIA OLVA COURIER», «DOMICILIO»… */
export function deliveryLabel(order: {
  deliveryType?: string | null;
  courier?: string | null;
}): string {
  const type = (order.deliveryType ?? "").trim().toUpperCase();
  if (!type) return "—";
  if (type === "PUNTO_EXTERNO") {
    const courier = (order.courier ?? "").trim();
    if (!courier) return "PUNTO EXTERNO";
    const key = courier.toLowerCase();
    if (key.includes("shalom")) return "AGENCIA SHALOM";
    if (key.includes("olva")) return "AGENCIA OLVA COURIER";
    return `AGENCIA ${courier.toUpperCase()}`;
  }
  return type.replace(/_/g, " ");
}
