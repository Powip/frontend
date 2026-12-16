import { orderMethodLabel } from "@/utils/paymentMethodLabel";
import { orderMethodLabel as fromService } from "@/services/orderPaymentMethodService";

it("el panel de medios de pago y la etiqueta comparten el mapa: código → nombre, desconocido tal cual", () => {
  expect(fromService).toBe(orderMethodLabel);
  expect(["MERCADO_PAGO", "BANCO_NACION", "CONTRA_ENTREGA", "GIFT_CARD"].map(orderMethodLabel)).toEqual(["Mercado Pago", "Banco de la Nación", "Contraentrega", "GIFT_CARD"]);
});
it("nada heredado del objeto: «constructor» o «toString» vuelven tal cual (no una función)", () =>
  expect(["constructor", "toString", "__proto__"].map(orderMethodLabel)).toEqual(["constructor", "toString", "__proto__"]));
