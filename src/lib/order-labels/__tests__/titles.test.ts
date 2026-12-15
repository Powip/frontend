import { DEFAULT_TITLES, labelTitle } from "@/lib/order-labels/titles";
import { DATA_FIELD_KEYS, DATA_FIELD_NAMES } from "@/lib/order-labels/dataFields";

it("datos para campos propios en el orden de contratos §4, sin «clave»", () => {
  expect(DATA_FIELD_KEYS).toHaveLength(26);
  expect(DATA_FIELD_KEYS.slice(0, 3)).toEqual(["numero", "fecha", "estado"]);
  expect(DATA_FIELD_KEYS.at(-1)).toBe("nota");
  expect(Object.keys(DATA_FIELD_NAMES)).toEqual([...DATA_FIELD_KEYS]);
  expect(DATA_FIELD_NAMES.codigo_envio).toBe("Código de envío");
  expect(DATA_FIELD_KEYS).not.toContain("clave");
});
it("títulos de contratos §3", () => {
  expect(Object.keys(DEFAULT_TITLES.picking)).toHaveLength(27);
  expect(Object.keys(DEFAULT_TITLES.despacho)).toHaveLength(16);
  expect(DEFAULT_TITLES.picking["cobro.pend"]).toBe("POR COBRAR CONTRA ENTREGA");
  expect(DEFAULT_TITLES.despacho["cobro.pend"]).toBe("COBRAR AL ENTREGAR");
});
it("labelTitle usa el título propio y, si está vacío o en blanco, el de POWIP", () => {
  expect(labelTitle("despacho", { "dest.nombre": "Para" }, "dest.nombre")).toBe("Para");
  expect(labelTitle("despacho", { "dest.nombre": "   " }, "dest.nombre")).toBe("Destinatario");
  expect(labelTitle("picking", undefined, "tot.total")).toBe("Total");
});
it("labelTitle: una clave que no existe da vacío y un título propio no se escapa", () => {
  expect(labelTitle("picking", {}, "no.existe")).toBe("");
  expect(labelTitle("despacho", undefined, "ident.numero")).toBe("Pedido");
  expect(labelTitle("despacho", { "ident.numero": "  Orden <1> " }, "ident.numero")).toBe("Orden <1>");
  expect(labelTitle("picking", { constructor: "x" }, "toString")).toBe("");
});
