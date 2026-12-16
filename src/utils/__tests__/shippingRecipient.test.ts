import { asShippingRecipient } from "../shippingRecipient";

const order = {
  id: "o1",
  customer: {
    fullName: "Titular Uno",
    phoneNumber: "900000001",
    dni: "11111111",
    address: "Av. Uno 1",
  },
};
const contact = { name: "Contacto Dos", phoneNumber: "900000002", documentNumber: "22222222" };

describe("asShippingRecipient", () => {
  it("sin segundo contacto, o sin que reciba, sale a nombre del titular", () => {
    expect(asShippingRecipient(order)).toBe(order);
    const noted = { ...order, pickupContact: contact };
    expect(asShippingRecipient(noted)).toBe(noted);
  });

  it("si Ventas lo marcó como quien recibe, cambia nombre, teléfono y DNI, no la dirección", () => {
    const sent = asShippingRecipient({ ...order, pickupContact: { ...contact, receives: true } });
    expect(sent.customer).toEqual({
      fullName: "Contacto Dos",
      phoneNumber: "900000002",
      dni: "22222222",
      address: "Av. Uno 1",
    });
    expect(order.customer.fullName).toBe("Titular Uno");
    expect(asShippingRecipient(sent).customer).toEqual(sent.customer);
  });

  it("no presta el DNI del titular a quien recibe sin documento", () => {
    const sent = asShippingRecipient({
      ...order,
      pickupContact: { ...contact, documentNumber: null, receives: true },
    });
    expect(sent.customer.dni).toBe("");
  });
});
