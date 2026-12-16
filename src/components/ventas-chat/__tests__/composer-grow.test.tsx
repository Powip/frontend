import { COMPOSER_MAX, COMPOSER_MIN, growComposer } from "../ChatPanel";

/** v16 cap. 14: la caja de texto del chat crece al escribir, entre 84 y 240 px. */
function box(scrollHeight: number) {
  const el = document.createElement("textarea");
  Object.defineProperty(el, "scrollHeight", { value: scrollHeight, configurable: true });
  return el;
}

describe("growComposer", () => {
  it("vacía o con poco texto queda en el alto mínimo", () => {
    const el = box(20);
    growComposer(el);
    expect(el.style.height).toBe(`${COMPOSER_MIN}px`);
    expect(COMPOSER_MIN).toBe(84);
  });

  it("crece con el texto", () => {
    const el = box(150);
    growComposer(el);
    expect(el.style.height).toBe("150px");
  });

  it("no pasa del alto máximo (después hace scroll)", () => {
    const el = box(900);
    growComposer(el);
    expect(el.style.height).toBe(`${COMPOSER_MAX}px`);
    expect(COMPOSER_MAX).toBe(240);
  });
});
