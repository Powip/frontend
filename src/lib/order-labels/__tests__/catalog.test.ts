import { LABEL_BLOCK_CATALOG } from "@/lib/order-labels/catalog";

const keys = (tipo: "picking" | "despacho", block: string) => LABEL_BLOCK_CATALOG[tipo][block].fields.map((f) => f.key);
const name = (tipo: "picking" | "despacho", block: string, key: string) => LABEL_BLOCK_CATALOG[tipo][block].fields.find((f) => f.key === key)?.name;

// Adenda de la auditoría, punto 4: mismo orden que LABEL_CATALOG de ms-courier (`label-defaults.ts`).
it("picking: «Entrega programada» después de la fecha y «Referencia» después de la dirección", () => {
  expect(keys("picking", "ident")).toEqual(["qr", "barras", "numero", "fecha", "entrega", "estado"]);
  expect(keys("picking", "cliente")).toEqual(["nombre", "telefono", "dni", "direccion", "referencia", "ubicacion", "canal"]);
  expect(name("picking", "ident", "entrega")).toBe("Entrega programada");
  expect(name("picking", "cliente", "referencia")).toBe("Referencia");
});
it("despacho: «Referencia» del destinatario después de la dirección", () => {
  expect(keys("despacho", "dest")).toEqual(["nombre", "dni", "telefono", "direccion", "referencia", "ubicacion"]);
  expect(name("despacho", "dest", "referencia")).toBe("Referencia");
});
