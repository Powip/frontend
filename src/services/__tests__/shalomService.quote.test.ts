// Recotizar una guía de Shalom (CourierTrackingView): va a ms-integrations con la sesión y la empresa, porque la
// API oficial de Shalom cotiza con la cuenta de cada empresa. La respuesta trae el total en data.total_amount.
const mockAuthPost = jest.fn();
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { post: (...args: unknown[]) => mockAuthPost(...args) },
}));

import { quoteShalom } from "../shalomService";

const data = {
  origin: "10",
  destination: "52",
  content: "PAQUETE S",
  height: 0.3,
  width: 0.2,
  length: 0.12,
  weight: 1,
  quantity: 1,
};

beforeEach(() => jest.clearAllMocks());

it("recotizar va a ms-integrations con la empresa y devuelve total_amount", async () => {
  mockAuthPost.mockResolvedValue({ data: { success: true, data: { total_amount: 18.5, currency: "PEN", items: [] } } });

  const result = await quoteShalom("token", "c1", data);

  expect(mockAuthPost).toHaveBeenCalledWith(
    expect.stringMatching(/\/shalom\/quote$/),
    { companyId: "c1", shipments: [data] },
    { headers: { Authorization: "Bearer token" } },
  );
  expect(mockAuthPost.mock.calls[0][0]).not.toContain("/shipping-guides/");
  expect(result).toEqual({ precio: 18.5, moneda: "PEN" });
});

it("sin moneda en la respuesta asume PEN", async () => {
  mockAuthPost.mockResolvedValue({ data: { success: true, data: { total_amount: 12 } } });

  await expect(quoteShalom("token", "c1", data)).resolves.toEqual({ precio: 12, moneda: "PEN" });
});
