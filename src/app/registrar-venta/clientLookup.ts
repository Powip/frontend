import type { Client } from "@/interfaces/ICliente";

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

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
