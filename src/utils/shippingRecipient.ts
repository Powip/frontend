import type { OrderPickupContact } from "@/interfaces/IOrder";

/**
 * A quién sale el envío: el segundo contacto del pedido, solo si Ventas lo marcó como quien recibe.
 * Es para etiquetas, guías y couriers; el comprobante y la nota de venta siguen a nombre del cliente.
 */
export function asShippingRecipient<
  T extends { customer: object; pickupContact?: OrderPickupContact | null },
>(order: T): T {
  const contact = order.pickupContact;
  if (!contact?.receives) return order;
  return {
    ...order,
    customer: {
      ...order.customer,
      fullName: contact.name,
      phoneNumber: contact.phoneNumber ?? "",
      dni: contact.documentNumber ?? "",
    },
  };
}
