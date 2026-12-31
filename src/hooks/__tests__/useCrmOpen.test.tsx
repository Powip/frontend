import { renderHook } from "@testing-library/react";
import { resetCrmOpened, useCrmOpen } from "../useCrmOpen";
import { openCrm } from "@/services/crmPlanService";

const mockAuth: { current: unknown } = { current: null };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth.current }) }));
jest.mock("@/services/crmPlanService", () => ({ openCrm: jest.fn() }));

const open = openCrm as jest.Mock;
const user = (over: Record<string, unknown> = {}) => ({
  user: { id: "u2", email: "rosa@x.pe", name: "Rosa", surname: "Quispe", companyId: "c1", ...over },
});

describe("U.6 · aviso de que la Asesora abrió el CRM", () => {
  beforeEach(() => {
    resetCrmOpened();
    open.mockReset().mockResolvedValue({ enrolled: true });
    mockAuth.current = user();
  });

  it("avisa una sola vez con nombre y apellido, aunque cambie de pantalla", () => {
    const first = renderHook(() => useCrmOpen(true));
    first.unmount();
    renderHook(() => useCrmOpen(true));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("Rosa Quispe");
  });

  it("sin acceso confirmado o sin ser Asesora no avisa", () => {
    renderHook(() => useCrmOpen(false));
    expect(open).not.toHaveBeenCalled();
  });

  it("sin nombre en la sesión no manda nombre (el servidor usa el correo)", () => {
    mockAuth.current = user({ name: undefined, surname: "  " });
    renderHook(() => useCrmOpen(true));
    expect(open).toHaveBeenCalledWith(undefined);
  });

  it("si falla, vuelve a intentar la próxima vez", async () => {
    open.mockRejectedValueOnce(new Error("caída"));
    const first = renderHook(() => useCrmOpen(true));
    await Promise.resolve();
    await Promise.resolve();
    first.unmount();
    renderHook(() => useCrmOpen(true));
    expect(open).toHaveBeenCalledTimes(2);
  });
});
