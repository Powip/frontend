import type { SunatDocument } from "../../models/sunat-document.model";
import { orderCreditStatus, suggestedCredit } from "../order-credit-status";

const doc = (over: object) =>
  ({
    id: "b",
    orderId: "o",
    taxDocumentType: "03",
    cdrStatus: "ACCEPTED",
    voidStatus: null,
    series: "B001",
    correlative: "5",
    referenceDocumentId: null,
    taxDocumentPayload: { totals: { grandTotal: 50 } },
    ...over,
  }) as unknown as SunatDocument;
const nota = (over: object = {}) =>
  doc({ id: "n", taxDocumentType: "07", referenceDocumentId: "b", ...over });

it("sin comprobante no hay nada que corregir", () => {
  expect(orderCreditStatus([doc({ orderId: "otro" })], "o")).toEqual({ comprobante: null, nota: null });
  expect(orderCreditStatus([doc({ cdrStatus: "REJECTED" })], "o")).toEqual({ comprobante: null, nota: null });
});

it("encuentra la nota parcial y la total; una rechazada no cuenta", () => {
  const parcial = nota({ taxDocumentPayload: { totals: { grandTotal: 34 } } });
  expect(orderCreditStatus([doc({}), parcial], "o").nota?.id).toBe("n");
  expect(orderCreditStatus([doc({}), nota()], "o").nota?.id).toBe("n");
  const rechazada = orderCreditStatus([doc({}), nota({ cdrStatus: "REJECTED" })], "o");
  expect(rechazada.nota).toBeNull();
  expect(rechazada.comprobante?.id).toBe("b");
});

it("propone todo el comprobante menos lo que quedó en el negocio, nunca más que el saldo", () => {
  expect(suggestedCredit(100, 100, 0)).toEqual({ total: true, monto: 100 });
  expect(suggestedCredit(100, 100, 16)).toEqual({ total: false, monto: 84 });
  expect(suggestedCredit(100, 30, 0)).toEqual({ total: false, monto: 30 });
  expect(suggestedCredit(10, 10, 16)).toEqual({ total: false, monto: 0 });
});
