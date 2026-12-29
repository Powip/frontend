import { enrichLabelOrder, type LabelCompanyContext } from "@/lib/order-labels/enrich";
import { fullPart, renderLabel } from "@/lib/order-labels/renderer";
import { labelSize } from "@/lib/order-labels/sizes";
import { qrSvg } from "@/lib/order-labels/svg";
import type { LabelOrder } from "@/lib/order-labels/types";
import { COMPANY, ORD_155373, ORD_158663, ORD_158962, ORD_TIENDA, defaultTemplate, parse, renderOrder, setBlock, shalomVariant, text, withConfig } from "./fixtures";

const desp = defaultTemplate("despacho");
const size = labelSize({ size: "10x15", a4_por_hoja: 4 }, []);
const render = (o: LabelOrder, t = desp, company?: LabelCompanyContext) => {
  const ro = renderOrder(o, company);
  return parse(renderLabel("despacho", t, ro, size, fullPart(ro)));
};

it("General por defecto: sin banda de cobro (bloque apagado) y con remitente de la tienda", () => {
  const doc = render(ORD_158663);
  expect(doc.querySelector('[data-blk="cobro"]')).toBeNull();
  expect(text(doc.querySelector('[data-blk="rem"] .t1'))).toBe("KUNCA");
  expect(text(doc.querySelector('[data-blk="rem"] .xs'))).toBe("Jr. Iquique 807 - Breña · +51 947 424 006");
  expect(text(doc.querySelector('[data-blk="rem"] .k'))).toBe("Remite");
});
it("courier, zona y retiro; agencia una sola vez", () => {
  const doc = render(ORD_158663);
  expect(text(doc.querySelector('[data-blk="cour"]'))).toBe("Courier Shalom Recojo en agencia Código: 123456 Clave: 4821 Zona Provincias Andahuaylas");
  expect(text(doc.body).match(/Shalom Andahuaylas/g)).toHaveLength(1);
  expect(text(doc.querySelector('[data-blk="dest"]'))).toContain("Agencia: Shalom Andahuaylas");
  expect(text(render(ORD_155373).querySelector('[data-blk="cour"]'))).toContain("Zona Lima Santiago de Surco");
});
it("identificación: guía, ítems y tracking", () => {
  expect(text(render(ORD_158663).querySelector('[data-blk="ident"]'))).toBe("Pedido ORD-158663 Guía GE-202611-02552 3 ítems · 3 und Tracking SH-998877 ORD-158663");
});
it("ORD-158962: sin línea «Guía» con hideEmpty; sin hideEmpty dice «aún sin guía»", () => {
  expect(text(render(ORD_158962).querySelector('[data-blk="ident"]'))).not.toContain("Guía");
  expect(text(render(ORD_158962, withConfig(desp, { opts: { ...desp.config.opts, hideEmpty: false } })).querySelector('[data-blk="ident"]'))).toContain("Guía — (aún sin guía)");
});
it("variante con cobro, requeridos forzados aunque estén apagados y título «Para» (doc §10.2)", () => {
  let v = setBlock(shalomVariant(), "cobro", { on: true });
  v = setBlock(v, "dest", { on: false, fields: { dni: false } });
  v = withConfig(v, { required: { dest: ["dni", "nombre"] }, labels: { "dest.nombre": "Para" } });
  const doc = render(ORD_158663, v);
  expect(text(doc.querySelector('[data-blk="cobro"] .l'))).toBe("COBRAR AL ENTREGAR");
  expect(text(doc.querySelector('[data-blk="cobro"] .a'))).toBe("S/ 169.00");
  expect(text(doc.querySelector('[data-blk="dest"]'))).toBe("Para María Fernanda Quispe Huamán DNI 70123456");
  expect(text(render(ORD_158663, desp).querySelector('[data-blk="dest"] .k'))).toBe("Destinatario");
});
it("encabezado «ambos»: razón social con RUC en la línea del remitente", () =>
  expect(text(render(ORD_158663, { ...desp, header_mode: "ambos" }).querySelector('[data-blk="rem"] .xs'))).toBe("Corporacion Aranni SAC · RUC 20XXXXXXXXX · Jr. Iquique 807 - Breña · +51 947 424 006"));
it("pie con firma y link de seguimiento sin protocolo", () =>
  expect(text(render(ORD_158663).querySelector('[data-blk="pie"]'))).toBe("◆ Generado por POWIP powip.lat/rastreo/ORD-158663"));
it("campos propios siempre (no hay continuaciones)", () => {
  const v = withConfig(desp, { custom: [{ type: "text", text: "Recojo en agencia: presentar DNI", style: "box", align: "center", cond: "all" }] });
  expect(text(render(ORD_158663, v).querySelector('[data-blk="custom"]'))).toBe("Recojo en agencia: presentar DNI");
});
it("cliente con nombre de más de 40 caracteres y dirección larga: se imprime entero", () => {
  const nombre = "María Fernanda de los Ángeles Quispe Huamán de Rodríguez";
  const direccion = "Av. Caminos del Inca 1250, Dpto 302, Urbanización Las Gardenias, Santiago de Surco, frente al parque";
  const doc = render({ ...ORD_155373, cliente: { ...ORD_155373.cliente, nombre }, direccion });
  expect(text(doc.querySelector('[data-blk="dest"]'))).toContain(nombre);
  expect(text(doc.querySelector('[data-blk="dest"]'))).toContain(direccion);
});

// Casos borde y rulings del controlador para la Tarea 7
it("raíz «lbl desp» con marco, medidas en mm/pt e ignora la parte (no hay continuaciones ni Code128 extra)", () => {
  const ro = renderOrder(ORD_155373);
  const t = withConfig(desp, { custom: [{ type: "text", text: "Frágil", style: "box", align: "center", cond: "all" }] });
  const html = renderLabel("despacho", t, ro, size, fullPart(ro));
  expect(renderLabel("despacho", t, ro, size, { from: 5, to: 6, page: 2, pages: 2, last: true })).toBe(html);
  expect(renderLabel("despacho", t, ro, size, { from: 0, to: 5, page: 1, pages: 2, last: false })).toBe(html);
  expect(text(parse(html).querySelector('[data-blk="custom"]'))).toBe("Frágil");
  const root = parse(html).body.firstElementChild!;
  expect(root.getAttribute("class")).toBe("lbl desp");
  expect(root.getAttribute("style")).toBe("width:100mm;height:150mm;padding:4mm;font-size:8.2pt");
  expect(root.children).toHaveLength(1);
  expect(root.firstElementChild!.getAttribute("class")).toBe("frame");
  expect(parse(html).querySelector('[data-blk="cont-head"], .cont')).toBeNull();
  expect(parse(html).querySelectorAll(".bc svg")).toHaveLength(1);
});
it("orden de bloques de la plantilla; solo ids de despacho (los de picking y los desconocidos se saltan)", () => {
  const t = withConfig(desp, { blocks: [{ id: "cab", on: true, fields: { logo: true, nombre: true } }, { id: "nuevo", on: true, fields: { x: true } }, ...[...desp.config.blocks].reverse()] });
  expect(Array.from(render(ORD_158663, t).querySelectorAll("[data-blk]")).map((b) => b.getAttribute("data-blk"))).toEqual(["pie", "ident", "dest", "cour", "rem"]);
});
it("QR de 22 mm al rastreo y barras de 66 × 12 mm con el número", () => {
  const doc = render(ORD_158663);
  expect(doc.querySelector('[data-blk="ident"] .qr svg')!.outerHTML).toBe(parse(qrSvg("https://powip.lat/rastreo/ORD-158663", 22)).querySelector("svg")!.outerHTML);
  const bars = doc.querySelector('[data-blk="ident"] .bc svg')!;
  expect([bars.getAttribute("width"), bars.getAttribute("height")]).toEqual(["66mm", "12mm"]);
  expect(text(doc.querySelector('[data-blk="ident"] .bc .bt'))).toBe("ORD-158663");
});
it("sin landing: sin QR y sin link de seguimiento (nunca un /rastreo relativo)", () => {
  const ro = enrichLabelOrder(ORD_158663, COMPANY, "");
  const doc = parse(renderLabel("despacho", desp, ro, size, fullPart(ro)));
  expect(doc.querySelector(".qr")).toBeNull();
  expect(text(doc.querySelector('[data-blk="pie"]'))).toBe("◆ Generado por POWIP");
  expect(text(doc.body)).not.toContain("rastreo");
  const soloLink = setBlock(desp, "pie", { fields: { powip: false } });
  expect(parse(renderLabel("despacho", soloLink, ro, size, fullPart(ro))).querySelector('[data-blk="pie"]')).toBeNull();
});
it("oficina igual a la agencia: no se repite si Destinatario imprime la agencia; sale en Courier si no (una vez, nunca cero)", () => {
  const sinDireccion = render(ORD_158663, setBlock(desp, "dest", { fields: { direccion: false } }));
  expect(text(sinDireccion.querySelector('[data-blk="cour"]'))).toBe("Courier Shalom Recojo en agencia Oficina: Shalom Andahuaylas Código: 123456 Clave: 4821 Zona Provincias Andahuaylas");
  expect(text(sinDireccion.body).match(/Shalom Andahuaylas/g)).toHaveLength(1);
  const sinDest = render(ORD_158663, setBlock(desp, "dest", { on: false }));
  expect(text(sinDest.querySelector('[data-blk="cour"]'))).toContain("Oficina: Shalom Andahuaylas");
  expect(text(sinDest.body).match(/Shalom Andahuaylas/g)).toHaveLength(1);
  // Destinatario apagado pero la dirección es obligatoria del courier: la agencia sale allí y la oficina no se repite.
  const requerida = withConfig(setBlock(shalomVariant(), "dest", { on: false }), { required: { dest: ["direccion"] } });
  const doc = render(ORD_158663, requerida);
  expect(text(doc.querySelector('[data-blk="cour"]'))).not.toContain("Oficina");
  expect(text(doc.body).match(/Shalom Andahuaylas/g)).toHaveLength(1);
});
it("oficina distinta de la agencia: se imprime", () =>
  expect(text(render({ ...ORD_158663, oficina: "Shalom Talavera" }).querySelector('[data-blk="cour"]'))).toContain("Oficina: Shalom Talavera"));
it("clave: oculta gana, apagada no sale y el que no es dueño no ve «Clave»", () => {
  const oculta = render({ ...ORD_158663, clave: null, clave_oculta: true });
  expect(text(oculta.querySelector('[data-blk="cour"]'))).toContain("Clave oculta (pago pendiente)");
  const ambas = render({ ...ORD_158663, clave_oculta: true });
  expect(text(ambas.querySelector('[data-blk="cour"]'))).toContain("Clave oculta (pago pendiente)");
  expect(text(ambas.body)).not.toContain("4821");
  const apagada = render(ORD_158663, setBlock(desp, "cour", { fields: { clave: false } }));
  expect(text(apagada.body)).not.toContain("4821");
  expect(text(apagada.querySelector('[data-blk="cour"]'))).not.toContain("Clave");
  expect(text(render({ ...ORD_158663, clave: null, clave_oculta: false }).querySelector('[data-blk="cour"]'))).not.toContain("Clave");
});
it("regla de vacío sin hideEmpty: retiro, zona y tracking con «—»", () => {
  const t = withConfig(desp, { opts: { ...desp.config.opts, hideEmpty: false } });
  expect(text(render(ORD_158962, t).querySelector('[data-blk="cour"]'))).toBe("Courier Shalom Recojo en agencia Oficina: — Código: — Clave: — Zona Provincias Arequipa");
  expect(text(render(ORD_158962, t).querySelector('[data-blk="ident"]'))).toContain("Tracking —");
  expect(text(render({ ...ORD_158663, provincia: null }, t).querySelector('[data-blk="cour"]'))).toContain("Zona —");
  const conVacios = render({ ...ORD_158663, provincia: null });
  expect(text(conVacios.querySelector('[data-blk="cour"]'))).not.toContain("Zona");
  expect(text(conVacios.querySelector('[data-blk="cour"]'))).toContain("Andahuaylas");
});
it("cobro: pagado → «PAGADO · NO COBRAR S/ 0.00» (con el medio del adelanto) y método en mayúsculas si está visible", () => {
  const v = setBlock(shalomVariant(), "cobro", { on: true, fields: { metodo: true } });
  const paid = render(ORD_155373, v);
  expect(text(paid.querySelector('[data-blk="cobro"] .band.paid .l'))).toBe("PAGADO · NO COBRAR MERCADO PAGO");
  expect(text(paid.querySelector('[data-blk="cobro"] .band.paid .a'))).toBe("S/ 0.00");
  expect(text(render(ORD_158663, v).querySelector('[data-blk="cobro"] .band:not(.paid) .l'))).toBe("COBRAR AL ENTREGAR YAPE");
  expect(text(render({ ...ORD_158663, montos: { ...ORD_158663.montos, por_cobrar: -500 } }, v).querySelector('[data-blk="cobro"] .a'))).toBe("S/ 0.00");
});
it("el courier reconoce la etiqueta: nombre grande, courier y zona medianos, agencia y ubicación en negrita", () => {
  const doc = render(ORD_158663);
  expect(text(doc.querySelector('[data-blk="dest"] .big'))).toBe("María Fernanda Quispe Huamán");
  expect(Array.from(doc.querySelectorAll('[data-blk="cour"] .mid')).map(text)).toEqual(["Shalom", "Provincias"]);
  expect(doc.querySelector('[data-blk="cour"]')!.getAttribute("class")).toBe("b grid2");
  const lineas = Array.from(doc.querySelectorAll('[data-blk="dest"] .t2'));
  expect(lineas.map(text)).toEqual(["Agencia: Shalom Andahuaylas", "Andahuaylas · Apurímac"]);
  for (const l of lineas) expect(l.getAttribute("style")).toContain("font-weight:700");
  expect(Array.from(doc.querySelectorAll('[data-blk="dest"] .mid')).map(text)).toEqual(["70123456", "984 111 222"]);
});
it("remitente: razón social sin RUC con su campo, «razon» como nombre y tienda fuera de la sesión", () => {
  expect(text(render(ORD_158663, setBlock(desp, "rem", { fields: { razon: true } })).querySelector('[data-blk="rem"] .xs'))).toBe("Corporacion Aranni SAC · Jr. Iquique 807 - Breña · +51 947 424 006");
  const razon = render(ORD_158663, { ...desp, header_mode: "razon" });
  expect(text(razon.querySelector('[data-blk="rem"] .t1'))).toBe("Corporacion Aranni SAC");
  expect(text(razon.querySelector('[data-blk="rem"] .xs'))).toBe("Jr. Iquique 807 - Breña · +51 947 424 006");
  const huerfano = render({ ...ORD_158663, store_id: null });
  expect(text(huerfano.querySelector('[data-blk="rem"]'))).toBe("CA Corporacion Aranni SAC Jr. Iquique 807 - Breña · +51 947 424 006 Remite");
  expect(text(huerfano.body)).not.toContain("undefined");
  expect(render(ORD_158663).querySelector('[data-blk="rem"] .lg img')!.getAttribute("src")).toBe("https://cdn.test/kunca.png");
});
it("escapa los datos del pedido y los títulos de la plantilla", () => {
  const o = { ...ORD_158663, courier: "<i>Sh</i>", agencia: '<img src=x onerror="alert(1)">', cliente: { ...ORD_158663.cliente, nombre: "<b>Ana</b>", telefono: "<u>9</u>" }, tracking: "<s>T</s>" };
  const doc = render(o, withConfig(desp, { labels: { "dest.nombre": "<em>Para</em>", "rem.tag": '"><script>x</script>' } }));
  expect(doc.querySelector("i, u, s, em, script, [onerror]")).toBeNull();
  expect(Array.from(doc.querySelectorAll("img")).map((img) => img.getAttribute("src"))).toEqual(["https://cdn.test/kunca.png"]);
  expect(text(doc.querySelector('[data-blk="dest"]'))).toContain('Agencia: <img src=x onerror="alert(1)">');
  expect(text(doc.querySelector('[data-blk="dest"] .big'))).toBe("<b>Ana</b>");
  expect(text(doc.querySelector('[data-blk="dest"] .k'))).toBe("<em>Para</em>");
  expect(text(doc.querySelector('[data-blk="cour"] .mid'))).toBe("<i>Sh</i>");
  expect(text(doc.querySelector('[data-blk="rem"] .k'))).toBe('"><script>x</script>');
});

// Adenda de la auditoría (FEAT-40): nombres legibles, referencia y retiro en tienda
const sinOcultarVacios = withConfig(desp, { opts: { ...desp.config.opts, hideEmpty: false } });
const destLineas = (doc: Document) => Array.from(doc.querySelectorAll('[data-blk="dest"] .t2')).map(text);

it("cobro: el medio de pago llega como código y sale con su nombre, en mayúsculas; uno desconocido, tal cual", () => {
  const v = setBlock(shalomVariant(), "cobro", { on: true, fields: { metodo: true } });
  const banda = (metodo_pago: string) => text(render({ ...ORD_158663, metodo_pago }, v).querySelector('[data-blk="cobro"] .l'));
  expect([banda("MERCADO_PAGO"), banda("BANCO_NACION"), banda("GIFT_CARD")]).toEqual(["COBRAR AL ENTREGAR MERCADO PAGO", "COBRAR AL ENTREGAR BANCO DE LA NACIÓN", "COBRAR AL ENTREGAR GIFT_CARD"]);
});

describe("referencia de la dirección (adenda punto 2)", () => {
  const conRef = { ...ORD_155373, referencia: "Frente al parque" };
  it("«Ref: …» debajo de la dirección del destinatario", () => {
    expect(destLineas(render(conRef))).toEqual(["Av. Caminos del Inca 1250, Dpto 302", "Ref: Frente al parque", "Santiago de Surco · Lima"]);
    expect(destLineas(render(conRef, withConfig(desp, { labels: { "dest.referencia": "Referencia" } })))).toContain("Referencia: Frente al parque");
  });
  it("campo apagado no sale; sin referencia, con «ocultar vacíos» no sale y sin él, «Ref: —»", () => {
    expect(destLineas(render(conRef, setBlock(desp, "dest", { fields: { referencia: false } })))).toEqual(["Av. Caminos del Inca 1250, Dpto 302", "Santiago de Surco · Lima"]);
    expect(destLineas(render(ORD_155373))).toEqual(["Av. Caminos del Inca 1250, Dpto 302", "Santiago de Surco · Lima"]);
    expect(destLineas(render(ORD_155373, sinOcultarVacios))).toEqual(["Av. Caminos del Inca 1250, Dpto 302", "Ref: —", "Santiago de Surco · Lima"]);
  });
  it("solo a domicilio: con recojo en agencia no hay «Ref» (ni con referencia, ni «Ref: —» sin ocultar vacíos)", () => {
    const agencia = { ...ORD_158663, referencia: "Frente al parque" };
    for (const doc of [render(agencia), render(agencia, sinOcultarVacios)]) {
      expect(destLineas(doc)).toEqual(["Agencia: Shalom Andahuaylas", "Andahuaylas · Apurímac"]);
      expect(text(doc.body)).not.toMatch(/Ref:|Frente al parque/);
    }
  });
});

describe("banda pagada con el medio del adelanto (mockup L541)", () => {
  const v = setBlock(shalomVariant(), "cobro", { on: true, fields: { metodo: true } });
  const banda = (doc: Document) => text(doc.querySelector('[data-blk="cobro"] .band.paid .l'));
  it("debajo de «PAGADO · NO COBRAR», en mayúsculas y con su nombre; el método de un pago pendiente no cuenta", () => {
    const doc = render({ ...ORD_155373, adelanto_metodo: "BANCO_NACION" }, v);
    expect(doc.querySelector('[data-blk="cobro"] .band.paid .l br')).not.toBeNull();
    expect(banda(doc)).toBe("PAGADO · NO COBRAR BANCO DE LA NACIÓN");
    expect(banda(render({ ...ORD_155373, metodo_pago: "YAPE" }, v))).toBe("PAGADO · NO COBRAR MERCADO PAGO");
  });
  it("sin medio del adelanto no sale nada (tampoco «—»); con el método apagado, tampoco", () => {
    const sinMedio = { ...ORD_155373, adelanto_metodo: null };
    expect(banda(render(sinMedio, v))).toBe("PAGADO · NO COBRAR");
    expect(banda(render(sinMedio, withConfig(v, { opts: { ...v.config.opts, hideEmpty: false } })))).toBe("PAGADO · NO COBRAR");
    expect(banda(render(ORD_155373, setBlock(v, "cobro", { fields: { metodo: false } })))).toBe("PAGADO · NO COBRAR");
  });
});

describe("retiro en tienda (adenda punto 1)", () => {
  const conDatos = { ...ORD_TIENDA, direccion: "Av. Otra 1", referencia: "Frente al parque", distrito: "Miraflores", provincia: "Lima", departamento: "Lima" };
  it("«Retiro en tienda» sin zona; el destinatario sin dirección, referencia ni ubicación", () => {
    const doc = render(ORD_TIENDA);
    expect(text(doc.querySelector('[data-blk="cour"]'))).toBe("Retiro en tienda");
    expect(text(doc.querySelector('[data-blk="dest"]'))).toBe("Destinatario César Rojas Llanos DNI 72000111 Teléfono 952 000 111");
    expect(text(render(ORD_TIENDA, sinOcultarVacios).querySelector('[data-blk="cour"]'))).toBe("Courier — Retiro en tienda Oficina: — Código: — Clave: —");
  });
  it("tampoco con «—» sin ocultar vacíos, ni si el pedido trajera dirección, referencia o ubicación", () => {
    for (const doc of [render(ORD_TIENDA, sinOcultarVacios), render(conDatos), render(conDatos, sinOcultarVacios)]) {
      expect(text(doc.querySelector('[data-blk="cour"]'))).not.toMatch(/Zona|Lima|Provincias|Miraflores/);
      expect(destLineas(doc)).toEqual([]);
      expect(text(doc.body)).not.toMatch(/Av\. Otra|Frente al parque|Miraflores/);
    }
  });
});

it("medios de pago combinados (« / » de ms-ventas): banda pendiente y pagada con cada nombre, en mayúsculas", () => {
  const v = setBlock(shalomVariant(), "cobro", { on: true, fields: { metodo: true } });
  expect(text(render({ ...ORD_158663, metodo_pago: "MERCADO_PAGO / YAPE" }, v).querySelector('[data-blk="cobro"] .l'))).toBe("COBRAR AL ENTREGAR MERCADO PAGO / YAPE");
  expect(text(render({ ...ORD_155373, adelanto_metodo: "YAPE / PLIN" }, v).querySelector('[data-blk="cobro"] .band.paid .l'))).toBe("PAGADO · NO COBRAR YAPE / PLIN");
});

describe("tracking grande (LivNativa): el tracking con el tamaño del Nº de pedido", () => {
  const nums = (doc: Document) => Array.from(doc.querySelectorAll('[data-blk="ident"] .num')).map((el) => el.textContent);
  const conGrande = (fields: Record<string, boolean> = {}) => setBlock(desp, "ident", { fields: { tracking_grande: true, ...fields } });

  it("apagado o ausente: la etiqueta es idéntica a la de siempre", () => {
    // Un backend viejo manda la plantilla sin el campo.
    const sinClave = withConfig(desp, {
      blocks: desp.config.blocks.map((b) => ({ ...b, fields: Object.fromEntries(Object.entries(b.fields).filter(([k]) => k !== "tracking_grande")) })),
    });
    const html = (t: typeof desp) => render(ORD_158663, t).body.innerHTML;
    expect(html(setBlock(desp, "ident", { fields: { tracking_grande: false } }))).toBe(html(sinClave));
    expect(nums(render(ORD_158663, sinClave))).toEqual(["ORD-158663"]);
  });
  it("encendido: título y número grande, una sola vez, sin tocar el Nº de pedido", () => {
    const doc = render(ORD_158663, conGrande());
    expect(nums(doc)).toEqual(["ORD-158663", "SH-998877"]);
    expect(doc.body.textContent?.split("SH-998877")).toHaveLength(2);
    expect(doc.querySelectorAll('[data-blk="ident"] .k')[1]?.textContent).toBe("Tracking");
  });
  it("con el campo Tracking apagado, o sin tracking en el pedido, no imprime nada", () => {
    expect(nums(render(ORD_158663, conGrande({ tracking: false })))).toEqual(["ORD-158663"]);
    expect(nums(render({ ...ORD_158663, tracking: null }, conGrande()))).toEqual(["ORD-158663"]);
  });
  it("un tracking larguísimo se parte en vez de salirse, y va escapado", () => {
    const el = render({ ...ORD_158663, tracking: "<b>" + "9".repeat(60) }, conGrande()).querySelectorAll<HTMLElement>('[data-blk="ident"] .num')[1];
    expect(el.textContent).toBe("<b>" + "9".repeat(60));
    expect(el.getAttribute("style")).toContain("overflow-wrap:anywhere");
  });
});
it("FEAT-44: el cambio dice qué se entrega y qué se recoge; un faltante, solo de qué pedido es", () => {
  const cambio = { tipo: "CAMBIO" as const, origen: "ORD-1", entrega: ["1 × Polo <M>"], recoge: ["1 × Polo S"] };
  const doc = text(render({ ...ORD_158663, cambio }).querySelector('[data-blk="ident"]'));
  expect(doc).toContain("CAMBIO de ORD-1");
  expect(doc).toContain("Entrega: 1 × Polo <M>");
  expect(doc).toContain("Recoge: 1 × Polo S");
  expect(text(render({ ...ORD_158663, cambio: { ...cambio, tipo: "FALTANTE", recoge: [] } }).body)).not.toContain("Entrega: 1 ×");
});
