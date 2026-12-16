import type { OrderPickupContact } from "@/interfaces/IOrder";

export type PickupContactForm = { name: string; documentNumber: string; phoneNumber: string };

export const emptyPickupContact: PickupContactForm = { name: "", documentNumber: "", phoneNumber: "" };

/** `null` = recoge el titular. */
export const pickupContactForm = (saved?: OrderPickupContact | null): PickupContactForm | null =>
  saved ? { name: saved.name, documentNumber: saved.documentNumber ?? "", phoneNumber: saved.phoneNumber ?? "" } : null;

/** Mismas reglas que ms-ventas, para avisar antes de enviar. */
export function pickupContactError(form: PickupContactForm | null): string | null {
  if (!form) return null;
  if (!form.name.trim()) return "Escribe el nombre de quien recoge";
  if (form.documentNumber.trim() && !/^[0-9A-Za-z-]{8,15}$/.test(form.documentNumber.trim()))
    return "Revisa el DNI de quien recoge (8 a 15 caracteres)";
  if (form.phoneNumber.trim() && !/^\+?[0-9 ]{6,20}$/.test(form.phoneNumber.trim()))
    return "Revisa el teléfono de quien recoge";
  return null;
}

/** Lo que se envía a ms-ventas: solo los campos llenos. */
export function pickupContactPayload(form: PickupContactForm | null) {
  const name = form?.name.trim();
  if (!form || !name) return null;
  const documentNumber = form.documentNumber.trim();
  const phoneNumber = form.phoneNumber.trim();
  return { name, ...(documentNumber ? { documentNumber } : {}), ...(phoneNumber ? { phoneNumber } : {}) };
}
