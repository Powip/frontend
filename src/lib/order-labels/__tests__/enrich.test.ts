import type { useAuth } from "@/contexts/AuthContext";
import { enrichLabelOrder } from "@/lib/order-labels/enrich";
import { orderNumberFromLabelCode } from "@/lib/pickingLabelCode";
import { COMPANY, LANDING, ORD_158663, ORD_158962, renderOrder } from "./fixtures";

type SessionCompany = NonNullable<NonNullable<ReturnType<typeof useAuth>["auth"]>["company"]>;

it("tienda con logo: nombre y logo de la tienda, datos de la empresa y QR público sin token", () => {
  const o = enrichLabelOrder(ORD_158663, COMPANY, LANDING);
  expect(o.tienda).toEqual({ nombre: "KUNCA", logo_url: "https://cdn.test/kunca.png" });
  expect(o.empresa).toEqual({ razon: "Corporacion Aranni SAC", ruc: "20XXXXXXXXX", direccion: "Jr. Iquique 807 - Breña", telefono: "+51 947 424 006", logo_url: null });
  expect(o.qr_url).toBe("https://powip.lat/rastreo/ORD-158663");
  expect(o.qr_url).not.toContain("?");
  expect(o.montos).toBe(ORD_158663.montos); // no copia ni recalcula montos
  expect(o.numero).toBe("ORD-158663"); // el resto del pedido pasa tal cual
});
it("tienda sin logo deja logo_url null (la cadena la resuelve el renderer)", () => {
  expect(enrichLabelOrder(ORD_158962, { ...COMPANY, logoUrl: "https://cdn.test/empresa.png" }, LANDING).tienda).toEqual({ nombre: "Kunca COD - web", logo_url: null });
});
it("el logo de la empresa llega en `empresa` aunque la tienda tenga el suyo", () => {
  const o = enrichLabelOrder(ORD_158663, { ...COMPANY, logoUrl: "https://cdn.test/empresa.png" }, LANDING);
  expect(o.tienda.logo_url).toBe("https://cdn.test/kunca.png");
  expect(o.empresa.logo_url).toBe("https://cdn.test/empresa.png");
});
it("tienda desconocida o sin store_id: la razón social hace de tienda", () => {
  for (const store_id of ["s-borrada", null]) {
    expect(enrichLabelOrder({ ...ORD_158663, store_id }, COMPANY, LANDING).tienda).toEqual({ nombre: "Corporacion Aranni SAC", logo_url: null });
  }
  expect(enrichLabelOrder(ORD_158663, { name: "ACME" }, LANDING).empresa).toEqual({ razon: "ACME", ruc: null, direccion: null, telefono: null, logo_url: null });
});
it("sesión sin tiendas o con lista vacía: razón social como tienda, sin «undefined»", () => {
  for (const stores of [undefined, []]) {
    const o = enrichLabelOrder(ORD_158663, { name: "ACME", stores }, LANDING);
    expect(o.tienda).toEqual({ nombre: "ACME", logo_url: null });
    expect(JSON.stringify(o)).not.toContain("undefined");
  }
});
it("textos vacíos o en blanco pasan a null y los nombres se recortan", () => {
  const company = {
    name: "  ACME SAC  ", cuit: "  ", billingAddress: "", phone: "\t", logoUrl: "   ",
    stores: [{ id: "s-kunca", name: "  KUNCA  ", logo_url: "  " }],
  };
  const o = enrichLabelOrder(ORD_158663, company, LANDING);
  expect(o.tienda).toEqual({ nombre: "KUNCA", logo_url: null });
  expect(o.empresa).toEqual({ razon: "ACME SAC", ruc: null, direccion: null, telefono: null, logo_url: null });
  // tienda encontrada pero con nombre en blanco: la razón social pone el nombre; el logo es el de la tienda
  const sinNombre = { ...company, stores: [{ id: "s-kunca", name: "   ", logo_url: " https://cdn.test/kunca.png " }] };
  expect(enrichLabelOrder(ORD_158663, sinNombre, LANDING).tienda).toEqual({ nombre: "ACME SAC", logo_url: "https://cdn.test/kunca.png" });
});
it("logo_url null de la tienda (como lo manda ms-company) queda en null", () => {
  const company = { ...COMPANY, stores: [{ id: "s-kunca", name: "KUNCA", logo_url: null }] };
  expect(enrichLabelOrder(ORD_158663, company, LANDING).tienda).toEqual({ nombre: "KUNCA", logo_url: null });
});
it("sin landing no arma un QR relativo; la barra final no se duplica", () => {
  expect(enrichLabelOrder(ORD_158663, COMPANY, "").qr_url).toBe("");
  expect(enrichLabelOrder(ORD_158663, COMPANY, "   ").qr_url).toBe("");
  expect(enrichLabelOrder(ORD_158663, COMPANY, undefined as unknown as string).qr_url).toBe("");
  expect(enrichLabelOrder(ORD_158663, COMPANY, "https://powip.lat/").qr_url).toBe("https://powip.lat/rastreo/ORD-158663");
  expect(enrichLabelOrder(ORD_158663, COMPANY, "  https://powip.lat//  ").qr_url).toBe("https://powip.lat/rastreo/ORD-158663");
});
it("sin número de pedido no hay QR (apuntaría a /rastreo/ vacío)", () => {
  expect(enrichLabelOrder({ ...ORD_158663, numero: "  " }, COMPANY, LANDING).qr_url).toBe("");
});
it("el número va codificado en el QR y sin el token ?t= de seguimiento", () => {
  const o = enrichLabelOrder({ ...ORD_158663, numero: "ORD 15/8?x" }, COMPANY, LANDING);
  expect(o.qr_url).toBe("https://powip.lat/rastreo/ORD%2015%2F8%3Fx");
});
it("el escáner del picking en el celular lee el número de pedido del QR", () => {
  expect(orderNumberFromLabelCode(renderOrder(ORD_158663).qr_url)).toBe("ORD-158663");
  expect(orderNumberFromLabelCode(renderOrder({ ...ORD_158663, numero: "ORD 15/8" }).qr_url)).toBe("ORD 15/8");
});
it("la empresa de la sesión (auth.company) se pasa sin cast", () => {
  const session: SessionCompany = {
    id: "c1", name: "ACME SAC", cuit: "20123456789", billingAddress: "Av. Lima 1", phone: "999", logoUrl: "https://cdn.test/acme.png",
    stores: [{ id: "s-kunca", name: "KUNCA", logo_url: "https://cdn.test/kunca.png" }],
  };
  const o = enrichLabelOrder(ORD_158663, session, LANDING);
  expect(o.tienda).toEqual({ nombre: "KUNCA", logo_url: "https://cdn.test/kunca.png" });
  expect(o.empresa).toEqual({ razon: "ACME SAC", ruc: "20123456789", direccion: "Av. Lima 1", telefono: "999", logo_url: "https://cdn.test/acme.png" });
});
it("no modifica el pedido ni la sesión que recibe", () => {
  const order = JSON.parse(JSON.stringify(ORD_158663));
  const company = JSON.parse(JSON.stringify(COMPANY));
  enrichLabelOrder(order, company, LANDING);
  expect(order).toEqual(ORD_158663);
  expect(company).toEqual(COMPANY);
});
