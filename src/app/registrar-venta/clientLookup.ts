import type { Client } from "@/interfaces/ICliente";

/**
 * Decide cómo buscar lo que la vendedora escribe en el campo de cliente.
 * - Celular (solo dígitos, +51 o espacios) → búsqueda por celular.
 * - Nombre (tiene letras) o DNI de 8 dígitos → búsqueda por nombre o documento.
 */
export function lookupModeFor(query: string): "phone" | "nameOrDocument" {
  const q = query.trim();
  if (/[a-zA-ZÀ-ÿ]/.test(q)) return "nameOrDocument";
  if (/^\d{8}$/.test(q)) return "nameOrDocument";
  return "phone";
}

const normalize = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Filtra clientes de la empresa por documento exacto o por nombre que contenga el texto.
 * Sin distinguir mayúsculas ni tildes.
 */
export function matchClientsByNameOrDocument(clients: Client[], query: string): Client[] {
  const q = normalize(query);
  if (!q) return [];
  return clients.filter((client) => {
    if (client.documentNumber && client.documentNumber.trim() === q.replace(/\s+/g, ""))
      return true;
    return normalize(client.fullName ?? "").includes(q);
  });
}
