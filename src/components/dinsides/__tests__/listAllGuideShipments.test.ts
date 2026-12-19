import { listAllGuideShipments } from "@/components/dinsides/DinsidesOrderShipmentCell";
import { type DinsidesShipmentRow, listDinsidesShipments } from "@/services/dinsidesService";

jest.mock("@/services/dinsidesService", () => ({
  ...jest.requireActual("@/services/dinsidesService"),
  listDinsidesShipments: jest.fn(),
}));

const list = listDinsidesShipments as jest.Mock;
const rows = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({ orderId: `o${from + i}` }) as DinsidesShipmentRow);

describe("envíos de la guía con más de 100 pedidos", () => {
  beforeEach(() => jest.clearAllMocks());

  it("pide página por página hasta juntar todos", async () => {
    list.mockImplementation(async ({ page }: { page: number }) => ({
      items: page === 1 ? rows(0, 100) : rows(100, 20),
      total: 120,
      page,
      perPage: 100,
    }));
    const all = await listAllGuideShipments(["x"]);
    expect(all).toHaveLength(120);
    expect(list).toHaveBeenCalledTimes(2);
    expect(list.mock.calls[1][0]).toMatchObject({ page: 2, perPage: 100 });
  });

  it("con una sola página no pide otra", async () => {
    list.mockResolvedValue({ items: rows(0, 5), total: 5, page: 1, perPage: 100 });
    expect(await listAllGuideShipments(["x"])).toHaveLength(5);
    expect(list).toHaveBeenCalledTimes(1);
  });
});
