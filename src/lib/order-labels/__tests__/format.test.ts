import { barRuns, barcodeModules, qrMatrix } from "@/lib/labels/codes";
import {
  addressText, hasText, isSafeImageUrl, isStorePickup, labelLocation, labelZona, modalidadText, money, negativeMoney, paymentMethodName, salesChannelName,
} from "@/lib/order-labels/format";
import { barcodeSvg, qrSvg } from "@/lib/order-labels/svg";
import { ORD_155373, ORD_158663, ORD_158962, ORD_TIENDA, parse } from "./fixtures";

it("montos en es-PE", () => {
  expect([money(26700), money(123450), money(0)]).toEqual(["S/ 267.00", "S/ 1,234.50", "S/ 0.00"]);
  expect(negativeMoney(6800)).toBe("− S/ 68.00");
});
it("negativos con «− » delante de «S/» (nunca «S/ -68.00»); cero y no numéricos no llevan signo", () => {
  expect(money(-6800)).toBe("− S/ 68.00");
  expect(negativeMoney(-6800)).toBe("− S/ 68.00");
  expect(negativeMoney(0)).toBe("S/ 0.00");
  expect(money(-0)).toBe("S/ 0.00");
  expect([money(NaN), money(Infinity), money(undefined as unknown as number)]).toEqual(["S/ 0.00", "S/ 0.00", "S/ 0.00"]);
  expect(money(-6800)).toContain("− ");
});
it("hasText: vacío, en blanco o no texto no cuentan", () => {
  expect(["a", " a ", "0"].every(hasText)).toBe(true);
  expect(["", "  ", "\n\t", null, undefined].some(hasText)).toBe(false);
});
it("ubicación dpd/dpr sin repetidos", () => {
  expect(labelLocation(ORD_158663, "dpd")).toBe("Andahuaylas · Apurímac");
  expect(labelLocation(ORD_158663, "dpr")).toBe("Apurímac · Andahuaylas");
  expect(labelLocation(ORD_158962, "dpd")).toBe("Arequipa");
  expect(labelLocation({ distrito: null, provincia: null, departamento: null }, "dpd")).toBe("");
});
it("zona", () => {
  expect(labelZona({ provincia: " LIMA", departamento: "lima" })).toBe("Lima");
  expect(labelZona(ORD_158663)).toBe("Provincias");
  expect(labelZona({ provincia: null, departamento: null })).toBeNull();
  expect(labelZona({ provincia: "  ", departamento: "" })).toBeNull();
  // Con uno de los dos datos vacío tampoco se sabe: no se adivina «Provincias»
  expect(labelZona({ provincia: "Lima", departamento: null })).toBeNull();
  expect(labelZona({ provincia: null, departamento: "Lima" })).toBeNull();
  expect(labelZona({ provincia: "Arequipa", departamento: " " })).toBeNull();
  // Lima provincia pero otro departamento (o al revés) no es Lima
  expect(labelZona({ provincia: "Lima", departamento: "Callao" })).toBe("Provincias");
  expect(labelZona({ provincia: "Huaral", departamento: "Lima" })).toBe("Provincias");
});
it("modalidad: rótulo de agencia, domicilio o retiro en tienda", () => {
  expect(modalidadText(ORD_158663)).toBe("Recojo en agencia");
  expect(modalidadText(ORD_155373)).toBe("Envío a domicilio");
  expect(modalidadText(ORD_TIENDA)).toBe("Retiro en tienda");
  expect([isStorePickup(ORD_TIENDA), isStorePickup(ORD_158663), isStorePickup(ORD_155373)]).toEqual([true, false, false]);
});
it("dirección: agencia o domicilio, nunca courier + agencia; el retiro en tienda no tiene", () => {
  expect(addressText(ORD_158663)).toBe("Shalom Andahuaylas");
  expect(addressText(ORD_155373)).toBe("Av. Caminos del Inca 1250, Dpto 302");
  expect(addressText({ modalidad: "agencia", agencia: "  ", direccion: "Av. Otra 1" })).toBeNull(); // agencia sin nombre: no cae a la dirección
  expect(addressText({ modalidad: "domicilio", agencia: "Shalom X", direccion: null })).toBeNull();
  // la dirección del cliente no es destino de un retiro en tienda, aunque llegue una
  expect(addressText({ modalidad: "tienda", agencia: "Shalom X", direccion: "Av. Otra 1" })).toBeNull();
});
it("medio de pago con su nombre: todos los códigos de PaymentMethod de ms-ventas", () => {
  const codes = ["YAPE", "PLIN", "CONTRAENTREGA", "CONTRA_ENTREGA", "BCP", "BANCO_NACION", "MERCADO_PAGO", "POS", "TRANSFERENCIA", "EFECTIVO"];
  expect(codes.map(paymentMethodName)).toEqual(["Yape", "Plin", "Contraentrega", "Contraentrega", "BCP", "Banco de la Nación", "Mercado Pago", "POS", "Transferencia", "Efectivo"]);
});
it("canal con su nombre: todos los códigos de SalesChannel de ms-ventas", () => {
  const codes = ["TIENDA_FISICA", "WHATSAPP", "INSTAGRAM", "FACEBOOK", "MARKETPLACE", "MERCADOLIBRE", "WEB", "SHEETS", "OTRO"];
  expect(codes.map(salesChannelName)).toEqual(["Tienda física", "WhatsApp", "Instagram", "Facebook", "Marketplace", "Mercado Libre", "Web", "Google Sheets", "Otro"]);
});
it("nombres legibles: código desconocido tal cual (recortado), sin distinguir mayúsculas; vacío → null; nada heredado del objeto", () => {
  expect([paymentMethodName(" mercado_pago "), salesChannelName("WhatsApp"), salesChannelName("whatsapp")]).toEqual(["Mercado Pago", "WhatsApp", "WhatsApp"]);
  expect([paymentMethodName(" GIFT_CARD "), salesChannelName("LIVE TIKTOK"), salesChannelName("Shopify")]).toEqual(["GIFT_CARD", "LIVE TIKTOK", "Shopify"]);
  expect([paymentMethodName(null), paymentMethodName(undefined), paymentMethodName("  "), salesChannelName(""), salesChannelName(null)]).toEqual([null, null, null, null, null]);
  expect([paymentMethodName("constructor"), salesChannelName("toString"), salesChannelName("__proto__")]).toEqual(["constructor", "toString", "__proto__"]);
});
it("solo imágenes con esquemas seguros", () => {
  expect(["https://x/a.png", "blob:https://app/1", "data:image/png;base64,AA"].every(isSafeImageUrl)).toBe(true);
  expect(["javascript:alert(1)", "data:text/html,<b>", "", null].some(isSafeImageUrl)).toBe(false);
});
it("esquemas de imagen: http, mayúsculas y jpeg valen; svg, ftp, relativas y espacios no", () => {
  expect(["http://x/a.png", "HTTPS://X/a.png", "data:image/jpeg;base64,/9j/4AAQ"].every(isSafeImageUrl)).toBe(true);
  const unsafe = ["data:image/svg+xml;base64,AA", "data:image/gif;base64,AA", "ftp://x/a.png", "//cdn.test/a.png", "/a.png", "a.png", " https://x/a.png", "https://x/a b.png",
    "java\tscript:alert(1)", "JaVaScRiPt:alert(1)", "vbscript:x", "file:///etc/passwd", undefined, "https://", "blob:"];
  expect(unsafe.filter((u) => isSafeImageUrl(u as string | null | undefined))).toEqual([]);
});

describe("QR y Code128 en SVG", () => {
  const URL = "https://powip.lat/rastreo/ORD-158663";
  it("con las medidas pedidas, en mm", () => {
    expect(qrSvg(URL, 15)).toContain('width="15mm" height="15mm"');
    expect(barcodeSvg("ORD-158663", 60, 8)).toContain('width="60mm" height="8mm"');
    expect(qrSvg(URL, 14.5)).toContain('width="14.5mm" height="14.5mm"');
    expect(qrSvg(URL, 15.000000000004)).toContain('width="15mm" height="15mm"');
  });
  it("QR: 4 módulos de zona de silencio por lado dentro del viewBox, sin cambiar el tamaño exterior", () => {
    const m = qrMatrix(URL)!;
    const svg = qrSvg(URL, 15);
    expect(svg).toContain(`viewBox="-4 -4 ${m.size + 8} ${m.size + 8}"`);
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg).toContain('fill="#000"');
    // un tramo por cada tramo oscuro de la matriz, en módulos (el margen no pinta nada)
    const d = parse(svg).querySelector("path")!.getAttribute("d")!;
    expect(d).toBe(m.runs.map(([row, col, len]) => `M${col} ${row}h${len}v1h-${len}z`).join(""));
    const coords = m.runs.map(([row, col, len]) => [col, col + len, row]);
    expect(Math.min(...coords.map((c) => c[0]))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...coords.map((c) => c[1]))).toBeLessThanOrEqual(m.size);
  });
  it("Code128: ≥10 módulos de zona de silencio por lado en el viewBox y barras sin deformar la proporción de los módulos", () => {
    const modules = barcodeModules("ORD-158663", "CODE128")!;
    const svg = barcodeSvg("ORD-158663", 60, 8);
    expect(svg).toContain(`viewBox="-10 0 ${modules.length + 20} 10"`);
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).toContain('shape-rendering="crispEdges"');
    const d = parse(svg).querySelector("path")!.getAttribute("d")!;
    expect(d).toBe(barRuns(modules).map(([start, len]) => `M${start} 0h${len}v10h-${len}z`).join(""));
    // las barras ocupan solo [0, n): el margen de ambos lados queda en blanco
    const runs = barRuns(modules);
    expect(runs[0][0]).toBeGreaterThanOrEqual(0);
    expect(runs.at(-1)![0] + runs.at(-1)![1]).toBeLessThanOrEqual(modules.length);
  });
  it("lo que no se puede codificar se omite (cadena vacía), sin lanzar", () => {
    expect(qrSvg("", 15)).toBe("");
    expect(qrSvg("   ", 15)).toBe("");
    expect(barcodeSvg("", 60, 8)).toBe("");
    expect(barcodeSvg("  ", 60, 8)).toBe("");
    expect(barcodeSvg("ORD-😀", 60, 8)).toBe(""); // Code128 no lo codifica → se omite
    expect(qrSvg("x".repeat(5000), 15)).toBe(""); // no entra en un QR
  });
  it("medidas inválidas (cero, negativas, NaN) no producen un SVG roto", () => {
    expect([qrSvg(URL, 0), qrSvg(URL, -1), qrSvg(URL, NaN)]).toEqual(["", "", ""]);
    expect([barcodeSvg("ORD-1", 0, 8), barcodeSvg("ORD-1", 60, 0), barcodeSvg("ORD-1", NaN, 8), barcodeSvg("ORD-1", 60, -2)]).toEqual(["", "", "", ""]);
  });
  it("el SVG no lleva el texto del pedido (nada que escapar) y es un solo <svg>", () => {
    const svg = barcodeSvg("ORD-158663", 60, 8);
    expect(svg).not.toContain("ORD-158663");
    expect(parse(svg).querySelectorAll("svg")).toHaveLength(1);
    expect(parse(qrSvg(URL, 15)).querySelectorAll("svg")).toHaveLength(1);
  });
});
it("medios combinados (ms-ventas une varios con « / »): cada uno con su nombre, el desconocido tal cual", () => {
  expect(["YAPE / PLIN", "MERCADO_PAGO / YAPE", "YAPE / XYZ", "yape/plin", " BANCO_NACION /  TRANSFERENCIA "].map(paymentMethodName))
    .toEqual(["Yape / Plin", "Mercado Pago / Yape", "Yape / XYZ", "Yape / Plin", "Banco de la Nación / Transferencia"]);
  // partes vacías se descartan; sin ninguna, null
  expect([paymentMethodName("YAPE / "), paymentMethodName(" / "), paymentMethodName("/")]).toEqual(["Yape", null, null]);
});
