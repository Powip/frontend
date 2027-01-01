/**
 * Búsqueda automática en RENIEC/SUNAT al completar un DNI o RUC válido.
 *
 * Viene PRENDIDA para todas las empresas: sin variable, o vacía, busca sola.
 * NEXT_PUBLIC_IDENTITY_AUTO_LOOKUP_COMPANY_IDS solo sirve para cambiarlo:
 *  - "off" (o "false"): apagada para todas; se busca solo con el botón.
 *  - lista de ids separados por comas: solo esas empresas.
 *  - "*": todas (igual que sin variable).
 * Cada consulta al proveedor (APIsPERU) tiene costo, por eso la pantalla
 * consulta una sola vez por número y solo lo que la persona teclea.
 */
export const isIdentityAutoLookupEnabled = (
  companyId?: string | null,
  raw: string | undefined = process.env.NEXT_PUBLIC_IDENTITY_AUTO_LOOKUP_COMPANY_IDS,
): boolean => {
  const list = (raw ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (list.includes("off") || list.includes("false")) return false;
  if (list.length === 0 || list.includes("*")) return true;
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
