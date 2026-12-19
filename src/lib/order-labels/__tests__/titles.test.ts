import { DEFAULT_TITLES, labelTitle } from "@/lib/order-labels/titles";
import { DATA_FIELD_KEYS, DATA_FIELD_NAMES } from "@/lib/order-labels/dataFields";

it("datos para campos propios en el orden de contratos §4, sin «clave»", () => {
  expect(DATA_FIELD_KEYS).toHaveLength(29);
  expect(DATA_FIELD_KEYS.slice(0, 3)).toEqual(["numero", "fecha", "entrega"]);
  expect(DATA_FIELD_KEYS.at(-1)).toBe("asesora");
  expect(Object.keys(DATA_FIELD_NAMES)).toEqual([...DATA_FIELD_KEYS]);
  expect(DATA_FIELD_NAMES.codigo_envio).toBe("Código de envío");
  expect(DATA_FIELD_KEYS).not.toContain("clave");
});
it("datos de la adenda de la auditoría: entrega después de fecha y referencia después de direccion (= DATA_FIELD_KEYS de ms-courier)", () => {
  expect([...DATA_FIELD_KEYS]).toEqual([
    "numero", "fecha", "entrega", "estado", "tienda", "canal", "cliente", "telefono", "dni", "direccion", "referencia",
    "distrito", "provincia", "departamento", "courier", "modalidad", "almacen", "guia", "tracking",
    "oficina", "codigo_envio", "metodo", "total", "adelanto", "cobrar", "items", "unidades", "nota", "asesora",
  ]);
  expect(DATA_FIELD_NAMES.entrega).toBe("Fecha de entrega");
  expect(DATA_FIELD_NAMES.referencia).toBe("Referencia de la dirección");
});
it("títulos de contratos §3", () => {
  expect(Object.keys(DEFAULT_TITLES.picking)).toHaveLength(29);
  expect(Object.keys(DEFAULT_TITLES.despacho)).toHaveLength(17);
  expect(DEFAULT_TITLES.picking["cobro.pend"]).toBe("POR COBRAR CONTRA ENTREGA");
  expect(DEFAULT_TITLES.despacho["cobro.pend"]).toBe("COBRAR AL ENTREGAR");
});
it("títulos de la adenda de la auditoría, en el orden de LABEL_TITLE_KEYS de ms-courier (el editor los lista en ese orden)", () => {
  expect(Object.keys(DEFAULT_TITLES.picking)).toEqual([
    "ident.fecha", "ident.entrega",
    "cobro.pend", "cobro.paid", "cobro.metodo", "cobro.adelanto",
    "cliente.nombre", "cliente.telefono", "cliente.dni", "cliente.dir", "cliente.agencia", "cliente.referencia", "cliente.canal",
    "envio.courier", "envio.almacen", "envio.tracking", "envio.oficina", "envio.codigo", "envio.clave",
    "prod.titulo", "prod.resumen",
    "tot.sub", "tot.desc", "tot.envio", "tot.igv", "tot.total", "tot.adelanto", "tot.cobrar",
    "nota.nota",
  ]);
  expect(Object.keys(DEFAULT_TITLES.despacho)).toEqual([
    "rem.tag",
    "cour.courier", "cour.zona", "cour.oficina", "cour.codigo", "cour.clave",
    "dest.nombre", "dest.dni", "dest.telefono", "dest.agencia", "dest.referencia",
    "cobro.pend", "cobro.paid",
    "ident.numero", "ident.guia", "ident.tracking",
    "pie.powip",
  ]);
  expect([DEFAULT_TITLES.picking["ident.entrega"], DEFAULT_TITLES.picking["cliente.referencia"], DEFAULT_TITLES.despacho["dest.referencia"]]).toEqual(["Entrega", "Ref", "Ref"]);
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
