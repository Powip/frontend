import {
  chooseAttributeKeys,
  chooseChoice,
  chooseComplete,
  chooseHint,
  chooseOptionFor,
  chooseValueAvailable,
  emptyChooseUnits,
  setChooseValue,
} from "../livePackChoose";
import type { LivePackChooseSlot } from "../types";

// Punto 15: el comprador elige color y talla de cada prenda del pack «a elegir»; se manda el `packChoice` de siempre.
const opt = (variantId: string, Color: string, Talla: string, availableStock: number) => ({
  variantId,
  sku: variantId,
  attributes: { Talla, Color },
  label: `${Color} / ${Talla}`,
  availableStock,
});
const slot: LivePackChooseSlot = {
  slot: 1,
  quantity: 2,
  name: "Polo Aura",
  options: [opt("bl-s", "Blanco", "S", 3), opt("bl-m", "Blanco", "M", 4), opt("bl-l", "Blanco", "L", 0), opt("ng-s", "Negro", "S", 1)],
};

test("color goes before size even if the server lists size first", () => {
  expect(chooseAttributeKeys(slot)).toEqual(["Color", "Talla"]);
});

test("one empty pick per garment of the pack", () => {
  expect(emptyChooseUnits([slot])).toEqual({ 1: [{}, {}] });
});

test("the garment resolves to a variant only when every attribute is chosen", () => {
  expect(chooseOptionFor(slot, { Color: "Blanco" })).toBeNull();
  expect(chooseOptionFor(slot, { Color: "Blanco", Talla: "M" })?.variantId).toBe("bl-m");
  expect(chooseOptionFor(slot, { Color: "Negro", Talla: "M" })).toBeNull();
});

test("a color without stock in any size is disabled; a size without stock for the chosen color is disabled", () => {
  const units = emptyChooseUnits([slot]);
  expect(chooseValueAvailable(slot, units, 0, "Color", "Blanco")).toBe(true);
  const white = setChooseValue(slot, units, 0, "Color", "Blanco");
  expect(chooseValueAvailable(slot, white, 0, "Talla", "L")).toBe(false);
  expect(chooseValueAvailable(slot, white, 0, "Talla", "M")).toBe(true);
  const black = setChooseValue(slot, units, 0, "Color", "Negro");
  expect(chooseValueAvailable(slot, black, 0, "Talla", "M")).toBe(false);
});

test("the same variant cannot be picked in more units than it has stock", () => {
  let units = emptyChooseUnits([slot]);
  units = setChooseValue(slot, units, 0, "Color", "Negro");
  units = setChooseValue(slot, units, 0, "Talla", "S");
  units = setChooseValue(slot, units, 1, "Color", "Negro");
  // Negro S tiene 1 y la prenda 1 ya lo tomó.
  expect(chooseValueAvailable(slot, units, 1, "Talla", "S")).toBe(false);
  expect(chooseValueAvailable(slot, units, 0, "Talla", "S")).toBe(true);
});

test("changing the color clears the size that no longer fits", () => {
  let units = setChooseValue(slot, emptyChooseUnits([slot]), 0, "Color", "Blanco");
  units = setChooseValue(slot, units, 0, "Talla", "M");
  units = setChooseValue(slot, units, 0, "Color", "Negro");
  expect(units[1][0]).toEqual({ Color: "Negro" });
});

test("complete and packChoice: one entry per variant with its units, summing the slot quantity", () => {
  let units = emptyChooseUnits([slot]);
  expect(chooseComplete([slot], units)).toBe(false);
  units = setChooseValue(slot, units, 0, "Color", "Blanco");
  units = setChooseValue(slot, units, 0, "Talla", "S");
  units = setChooseValue(slot, units, 1, "Color", "Blanco");
  units = setChooseValue(slot, units, 1, "Talla", "M");
  expect(chooseComplete([slot], units)).toBe(true);
  expect(chooseChoice([slot], units)).toEqual([
    { slot: 1, variantId: "bl-s", quantity: 1 },
    { slot: 1, variantId: "bl-m", quantity: 1 },
  ]);
  units = setChooseValue(slot, units, 1, "Talla", "S");
  expect(chooseChoice([slot], units)).toEqual([{ slot: 1, variantId: "bl-s", quantity: 2 }]);
});

test("the button says what is missing", () => {
  const units = emptyChooseUnits([slot]);
  expect(chooseHint([slot], units)).toBe("Elige color y talla de la prenda 1");
  let next = setChooseValue(slot, units, 0, "Color", "Blanco");
  next = setChooseValue(slot, next, 0, "Talla", "S");
  expect(chooseHint([slot], next)).toBe("Elige color y talla de la prenda 2");
  next = setChooseValue(slot, next, 1, "Color", "Blanco");
  next = setChooseValue(slot, next, 1, "Talla", "M");
  expect(chooseHint([slot], next)).toBe("");
  expect(chooseHint([{ ...slot, quantity: 1 }], emptyChooseUnits([{ ...slot, quantity: 1 }]))).toBe("Elige color y talla");
});
