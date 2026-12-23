import { AxiosError } from "axios";
import { proofDuplicateMessage } from "../paymentProofDuplicate";

const conflict = (data: unknown, status = 409) =>
  new AxiosError("x", "ERR", undefined, undefined, { status, data } as never);

describe("proofDuplicateMessage", () => {
  it("devuelve el texto del 409 de comprobante repetido", () => {
    expect(
      proofDuplicateMessage(conflict({ code: "PAYMENT_PROOF_DUPLICATE", message: "⛔ Este Nº de operación ya está en ORD-1" })),
    ).toBe("⛔ Este Nº de operación ya está en ORD-1");
  });
  it("ignora otros 409 y otros errores", () => {
    expect(proofDuplicateMessage(conflict({ code: "OTRO", message: "m" }))).toBeNull();
    expect(proofDuplicateMessage(conflict({ code: "PAYMENT_PROOF_DUPLICATE" }, 500))).toBeNull();
    expect(proofDuplicateMessage(new Error("boom"))).toBeNull();
  });
});
