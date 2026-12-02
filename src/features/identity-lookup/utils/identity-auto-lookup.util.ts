/**
 * Búsqueda automática en RENIEC/SUNAT al completar un DNI o RUC válido.
 *
 * Las consultas al proveedor (APIsPERU) tienen cupo y costo para Powip, por eso es
 * opcional por empresa y viene apagada. Se enciende agregando el id de la
 * empresa a NEXT_PUBLIC_IDENTITY_AUTO_LOOKUP_COMPANY_IDS (lista separada por
 * comas; "*" la enciende para todas). Sin variable, o vacía, nadie la tiene
 * y todo sigue como antes: se busca solo con el botón.
 * Misma forma que NEXT_PUBLIC_WHATSAPP_ACCESS_EMAILS (config/permissions.config.ts).
 */
export const isIdentityAutoLookupEnabled = (
  companyId?: string | null,
  raw: string | undefined = process.env.NEXT_PUBLIC_IDENTITY_AUTO_LOOKUP_COMPANY_IDS,
): boolean => {
  const list = (raw ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (list.includes("*")) return true;
  return !!companyId && list.includes(companyId.trim().toLowerCase());
};

/** Costo por consulta, en soles, si no hay variable: ninguno fijo. */
export const DEFAULT_IDENTITY_LOOKUP_COST_PEN = 0;

/**
 * Costo de referencia por consulta (soles). Se cambia con
 * NEXT_PUBLIC_IDENTITY_LOOKUP_COST_PEN (por ejemplo "0.05"). Solo es dato de
 * referencia: todavía no se cobra a la empresa ni se muestra en pantalla.
 * Un valor vacío, no numérico o negativo usa el costo por defecto.
 */
export const getIdentityLookupCostPen = (
  raw: string | undefined = process.env.NEXT_PUBLIC_IDENTITY_LOOKUP_COST_PEN,
): number => {
  const value = Number((raw ?? "").trim());
  if (!raw?.trim() || !Number.isFinite(value) || value < 0) {
    return DEFAULT_IDENTITY_LOOKUP_COST_PEN;
  }
  return value;
};
