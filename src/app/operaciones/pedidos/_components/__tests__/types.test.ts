import type { OrderHeader, OrderStatus } from "@/interfaces/IOrder";
import { computeBulkAvailableStatuses, mapOrderToSale, saleZoneLabel } from "../types";
import type { Sale } from "../types";

/**
 * `computeBulkAvailableStatuses` — intersección de los estados siguientes
 * válidos para una selección de pedidos (regla de acción masiva).
 *
 * Solo lee `sale.status`, así que las fixtures son un `Sale` parcial casteado.
 */
const sale = (status: OrderStatus): Sale => ({ status }) as unknown as Sale;

describe("computeBulkAvailableStatuses", () => {
  it("selección vacía → []", () => {
    expect(computeBulkAvailableStatuses([])).toEqual([]);
  });

  it("selección solo-PAGADO → ['PREPARADO'] (ANULADO se excluye de las acciones masivas)", () => {
    expect(computeBulkAvailableStatuses([sale("PAGADO"), sale("PAGADO")])).toEqual(
      ["PREPARADO"],
    );
  });

  it("selección mixta PAGADO + PREPARADO → [] (no hay un único estado siguiente válido para ambos)", () => {
    // PAGADO admite solo PREPARADO; PREPARADO admite LLAMADO / EN_ENVIO.
    // La intersección es vacía — correcto: no se ofrece ninguna transición masiva.
    expect(
      computeBulkAvailableStatuses([sale("PAGADO"), sale("PREPARADO")]),
    ).toEqual([]);
  });

  it("selección mixta PENDIENTE + PREPARADO → intersección real ['LLAMADO', 'EN_ENVIO']", () => {
    expect(
      computeBulkAvailableStatuses([sale("PENDIENTE"), sale("PREPARADO")]),
    ).toEqual(["LLAMADO", "EN_ENVIO"]);
  });

  it("si algún pedido está ANULADO no se ofrece ningún estado", () => {
    expect(
      computeBulkAvailableStatuses([sale("PAGADO"), sale("ANULADO")]),
    ).toEqual([]);
  });
});


it("offers dispatch and delivery for approved orders, but only delivery for a mixed dispatched selection", () => {
  expect(computeBulkAvailableStatuses([sale("EN_ENVIO"), sale("EN_ENVIO")])).toEqual(["DESPACHADO", "ENTREGADO"]);
  expect(computeBulkAvailableStatuses([sale("EN_ENVIO"), sale("DESPACHADO")])).toEqual(["ENTREGADO"]);
});

// FEAT-39 T6 (6.9) — Preparados muestra la agencia de la venta, el envío cobrado con su regla y la zona.
describe("mapOrderToSale: datos de envío de la venta", () => {
  const header = (patch: Partial<OrderHeader>): OrderHeader =>
    ({ id: "o1", orderNumber: "ORD-1", grandTotal: "110", shippingTotal: "10.00", payments: [], items: [], customer: { id: "c1" }, ...patch }) as unknown as OrderHeader;

  it("agencia: la de la entrega del pedido y, si no, la de Shalom", () => {
    expect(mapOrderToSale(header({ deliverySnapshot: { agency: "Shalom — Trujillo" } as never, shalomDestinationAgency: "Shalom — Otra" })).deliveryAgency).toBe("Shalom — Trujillo");
    expect(mapOrderToSale(header({ deliverySnapshot: { agency: null } as never, shalomDestinationAgency: "Shalom — Otra" })).deliveryAgency).toBe("Shalom — Otra");
    expect(mapOrderToSale(header({})).deliveryAgency).toBeNull();
  });

  it("envío cobrado en número y la regla", () => {
    const sale = mapOrderToSale(header({ shippingTotal: "12.50", shippingRule: "Tarifa fija S/ 12.50" }));
    expect(sale.shippingCharged).toBe(12.5);
    expect(sale.shippingRule).toBe("Tarifa fija S/ 12.50");
    expect(mapOrderToSale(header({ shippingTotal: undefined as never })).shippingCharged).toBe(0);
    expect(mapOrderToSale(header({})).shippingRule).toBeNull();
  });
});

describe("mapOrderToSale: zona con la entrega del pedido y, campo por campo, con el cliente (como ms-courier)", () => {
  const header = (patch: Partial<OrderHeader>): OrderHeader =>
    ({ id: "o1", orderNumber: "ORD-1", grandTotal: "110", payments: [], items: [], ...patch }) as unknown as OrderHeader;
  const snapshot = (department: string, province: string) => ({ department, province }) as never;

  it("la entrega del pedido manda sobre el cliente", () => {
    const order = header({ deliverySnapshot: snapshot("La Libertad", "Trujillo"), customer: { id: "c", city: "Lima", province: "Lima" } as never });
    expect(mapOrderToSale(order).deliveryZone).toBe("Provincia");
  });

  it("vacío en la entrega → el del cliente, campo por campo", () => {
    expect(mapOrderToSale(header({ deliverySnapshot: snapshot("", ""), customer: { id: "c", city: "Callao", province: "Callao" } as never })).deliveryZone).toBe("Callao");
    expect(mapOrderToSale(header({ deliverySnapshot: snapshot("Lima", ""), customer: { id: "c", city: "", province: "Lima" } as never })).deliveryZone).toBe("Lima Metropolitana");
  });

  it("sin entrega: el cliente; sin datos: sin zona", () => {
    expect(mapOrderToSale(header({ customer: { id: "c", city: "Junín", province: "Huancayo" } as never })).deliveryZone).toBe("Provincia");
    expect(mapOrderToSale(header({ customer: { id: "c" } as never })).deliveryZone).toBeNull();
  });
});

describe("saleZoneLabel: zona calculada con el departamento y la provincia (D5)", () => {
  it.each([
    ["Lima", "Lima", "Lima Metropolitana"],
    ["Lima", "Huaral", "Provincia"],
    ["Callao", "Callao", "Callao"],
    ["Callao", "", "Callao"],
    ["La Libertad", "Trujillo", "Provincia"],
    ["Junín", "", "Provincia"],
    ["Lima", "", null],
    ["", "Lima", null],
    [undefined, undefined, null],
  ] as const)("%s / %s → %s", (department, province, expected) => {
    expect(saleZoneLabel(department, province)).toBe(expected);
  });
});
