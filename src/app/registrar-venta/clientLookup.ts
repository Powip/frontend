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

/** DNI y RUC son solo números: lo escrito a mano en «N° Documento» se limpia igual que en la búsqueda. */
export function cleanDocumentNumber(type: string | undefined, value: string): string {
  return type === "DNI" || type === "RUC" ? value.replace(/\D/g, "") : value;
}

/**
 * Limpia lo tecleado o pegado en «N° Documento» y deja el cursor donde estaba.
 * Se escribe en el propio input: si solo se limpia el estado, React repone el valor y manda el cursor al final.
 */
export function cleanDocumentInput(type: string | undefined, input: HTMLInputElement): string {
  const cleaned = cleanDocumentNumber(type, input.value);
  if (cleaned !== input.value) {
    const beforeCaret = input.value.slice(0, input.selectionStart ?? input.value.length);
    const caret = cleanDocumentNumber(type, beforeCaret).length;
    input.value = cleaned;
    input.setSelectionRange(caret, caret);
  }
  return cleaned;
}

/** Al cambiar a DNI o RUC quita guiones y espacios. Con letras no toca nada, para no recortar un carnet o pasaporte. */
export function cleanDocumentOnTypeChange(type: string | undefined, value: string): string {
  return /[a-z]/i.test(value) ? value : cleanDocumentNumber(type, value);
}

export type ClientQueryIntent =
  | { kind: "empty"; message: string }
  | { kind: "invalid"; message: string }
  | {
      kind: "search";
      /** Texto limpio para buscar por nombre o documento exacto. Null si solo es un teléfono. */
      text: string | null;
      /** Teléfono a consultar (peruano de 9 dígitos o "+código número"). Null si no puede ser teléfono. */
      phone: string | null;
      /** Lo que se escribe en el formulario si no existe el cliente. */
      prefill: { phoneNumber?: string; documentType?: "DNI" | "RUC"; documentNumber?: string; fullName?: string };
    };

export const EMPTY_QUERY_MESSAGE = "Escribe un teléfono, un nombre o un DNI para buscar.";
export const INVALID_QUERY_MESSAGE =
  "No se entiende lo escrito. Usa un celular de 9 dígitos, un DNI de 8 dígitos, un RUC de 11 o el nombre del cliente. Para otro país escribe +código y número.";

/**
 * Decide qué es lo escrito en el único campo de búsqueda de cliente:
 * - "+…" = teléfono de otro país;
 * - 9 dígitos = celular (si no empieza con 9 también puede ser carnet, se busca por los dos);
 * - 7-8 dígitos = DNI (también se prueba como teléfono fijo);
 * - 11 dígitos = RUC (si empieza con 519 también se prueba como celular con código de país);
 * - otro número = solo documento exacto, sin abrir cliente nuevo;
 * - texto con letras = nombre.
 */
export function classifyClientQuery(raw: string): ClientQueryIntent {
  const query = raw.trim();
  if (!query) return { kind: "empty", message: EMPTY_QUERY_MESSAGE };

  if (query.startsWith("+")) {
    const digits = query.replace(/\D/g, "");
    if (!/^[+\d\s().-]+$/.test(query) || digits.length < 7 || digits.length > 15)
      return { kind: "invalid", message: INVALID_QUERY_MESSAGE };
    const phone = `+${digits}`;
    return { kind: "search", text: null, phone, prefill: { phoneNumber: phone } };
  }

  const compact = query.replace(/[\s().-]/g, "");
  if (/^\d+$/.test(compact)) {
    if (compact.length === 9) {
      if (compact.startsWith("9"))
        return { kind: "search", text: null, phone: compact, prefill: { phoneNumber: compact } };
      return { kind: "search", text: compact, phone: compact, prefill: { phoneNumber: compact } };
    }
    if (compact.length === 7 || compact.length === 8)
      return {
        kind: "search",
        text: compact,
        phone: compact,
        prefill: { documentType: "DNI", documentNumber: compact },
      };
    if (compact.length === 11) {
      const mobile = /^519(\d{8})$/.exec(compact);
      return {
        kind: "search",
        text: compact,
        phone: mobile ? `9${mobile[1]}` : null,
        prefill: { documentType: "RUC", documentNumber: compact },
      };
    }
    if (compact.length >= 6 && compact.length <= 15) {
      // Carnet, pasaporte u otro documento: solo se busca; si no existe no se abre cliente nuevo.
      return { kind: "search", text: compact, phone: null, prefill: {} };
    }
    return { kind: "invalid", message: INVALID_QUERY_MESSAGE };
  }

  const letters = query.match(/\p{L}/gu) ?? [];
  if (letters.length >= 2) {
    return { kind: "search", text: query.replace(/\s+/g, " "), phone: null, prefill: { fullName: query.replace(/\s+/g, " ") } };
  }
  return { kind: "invalid", message: INVALID_QUERY_MESSAGE };
}

/** Une resultados de varias búsquedas sin repetir al mismo cliente. */
export function mergeClients(...lists: Client[][]): Client[] {
  const seen = new Set<string>();
  const merged: Client[] = [];
  for (const client of lists.flat()) {
    const key = client.id || `${client.phoneNumber}|${client.documentNumber}|${client.fullName}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(client);
  }
  return merged;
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
