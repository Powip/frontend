import axiosAuth from "@/lib/axiosAuth";
import { checkProductRetirement, retireProduct } from "@/services/productRemovalService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

beforeEach(() => jest.clearAllMocks());

describe("baja de stock de un producto", () => {
  it("un backend sin la ruta (404) → null; otro error se propaga", async () => {
    jest.mocked(axiosAuth.get).mockRejectedValueOnce({ response: { status: 404 } });
    await expect(checkProductRetirement("p1")).resolves.toBeNull();
    jest.mocked(axiosAuth.get).mockRejectedValueOnce({ response: { status: 503 } });
    await expect(checkProductRetirement("p1")).rejects.toEqual({ response: { status: 503 } });
  });

  it("repite con la misma confirmación mientras falten pedidos por liberar", async () => {
    jest.mocked(axiosAuth.post)
      .mockResolvedValueOnce({ data: { releasedOrders: ["a"], remainingOrders: 1, pendingApproval: false } })
      .mockResolvedValueOnce({ data: { releasedOrders: ["b"], remainingOrders: 0, pendingApproval: true } });
    await expect(retireProduct("p1", ["a", "b"])).resolves.toEqual({ pendingApproval: true });
    expect(axiosAuth.post).toHaveBeenCalledTimes(2);
    expect(axiosAuth.post).toHaveBeenLastCalledWith(expect.stringMatching(/\/products\/p1\/retire$/), { releaseOrderIds: ["a", "b"] });
  });

  it("si una tanda no libera nada, corta en vez de repetir sin fin", async () => {
    jest.mocked(axiosAuth.post).mockResolvedValue({ data: { releasedOrders: [], remainingOrders: 4, pendingApproval: false } });
    await expect(retireProduct("p1", ["a"])).rejects.toThrow();
    expect(axiosAuth.post).toHaveBeenCalledTimes(1);
  });
});
