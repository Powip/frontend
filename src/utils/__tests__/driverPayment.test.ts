import { driverPaymentLabel, driverPaymentName } from "@/utils/driverPayment";

describe("pagos del repartidor (módulo repartidor, parte 4)", () => {
  it("lee el nombre del repartidor de la nota que escribe ms-ventas", () => {
    const voucher = { sourceProvider: "DRIVER_LINK", notes: "Voucher subido por Rosa Quispe desde link MOT-02DIC" };
    const cash = { sourceProvider: "DRIVER_LINK", notes: "Efectivo declarado por Carlos Ramos desde link MOT-02DIC" };
    expect(driverPaymentName(voucher)).toBe("Rosa Quispe");
    expect(driverPaymentLabel(voucher)).toBe("Repartidor · Rosa Quispe");
    expect(driverPaymentLabel(cash)).toBe("Repartidor · Carlos Ramos");
  });

  it("sin nota legible queda «Repartidor»; un pago de otro origen no lleva etiqueta", () => {
    expect(driverPaymentLabel({ sourceProvider: "DRIVER_LINK", notes: null })).toBe("Repartidor");
    expect(driverPaymentLabel({ sourceProvider: null, notes: "Voucher subido por Ana desde link X" })).toBeNull();
    expect(driverPaymentLabel({ notes: "Pago rechazado" })).toBeNull();
  });
});
