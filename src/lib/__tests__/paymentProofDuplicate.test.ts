import { AxiosError } from "axios";
import { act, renderHook } from "@testing-library/react";
import axiosAuth from "@/lib/axiosAuth";
import { proofDuplicateMessage, useOperationCheck } from "../paymentProofDuplicate";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn() } }));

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

describe("useOperationCheck", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (axiosAuth.post as jest.Mock).mockReset().mockResolvedValue({ data: { available: true } });
  });
  afterEach(() => jest.useRealTimers());

  it("«000» no es un código válido: no se consulta y no sale «disponible»", async () => {
    const { result } = renderHook(() => useOperationCheck("YAPE", "000"));
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(axiosAuth.post).not.toHaveBeenCalled();
    expect(result.current.state).toBe("idle");
  });

  it("un código de 3 dígitos válido sí se consulta y sale «disponible»", async () => {
    const { result } = renderHook(() => useOperationCheck("YAPE", "469"));
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(axiosAuth.post).toHaveBeenCalledTimes(1);
    expect(result.current).toEqual({ state: "ok", message: "✓ Nº de operación disponible" });
  });
});
