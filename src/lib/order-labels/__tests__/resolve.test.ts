import { idKey, resolveTemplate } from "@/lib/order-labels/resolve";
import { ORD_155373, ORD_158663, defaultTemplate, shalomVariant, templatesResponse } from "./fixtures";

const shalom = shalomVariant();
const data = templatesResponse({ despacho: { general: defaultTemplate("despacho"), variants: [shalom] } });

describe("resolveTemplate (FEAT-40 F2, contratos §8)", () => {
  it("picking siempre usa la plantilla de picking", () => {
    expect(resolveTemplate("picking", ORD_158663, data)).toBe(data.picking);
    expect(resolveTemplate("picking", { courier_id: null, courier: null }, data)).toBe(data.picking);
  });

  it("variante por courier_id", () => {
    expect(resolveTemplate("despacho", ORD_158663, data)).toBe(shalom);
  });

  it("sin courier_id, por nombre normalizado («SHALOM », «Shalom Courier»)", () => {
    for (const courier of ["SHALOM ", "Shalom Courier", "shalom_courier"]) {
      expect(resolveTemplate("despacho", { courier_id: null, courier }, data)).toBe(shalom);
    }
  });

  it("courier sin variante, sin courier o con courier borrado → General (doc §10.3)", () => {
    expect(resolveTemplate("despacho", ORD_155373, data)).toBe(data.despacho.general);
    expect(resolveTemplate("despacho", { courier_id: null, courier: null }, data)).toBe(data.despacho.general);
    expect(resolveTemplate("despacho", { courier_id: "cour-borrado", courier: "Shalom" }, data)).toBe(data.despacho.general);
  });

  it("nombre que coincide con dos couriers activos → General", () => {
    const twice = { ...data, couriers: [...data.couriers, { id: "cour-shalom-2", name: "Shalom" }] };
    expect(resolveTemplate("despacho", { courier_id: null, courier: "Shalom" }, twice)).toBe(twice.despacho.general);
  });

  it("con courier_id no se prueba el nombre: id sin variante → General aunque el nombre tenga una", () => {
    expect(resolveTemplate("despacho", { courier_id: "cour-indriver", courier: "Shalom" }, data)).toBe(data.despacho.general);
  });

  it("el id se compara sin distinguir mayúsculas ni espacios en los bordes", () => {
    expect(resolveTemplate("despacho", { courier_id: " COUR-SHALOM ", courier: null }, data)).toBe(shalom);
    const upperVariant = shalomVariant({ courier_id: "COUR-SHALOM" });
    const upper = templatesResponse({ despacho: { general: defaultTemplate("despacho"), variants: [upperVariant] } });
    expect(resolveTemplate("despacho", ORD_158663, upper)).toBe(upperVariant);
  });

  it("courier_id vacío cuenta como ausente: se busca por nombre", () => {
    expect(resolveTemplate("despacho", { courier_id: "", courier: "Shalom" }, data)).toBe(shalom);
    expect(resolveTemplate("despacho", { courier_id: "  ", courier: null }, data)).toBe(data.despacho.general);
  });

  it("una variante cuyo courier no está entre los activos de la respuesta no se usa", () => {
    const stale = templatesResponse({
      despacho: { general: defaultTemplate("despacho"), variants: [shalom] },
      couriers: [{ id: "cour-indriver", name: "Indriver 1" }],
    });
    expect(resolveTemplate("despacho", ORD_158663, stale)).toBe(stale.despacho.general);
    expect(resolveTemplate("despacho", { courier_id: null, courier: "Shalom" }, stale)).toBe(stale.despacho.general);
  });

  it("una variante sin courier_id no es una variante: no se usa como General de nadie", () => {
    const rogue = defaultTemplate("despacho", { id: "tpl-rogue", courier_id: null, is_default: false });
    const rogueData = templatesResponse({ despacho: { general: defaultTemplate("despacho"), variants: [rogue] } });
    expect(resolveTemplate("despacho", { courier_id: null, courier: null }, rogueData)).toBe(rogueData.despacho.general);
    expect(resolveTemplate("despacho", ORD_158663, rogueData)).toBe(rogueData.despacho.general);
  });

  it("sin variantes ni couriers: General", () => {
    const empty = templatesResponse({ couriers: [] });
    expect(resolveTemplate("despacho", ORD_158663, empty)).toBe(empty.despacho.general);
    expect(resolveTemplate("despacho", { courier_id: null, courier: "Shalom" }, empty)).toBe(empty.despacho.general);
  });

  it("un courier activo con nombre vacío no atrapa a los pedidos sin courier", () => {
    const blank = templatesResponse({
      despacho: { general: defaultTemplate("despacho"), variants: [shalom] },
      couriers: [{ id: "cour-shalom", name: "  " }],
    });
    expect(resolveTemplate("despacho", { courier_id: null, courier: null }, blank)).toBe(blank.despacho.general);
    expect(resolveTemplate("despacho", { courier_id: null, courier: " " }, blank)).toBe(blank.despacho.general);
  });
});

describe("idKey (FEAT-40 F2; la comparten el modal y la carga de F5)", () => {
  it("compara ids sin mayúsculas ni espacios en los bordes; vacío, null o undefined = sin id", () => {
    expect(idKey("  AB-1c ")).toBe("ab-1c");
    expect(idKey("")).toBe("");
    expect(idKey(null)).toBe("");
    expect(idKey(undefined)).toBe("");
  });
});
