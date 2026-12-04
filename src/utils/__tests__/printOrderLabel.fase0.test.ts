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
