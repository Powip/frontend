import { attributeTexts, foldText, matchesSearch, searchTokens } from "../productSearch";

const ipad = ['IPAD AIR 11" M4', "SKU-IPAD-11-128-PUR", "Apple", ...attributeTexts({ Capacidad: "128 GB", Color: "Purple" })];

describe("productSearch", () => {
  it("quita tildes y mayúsculas", () => {
    expect(foldText("Árbol ÑANDÚ")).toBe("arbol nandu");
  });

  it("separa palabras sin repetir", () => {
    expect(searchTokens("  iPad  AIR 11 128 ipad ")).toEqual(["ipad", "air", "11", "128"]);
    expect(searchTokens("")).toEqual([]);
    expect(searchTokens(null)).toEqual([]);
  });

  it("«ipad air 11 128» encuentra la variante de 128 GB (caso del cliente)", () => {
    expect(matchesSearch("ipad air 11", ipad)).toBe(true);
    expect(matchesSearch("ipad air 11 128", ipad)).toBe(true);
  });

  it("«128» y «ipad 128» encuentran por atributo; el orden no importa", () => {
    expect(matchesSearch("128", ipad)).toBe(true);
    expect(matchesSearch("ipad 128", ipad)).toBe(true);
    expect(matchesSearch("128 purple ipad", ipad)).toBe(true);
    expect(matchesSearch("apple 128 air", ipad)).toBe(true);
  });

  it("todas las palabras deben estar: una que falte descarta", () => {
    expect(matchesSearch("ipad air 11 256", ipad)).toBe(false);
    expect(matchesSearch("ipad samsung", ipad)).toBe(false);
  });

  it("ignora tildes y mayúsculas en ambos lados", () => {
    expect(matchesSearch("CAMISÓN", ["camison rojo"])).toBe(true);
    expect(matchesSearch("camison", ["CAMISÓN rojo"])).toBe(true);
  });

  it("búsqueda vacía coincide con todo; campos vacíos o nulos no rompen", () => {
    expect(matchesSearch("", ipad)).toBe(true);
    expect(matchesSearch("   ", [])).toBe(true);
    expect(matchesSearch("polo", [null, undefined, "", "Polo azul"])).toBe(true);
    expect(matchesSearch("polo", [null, undefined])).toBe(false);
  });

  it("una palabra no se arma uniendo el final de un campo con el inicio de otro", () => {
    expect(matchesSearch("apolo", ["ipa", "polo"])).toBe(false);
  });

  it("números también cuentan como texto", () => {
    expect(matchesSearch("12", [128, "Funda"])).toBe(true);
  });
});
