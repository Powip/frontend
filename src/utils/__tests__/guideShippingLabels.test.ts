import type { OrderDetail, ShippingGuide } from "@/components/modals/GuideDetailsModal";
import { buildGuideShippingLabelsDocument } from "@/utils/guideShippingLabels";

const company = {
  name: "Corporacion Aranni SAC",
  cuit: "20111111111",
  logoUrl: "",
  billingAddress: "Jr. Iquique 807 - Breña",
  phone: "+51 947 424 006",
  stores: [{ id: "s-kunca", name: "KUNCA" }],
};
const guide = { id: "g1", guideNumber: "GE-202611-02552", storeId: "s-kunca", courierName: "Shalom", orderIds: ["o1"] } as unknown as ShippingGuide;
const order = (over: Partial<OrderDetail> = {}) => ({
  id: "o1", orderNumber: "ORD-158663", status: "PREPARADO", grandTotal: 199, payments: [], items: [],
  customer: { fullName: "María Quispe", phoneNumber: "984111222", dni: "70123456", address: "Jr. Cliente 123" },
  delivery: { type: "AGENCY", department: "Ica", province: "Nazca", district: "Marcona", address: "Jr. Cliente 123", agency: "Shalom Nazca" },
  shippingOffice: "Shalom Nazca", ...over,
}) as unknown as OrderDetail;
const build = (o = order()) => new DOMParser().parseFromString(
  buildGuideShippingLabelsDocument({
    guide,
    entries: [{ order: o, qrDataUrl: "", barcodeDataUrl: "" }],
    company,
    zonaLabel: "Provincias",
    courierSubtitle: "Entrega a provincia",
  }),
  "text/html",
);

it("remitente con la marca de la tienda de la guía, iniciales y sin la «C» de la empresa", () => {
  const doc = build();
  expect(doc.querySelector(".lc-company-name")!.textContent).toBe("KUNCA");
  expect(doc.querySelector(".lc-logo")!.textContent!.trim()).toBe("K");
  expect(doc.querySelector(".lc-company-meta")!.textContent).toBe("Jr. Iquique 807 - Breña · +51 947 424 006");
});

it("la agencia aparece una sola vez y nunca «Shalom Shalom»", () => {
  const text = build().body.textContent!;
  expect(text.match(/Shalom Nazca/g)).toHaveLength(1);
  expect(text).toContain("Agencia: Shalom Nazca");
  expect(text).not.toContain("Shalom Shalom");
  expect(text).not.toContain("Jr. Cliente 123");
});

it("pedido viejo sin delivery: agencia desde la oficina, sin anteponer el courier", () => {
  const text = build(order({
    delivery: undefined,
    customer: { fullName: "X", phoneNumber: "1", district: "Marcona", province: "Nazca", city: "Ica" },
  } as Partial<OrderDetail>)).body.textContent!;
  expect(text).toContain("Agencia: Shalom Nazca");
  expect(text).not.toContain("Shalom Shalom");
});

it("ubicación en orden Distrito · Provincia · Departamento", () => {
  expect(build().querySelector(".lc-dest-location")!.textContent).toBe("Marcona · Nazca · Ica");
});

it("a domicilio muestra la dirección y no la agencia", () => {
  const text = build(order({
    delivery: { type: "HOME", department: "Lima", province: "Lima", district: "Surco", address: "Av. Caminos del Inca 1250", agency: null },
    shippingOffice: null,
  } as unknown as Partial<OrderDetail>)).body.textContent!;
  expect(text).toContain("Av. Caminos del Inca 1250");
  expect(text).not.toContain("Agencia:");
});

// FEAT-40 auditoría #78 — el rótulo de guía no imprime DNI ni teléfono vacíos con «—».
describe("DNI y teléfono del destinatario", () => {
  const customer = (over: Record<string, unknown>) =>
    ({ customer: { fullName: "María Quispe", address: "Jr. Cliente 123", ...over } }) as unknown as Partial<OrderDetail>;
  const fields = (doc: Document) => doc.querySelector(".lc-dest-fields");

  it("con los dos imprime DNI y Teléfono con sus valores", () => {
    const doc = build();
    expect(fields(doc)!.textContent).toContain("DNI");
    expect(fields(doc)!.textContent).toContain("Teléfono");
    expect([...doc.querySelectorAll(".lc-dest-values span")].map((n) => n.textContent)).toEqual(["70123456", "984111222"]);
  });

  it("sin ninguno no imprime el bloque ni «—»", () => {
    const doc = build(order(customer({ dni: "", phoneNumber: undefined })));
    expect(fields(doc)).toBeNull();
    expect(doc.body.textContent).not.toMatch(/DNI|Teléfono|—/);
  });

  it("sin DNI imprime solo el teléfono", () => {
    const doc = build(order(customer({ dni: "  ", phoneNumber: "984111222" })));
    expect(fields(doc)!.textContent).toContain("Teléfono");
    expect(fields(doc)!.textContent).not.toContain("DNI");
    expect([...doc.querySelectorAll(".lc-dest-values span")].map((n) => n.textContent)).toEqual(["984111222"]);
    expect(doc.body.textContent).not.toContain("—");
  });

  it("sin teléfono imprime solo el DNI", () => {
    const doc = build(order(customer({ dni: "70123456", phoneNumber: "-" })));
    expect(fields(doc)!.textContent).toContain("DNI");
    expect(fields(doc)!.textContent).not.toContain("Teléfono");
    expect([...doc.querySelectorAll(".lc-dest-values span")].map((n) => n.textContent)).toEqual(["70123456"]);
  });
});
