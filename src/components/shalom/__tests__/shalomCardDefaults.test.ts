import { generateMissingSecurityCodes, isValidSecurityCode, shipmentDefaultsFromCard } from "../SendToShalomModal";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }));

/** FEAT-39 T2 — «Enviar a Shalom Pro» precarga lo de la ficha del courier y completa los códigos que faltan. */
describe("shipmentDefaultsFromCard", () => {
  it("toma agencia de origen, tipo de paquete (si es uno de Shalom), peso, medidas y aéreo", () => {
    expect(
      shipmentDefaultsFromCard({ originAgencyName: " LIMA - SURCO ", content: "paquete s", weightKg: 2, aereo: true }),
    ).toEqual({ content: "PAQUETE S", aereo: true, weight: 2, height: 20, width: 30, length: 12, originAgencyName: "LIMA - SURCO" });
    expect(shipmentDefaultsFromCard({ content: "Ropa variada", heightCm: 5, widthCm: 0 })).toMatchObject({
      content: undefined,
      height: 5,
      width: undefined,
      aereo: undefined,
    });
    expect(shipmentDefaultsFromCard(null)).toBeNull();
  });
});

it("generateMissingSecurityCodes: códigos válidos, distintos entre sí y de los ya usados", () => {
  const taken = ["1357", "2468"];
  const codes = generateMissingSecurityCodes(5, taken);
  expect(codes).toHaveLength(5);
  expect(new Set([...codes, ...taken]).size).toBe(7);
  expect(codes.every(isValidSecurityCode)).toBe(true);
});
