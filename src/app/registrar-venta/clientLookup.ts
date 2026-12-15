import type { Client } from "@/interfaces/ICliente";

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * Si lo escrito en la búsqueda por nombre o DNI es un documento (7-8 dígitos = DNI, 11 = RUC),
 * lo devuelve para precargar el formulario del cliente nuevo y no tener que escribirlo dos veces.
 */
export function documentFromSearchQuery(query: string): { documentType: "DNI" | "RUC"; documentNumber: string } | null {
  const digits = query.replace(/\s+/g, "");
  if (/^\d{7,8}$/.test(digits)) return { documentType: "DNI", documentNumber: digits };
  if (/^\d{11}$/.test(digits)) return { documentType: "RUC", documentNumber: digits };
  return null;
}

/**
 * Filtra clientes de la empresa por documento exacto o por nombre que contenga el texto.
 * Sin distinguir mayúsculas ni tildes. El campo de celular no usa esta búsqueda.
 */
export function matchClientsByNameOrDocument(clients: Client[], query: string): Client[] {
  const q = normalize(query);
  if (!q) return [];
  const doc = q.replace(/\s+/g, "");
  return clients.filter((client) => {
    if (client.documentNumber && client.documentNumber.trim() === doc) return true;
    return normalize(client.fullName ?? "").includes(q);
  });
}
