import { MODE_TEXT, STATE_BADGE, packFormError, packTotals, type PackForm } from "../liveCreatorPacks";

/** Punto 17: lo que la pantalla de «Mis packs» avisa antes de enviar (el servidor lo vuelve a validar). */
const prices = new Map([
  ["polo", 50],
  ["gorra", 25],
  ["medias", 0.1],
  ["calcetas", 0.2],
]);
const form = (over: Partial<PackForm> = {}): PackForm => ({
  name: "Pack verano",
  price: "125",
  rows: [
    { variantId: "polo", quantity: "2" },
    { variantId: "gorra", quantity: "1" },
  ],
  ...over,
});

describe("packTotals", () => {
  it("suma a precio live y calcula el mínimo permitido", () => {
    expect(packTotals([{ livePrice: 50, quantity: 2 }, { livePrice: 25, quantity: 1 }], 10)).toEqual({ liveTotal: 125, minPrice: 112.5 });
  });
  it("no arrastra decimales de coma flotante (0,1 + 0,2)", () => {
    expect(packTotals([{ livePrice: 0.1, quantity: 1 }, { livePrice: 0.2, quantity: 1 }], 0)).toEqual({ liveTotal: 0.3, minPrice: 0.3 });
  });
  it("el mínimo se redondea hacia arriba, nunca por debajo de lo permitido", () => {
    expect(packTotals([{ livePrice: 33.33, quantity: 1 }, { livePrice: 33.33, quantity: 1 }], 15).minPrice).toBe(56.67); // 66.66 x 0.85 = 56.661
  });
  it("0 % = precio live completo; el porcentaje se limita a 0..90", () => {
    expect(packTotals([{ livePrice: 100, quantity: 1 }], 0).minPrice).toBe(100);
    expect(packTotals([{ livePrice: 100, quantity: 1 }], 99).minPrice).toBe(10);
    expect(packTotals([{ livePrice: 100, quantity: 1 }], -5).minPrice).toBe(100);
  });
});

describe("packFormError", () => {
  const check = (f: PackForm, mode: "negocio" | "aprobacion" | "limites" = "aprobacion", pct = 10) => packFormError(f, prices, mode, pct);
  it("un pack bien armado no tiene problema", () => {
    expect(check(form())).toBeNull();
    expect(check(form({ price: "112.50" }), "limites")).toBeNull();
  });
  it("pide nombre, 2 productos, sin repetir, cantidades y precio", () => {
    expect(check(form({ name: " a " }))).toMatch(/nombre/);
    expect(check(form({ rows: [{ variantId: "polo", quantity: "1" }, { variantId: "", quantity: "1" }] }))).toMatch(/al menos 2/);
    expect(check(form({ rows: [{ variantId: "polo", quantity: "1" }, { variantId: "polo", quantity: "1" }] }))).toMatch(/No repitas/);
    expect(check(form({ rows: [{ variantId: "polo", quantity: "0" }, { variantId: "gorra", quantity: "1" }] }))).toMatch(/1 a 99/);
    expect(check(form({ rows: [{ variantId: "polo", quantity: "1.5" }, { variantId: "gorra", quantity: "1" }] }))).toMatch(/1 a 99/);
    expect(check(form({ price: "" }))).toMatch(/precio total/);
    expect(check(form({ price: "0" }))).toMatch(/precio total/);
    expect(check(form({ price: "-4" }))).toMatch(/precio total/);
    expect(check(form({ price: "10.999" }))).toMatch(/2 decimales/);
    expect(check(form({ price: "100000" }))).toMatch(/99999/);
  });
  it("más de 10 productos no se envía", () => {
    const rows = Array.from({ length: 11 }, (_, i) => ({ variantId: `v${i}`, quantity: "1" }));
    expect(check(form({ rows }))).toMatch(/máximo 10/);
  });
  it("«con límites»: un céntimo bajo el mínimo avisa con el mínimo; en «con aprobación» no hay mínimo", () => {
    expect(check(form({ price: "112.49" }), "limites")).toBe(
      "El precio mínimo para tus packs es S/ 112.50 (el negocio permite hasta 10% bajo el precio live).",
    );
    expect(check(form({ price: "1" }), "aprobacion")).toBeNull();
  });
});

describe("textos", () => {
  it("el mensaje de cada modo y las etiquetas de estado son los del mockup", () => {
    expect(MODE_TEXT.negocio(10)).toBe("El negocio arma los packs; tú los vendes con tu link.");
    expect(MODE_TEXT.aprobacion(10)).toBe("Los packs que armes esperan la aprobación del negocio.");
    expect(MODE_TEXT.limites(15)).toBe("Se publican solos si no bajan más de 15% del precio live.");
    expect(Object.values(STATE_BADGE).map((s) => s.label)).toEqual([
      "● PUBLICADO",
      "● PAUSADO",
      "● ESPERANDO APROBACIÓN",
      "● NO APROBADO",
    ]);
  });
});
