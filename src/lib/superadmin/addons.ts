import type { AdminOffer, EstadoAddOn, InsightsRow, OfferChannel } from "./types";

// FEAT-37 T4-2 — lo que queda del lado del navegador para los add-ons: cómo se nombra cada estado, el canal de una
// oferta, la última oferta hecha y los datos de contacto para «Ofrecer». Desde T5-1 el estado, el uso y el ingreso de
// cada add-on llegan calculados en `row.addOns` de `admin/insights` (las reglas viven en ms-subscription).

/** Los códigos de add-on se comparan sin distinguir mayúsculas; sin código no hay coincidencia. */
export const mismoCodigo = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** El texto y el tono de la pastilla de cada estado. */
export function textoEstado(e: EstadoAddOn): { texto: string; tono: "ok" | "warn" | "neutro" | "info" } {
  switch (e) {
    case "CONTRATADO":
      return { texto: "Contratado", tono: "ok" };
    case "SIN_COBRAR":
      return { texto: "Sin cobrar", tono: "warn" };
    case "NO_TIENE":
      return { texto: "No tiene", tono: "neutro" };
    case "PROXIMAMENTE":
      return { texto: "Próximamente", tono: "info" };
  }
}

/** Cómo se llama cada canal de una oferta, en la ficha, en Oportunidades y en el historial. */
export const CANAL_OFERTA: Record<OfferChannel, string> = { WHATSAPP: "WhatsApp", EMAIL: "Email", CALL: "Llamada" };

/** La oferta más reciente de ese add-on a ese dueño. Los códigos se comparan sin distinguir mayúsculas. */
export function ultimaOferta(
  ofertas: AdminOffer[] | undefined,
  userId: string | null,
  code: string | null,
): AdminOffer | null {
  if (!ofertas || !userId || !code) return null;
  let ultima: AdminOffer | null = null;
  for (const o of ofertas) {
    if (o.userId !== userId || !mismoCodigo(o.addOnCode, code)) continue;
    if (!ultima || Date.parse(o.createdAt) > Date.parse(ultima.createdAt)) ultima = o;
  }
  return ultima;
}

/**
 * Lo que necesita el diálogo «Ofrecer» de un cliente: la oferta es para el dueño, con su teléfono y correo (no los de la
 * empresa). Sin dueño no hay a quién ofrecerle: null.
 */
export function datosParaOfrecer(
  row: Pick<InsightsRow, "ownerId" | "name" | "companyId"> & { owner: { phoneNumber: string | null; email: string } | null },
): {
  empresa: string;
  companyId: string | null;
  userId: string;
  telefono: string | null;
  email: string | null;
} | null {
  if (!row.ownerId) return null;
  return {
    empresa: row.name,
    companyId: row.companyId,
    userId: row.ownerId,
    telefono: row.owner?.phoneNumber ?? null,
    email: row.owner?.email ?? null,
  };
}
