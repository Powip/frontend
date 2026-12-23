import axiosAuth from "@/lib/axiosAuth";
import { fetchAddOns } from "../onboardingService";

jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

it("el catálogo de add-ons no muestra los créditos POWIP de Pau (solo se compran desde Pau)", async () => {
  jest.mocked(axiosAuth.get).mockResolvedValueOnce({
    data: [
      { id: "1", code: "courier", name: "Courier", amount: 30 },
      { id: "2", code: "pau_basico", name: "Pau Básico", amount: 20 },
      { id: "3", code: "pau_pro", name: "Pau Pro", amount: 50 },
      { id: "4", code: "sunat", name: "SUNAT", amount: 30 },
    ],
  });

  const catalogo = await fetchAddOns();

  expect(catalogo.map((a) => a.code)).toEqual(["courier", "sunat"]);
});
