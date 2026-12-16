import { enrichLabelOrder, type LabelCompanyContext } from "@/lib/order-labels/enrich";
import { fullPart, renderLabel, type LabelPart } from "@/lib/order-labels/renderer";
import { labelSize } from "@/lib/order-labels/sizes";
import { qrSvg } from "@/lib/order-labels/svg";
import type { LabelOrder } from "@/lib/order-labels/types";
import { COMPANY, ORD_155373, ORD_158663, ORD_158962, ORD_TIENDA, defaultTemplate, parse, renderOrder, setBlock, text, withConfig } from "./fixtures";

const size10x15 = labelSize({ size: "10x15", a4_por_hoja: 4 }, []);
const pick = defaultTemplate("picking");
const render = (o: LabelOrder, t = pick, part?: LabelPart, company?: LabelCompanyContext) => {
  const ro = renderOrder(o, company);
  return parse(renderLabel("picking", t, ro, size10x15, part ?? fullPart(ro)));
};
const totRows = (doc: Document) => Array.from(doc.querySelectorAll('[data-blk="tot"] .tl')).map((r) => Array.from(r.children).map((c) => text(c)));

it("ORD-158663: totales correctos y sin líneas en cero (doc §10.1)", () => {
  expect(totRows(render(ORD_158663))).toEqual([["Productos", "S/ 267.00"], ["Descuento", "− S/ 68.00"], ["Total", "S/ 199.00"], ["Adelanto pagado (Yape)", "− S/ 30.00"], ["Por cobrar", "S/ 169.00"]]);
});
it("ORD-158663: banda de cobro con método y adelanto", () => {
  const band = render(ORD_158663).querySelector(".band:not(.paid)")!;
  expect(text(band.querySelector(".l"))).toBe("POR COBRAR CONTRA ENTREGA PAGO: YAPE Adelanto ya pagado: S/ 30.00");
  expect(text(band.querySelector(".a"))).toBe("S/ 169.00");
});
it("ORD-158663: encabezado de la tienda con su logo, agencia una sola vez y ubicación ordenada", () => {
  const doc = render(ORD_158663);
  expect(text(doc.querySelector('[data-blk="cab"] .t1'))).toBe("KUNCA");
  expect(doc.querySelector('[data-blk="cab"] .lg img')!.getAttribute("src")).toBe("https://cdn.test/kunca.png");
  expect(text(doc.body).match(/Shalom Andahuaylas/g)).toHaveLength(1);
  expect(text(doc.querySelector('[data-blk="cliente"]'))).toContain("Agencia: Shalom Andahuaylas");
  expect(text(doc.querySelector('[data-blk="cliente"] .xs'))).toBe("Andahuaylas · Apurímac");
});
it("ORD-158663: estado rotulado, QR al rastreo y barras con el número", () => {
  const doc = render(ORD_158663);
  expect(text(doc.querySelector('[data-blk="ident"] .stt'))).toBe("POR DESPACHAR");
  expect(doc.querySelector('[data-blk="ident"] .qr svg')!.outerHTML).toBe(parse(qrSvg("https://powip.lat/rastreo/ORD-158663", 15)).querySelector("svg")!.outerHTML);
  expect(text(doc.querySelector('[data-blk="ident"] .bc .bt'))).toBe("ORD-158663");
});
it("ORD-158663: retiro con tracking, código y clave; oficina igual a la agencia no se repite", () => {
  expect(text(render(ORD_158663).querySelector('[data-sub="retiro"]'))).toBe("Tracking: SH-998877 · Código: 123456 · Clave: 4821");
});
it("clave oculta por pago pendiente y sin variable {clave}", () => {
  const doc = render({ ...ORD_158663, clave: null, clave_oculta: true });
  expect(text(doc.querySelector('[data-sub="retiro"]'))).toContain("Clave oculta (pago pendiente)");
  expect(text(doc.body)).not.toContain("4821");
});
it("clave apagada en la plantilla: una clave real no sale (privacidad)", () => {
  const doc = render(ORD_158663, setBlock(pick, "envio", { fields: { clave: false } }));
  expect(text(doc.body)).not.toContain("4821");
  expect(text(doc.querySelector('[data-sub="retiro"]'))).toBe("Tracking: SH-998877 · Código: 123456");
});
it("ORD-158962: sin «SKU», iniciales «KC» de la tienda sin logo", () => {
  const doc = render(ORD_158962);
  expect(text(doc.querySelector('[data-blk="prod"]'))).not.toContain("SKU");
  expect(text(doc.querySelector('[data-blk="cab"] .lg'))).toBe("KC");
  const sinOcultar = render(ORD_158962, withConfig(pick, { opts: { ...pick.config.opts, hideEmpty: false } }));
  expect(text(sinOcultar.querySelector('[data-blk="prod"] .it'))).toContain("SKU: —");
});
it("cadena del logo: tienda → empresa → iniciales", () => {
  expect(render(ORD_158962, pick, undefined, { ...COMPANY, logoUrl: "https://cdn.test/empresa.png" }).querySelector('[data-blk="cab"] .lg img')!.getAttribute("src")).toBe("https://cdn.test/empresa.png");
});
it("ORD-155373: pagado completo → banda «PAGADO · NO COBRAR S/ 0.00» (con el medio del adelanto debajo) y Envío visible", () => {
  const doc = render(ORD_155373);
  expect(text(doc.querySelector(".band.paid .l"))).toBe("PAGADO · NO COBRAR MERCADO PAGO");
  expect(text(doc.querySelector(".band.paid .a"))).toBe("S/ 0.00");
  expect(totRows(doc)).toContainEqual(["Envío", "S/ 10.00"]);
});
it("encabezado: razón social y «ambos» con razón social y RUC (doc §10.2)", () => {
  expect(text(render(ORD_158663, { ...pick, header_mode: "razon" }).querySelector('[data-blk="cab"]'))).toBe("Corporacion Aranni SAC");
  expect(text(render(ORD_158663, { ...pick, header_mode: "ambos" }).querySelector('[data-blk="cab"] .xs'))).toBe("Corporacion Aranni SAC · RUC 20XXXXXXXXX");
});
it("hideZero apagado muestra Envío e IGV en cero; IGV incluido se rotula", () => {
  const t = withConfig(pick, { opts: { ...pick.config.opts, hideZero: false } });
  expect(totRows(render(ORD_158663, t)).map(([k]) => k)).toEqual(["Productos", "Descuento", "Envío", "IGV", "Total", "Adelanto pagado (Yape)", "Por cobrar"]);
  expect(totRows(render({ ...ORD_158663, montos: { ...ORD_158663.montos, igv: 1800 } }))).toContainEqual(["IGV (incluido)", "S/ 18.00"]);
});
it("por cobrar negativo nunca se imprime (doc §10.3)", () =>
  expect(text(render({ ...ORD_158663, montos: { ...ORD_158663.montos, por_cobrar: -500 } }).querySelector(".band .a"))).toBe("S/ 0.00"));
it("IMEI / serie debajo de su línea; apagado no sale", () => {
  const o = { ...ORD_158663, items: [{ ...ORD_158663.items[0], series: { rotulo: "IMEI" as const, codigos: ["001234567890123", "001234567890124"], aviso: "1 código por confirmar" } }] };
  expect(Array.from(render(o).querySelectorAll(".it .sr")).map(text)).toEqual(["IMEI: 001234567890123", "IMEI: 001234567890124", "1 código por confirmar"]);
  expect(render(o, setBlock(pick, "prod", { fields: { series: false } })).querySelector(".sr")).toBeNull();
});
it("continuación: 1/2 sin totales con «Continúa…», 2/2 con cabecera, productos restantes y totales", () => {
  const p1 = render(ORD_155373, pick, { from: 0, to: 5, page: 1, pages: 2, last: false });
  expect(p1.querySelectorAll(".it")).toHaveLength(5);
  expect(p1.querySelector('[data-blk="tot"], [data-blk="nota"]')).toBeNull();
  expect(text(p1.querySelector(".cont"))).toBe("Continúa en etiqueta 2/2");
  const p2 = render(ORD_155373, setBlock(pick, "ident", { on: false }), { from: 5, to: 6, page: 2, pages: 2, last: true });
  expect(text(p2.querySelector('[data-blk="cont-head"]'))).toBe("ORD-155373 Continuación 2/2");
  expect(p2.body.firstElementChild!.firstElementChild!.getAttribute("data-blk")).toBe("cont-head");
  expect(p2.querySelector('[data-blk="cab"], [data-blk="cobro"], [data-blk="cliente"]')).toBeNull();
  expect(p2.querySelectorAll(".it")).toHaveLength(1);
  expect(text(p2.querySelector('[data-blk="prod"]'))).toContain("Total a preparar: 6 ítems · 7 unidades");
  expect(p2.querySelector('[data-blk="tot"]')).not.toBeNull();
});
it("raíz con medidas en mm/pt; ticket sin alto", () => {
  const ro = renderOrder(ORD_158663);
  expect(parse(renderLabel("picking", pick, ro, size10x15, fullPart(ro))).body.firstElementChild!.getAttribute("style")).toBe("width:100mm;height:150mm;padding:4mm;font-size:8.2pt");
  const t80 = labelSize({ size: "t80", a4_por_hoja: 4 }, []);
  expect(parse(renderLabel("picking", pick, ro, t80, fullPart(ro))).body.firstElementChild!.getAttribute("style")).toBe("width:72mm;padding:2mm;font-size:8pt");
});
it("orden de bloques y bloques apagados", () => {
  const t = withConfig(pick, { blocks: [...pick.config.blocks].reverse() });
  expect(Array.from(render(ORD_158663, setBlock(t, "nota", { on: false })).querySelectorAll("[data-blk]")).map((b) => b.getAttribute("data-blk"))).toEqual(["tot", "prod", "envio", "cliente", "cobro", "ident", "cab"]);
});
it("config desfasada: bloque desconocido se ignora, campo ausente cuenta como apagado", () => {
  const t = withConfig(pick, { blocks: [{ id: "nuevo", on: true, fields: { x: true } }, ...pick.config.blocks.map((b) => b.id === "cliente" ? { ...b, fields: { nombre: true } } : b)] });
  const doc = render(ORD_158663, t);
  expect(doc.querySelector('[data-blk="nuevo"]')).toBeNull();
  expect(text(doc.querySelector('[data-blk="cliente"]'))).toBe("Cliente: María Fernanda Quispe Huamán");
});
it("pedido sin ítems y sin landing: sin filas, resumen en cero, sin QR", () => {
  const doc = render({ ...ORD_158663, items: [], unidades: 0 }, pick, undefined, undefined);
  expect(doc.querySelectorAll(".it")).toHaveLength(0);
  expect(text(doc.querySelector('[data-blk="prod"]'))).toContain("Total a preparar: 0 ítems · 0 unidades");
  const sinLanding = enrichLabelOrder(ORD_158663, COMPANY, "");
  expect(parse(renderLabel("picking", pick, sinLanding, size10x15, fullPart(sinLanding))).querySelector(".qr")).toBeNull();
});
it("escapa los datos del pedido", () => {
  const doc = render({ ...ORD_158663, nota: "<b>ojo</b>", cliente: { ...ORD_158663.cliente, telefono: "<i>1</i>" } });
  expect(doc.querySelector('[data-blk="nota"] b')!.textContent).toBe("Nota:");
  expect(text(doc.querySelector('[data-blk="nota"]'))).toBe("Nota: <b>ojo</b>");
  expect(doc.querySelector('[data-blk="cliente"] i')).toBeNull();
});

// Casos borde (Review Focus de F2 y rulings del controlador para la Tarea 6)
it("logo: una URL insegura no se usa (cae al logo de la empresa o a las iniciales); la segura va escapada en el atributo", () => {
  const company = (tienda: string, empresa: string | null): LabelCompanyContext => ({ ...COMPANY, logoUrl: empresa, stores: [{ id: "s-kunca", name: "KUNCA", logo_url: tienda }] });
  expect(render(ORD_158663, pick, undefined, company("javascript:alert(1)", "https://cdn.test/empresa.png")).querySelector('[data-blk="cab"] .lg img')!.getAttribute("src")).toBe("https://cdn.test/empresa.png");
  const sinLogo = render(ORD_158663, pick, undefined, company("data:image/svg+xml;base64,AA", null));
  expect(sinLogo.querySelector('[data-blk="cab"] .lg img')).toBeNull();
  expect(text(sinLogo.querySelector('[data-blk="cab"] .lg'))).toBe("K");
  const img = render(ORD_158663, pick, undefined, company('https://cdn.test/a.png"onerror="alert(1)', null)).querySelector('[data-blk="cab"] .lg img')!;
  expect(img.getAttribute("onerror")).toBeNull();
  expect(img.getAttribute("src")).toBe('https://cdn.test/a.png"onerror="alert(1)');
});
it("tienda que no está en la sesión: encabezado con la razón social y sus iniciales, nunca «undefined»", () => {
  const doc = render({ ...ORD_158663, store_id: null });
  expect(text(doc.querySelector('[data-blk="cab"]'))).toBe("CA Corporacion Aranni SAC");
  expect(text(doc.body)).not.toContain("undefined");
});
it("número que Code128 no codifica: sin barras y la etiqueta sale igual", () => {
  const doc = render({ ...ORD_158663, numero: "ORD-😀" });
  expect(doc.querySelector('[data-blk="ident"] .bc')).toBeNull();
  expect(text(doc.querySelector('[data-blk="ident"] .num'))).toBe("ORD-😀");
});
it("regla de vacío sin hideEmpty: los campos con título y sin valor salen con «—»", () => {
  const doc = render(ORD_158962, withConfig(pick, { opts: { ...pick.config.opts, hideEmpty: false } }));
  expect(text(doc.querySelector('[data-sub="retiro"]'))).toBe("Tracking: — · Oficina: — · Código: — · Clave: —");
  expect(text(doc.querySelector('[data-blk="nota"]'))).toBe("Nota: —");
});
it("campos propios solo en la última etiqueta", () => {
  const t = withConfig(pick, { custom: [{ type: "text", text: "Frágil", style: "box", align: "center", cond: "all" }] });
  expect(render(ORD_155373, t, { from: 0, to: 5, page: 1, pages: 2, last: false }).querySelector('[data-blk="custom"]')).toBeNull();
  expect(text(render(ORD_155373, t, { from: 5, to: 6, page: 2, pages: 2, last: true }).querySelector('[data-blk="custom"]'))).toBe("Frágil");
});
it("oficina igual a la agencia: sale en el envío si el cliente no imprime la agencia (la agencia va una vez, no cero)", () => {
  const sinDireccion = render(ORD_158663, setBlock(pick, "cliente", { fields: { direccion: false } }));
  expect(text(sinDireccion.querySelector('[data-sub="retiro"]'))).toBe("Tracking: SH-998877 · Oficina: Shalom Andahuaylas · Código: 123456 · Clave: 4821");
  expect(text(sinDireccion.body).match(/Shalom Andahuaylas/g)).toHaveLength(1);
  const sinCliente = render(ORD_158663, setBlock(pick, "cliente", { on: false }));
  expect(text(sinCliente.querySelector('[data-sub="retiro"]'))).toContain("Oficina: Shalom Andahuaylas");
  expect(text(sinCliente.body).match(/Shalom Andahuaylas/g)).toHaveLength(1);
});

// Adenda de la auditoría (FEAT-40): nombres legibles, banda pagada con su medio, entrega programada, referencia y retiro en tienda
const sinOcultarVacios = withConfig(pick, { opts: { ...pick.config.opts, hideEmpty: false } });
const identFechas = (doc: Document) => text(doc.querySelector('[data-blk="ident"] .t2'));
const clienteLineas = (doc: Document) => Array.from(doc.querySelectorAll('[data-blk="cliente"] > div:first-child > div')).map(text);

describe("nombres legibles: canal y medios de pago llegan como códigos (adenda punto 7)", () => {
  it("banda en mayúsculas, adelanto y canal con su nombre (mockup L362–379, L500, L518)", () => {
    const doc = render({ ...ORD_158663, metodo_pago: "MERCADO_PAGO", adelanto_metodo: "BANCO_NACION" });
    expect(text(doc.querySelector(".band .l"))).toBe("POR COBRAR CONTRA ENTREGA PAGO: MERCADO PAGO Adelanto ya pagado: S/ 30.00");
    expect(totRows(doc)).toContainEqual(["Adelanto pagado (Banco de la Nación)", "− S/ 30.00"]);
    expect(text(render(ORD_158663).querySelector('[data-blk="cliente"]'))).toContain("Canal: WhatsApp");
    expect(text(render(ORD_TIENDA).querySelector('[data-blk="cliente"]'))).toContain("Canal: Tienda física");
    expect(text(render(ORD_158663).body)).not.toMatch(/WHATSAPP|\(YAPE\)/);
  });
  it("un código que no se conoce se imprime tal cual", () => {
    const doc = render({ ...ORD_158663, canal: "LIVE TIKTOK", metodo_pago: "GIFT_CARD", adelanto_metodo: "Cupón" });
    expect(text(doc.querySelector(".band .l"))).toContain("PAGO: GIFT_CARD");
    expect(totRows(doc)).toContainEqual(["Adelanto pagado (Cupón)", "− S/ 30.00"]);
    expect(text(doc.querySelector('[data-blk="cliente"]'))).toContain("Canal: LIVE TIKTOK");
  });
});

describe("banda pagada con el medio del adelanto (mockup L499–501)", () => {
  it("debajo de «PAGADO · NO COBRAR», en mayúsculas y sin «PAGO:»", () => {
    const doc = render(ORD_155373);
    expect(doc.querySelector(".band.paid .l br")).not.toBeNull();
    expect(text(doc.querySelector(".band.paid .l"))).toBe("PAGADO · NO COBRAR MERCADO PAGO");
    expect(text(doc.querySelector(".band.paid .a"))).toBe("S/ 0.00");
    // el de un pago pendiente no cuenta: el medio sale del adelanto
    expect(text(render({ ...ORD_155373, metodo_pago: "YAPE" }).querySelector(".band.paid .l"))).toBe("PAGADO · NO COBRAR MERCADO PAGO");
  });
  it("sin medio del adelanto no sale nada (tampoco «—»); con el método apagado, tampoco", () => {
    const sinMedio = { ...ORD_155373, adelanto_metodo: null };
    expect(text(render(sinMedio).querySelector(".band.paid .l"))).toBe("PAGADO · NO COBRAR");
    expect(text(render(sinMedio, sinOcultarVacios).querySelector(".band.paid .l"))).toBe("PAGADO · NO COBRAR");
    expect(render(sinMedio).querySelector(".band.paid .l br")).toBeNull();
    expect(text(render(ORD_155373, setBlock(pick, "cobro", { fields: { metodo: false } })).querySelector(".band.paid .l"))).toBe("PAGADO · NO COBRAR");
  });
});

describe("entrega programada (adenda punto 3)", () => {
  const conEntrega = { ...ORD_158663, entrega: "20/11/26" };
  it("«Entrega: <b>dd/mm/aa</b>» junto a «Creado:»", () => {
    const doc = render(conEntrega);
    expect(identFechas(doc)).toBe("Creado: 18/11/26 · Entrega: 20/11/26");
    expect(Array.from(doc.querySelectorAll('[data-blk="ident"] .t2 b')).map(text)).toEqual(["18/11/26", "20/11/26"]);
  });
  it("título propio, campo apagado y la entrega sola sin la fecha de creación", () => {
    expect(identFechas(render(conEntrega, withConfig(pick, { labels: { "ident.entrega": "Despachar el" } })))).toBe("Creado: 18/11/26 · Despachar el: 20/11/26");
    expect(identFechas(render(conEntrega, setBlock(pick, "ident", { fields: { entrega: false } })))).toBe("Creado: 18/11/26");
    expect(identFechas(render(conEntrega, setBlock(pick, "ident", { fields: { fecha: false } })))).toBe("Entrega: 20/11/26");
  });
  it("sin fecha: con «ocultar vacíos» no sale; sin él, «—»", () => {
    expect(identFechas(render(ORD_158663))).toBe("Creado: 18/11/26");
    expect(identFechas(render(ORD_158663, sinOcultarVacios))).toBe("Creado: 18/11/26 · Entrega: —");
  });
});

describe("referencia de la dirección (adenda punto 2)", () => {
  const conRef = { ...ORD_155373, referencia: "Frente al parque" };
  it("«Ref: …» debajo de la dirección del cliente", () => {
    expect(clienteLineas(render(conRef))).toEqual(["Cliente: Lucía Paredes Soto", "Tel: 987 654 321", "Dir: Av. Caminos del Inca 1250, Dpto 302", "Ref: Frente al parque"]);
    expect(clienteLineas(render(conRef, withConfig(pick, { labels: { "cliente.referencia": "Referencia" } }))).at(-1)).toBe("Referencia: Frente al parque");
  });
  it("campo apagado no sale; sin referencia, con «ocultar vacíos» no sale y sin él, «Ref: —»", () => {
    expect(clienteLineas(render(conRef, setBlock(pick, "cliente", { fields: { referencia: false } })))).not.toContain("Ref: Frente al parque");
    expect(clienteLineas(render(ORD_155373))).toEqual(["Cliente: Lucía Paredes Soto", "Tel: 987 654 321", "Dir: Av. Caminos del Inca 1250, Dpto 302"]);
    expect(clienteLineas(render(ORD_155373, sinOcultarVacios)).at(-1)).toBe("Ref: —");
  });
  it("solo a domicilio: con recojo en agencia no hay «Ref» (ni con referencia, ni «Ref: —» sin ocultar vacíos)", () => {
    const agencia = { ...ORD_158663, referencia: "Frente al parque" };
    for (const doc of [render(agencia), render(agencia, sinOcultarVacios)]) {
      expect(clienteLineas(doc).at(-1)).toBe("Agencia: Shalom Andahuaylas");
      expect(text(doc.body)).not.toMatch(/Ref:|Frente al parque/);
    }
  });
});

describe("retiro en tienda (adenda punto 1)", () => {
  const conDatos = { ...ORD_TIENDA, direccion: "Av. Otra 1", referencia: "Frente al parque", distrito: "Miraflores", provincia: "Lima", departamento: "Lima" };
  it("«Retiro en tienda» como modalidad; sin dirección, ubicación ni referencia", () => {
    const doc = render(ORD_TIENDA);
    expect(text(doc.querySelector('[data-blk="envio"]'))).toBe("Retiro en tienda · Almacén: KUNCA");
    expect(text(doc.querySelector('[data-blk="cliente"]'))).toBe("Cliente: César Rojas Llanos Tel: 952 000 111 Canal: Tienda física");
    expect(doc.querySelector('[data-blk="cliente"] .zchip')).toBeNull();
  });
  it("tampoco con «—» sin ocultar vacíos, ni si el pedido trajera dirección, referencia o ubicación", () => {
    for (const doc of [render(ORD_TIENDA, sinOcultarVacios), render(conDatos), render(conDatos, sinOcultarVacios)]) {
      expect(text(doc.querySelector('[data-blk="cliente"]'))).not.toMatch(/Dir:|Agencia:|Ref:|Av\. Otra|Frente al parque|Miraflores|Lima/);
      expect(doc.querySelector('[data-blk="cliente"] .zchip')).toBeNull();
      expect(text(doc.querySelector('[data-blk="envio"]'))).toContain("Retiro en tienda");
    }
  });
});

describe("medios de pago combinados (« / » de ms-ventas)", () => {
  it("banda pendiente en mayúsculas y adelanto, cada medio con su nombre", () => {
    const doc = render({ ...ORD_158663, metodo_pago: "MERCADO_PAGO / YAPE", adelanto_metodo: "YAPE / PLIN" });
    expect(text(doc.querySelector(".band .l"))).toBe("POR COBRAR CONTRA ENTREGA PAGO: MERCADO PAGO / YAPE Adelanto ya pagado: S/ 30.00");
    expect(totRows(doc)).toContainEqual(["Adelanto pagado (Yape / Plin)", "− S/ 30.00"]);
  });
  it("banda pagada con los medios del adelanto", () =>
    expect(text(render({ ...ORD_155373, adelanto_metodo: "YAPE / PLIN" }).querySelector(".band.paid .l"))).toBe("PAGADO · NO COBRAR YAPE / PLIN"));
});
