import { act, renderHook, waitFor } from "@testing-library/react";
import { usePaymentProofPolicy } from "@/hooks/usePaymentProofPolicy";
import { paymentProofPolicyService } from "@/services/paymentProofPolicyService";

jest.mock("@/services/paymentProofPolicyService", () => ({
  paymentProofPolicyService: { get: jest.fn(), save: jest.fn() },
}));

let mockAuth: unknown;
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => {
    if (!mockAuth) throw new Error("useAuth must be used within an AuthProvider");
    return { auth: mockAuth };
  },
}));

const get = paymentProofPolicyService.get as jest.Mock;

describe("usePaymentProofPolicy", () => {
  beforeEach(() => get.mockReset());

  it("sin sesión no consulta y queda como hoy: obligatorio", () => {
    mockAuth = undefined;
    const { result } = renderHook(() => usePaymentProofPolicy());
    expect(result.current.exempt).toBe(false);
    expect(result.current.canEdit).toBe(false);
    expect(get).not.toHaveBeenCalled();
  });

  it("perfil exento: lo refleja", async () => {
    mockAuth = { company: { id: "emp-exento" }, user: { id: "u-1" } };
    get.mockResolvedValue({ exemptRoles: ["Vendedora"], exempt: true, canEdit: false });
    const { result } = renderHook(() => usePaymentProofPolicy());
    await waitFor(() => expect(result.current.exempt).toBe(true));
    expect(result.current.canEdit).toBe(false);
  });

  it("si el servidor falla, sigue obligatorio", async () => {
    mockAuth = { company: { id: "emp-falla" }, user: { id: "u-2" } };
    get.mockRejectedValue(new Error("500"));
    const { result } = renderHook(() => usePaymentProofPolicy());
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(result.current.exempt).toBe(false);
  });
});

describe("setPaymentProofPolicyCache", () => {
  it("guardar con una respuesta incompleta no quita el permiso de editar", async () => {
    const { setPaymentProofPolicyCache } = await import("@/hooks/usePaymentProofPolicy");
    mockAuth = { company: { id: "emp-admin" }, user: { id: "u-9" } };
    get.mockResolvedValue({ exemptRoles: [], exempt: false, canEdit: true });
    const { result } = renderHook(() => usePaymentProofPolicy());
    await waitFor(() => expect(result.current.canEdit).toBe(true));
    act(() => setPaymentProofPolicyCache(result.current.queryKey, { exemptRoles: ["Asesora"] }));
    expect(result.current.canEdit).toBe(true);
    expect(result.current.policy.exemptRoles).toEqual(["Asesora"]);
  });

  it("con la respuesta completa del servidor, la usa tal cual", async () => {
    const { setPaymentProofPolicyCache } = await import("@/hooks/usePaymentProofPolicy");
    mockAuth = { company: { id: "emp-admin2" }, user: { id: "u-10" } };
    get.mockResolvedValue({ exemptRoles: [], exempt: false, canEdit: true });
    const { result } = renderHook(() => usePaymentProofPolicy());
    await waitFor(() => expect(result.current.canEdit).toBe(true));
    act(() => setPaymentProofPolicyCache(result.current.queryKey, { exemptRoles: ["Vendedora"], exempt: true, canEdit: true }));
    expect(result.current.exempt).toBe(true);
    expect(result.current.canEdit).toBe(true);
  });
});
