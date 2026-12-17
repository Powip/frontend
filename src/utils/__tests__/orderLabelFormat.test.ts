import {
  formatLabelLocation,
  labelAgency,
  labelBrand,
  labelInitials,
  nonZeroTotalsSegments,
  orderLabelStatus,
  printablePaymentMethods,
  printableSku,
  printableText,
} from "@/utils/orderLabelFormat";

const company = {
  name: "Corporacion Aranni SAC",
  cuit: "20111111111",
  logoUrl: "https://cdn.test/logo.png",
  stores: [{ id: "s-kunca", name: "KUNCA" }],
};

describe("labelInitials", () => {
  it.each([
    ["Kunca COD - web", "KC"],
    ["KUNCA", "K"],
    ["  livii   store ", "LS"],
    ["🌸 Flora Shop", "🌸F"],
    ["", "?"],
    [null, "?"],
  ])("%p → %p", (name, expected) => {
    expect(labelInitials(name as string | null)).toBe(expected);
  });
});

describe("labelBrand", () => {
  it("usa la marca de la tienda del pedido y el logo de la empresa", () => {
    expect(labelBrand(company, "s-kunca")).toEqual({
      name: "KUNCA",
      logoUrl: "https://cdn.test/logo.png",
      initials: "K",
      fromStore: true,
      ruc: null,
    });
  });

  it("sin tienda encontrada vuelve a la razón social con RUC", () => {
    expect(labelBrand(company, "otra")).toEqual({
      name: "Corporacion Aranni SAC",
      logoUrl: "https://cdn.test/logo.png",
      initials: "CA",
      fromStore: false,
      ruc: "20111111111",
    });
    expect(labelBrand({ name: "ACME" }, "s-1")).toMatchObject({ name: "ACME", fromStore: false });
  });

  it("sin empresa ni logo devuelve iniciales «?»", () => {
    expect(labelBrand(null, null)).toEqual({
      name: "",
      logoUrl: null,
      initials: "?",
      fromStore: false,
      ruc: null,
    });
    expect(labelBrand({ ...company, logoUrl: "" }, "s-kunca").logoUrl).toBeNull();
  });
});

describe("printableSku", () => {
  it.each([
    ["S/SKU", null],
    [" s/sku ", null],
    ["-", null],
    ["", null],
    [null, null],
    [" ABC-1 ", "ABC-1"],
  ])("%p → %p", (sku, expected) => {
    expect(printableSku(sku)).toBe(expected);
  });
});

describe("formatLabelLocation", () => {
  it("ordena Distrito · Provincia · Departamento y quita repetidos", () => {
    expect(formatLabelLocation({ district: "Marcona", province: "Nazca", department: "Ica" })).toBe("Marcona · Nazca · Ica");
    expect(formatLabelLocation({ district: "Arequipa", province: "Arequipa", department: "Arequipa" })).toBe("Arequipa");
    expect(formatLabelLocation({ district: "Lima", province: "LIMA ", department: "Lima" })).toBe("Lima");
    expect(formatLabelLocation({ district: "Surco", province: "", department: "Lima" })).toBe("Surco · Lima");
    expect(formatLabelLocation({})).toBe("");
  });
});

describe("labelAgency", () => {
  it("devuelve la agencia una sola vez y nunca antepone el courier", () => {
    expect(labelAgency({ type: "AGENCY", agency: "Shalom Andahuaylas" }, "Shalom Andahuaylas")).toBe("Shalom Andahuaylas");
    expect(labelAgency({ type: "AGENCY", agency: " " }, "Of. Centro")).toBe("Of. Centro");
    expect(labelAgency(undefined, "Shalom Nazca")).toBe("Shalom Nazca");
    expect(labelAgency({ type: "HOME", agency: null }, "Of. Centro")).toBeNull();
    expect(labelAgency(undefined, null)).toBeNull();
  });
});

describe("nonZeroTotalsSegments", () => {
  it("omite IGV y Envío en cero (ORD-158663)", () => {
    expect(nonZeroTotalsSegments({ productsTotal: 267, taxTotal: 0, shippingTotal: 0, discountTotal: 68 })).toEqual([
      { label: "Productos", amount: 267, negative: false },
      { label: "Desc", amount: 68, negative: true },
    ]);
    expect(nonZeroTotalsSegments({ productsTotal: 0, taxTotal: 0, shippingTotal: 0, discountTotal: 0 })).toEqual([]);
  });
});

describe("orderLabelStatus", () => {
  it.each([["PENDIENTE", "POR DESPACHAR"], ["PREPARADO", "POR DESPACHAR"], ["ASIGNADO_A_GUIA", "ASIGNADO A GUÍA"], ["EN_ENVIO", "EN ENVÍO"], ["RARO", "RARO"], [null, ""]])(
    "orderLabelStatus(%p) → %p", (code, label) => expect(orderLabelStatus(code)).toBe(label));

  it("conserva el resto del vocabulario de despacho y no confunde un código con una propiedad de Object", () => {
    expect(["LLAMADO", "DESPACHADO", "ENTREGADO", "ANULADO"].map(orderLabelStatus)).toEqual([
      "POR DESPACHAR", "DESPACHADO", "ENTREGADO", "ANULADO",
    ]);
    expect(orderLabelStatus(undefined)).toBe("");
    expect(orderLabelStatus("")).toBe("");
    expect(orderLabelStatus("constructor")).toBe("constructor");
  });
});

describe("printableText (ruta vieja: un campo vacío no imprime su línea)", () => {
  it.each([
    ["  984111222 ", "984111222"],
    ["", ""],
    ["   ", ""],
    ["-", ""],
    ["—", ""],
    [" – ", ""],
    [null, ""],
    [undefined, ""],
    [12345678, "12345678"],
  ])("%p → %p", (value, expected) => {
    expect(printableText(value as string | null | undefined)).toBe(expected);
  });
});

describe("printablePaymentMethods (el «Pago:» no repite contra entrega)", () => {
  it("deja los medios en orden, sin repetidos y sin contra entrega", () => {
    expect(printablePaymentMethods(["YAPE", "CONTRAENTREGA", "YAPE", "PLIN"])).toBe("YAPE / PLIN");
  });

  it.each([["CONTRAENTREGA"], ["CONTRA_ENTREGA"], ["contra_entrega"], [" Contra Entrega "], ["CONTRA-ENTREGA"]])(
    "%p solo no deja nada",
    (code) => expect(printablePaymentMethods([code])).toBe(""),
  );

  it("sin medios, con vacíos o con relleno devuelve vacío", () => {
    expect(printablePaymentMethods([])).toBe("");
    expect(printablePaymentMethods(undefined)).toBe("");
    expect(printablePaymentMethods(["", "  ", "-", null, undefined])).toBe("");
  });
});
