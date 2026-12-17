import type { OrderPickupContact } from "@/interfaces/IOrder";

/** Segundo contacto del pedido. `receives`: el envío sale a su nombre (lo decide Ventas). */
export type PickupContactForm = { name: string; documentNumber: string; phoneNumber: string; receives: boolean };

export const emptyPickupContact: PickupContactForm = { name: "", documentNumber: "", phoneNumber: "", receives: false };

/** `null` = sin segundo contacto. */
export const pickupContactForm = (saved?: OrderPickupContact | null): PickupContactForm | null =>
  saved
    ? { name: saved.name, documentNumber: saved.documentNumber ?? "", phoneNumber: saved.phoneNumber ?? "", receives: !!saved.receives }
    : null;

/** Mismas reglas que ms-ventas, para avisar antes de enviar. */
export function pickupContactError(form: PickupContactForm | null, agency = false): string | null {
  if (!form) return null;
  if (!form.name.trim()) return "Escribe el nombre del segundo contacto";
  if (form.documentNumber.trim() && !/^[0-9A-Za-z-]{8,15}$/.test(form.documentNumber.trim()))
    return "Revisa el DNI del segundo contacto (8 a 15 caracteres)";
  if (form.phoneNumber.trim() && !/^\+?[0-9 ]{6,20}$/.test(form.phoneNumber.trim()))
    return "Revisa el teléfono del segundo contacto";
  if (form.receives && !form.phoneNumber.trim()) return "Escribe el teléfono del segundo contacto: es quien recibe";
  if (form.receives && agency && !form.documentNumber.trim()) return "Escribe el DNI del segundo contacto: es quien recoge en la agencia";
  return null;
}

/** Lo que se envía a ms-ventas: solo los campos llenos. */
export function pickupContactPayload(form: PickupContactForm | null) {
  const name = form?.name.trim();
  if (!form || !name) return null;
  const documentNumber = form.documentNumber.trim();
  const phoneNumber = form.phoneNumber.trim();
  return {
    name,
    ...(documentNumber ? { documentNumber } : {}),
    ...(phoneNumber ? { phoneNumber } : {}),
    ...(form.receives ? { receives: true } : {}),
  };
}
