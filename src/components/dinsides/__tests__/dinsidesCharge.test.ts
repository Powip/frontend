import {
  chargeInput,
  chargeProblem,
  type DinsidesCharge,
  editCharge,
  initialCharge,
  nothingToCollect,
  PAYER_MESSAGE,
  withQuotedShipping,
} from "@/components/dinsides/dinsidesCharge";
import { buildDinsidesDraft, limaSuggestion } from "@/components/dinsides/dinsidesGuide";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { plainDinsidesMessage } from "@/services/dinsidesService";

const pay = (saldo: number | null, pagaEnvio: DinsidesCharge["pagaEnvio"], envioEnVenta = 0) =>
  editCharge(initialCharge(saldo, envioEnVenta), { pagaEnvio });

describe("cuánto cobra Dinsides", () => {
  it("sin elegir quién paga no hay «Ya pagado» y no se registra", () => {
    expect(chargeProblem(initialCharge(0))).toBe(PAYER_MESSAGE);
    expect(initialCharge(0).metodoCobro).toBe("efectivo");
  });

  it("FEAT-43: trae quién paga de la venta y se puede cambiar", () => {
    expect(initialCharge(80, 0, "cliente").pagaEnvio).toBe("comprador");
    const negocio = initialCharge(80, 0, "negocio");
    expect(negocio.pagaEnvio).toBe("tienda");
    expect(chargeProblem(negocio)).toBeNull();
    expect(editCharge(negocio, { pagaEnvio: "comprador" }).pagaEnvio).toBe("comprador");
    expect(chargeProblem(initialCharge(80, 0, null))).toBe(PAYER_MESSAGE);
    // Lo ya sumado en el total se cobra con el saldo, aunque la tarifa la pague el negocio.
    expect(chargeInput(withQuotedShipping(initialCharge(90, 10, "negocio"), 12)).montoCobro).toBe(90);
  });

  it("sin saldo y paga el negocio: ya pagado", () => {
    const charge = pay(0, "tienda");
    expect(nothingToCollect(charge)).toBe(true);
    expect(chargeProblem(charge)).toBeNull();
    expect(chargeInput(charge)).toEqual({ metodoCobro: "no_cobrar", montoCobro: 0, pagaEnvio: "tienda" });
  });

  it("sin saldo y paga el cliente: se cobra solo el envío", () => {
    const charge = pay(0, "comprador");
    expect(chargeProblem(charge)).toBeNull();
    expect(chargeInput(charge)).toEqual({ metodoCobro: "no_cobrar", montoCobro: 0, pagaEnvio: "comprador" });
    expect(chargeInput(withQuotedShipping(charge, 12))).toEqual({
      metodoCobro: "efectivo",
      montoCobro: 12,
      pagaEnvio: "comprador",
      cobroEnvio: 12,
    });
  });

  it("con saldo: el saldo, más el envío si lo paga el cliente", () => {
    expect(chargeInput(pay(80, "tienda")).montoCobro).toBe(80);
    expect(chargeInput(withQuotedShipping(pay(80, "comprador"), 12.5)).montoCobro).toBe(92.5);
  });

  it("la tarifa no pisa el envío que escribió la persona", () => {
    const typed = editCharge(pay(80, "comprador"), { envio: "15" });
    expect(chargeInput(withQuotedShipping(typed, 12)).montoCobro).toBe(95);
  });

  it("el envío que ya está en el total de la venta no se cobra dos veces", () => {
    const charge = initialCharge(90, 10);
    expect(charge.pagaEnvio).toBe("comprador");
    expect(chargeInput(withQuotedShipping(charge, 12))).toEqual({
      metodoCobro: "efectivo",
      montoCobro: 90,
      pagaEnvio: "comprador",
    });
  });

  it("cobrar otro monto pide el motivo, y el motivo no se manda si el cobro es el correcto", () => {
    const other = editCharge(pay(80, "tienda"), { montoCobro: "50" });
    expect(chargeProblem(other)).toMatch(/Hay que cobrar S\/ 80.00/);
    const explained = editCharge(other, { motivo: "Adelantó 30" });
    expect(chargeProblem(explained)).toBeNull();
    expect(chargeInput(explained).motivoCobro).toBe("Adelantó 30");
    expect(chargeInput(editCharge(explained, { montoCobro: "80" })).motivoCobro).toBeUndefined();
  });

  it("sin saber cuánto falta pagar no se da por pagado", () => {
    const charge = pay(null, "tienda");
    expect(chargeProblem(charge)).toMatch(/monto es 0/);
    expect(chargeProblem(editCharge(charge, { metodoCobro: "no_cobrar" }))).toMatch(/No sabemos/);
    expect(chargeProblem(editCharge(charge, { montoCobro: "40" }))).toBeNull();
  });

  it("volver a «paga el cliente» después de «Ya pagado» vuelve a cobrar", () => {
    const back = editCharge(editCharge(pay(0, "tienda"), { pagaEnvio: "comprador" }), { envio: "9" });
    expect(chargeInput(back)).toMatchObject({ metodoCobro: "efectivo", montoCobro: 9 });
  });
});

it("la venta que dice «Lima» ofrece Cercado de Lima", () => {
  const districts = [{ name: "Cercado de Lima", hasCoverage: true }];
  expect(limaSuggestion(districts)).toBe("Cercado de Lima");
  expect(limaSuggestion([{ name: "Cercado de Lima", hasCoverage: false }])).toBe("");
  const draft = buildDinsidesDraft(
    { id: "o", orderNumber: "1", customer: { district: "Lima" }, payments: [], grandTotal: 0 } as unknown as OrderDetail,
    districts,
  );
  expect(draft).toMatchObject({ distrito: "", esLima: true });
});

it("los errores no muestran nombres internos", () => {
  expect(plainDinsidesMessage("direccion.linea es obligatoria")).toBe("la dirección es obligatoria");
});
