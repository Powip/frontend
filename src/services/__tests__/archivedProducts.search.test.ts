import axiosAuth from "@/lib/axiosAuth";
import { searchInventoryItems } from "@/services/inventoryItems.service";
import { fetchBusinessInventoryItems } from "@/services/businessInventoryItemsService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn() } }));
const get = axiosAuth.get as jest.Mock;
const inventories = [{ id: "inv-1", name: "A", storeId: "s-1" }] as never;

describe("productos archivados", () => {
  beforeEach(() => get.mockReset().mockResolvedValue({ data: { data: [], meta: { page: 1, totalPages: 0 } } }));

  it("la búsqueda para vender o cotizar pide excluirlos", async () => {
    await searchInventoryItems({ inventoryId: "inv-1", q: "polo" });
    expect(get.mock.calls[0][1].params).toEqual({ inventoryId: "inv-1", q: "polo", excludeArchived: true });
  });

  it("el stock para vender (modal y POS) los excluye solo si lo pide", async () => {
    await fetchBusinessInventoryItems({ inventories, companyId: "c", accessToken: "t", excludeArchived: true });
    await fetchBusinessInventoryItems({ inventories, companyId: "c", accessToken: "t" });
    expect(get.mock.calls[0][1].params.excludeArchived).toBe(true);
    expect(get.mock.calls[1][1].params).not.toHaveProperty("excludeArchived");
  });
});
