import { generateMissingSecurityCodes, isValidSecurityCode } from "../SendToShalomModal";
import { cardContentChoice, cardDeclaracionChoice, shipmentDefaultsFromCard } from "../shalomCardDefaults";
import {
  DECLARACION_JURADA_OPTIONS,
  SHALOM_DECLARACION_TIPOS,
  SHALOM_PACKAGE_TYPES,
  declaracionJuradaErrorHint,
} from "../shalomPackageTypes";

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
    ["un tipo de Shalom", { declaracionTipo: "Ropa (Uso personal)" as const }, "Ropa (Uso personal)"],
    ["«Ninguna» explícita", { declaracionTipo: "" as const }, ""],
    ["un valor fuera del enum", { declaracionTipo: "Calzado" as never }, undefined],
    ["un nombre de la lista anterior de Shalom", { declaracionTipo: "Ropa" as never }, undefined],
    ["la ficha vieja con «sí» (no se adivina el tipo)", { declaracionJurada: true }, undefined],
    ["la ficha vieja con «no»", { declaracionJurada: false }, undefined],
    ["sin declaración", {}, undefined],
  ])("declaración: %s", (_case, pro, expected) => {
    expect(shipmentDefaultsFromCard(pro)?.declaracion).toBe(expected);
  });
});

describe("cardDeclaracionChoice (select de la ficha)", () => {
  it.each([
    ["con tipo, el tipo", { declaracionTipo: "Documentos (Uso personal)" as const }, "Documentos (Uso personal)"],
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

// Shalom Pro cambió la lista el 2026-12-04 (8 valores con «(Uso personal)»); la anterior ya no la acepta.
it("los tipos de declaración son la lista actual de Shalom Pro, con «Ninguna» como sentinel", () => {
  expect([...SHALOM_DECLARACION_TIPOS]).toEqual(["", "Documentos (Uso personal)", "Ropa (Uso personal)", "Electrodomésticos (Uso personal)", "Calzado (Uso personal)", "Repuestos (Uso personal)", "Juguetes (Uso personal)", "Cosméticos / Bisutería (Uso personal)", "Herramientas / Ferretería (Uso personal)"]);
  expect(DECLARACION_JURADA_OPTIONS.map((o) => o.label)).toEqual(["Ninguna", "Documentos (Uso personal)", "Ropa (Uso personal)", "Electrodomésticos (Uso personal)", "Calzado (Uso personal)", "Repuestos (Uso personal)", "Juguetes (Uso personal)", "Cosméticos / Bisutería (Uso personal)", "Herramientas / Ferretería (Uso personal)"]);
});

it("solo se ofrecen los tipos de paquete que Shalom registra", () => {
  expect(SHALOM_PACKAGE_TYPES.map((p) => p.value)).toEqual(["SOBRE", "PAQUETE XXS", "PAQUETE XS", "PAQUETE S", "PAQUETE M", "PAQUETE L"]);
  expect(cardContentChoice("MERCADERIA")).toBe("LEGACY");
});

it("generateMissingSecurityCodes: códigos válidos, distintos entre sí y de los ya usados", () => {
  const taken = ["1357", "2468"];
  const codes = generateMissingSecurityCodes(5, taken);
  expect(codes).toHaveLength(5);
  expect(new Set([...codes, ...taken]).size).toBe(7);
  expect(codes.every(isValidSecurityCode)).toBe(true);
});

describe("declaracionJuradaErrorHint (rechazos de Shalom por la declaración jurada)", () => {
  it("si Shalom la exige, pide elegir una", () => {
    expect(declaracionJuradaErrorHint("Debe seleccionar una opción de declaración jurada para continuar")).toBe(
      "Shalom exige declaración jurada para este envío: elige una en «Declaración jurada» y vuelve a enviar.",
    );
  });
  it("si no acepta la elegida, pide elegir otra de la lista", () => {
    expect(declaracionJuradaErrorHint("Seleccione una opción válida de declaración jurada.")).toBe(
      "Shalom no acepta esa declaración jurada: elige una de la lista y vuelve a enviar.",
    );
  });
  it("otro error → null", () => {
    expect(declaracionJuradaErrorHint("La declaración jurada solo es para persona natural")).toBeNull();
    expect(declaracionJuradaErrorHint("")).toBeNull();
  });
});
