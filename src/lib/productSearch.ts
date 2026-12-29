// Búsqueda por palabras sueltas, igual en todas las pantallas de Compras e Inventario: cada palabra debe aparecer en
// ALGUNO de los textos (nombre, SKU, marca, atributos como «128 GB», color), en cualquier orden, sin importar tildes
// ni mayúsculas. «ipad air 11 128» encuentra «IPAD AIR 11" M4 · PURPLE / 128 GB».
// Una sola función: el servidor (ms-products, `token-search.ts`) aplica la misma regla.

/** Minúsculas y sin tildes. */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Palabras de la búsqueda, sin tildes ni mayúsculas y sin repetir. */
export function searchTokens(query: string | null | undefined): string[] {
  if (!query) return [];
  return Array.from(new Set(foldText(query).split(/\s+/).filter(Boolean)));
}

/** Textos de una variante o producto que se buscan: todo lo que no sea texto se ignora. */
export type SearchField = string | number | null | undefined;

/** Valores de un objeto de atributos (`{ Capacidad: "128 GB", Color: "Purple" }`) como textos buscables. */
export function attributeTexts(attributes: Record<string, string> | null | undefined): string[] {
  if (!attributes) return [];
  return Object.entries(attributes).flatMap(([key, value]) => [key, String(value ?? "")]);
}

/**
 * ¿Coinciden todas las palabras de `query` con alguno de los `fields`? Búsqueda vacía = coincide todo.
 * Cada palabra puede estar en un campo distinto («ipad» en el nombre y «128» en la variante).
 */
export function matchesSearch(query: string | null | undefined, fields: ReadonlyArray<SearchField>): boolean {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return true;
  const haystack = fields
    .filter((field): field is string | number => field !== null && field !== undefined && field !== "")
    .map((field) => foldText(String(field)))
    .join(" \u0001 ");
  return tokens.every((token) => haystack.includes(token));
}
