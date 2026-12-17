import { isBlockVisible, isFieldVisible } from "@/lib/order-labels/visibility";
import { defaultTemplate, setBlock, withConfig } from "./fixtures";

// Doc §7.4: campoVisible = required[bloque] lo incluye → true; si no, bloque on y fields[campo] === true.
const picking = defaultTemplate("picking");

it("campo: sigue al bloque y a su propio interruptor", () => {
  expect(isFieldVisible(picking, "ident", "qr")).toBe(true);
  expect(isFieldVisible(picking, "cliente", "dni")).toBe(false); // campo apagado
  expect(isFieldVisible(setBlock(picking, "ident", { on: false }), "ident", "qr")).toBe(false); // bloque apagado
});
it("campo obligatorio (required) se ve aunque el bloque o el campo estén apagados", () => {
  const base = defaultTemplate("despacho");
  const t = withConfig(setBlock(setBlock(base, "cobro", { on: false }), "cour", { on: false }), { required: { cobro: ["monto"], cour: ["clave"] } });
  expect(isFieldVisible(t, "cobro", "monto")).toBe(true);
  expect(isFieldVisible(t, "cour", "clave")).toBe(true);
  expect(isFieldVisible(t, "cobro", "metodo")).toBe(false); // lo obligatorio es solo lo listado
});
it("bloque o campo inexistente = apagado; no rompe con claves raras", () => {
  expect(isFieldVisible(picking, "no-existe", "qr")).toBe(false);
  expect(isFieldVisible(picking, "ident", "no-existe")).toBe(false);
  expect(isFieldVisible(picking, "constructor", "toString")).toBe(false);
  expect(isFieldVisible(picking, "ident", "__proto__")).toBe(false);
  expect(isFieldVisible(withConfig(picking, { required: { ident: ["numero"] } }), "constructor", "numero")).toBe(false);
});
it("config desfasada (sin required o sin fields) no lanza", () => {
  const sinRequired = { ...picking, config: { ...picking.config, required: undefined as unknown as Record<string, string[]> } };
  expect(isFieldVisible(sinRequired, "ident", "qr")).toBe(true);
  const sinFields = withConfig(picking, { blocks: [{ id: "ident", on: true, fields: undefined as unknown as Record<string, boolean> }] });
  expect(isFieldVisible(sinFields, "ident", "qr")).toBe(false);
});
it("bloque: encendido, o apagado con al menos un campo obligatorio", () => {
  expect(isBlockVisible(picking, "ident")).toBe(true);
  expect(isBlockVisible(setBlock(picking, "ident", { on: false }), "ident")).toBe(false);
  expect(isBlockVisible(withConfig(setBlock(picking, "ident", { on: false }), { required: { ident: ["numero"] } }), "ident")).toBe(true);
  expect(isBlockVisible(withConfig(setBlock(picking, "ident", { on: false }), { required: { ident: [] } }), "ident")).toBe(false);
  expect(isBlockVisible(picking, "no-existe")).toBe(false);
  expect(isBlockVisible(picking, "constructor")).toBe(false);
});
it("bloque que la plantilla no trae = no visible, aunque figure en required (mockup blkOn)", () => {
  expect(isBlockVisible(withConfig(picking, { required: { "no-existe": ["x"] } }), "no-existe")).toBe(false);
  const sinIdent = withConfig(picking, { blocks: picking.config.blocks.filter((b) => b.id !== "ident"), required: { ident: ["numero"] } });
  expect(isBlockVisible(sinIdent, "ident")).toBe(false);
});
