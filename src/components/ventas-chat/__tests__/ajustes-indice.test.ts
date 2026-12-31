import { ajustesIndice } from "../AjustesMapa";

function page(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.appendChild(root);
  return root;
}

describe("ajustesIndice («Ir a:» de Ajustes)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("una tarjeta con dos títulos da un solo botón y todas las claves son distintas", () => {
    const root = page(`
      <section><h2>Reparto</h2><h2>Colas</h2></section>
      <section><h2>Horario</h2></section>
      <section><h2>Pau</h2><div><h2>Modo</h2></div></section>
    `);
    const items = ajustesIndice(root);
    expect(items.map((i) => i.label)).toEqual(["Reparto", "Horario", "Pau"]);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it("al aparecer tarjetas nuevas no repite anclas ya dadas ni pierde tarjetas", () => {
    const root = page(`<section><h2>A</h2></section><section><h2>C</h2></section>`);
    const first = ajustesIndice(root);
    const extra = document.createElement("section");
    extra.innerHTML = "<h2>B</h2>";
    root.insertBefore(extra, root.children[1]);
    const second = ajustesIndice(root);
    expect(second.map((i) => i.label)).toEqual(["A", "B", "C"]);
    expect(new Set(second.map((i) => i.id)).size).toBe(3);
    // Las tarjetas que ya tenían ancla la conservan.
    expect(second[0].id).toBe(first[0].id);
    expect(second[2].id).toBe(first[1].id);
  });

  it("dos tarjetas con el mismo id en el HTML: la segunda recibe otro", () => {
    const root = page(`<section id="x"><h2>Uno</h2></section><section id="x"><h2>Dos</h2></section>`);
    const items = ajustesIndice(root);
    expect(items.map((i) => i.label)).toEqual(["Uno", "Dos"]);
    expect(items[0].id).toBe("x");
    expect(items[1].id).not.toBe("x");
  });
});
