import {
  destinationPayload,
  emptyAddressForm,
  orderAddresses,
  secondAddressError,
} from "../secondAddress";

const first = {
  ...emptyAddressForm,
  department: "LIMA",
  province: "LIMA",
  district: "SURCO",
  address: "Av. Primera 1",
};
const second = {
  ...emptyAddressForm,
  department: "LIMA",
  province: "LIMA",
  district: "CHORRILLOS",
  address: "Jr. Segunda 2",
};

describe("destino del pedido con dos direcciones", () => {
  it("sin segunda dirección, el destino es la primera", () => {
    expect(destinationPayload(first, null, true)).toMatchObject({
      address: "Av. Primera 1",
      alternate: null,
      secondChosen: false,
    });
  });

  it("por defecto va la primera y la segunda queda guardada", () => {
    expect(destinationPayload(first, second, false)).toMatchObject({
      address: "Av. Primera 1",
      secondChosen: false,
      alternate: { address: "Jr. Segunda 2" },
    });
  });

  it("si Ventas elige la segunda, esa es el destino y la primera queda guardada", () => {
    expect(destinationPayload(first, second, true)).toMatchObject({
      address: "Jr. Segunda 2",
      district: "CHORRILLOS",
      secondChosen: true,
      alternate: { address: "Av. Primera 1" },
    });
  });

  it("al reabrir el pedido, cada dirección vuelve a su sitio", () => {
    const reopened = orderAddresses(second, {
      alternate: destinationPayload(first, second, true).alternate,
      secondChosen: true,
    } as never);
    expect(reopened.first.address).toBe("Av. Primera 1");
    expect(reopened.second?.address).toBe("Jr. Segunda 2");
    expect(reopened.secondChosen).toBe(true);
  });

  it("una segunda dirección a medias no se guarda", () => {
    expect(secondAddressError({ ...second, district: "" }, false)).toMatch(/segunda dirección/);
    expect(secondAddressError({ ...second, address: "" }, false)).toMatch(/segunda dirección/);
    expect(secondAddressError({ ...second, address: "" }, true)).toBeNull();
    expect(secondAddressError(null, false)).toBeNull();
  });
});
