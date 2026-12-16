import QRCode from "qrcode";
import { buildOrderLabelDocument, type LabelReceipt } from "../printOrderLabel";

jest.mock("qrcode", () => ({ toDataURL: jest.fn().mockResolvedValue("") }));
jest.mock("jsbarcode", () => jest.fn());
jest.mock("sonner", () => ({ toast: { error: jest.fn() } }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("");
  jest.mocked(QRCode.toDataURL).mockResolvedValue("" as never);
});
afterEach(() => jest.restoreAllMocks());

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

const company = { name: "Corporacion Aranni SAC", cuit: "20111111111", logoUrl: "", stores: [{ id: "s-kunca", name: "KUNCA" }] };
const ord158663 = (): LabelReceipt => ({
  orderId: "o-1",
  orderNumber: "ORD-158663",
  status: "PREPARADO",
  createdAt: "2026-11-18T15:00:00Z",
  salesChannel: "WHATSAPP",
  customer: { fullName: "María Quispe", phoneNumber: "984111222", dni: "70123456", address: "Jr. Cliente 123" },
  delivery: { type: "AGENCY", department: "Apurímac", province: "Andahuaylas", district: "Andahuaylas", address: "Jr. Cliente 123", agency: "Shalom Andahuaylas" },
  items: [
    { productName: "Chompa Ovejera", sku: "SHOIMP-9NDOY4-BEI-L", quantity: 1, unitPrice: 89, subtotal: 66.33, discountAmount: 22.67 },
    { productName: "Chompa Ovejera", sku: "S/SKU", quantity: 1, unitPrice: 89, subtotal: 66.34, discountAmount: 22.66 },
    { productName: "Chompa Ovejera", sku: "SHOIMP-9NDOY4-BEI-M", quantity: 1, unitPrice: 89, subtotal: 66.33, discountAmount: 22.67 },
  ],
  payments: [{ id: "p1", paymentMethod: "YAPE", amount: 30, paymentDate: "2026-11-18", status: "PAID" }],
  totals: { productsTotal: 267, taxTotal: 0, shippingTotal: 0, discountTotal: 68, grandTotal: 199, totalPaid: 30, pendingAmount: 169 },
});
const ctx = { storeId: "s-kunca", courier: "Shalom", status: "PREPARADO", deliveryType: "PUNTO_EXTERNO" };

it("encabezado con la marca de la tienda e iniciales, sin «LOGO» ni razón social", async () => {
  const doc = parse(await buildOrderLabelDocument([{ receipt: ord158663(), context: ctx }], company));
  expect(doc.querySelector(".company-name")!.textContent).toBe("KUNCA");
  expect(doc.querySelector(".logo-box")!.textContent!.trim()).toBe("K");
  expect(doc.body.textContent).not.toMatch(/LOGO|Corporacion Aranni SAC/);
});

it("usa el logo de la empresa cuando existe", async () => {
  const doc = parse(await buildOrderLabelDocument([{ receipt: ord158663(), context: ctx }], { ...company, logoUrl: "https://cdn.test/logo.png" }));
  expect(doc.querySelector(".logo-box img")!.getAttribute("src")).toBe("https://cdn.test/logo.png");
});

it("sin tienda encontrada muestra razón social y RUC como hoy", async () => {
  const doc = parse(await buildOrderLabelDocument([{ receipt: ord158663(), context: { ...ctx, storeId: "x" } }], company));
  expect(doc.querySelector(".company-name")!.textContent).toBe("Corporacion Aranni SAC");
  expect(doc.querySelector(".company-meta")!.textContent).toBe("RUC 20111111111");
});

it("totales coherentes, sin líneas en cero y líneas a precio de lista (ORD-158663)", async () => {
  const doc = parse(await buildOrderLabelDocument([{ receipt: ord158663(), context: ctx }], company));
  expect(doc.querySelector(".totals-line")!.textContent!.replace(/\s+/g, " ").trim()).toBe("Productos S/ 267.00 · Desc −S/ 68.00");
  expect(doc.querySelector(".total-main .value")!.textContent).toBe("S/ 199.00");
  expect(doc.querySelector(".advance-line")!.textContent).toContain("−S/ 30.00");
  expect(doc.querySelector(".cod-amount")!.textContent).toBe("S/ 169.00");
  expect([...doc.querySelectorAll(".pick-price")].map((n) => n.textContent)).toEqual(["S/ 89.00", "S/ 89.00", "S/ 89.00"]);
});

it("agencia una sola vez y sin línea «Dir:» en recojo en agencia", async () => {
  const doc = parse(await buildOrderLabelDocument([{ receipt: ord158663(), context: ctx }], company));
  expect(doc.body.textContent!.match(/Shalom Andahuaylas/g)).toHaveLength(1);
  expect(doc.body.textContent).toContain("Agencia: Shalom Andahuaylas");
  expect(doc.body.textContent).not.toContain("Dir:");
});

it("ubicación en orden Distrito · Provincia · Departamento sin repetidos", async () => {
  const doc = parse(await buildOrderLabelDocument([{ receipt: ord158663(), context: ctx }], company));
  expect(doc.querySelector(".location-line")!.textContent).toBe("Andahuaylas · Apurímac");
});

it("no imprime «SKU:» cuando el producto no tiene SKU", async () => {
  const doc = parse(await buildOrderLabelDocument([{ receipt: ord158663(), context: ctx }], company));
  const metas = [...doc.querySelectorAll(".pick-meta")].map((n) => n.textContent);
  expect(metas[0]).toContain("SKU: SHOIMP-9NDOY4-BEI-L");
  expect(metas[1]).not.toContain("SKU");
});

it("el bloque de totales y el de retiro no se cortan entre hojas", async () => {
  expect(await buildOrderLabelDocument([{ receipt: ord158663(), context: ctx }], company)).toContain(
    ".totals, .tracking-section { break-inside: avoid; page-break-inside: avoid; }",
  );
});

it("pedido viejo sin delivery: ubicación del cliente y agencia desde la oficina", async () => {
  const r: LabelReceipt = {
    ...ord158663(),
    delivery: undefined,
    shippingOffice: "Shalom Nazca",
    customer: { fullName: "X", district: "Marcona", province: "Nazca", city: "Ica" },
  };
  const doc = parse(await buildOrderLabelDocument([{ receipt: r, context: { ...ctx, courier: "Shalom" } }], company));
  expect(doc.querySelector(".location-line")!.textContent).toBe("Marcona · Nazca · Ica");
  expect(doc.body.textContent).not.toContain("Shalom Shalom");
});

it("un receipt sin items, pagos ni totales no rompe el documento", async () => {
  const bare: LabelReceipt = { ...ord158663(), items: undefined, payments: undefined, totals: undefined };
  const doc = parse(await buildOrderLabelDocument([{ receipt: bare }], company));
  expect(doc.querySelector(".cod-amount")!.textContent).toBe("Pago por verificar");
});

it("una página por etiqueta y @page de hoy", async () => {
  const html = await buildOrderLabelDocument(
    [
      { receipt: ord158663(), context: ctx },
      { receipt: { ...ord158663(), orderId: "o-2", orderNumber: "ORD-2" }, context: ctx },
    ],
    company,
  );
  expect(html.match(/page-break-after: always/g)).toHaveLength(1);
  expect(html).toContain("@page { margin: 5mm; size: 100mm auto; }");
});

// FEAT-40 auditoría #78 — la ruta vieja (bandera apagada) no imprime campos vacíos ni repite contra entrega
// (doc L76–78 y L534).
describe("ruta vieja sin campos vacíos", () => {
  const build = async (over: Partial<LabelReceipt> = {}, context: Record<string, unknown> = ctx) =>
    parse(await buildOrderLabelDocument([{ receipt: { ...ord158663(), ...over }, context }], company));
  const text = (doc: Document) => doc.body.textContent!.replace(/\s+/g, " ");

  it("Tel y DNI llenos salen en una sola línea, como hoy", async () => {
    const doc = await build();
    expect(doc.querySelector(".customer-info")!.textContent).toContain("Tel: 984111222 · DNI: 70123456");
  });

  it("sin teléfono ni DNI no hay línea «Tel»/«DNI» ni «-» suelto", async () => {
    const doc = await build({ customer: { fullName: "María Quispe", address: "Jr. Cliente 123" } });
    expect(text(doc)).not.toMatch(/Tel:|DNI:/);
    expect(text(doc)).not.toMatch(/ - | · -/);
    expect(doc.querySelector(".customer-info")!.textContent).toContain("Cliente: María Quispe");
  });

  it("sin DNI imprime solo el teléfono, sin separador", async () => {
    const doc = await build({ customer: { fullName: "M", phoneNumber: "984111222", dni: "  " } });
    const info = doc.querySelector(".customer-info")!.textContent!;
    expect(info).toContain("Tel: 984111222");
    expect(info).not.toMatch(/DNI|·/);
  });

  it("sin teléfono imprime solo el DNI, sin separador", async () => {
    const doc = await build({ customer: { fullName: "M", dni: "70123456", phoneNumber: "-" } });
    const info = doc.querySelector(".customer-info")!.textContent!;
    expect(info).toContain("DNI: 70123456");
    expect(info).not.toMatch(/Tel|·/);
  });

  it("«Ref:» solo con referencia y «Entrega:» solo con fecha", async () => {
    const none = await build();
    expect(text(none)).not.toMatch(/Ref:|Entrega:/);
    const full = await build(
      { customer: { fullName: "M", phoneNumber: "1", reference: " Frente al parque " }, callbackAt: "2026-12-20T15:00:00Z" },
    );
    expect(text(full)).toContain("Ref: Frente al parque");
    expect(text(full)).toContain("Entrega: 20/12/26");
  });

  it("«Ref:» en blanco no imprime la línea", async () => {
    const doc = await build({ customer: { fullName: "M", reference: "   " } });
    expect(text(doc)).not.toContain("Ref:");
  });

  it("sin código de envío ni otros datos de retiro no hay bloque de retiro ni «Código: -»", async () => {
    const doc = await build();
    expect(doc.querySelector(".tracking-section")).toBeNull();
    expect(text(doc)).not.toContain("Código:");
  });

  it("con código de envío lo imprime", async () => {
    const doc = await build({ shippingCode: "AB123" });
    expect(doc.querySelector(".tracking-section")!.textContent).toContain("Código:");
    expect(doc.querySelector(".tracking-value")!.textContent).toBe("AB123");
  });

  it("el cobro pendiente imprime «Pago: YAPE» sin repetir contra entrega", async () => {
    const doc = await build({
      payments: [
        { id: "p1", paymentMethod: "YAPE", amount: 30, paymentDate: "2026-11-18", status: "PAID" },
        { id: "p2", paymentMethod: "CONTRAENTREGA", amount: 169, paymentDate: "2026-11-18", status: "PENDING" },
      ],
    });
    const label = doc.querySelector(".cod-label")!.textContent!;
    expect(label).toContain("Por cobrar contra entrega");
    expect(label).toContain("Pago: YAPE");
    expect(label).not.toMatch(/CONTRA_?ENTREGA/);
  });

  it.each([["CONTRAENTREGA"], ["CONTRA_ENTREGA"]])("si solo queda %s no hay línea «Pago:»", async (code) => {
    const doc = await build({ payments: [{ id: "p", paymentMethod: code, amount: 0, paymentDate: "2026-11-18", status: "PENDING" }] });
    expect(doc.querySelector(".cod-label")!.textContent).toBe("Por cobrar contra entrega");
    expect(text(doc)).not.toContain("Pago:");
  });

  it("sin pagos tampoco hay «Pago: -»", async () => {
    const doc = await build({ payments: [] });
    expect(doc.querySelector(".cod-label")!.textContent).toBe("Por cobrar contra entrega");
    expect(text(doc)).not.toContain("Pago:");
  });

  // Resto de rellenos de la ruta vieja (controller, auditoría #78): misma regla, salvo «Total», que no cambia.
  it("«Dir:» solo con dirección (sin agencia)", async () => {
    const home = { customer: { fullName: "M", phoneNumber: "1", address: "Av. Los Olivos 45" }, delivery: undefined };
    expect(text(await build(home))).toContain("Dir: Av. Los Olivos 45");
    for (const address of [undefined, "", "  ", "-", "—"]) {
      const doc = await build({ ...home, customer: { fullName: "M", phoneNumber: "1", address } });
      expect(text(doc)).not.toContain("Dir:");
    }
  });

  it("«Canal:» solo con canal de venta", async () => {
    expect(text(await build({ salesChannel: "WHATSAPP" }))).toContain("Canal: WHATSAPP");
    for (const salesChannel of [undefined, "", "  ", "-"]) {
      expect(text(await build({ salesChannel }))).not.toContain("Canal:");
    }
  });

  it("fila del courier: cada dato solo si existe y sin fila si no hay ninguno", async () => {
    const bare = { storeId: "s-kunca", status: "PREPARADO" };
    const both = await build({ delivery: undefined }, { ...bare, courier: "Shalom", deliveryType: "DOMICILIO" });
    expect(both.querySelector(".courier-row")!.textContent!.replace(/\s+/g, " ").trim()).toBe("Courier: Shalom Envío a domicilio");

    const courierOnly = await build({ delivery: undefined }, { ...bare, courier: "Shalom" });
    expect(courierOnly.querySelectorAll(".courier-row span")).toHaveLength(1);
    expect(courierOnly.querySelector(".courier-row")!.textContent).toContain("Courier: Shalom");

    const deliveryOnly = await build({ delivery: undefined }, { ...bare, deliveryType: "RETIRO_TIENDA" });
    expect(deliveryOnly.querySelector(".courier-row")!.textContent!.trim()).toBe("Retiro en tienda negocio");
    expect(text(deliveryOnly)).not.toContain("Courier:");

    // con delivery del pedido el tipo de entrega siempre se conoce, aunque no haya courier
    const agencyOnly = await build({}, bare);
    expect(agencyOnly.querySelector(".courier-row")!.textContent!.trim()).toBe("Recojo en tienda courier");

    const none = await build({ delivery: undefined }, { ...bare, courier: " - ", deliveryType: null });
    expect(none.querySelector(".courier-row")).toBeNull();
    expect(text(none)).not.toContain("Courier:");
  });

  it("un tipo de entrega que no se conoce se imprime como viene, nunca como «-»", async () => {
    const doc = await build({ delivery: undefined }, { storeId: "s-kunca", status: "PREPARADO", deliveryType: "OTRO" });
    expect(doc.querySelector(".courier-row")!.textContent!.trim()).toBe("OTRO");
  });

  it("sin nombre de empresa ni tienda no hay línea de nombre ni «-» en su lugar", async () => {
    const doc = parse(await buildOrderLabelDocument([{ receipt: ord158663(), context: { ...ctx, storeId: "x" } }], { name: "  ", logoUrl: "" }));
    expect(doc.querySelector(".company-name")).toBeNull();
    expect(doc.querySelector(".company-header")!.textContent!.replace(/\s+/g, "")).not.toContain("-");
    const noCompany = parse(await buildOrderLabelDocument([{ receipt: ord158663(), context: ctx }], null));
    expect(noCompany.querySelector(".company-name")).toBeNull();
  });

  it("«Total» no cambia: sin totales sigue saliendo «-» y con totales el monto", async () => {
    const doc = await build({ totals: undefined });
    expect(doc.querySelector(".total-main .label")!.textContent).toBe("Total");
    expect(doc.querySelector(".total-main .value")!.textContent).toBe("-");
    expect((await build()).querySelector(".total-main .value")!.textContent).toBe("S/ 199.00");
  });
  // Bloque de retiro: no se abre vacío (revisión de la Task 6).
  describe("bloque de retiro", () => {
    const items = (doc: Document) =>
      [...doc.querySelectorAll(".tracking-item")].map((n) => n.textContent!.replace(/\s+/g, " ").trim());

    it("oficina igual a la agencia y nada más: no hay bloque (ni caja vacía)", async () => {
      for (const shippingOffice of ["Shalom Andahuaylas", "  Shalom Andahuaylas  "]) {
        const doc = await build({ shippingOffice });
        expect(doc.querySelector(".tracking-section")).toBeNull();
        expect(doc.querySelector(".tracking-grid")).toBeNull();
        expect(text(doc).match(/Shalom Andahuaylas/g)).toHaveLength(1);
      }
    });

    it("oficina distinta a la agencia: el bloque lleva «Oficina:»", async () => {
      const doc = await build({ shippingOffice: "Shalom Lima Centro" });
      expect(items(doc)).toEqual(["Oficina: Shalom Lima Centro"]);
    });

    it("oficina igual a la agencia más un código: el bloque lleva solo el código", async () => {
      const doc = await build({ shippingOffice: "Shalom Andahuaylas", shippingCode: "AB123" });
      expect(items(doc)).toEqual(["Código: AB123"]);
    });

    it("tracking, oficina, código y clave salen en ese orden", async () => {
      const paid = [{ id: "p", paymentMethod: "YAPE", amount: 199, paymentDate: "2026-11-18", status: "PAID" }];
      const totals = { ...ord158663().totals, totalPaid: 199, pendingAmount: 0 };
      const doc = await build({
        payments: paid, totals, externalTrackingNumber: "T-1", shippingOffice: "Shalom Lima Centro", shippingCode: "AB123", shippingKey: "9988",
      });
      expect(items(doc)).toEqual(["Tracking: T-1", "Oficina: Shalom Lima Centro", "Código: AB123", "Clave: 9988"]);
    });

    it("la clave se oculta mientras el pedido tiene pago pendiente", async () => {
      const doc = await build({ shippingKey: "9988" });
      expect(items(doc)).toEqual(["Clave: CLAVE OCULTA (Pago Pendiente)"]);
      expect(text(doc)).not.toContain("9988");
    });

    it("oficina, tracking o clave en blanco o con «-» no abren el bloque", async () => {
      const doc = await build({ shippingOffice: "-", externalTrackingNumber: "  ", shippingKey: "—", shippingCode: " " });
      expect(doc.querySelector(".tracking-section")).toBeNull();
    });
  });
});

// #556 — la etiqueta sale a nombre del segundo contacto solo si Ventas lo marcó como quien recibe.
describe("segundo contacto que recibe", () => {
  const contact = { name: "Rosa Huamán", documentNumber: "40111222", phoneNumber: "955000111" };
  const customerText = async (receipt: LabelReceipt, context: Record<string, unknown> = ctx) =>
    parse(await buildOrderLabelDocument([{ receipt, context }], company)).querySelector(".customer-info")!.textContent!.replace(/\s+/g, " ");

  it("con `receives` en el receipt, nombre, teléfono y DNI son los del contacto", async () => {
    const text = await customerText({ ...ord158663(), pickupContact: { ...contact, receives: true } });
    expect(text).toContain("Rosa Huamán");
    expect(text).toContain("Tel: 955000111 · DNI: 40111222");
    expect(text).not.toContain("María Quispe");
  });

  it("si el receipt no lo trae, usa el del pedido que pasó quien imprime", async () => {
    const text = await customerText(ord158663(), { ...ctx, pickupContact: { ...contact, receives: true } });
    expect(text).toContain("Rosa Huamán");
    expect(text).not.toContain("María Quispe");
  });

  it("sin `receives` la etiqueta sigue a nombre del cliente", async () => {
    const text = await customerText({ ...ord158663(), pickupContact: contact }, { ...ctx, pickupContact: contact });
    expect(text).toContain("María Quispe");
    expect(text).not.toContain("Rosa Huamán");
  });
});
