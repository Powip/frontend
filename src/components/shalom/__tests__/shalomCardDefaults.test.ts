import { generateMissingSecurityCodes, isValidSecurityCode } from "../SendToShalomModal";
import { cardContentChoice, cardDeclaracionChoice, shipmentDefaultsFromCard } from "../shalomCardDefaults";
import { DECLARACION_JURADA_OPTIONS, SHALOM_DECLARACION_TIPOS, SHALOM_PACKAGE_TYPES } from "../shalomPackageTypes";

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

  // FEAT-39 T6 (6.11) — la declaración jurada de la ficha se precarga solo si es un valor del enum de Shalom.
  it.each([
    ["un tipo de Shalom", { declaracionTipo: "Ropa" as const }, "Ropa"],
    ["«Ninguna» explícita", { declaracionTipo: "" as const }, ""],
    ["un valor fuera del enum", { declaracionTipo: "Calzado" as never }, undefined],
    ["la ficha vieja con «sí» (no se adivina el tipo)", { declaracionJurada: true }, undefined],
    ["la ficha vieja con «no»", { declaracionJurada: false }, undefined],
    ["sin declaración", {}, undefined],
  ])("declaración: %s", (_case, pro, expected) => {
    expect(shipmentDefaultsFromCard(pro)?.declaracion).toBe(expected);
  });
});

describe("cardDeclaracionChoice (select de la ficha)", () => {
  it.each([
    ["con tipo, el tipo", { declaracionTipo: "Documentos" as const }, "Documentos"],
    ["con «Ninguna» guardada, Ninguna", { declaracionTipo: "" as const, declaracionJurada: true }, ""],
    ["ficha vieja con «sí» y sin tipo, «Elegir tipo»", { declaracionJurada: true }, "ELEGIR"],
    ["ficha vieja con «no», Ninguna", { declaracionJurada: false }, ""],
    ["sin nada, Ninguna", {}, ""],
    ["un valor fuera del enum, Ninguna", { declaracionTipo: "Calzado" as never }, ""],
  ])("%s", (_case, pro, expected) => {
    expect(cardDeclaracionChoice(pro)).toBe(expected);
  });
});

describe("cardContentChoice (select «Mercadería» de la ficha)", () => {
  it.each([
    ["vacía", undefined, ""],
    ["un tipo de Shalom (sin importar mayúsculas)", " paquete m ", "PAQUETE M"],
    ["un texto libre viejo", "Ropa variada", "LEGACY"],
  ])("%s", (_case, content, expected) => {
    expect(cardContentChoice(content)).toBe(expected);
  });
});

it("los tipos de declaración son exactamente el enum de Shalom, con «Ninguna» como sentinel", () => {
  expect([...SHALOM_DECLARACION_TIPOS]).toEqual(["", "Artículos de uso personal", "Documentos", "Ropa", "Electrodomésticos"]);
  expect(DECLARACION_JURADA_OPTIONS.map((o) => o.label)).toEqual(["Ninguna", "Artículos de uso personal", "Documentos", "Ropa", "Electrodomésticos"]);
  expect(SHALOM_PACKAGE_TYPES.map((p) => p.value)).toContain("PAQUETE XXS");
});

it("generateMissingSecurityCodes: códigos válidos, distintos entre sí y de los ya usados", () => {
  const taken = ["1357", "2468"];
  const codes = generateMissingSecurityCodes(5, taken);
  expect(codes).toHaveLength(5);
  expect(new Set([...codes, ...taken]).size).toBe(7);
  expect(codes.every(isValidSecurityCode)).toBe(true);
});
