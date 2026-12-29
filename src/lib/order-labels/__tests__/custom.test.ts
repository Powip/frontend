import { DATA_FIELD_KEYS, dataFieldValue } from "@/lib/order-labels/dataFields";
import { customFieldsHtml, fillVariables } from "@/lib/order-labels/custom";
import type { CustomField, DataFieldKey } from "@/lib/order-labels/types";
import { ORD_155373, ORD_158663, ORD_158962, ORD_TIENDA, defaultTemplate, parse, renderOrder, text, withConfig } from "./fixtures";

const o = renderOrder(ORD_158663);
const tpl = (custom: CustomField[], opts = {}) => withConfig(defaultTemplate("picking"), { custom, opts: { hideZero: true, hideEmpty: true, loc: "dpd", ...opts } });
const base = { style: "" as const, align: "center" as const, cond: "all" as const };
/** Un campo propio con valores de otro tipo (lo que podría traer una config desfasada o mal escrita). */
const loose = (f: Record<string, unknown>) => ({ ...base, ...f }) as unknown as CustomField;

it("dataFieldValue: el mismo texto que imprime la etiqueta; vacío = \"\"", () => {
  expect(DATA_FIELD_KEYS.map((k) => dataFieldValue(k, o))).toEqual([
    "ORD-158663", "18/11/26", "", "POR DESPACHAR", "KUNCA", "WhatsApp", "María Fernanda Quispe Huamán", "984 111 222", "70123456", "Shalom Andahuaylas", "",
    "Andahuaylas", "Andahuaylas", "Apurímac", "Shalom", "Recojo en agencia", "KUNCA", "GE-202611-02552", "SH-998877", "Shalom Andahuaylas",
    "123456", "Yape", "S/ 199.00", "S/ 30.00", "S/ 169.00", "3", "3", "Llamar antes de despachar.", ""]);
  const p = renderOrder(ORD_158962);
  expect([dataFieldValue("guia", p), dataFieldValue("adelanto", p), dataFieldValue("nota", p)]).toEqual(["", "", ""]);
});
it("dataFieldValue: pedido entregado a domicilio, sin adelanto ni por cobrar, con campos nulos o en blanco", () => {
  const d = renderOrder(ORD_155373);
  expect(dataFieldValue("direccion", d)).toBe("Av. Caminos del Inca 1250, Dpto 302");
  expect(dataFieldValue("modalidad", d)).toBe("Envío a domicilio");
  expect(dataFieldValue("cobrar", d)).toBe("S/ 0.00");
  expect(dataFieldValue("items", d)).toBe("6"); // líneas, no unidades
  expect(dataFieldValue("unidades", d)).toBe("7");
  expect(dataFieldValue("metodo", d)).toBe(""); // metodo_pago nulo
  // por_cobrar negativo (dato corrupto) no se imprime negativo
  expect(dataFieldValue("cobrar", renderOrder({ ...ORD_158663, montos: { ...ORD_158663.montos, por_cobrar: -500 } }))).toBe("S/ 0.00");
  const blank = renderOrder({ ...ORD_158663, canal: "  ", cliente: { nombre: " Ana ", telefono: null, dni: "" }, courier: null, items: [], unidades: 0 });
  expect([dataFieldValue("canal", blank), dataFieldValue("cliente", blank), dataFieldValue("telefono", blank), dataFieldValue("dni", blank), dataFieldValue("courier", blank)]).toEqual(["", "Ana", "", "", ""]);
  expect([dataFieldValue("items", blank), dataFieldValue("unidades", blank)]).toEqual(["0", "0"]);
});
it("dataFieldValue: entrega, referencia y nombres legibles del canal y del medio de pago (adenda de la auditoría)", () => {
  const r = renderOrder({ ...ORD_155373, entrega: "20/11/26", referencia: " Frente al parque ", canal: "TIENDA_FISICA", metodo_pago: "MERCADO_PAGO" });
  expect((["entrega", "referencia", "canal", "metodo"] as DataFieldKey[]).map((k) => dataFieldValue(k, r))).toEqual(["20/11/26", "Frente al parque", "Tienda física", "Mercado Pago"]);
  const raros = renderOrder({ ...ORD_158663, canal: "LIVE TIKTOK", metodo_pago: "GIFT_CARD" });
  expect([dataFieldValue("canal", raros), dataFieldValue("metodo", raros)]).toEqual(["LIVE TIKTOK", "GIFT_CARD"]);
});
it("dataFieldValue: retiro en tienda → modalidad «Retiro en tienda», sin dirección ni referencia aunque llegaran", () => {
  const t = renderOrder({ ...ORD_TIENDA, direccion: "Av. Otra 1", referencia: "Frente al parque" });
  expect((["modalidad", "direccion", "referencia", "canal"] as DataFieldKey[]).map((k) => dataFieldValue(k, t))).toEqual(["Retiro en tienda", "", "", "Tienda física"]);
});
it("{entrega} y {referencia} como variables", () =>
  expect(text(parse(customFieldsHtml(tpl([{ ...base, type: "text", text: "Entregar el {entrega} · {referencia}" }]), renderOrder({ ...ORD_155373, entrega: "20/11/26", referencia: "Frente al parque" }))).body))
    .toBe("Entregar el 20/11/26 · Frente al parque"));
it("dataFieldValue «asesora»: nombre recortado; sin asesora, en blanco o de un servidor viejo (sin el campo) → \"\"", () => {
  expect(dataFieldValue("asesora", renderOrder({ ...ORD_158663, asesora: "  Rosa Díaz " }))).toBe("Rosa Díaz");
  expect(dataFieldValue("asesora", renderOrder({ ...ORD_158663, asesora: null }))).toBe("");
  expect(dataFieldValue("asesora", renderOrder({ ...ORD_158663, asesora: "   " }))).toBe("");
  expect(dataFieldValue("asesora", o)).toBe("");
});
it("campo propio «Asesora»: con asesora imprime «Asesora: Nombre»; sin asesora no deja un «Asesora:» colgando", () => {
  const t = tpl([{ ...base, type: "data", field: "asesora" }]);
  expect(text(parse(customFieldsHtml(t, renderOrder({ ...ORD_158663, asesora: "Rosa Díaz" }))).body)).toBe("Asesora: Rosa Díaz");
  expect(customFieldsHtml(t, renderOrder({ ...ORD_158663, asesora: null }))).toBe("");
  expect(customFieldsHtml(t, renderOrder({ ...ORD_158663, asesora: " " }))).toBe("");
});
it("{asesora} como variable; el texto raro del nombre se imprime como texto, no como HTML", () => {
  const t = tpl([{ ...base, type: "text", text: "Vendió: {asesora}" }]);
  expect(text(parse(customFieldsHtml(t, renderOrder({ ...ORD_158663, asesora: "Ana & <b>Lu</b> \"ñ\" 😀" }))).body)).toBe("Vendió: Ana & <b>Lu</b> \"ñ\" 😀");
  expect(parse(customFieldsHtml(t, renderOrder({ ...ORD_158663, asesora: "<img src=x onerror=y>" }))).querySelector("img")).toBeNull();
});
it("dataFieldValue: una clave que no existe da \"\" (ni «undefined» ni propiedades heredadas)", () => {
  expect(dataFieldValue("clave" as DataFieldKey, o)).toBe("");
  expect(dataFieldValue("constructor" as DataFieldKey, o)).toBe("");
});
it("{cobrar} y {metodo} imprimen los datos reales del pedido (doc §10.2)", () =>
  expect(text(parse(customFieldsHtml(tpl([{ ...base, type: "text", text: "Cobrar {cobrar} con {metodo}" }]), o)).body)).toBe("Cobrar S/ 169.00 con Yape"));
it("{metodo} con medios combinados: cada uno con su nombre", () =>
  expect(text(parse(customFieldsHtml(tpl([{ ...base, type: "text", text: "Cobrar {cobrar} con {metodo}" }]), renderOrder({ ...ORD_158663, metodo_pago: "YAPE / PLIN" }))).body))
    .toBe("Cobrar S/ 169.00 con Yape / Plin"));
it("el HTML del usuario y de los datos se imprime como texto; {abc} y {clave} quedan tal cual", () => {
  const html = customFieldsHtml(tpl([{ ...base, type: "text", text: "<script>x()</script> {abc} {clave} {cliente}" }]), renderOrder({ ...ORD_158663, cliente: { ...ORD_158663.cliente, nombre: "<img src=x onerror=y>" } }));
  const doc = parse(html);
  expect(doc.querySelector("script, img")).toBeNull();
  expect(text(doc.body)).toBe("<script>x()</script> {abc} {clave} <img src=x onerror=y>");
});
it("fillVariables: HTML escapado, variables sin valor quedan vacías y las heredadas del objeto no se tocan", () => {
  expect(fillVariables("A & B {cliente}", o)).toBe("A &amp; B María Fernanda Quispe Huamán");
  expect(fillVariables("[{adelanto}]", renderOrder(ORD_158962))).toBe("[]");
  expect(fillVariables("{constructor} {toString} {__proto__} {}", o)).toBe("{constructor} {toString} {__proto__} {}");
  expect(fillVariables("{nota}", renderOrder({ ...ORD_158663, nota: "\"hola\" <b>" }))).toBe("&quot;hola&quot; &lt;b&gt;");
  expect(fillVariables("{numero}$&{numero}", o)).toBe("ORD-158663$&amp;ORD-158663"); // `$&` del texto no se interpreta como patrón de reemplazo
});
it("condición cod / paid", () => {
  const f = [{ ...base, type: "text" as const, text: "COD", cond: "cod" as const }, { ...base, type: "text" as const, text: "PAGADO", cond: "paid" as const }];
  expect(text(parse(customFieldsHtml(tpl(f), o)).body)).toBe("COD");
  expect(text(parse(customFieldsHtml(tpl(f), renderOrder(ORD_155373))).body)).toBe("PAGADO");
});
it("condición: sin cond cuenta como «todos»; una que no se conoce no se imprime; por_cobrar negativo es pagado", () => {
  const f = [loose({ type: "text", text: "T", cond: undefined }), loose({ type: "text", text: "X", cond: "lima" })];
  expect(text(parse(customFieldsHtml(tpl(f), o)).body)).toBe("T");
  const neg = renderOrder({ ...ORD_158663, montos: { ...ORD_158663.montos, por_cobrar: -100 } });
  expect(text(parse(customFieldsHtml(tpl([{ ...base, type: "text", text: "PAGADO", cond: "paid" }]), neg)).body)).toBe("PAGADO");
});
it("dato del pedido: título por defecto, título propio, sin título y vacío con/sin hideEmpty", () => {
  const d = (field: DataFieldKey, label?: string) => ({ ...base, type: "data" as const, field, label });
  expect(text(parse(customFieldsHtml(tpl([d("guia")]), o)).body)).toBe("Nº de guía: GE-202611-02552");
  expect(text(parse(customFieldsHtml(tpl([d("cobrar", "Cobrar")]), o)).body)).toBe("Cobrar: S/ 169.00");
  expect(text(parse(customFieldsHtml(tpl([d("cobrar", "")]), o)).body)).toBe("S/ 169.00");
  expect(customFieldsHtml(tpl([d("guia")]), renderOrder(ORD_158962))).toBe("");
  expect(text(parse(customFieldsHtml(tpl([d("guia")], { hideEmpty: false }), renderOrder(ORD_158962))).body)).toBe("Nº de guía: —");
});
it("dato del pedido: el valor va en negrita y el título propio con HTML se imprime como texto", () => {
  const html = customFieldsHtml(tpl([{ ...base, type: "data", field: "cobrar", label: "<i>Cobrar</i> \"ya\"" }]), o);
  const doc = parse(html);
  expect(doc.querySelector("i")).toBeNull();
  expect(doc.querySelector("b")!.textContent).toBe("S/ 169.00");
  expect(text(doc.body)).toBe("<i>Cobrar</i> \"ya\": S/ 169.00");
  expect(text(parse(customFieldsHtml(tpl([{ ...base, type: "data", field: "cobrar", label: "   " }]), o)).body)).toBe("S/ 169.00"); // título en blanco = sin título
});
it("dato del pedido sin `field` o con uno que no existe se salta; el resto de la etiqueta sale igual", () => {
  const rotos = [loose({ type: "data" }), loose({ type: "data", field: "clave" }), loose({ type: "data", field: "constructor" }), loose({ type: "data", field: null }), loose({ type: "data", field: 7 })];
  expect(customFieldsHtml(tpl(rotos), o)).toBe("");
  expect(customFieldsHtml(tpl(rotos, { hideEmpty: false }), o)).toBe("");
  expect(text(parse(customFieldsHtml(tpl([...rotos, { ...base, type: "data", field: "numero" }]), o)).body)).toBe("Nº de pedido: ORD-158663");
});
it("imagen en escala de grises con alto fijo; sin URL o con URL insegura no imprime nada", () => {
  const img = (img_url?: string) => ({ ...base, type: "img" as const, img_url, img_size: "m" as const });
  const el = parse(customFieldsHtml(tpl([img("https://cdn.test/fragil.png")]), o)).querySelector("img")!;
  expect(el.getAttribute("style")).toContain("height:14mm");
  expect(el.getAttribute("style")).toContain("filter:grayscale(1) contrast(1.3)");
  expect(customFieldsHtml(tpl([img(), img("javascript:alert(1)")]), o)).toBe("");
});
it("imagen: alto 8 / 14 / 22 mm según el tamaño (sin tamaño = mediano), sin alt, y la URL va escapada en el atributo", () => {
  const heights = (img_size?: unknown) =>
    parse(customFieldsHtml(tpl([loose({ type: "img", img_url: "https://cdn.test/a.png", img_size })]), o)).querySelector("img")!.getAttribute("style")!;
  expect(heights("s")).toContain("height:8mm");
  expect(heights("l")).toContain("height:22mm");
  expect(heights(undefined)).toContain("height:14mm");
  expect(heights("xl")).toContain("height:14mm");
  for (const raro of ["constructor", "__proto__", "toString", 5, null]) expect(heights(raro)).toContain("height:14mm;"); // nada heredado del objeto llega al atributo
  expect(heights("m")).toContain("max-width:100%");
  const url = 'https://cdn.test/a.png?x="onerror="alert(1)&y=<z>';
  const html = customFieldsHtml(tpl([loose({ type: "img", img_url: url })]), o);
  const el = parse(html).querySelector("img")!;
  expect(el.getAttribute("src")).toBe(url);
  expect(el.getAttributeNames().sort()).toEqual(["alt", "src", "style"]);
  expect(el.getAttribute("alt")).toBe("");
  expect(html).not.toContain('"onerror');
});
it("imagen: ni sin img_url, ni con esquemas que no son imagen, ni con un img_url que no es texto", () => {
  const bad = [undefined, "", "   ", "data:text/html,<b>", "data:image/svg+xml;base64,AA", "vbscript:x", 5, null, {}];
  expect(customFieldsHtml(tpl(bad.map((img_url) => loose({ type: "img", img_url }))), o)).toBe("");
});
it("estilos: recuadro y destacado se centran; normal respeta la alineación", () => {
  const html = customFieldsHtml(tpl([{ ...base, type: "text", text: "A", style: "box", align: "left" }, { ...base, type: "text", text: "B", align: "left" }]), o);
  const [a, b] = Array.from(parse(html).querySelectorAll(".cf"));
  expect(a.className).toBe("cf box"); expect(a.getAttribute("style")).toBe("text-align:center");
  expect(b.getAttribute("style")).toBe("text-align:left");
});
it("estilos: destacado = «cf dest»; normal = «cf» sin espacio de más; la imagen respeta la alineación", () => {
  const html = customFieldsHtml(tpl([{ ...base, type: "text", text: "A", style: "dest" }, { ...base, type: "data", field: "numero", style: "dest" }, { ...base, type: "text", text: "N" },
    { ...base, type: "img", img_url: "https://cdn.test/a.png", align: "left" }, { ...base, type: "img", img_url: "https://cdn.test/a.png", align: "center" }]), o);
  expect(html).toContain('<div class="cf dest" style="text-align:center">A</div>');
  expect(html).toContain('<div class="cf" style="text-align:center">N</div>');
  const cf = Array.from(parse(html).querySelectorAll(".cf"));
  expect(cf.map((e) => e.className)).toEqual(["cf dest", "cf dest", "cf", "cf", "cf"]);
  expect(cf.slice(3).map((e) => e.getAttribute("style"))).toEqual(["text-align:left", "text-align:center"]);
});
it("estilo y alineación fuera de la lista no llegan al atributo: se usa el valor por defecto", () => {
  const evil = loose({ type: "text", text: "A", style: 'box" onmouseover="x()', align: 'left;background:url(//evil)' });
  const doc = parse(customFieldsHtml(tpl([evil, loose({ type: "text", text: "B", style: "BOX", align: "right" }), loose({ type: "text", text: "C", style: null, align: undefined }),
    loose({ type: "img", img_url: "https://cdn.test/a.png", align: "justify" })]), o));
  const cf = Array.from(doc.querySelectorAll(".cf"));
  expect(cf.map((e) => e.className)).toEqual(["cf", "cf", "cf", "cf"]);
  expect(cf.map((e) => e.getAttribute("style"))).toEqual(["text-align:center", "text-align:center", "text-align:center", "text-align:center"]);
  expect(doc.body.innerHTML).not.toContain("onmouseover");
  expect(doc.body.innerHTML).not.toContain("evil");
});
it("un campo `text` vacío o en blanco, o de un tipo que no se conoce, no imprime nada", () => {
  expect(customFieldsHtml(tpl([{ ...base, type: "text", text: "" }, { ...base, type: "text", text: "  \n " }, { ...base, type: "text" }, loose({ type: "text", text: 5 }), loose({ type: "qr" }), loose({}),
    null as unknown as CustomField, "x" as unknown as CustomField]), o)).toBe("");
});
it("un texto que queda vacío al llenar las variables no imprime una caja vacía con «ocultar vacíos»", () => {
  const vacio = renderOrder(ORD_158962);
  const f = [{ ...base, type: "text" as const, text: "{adelanto}", style: "dest" as const }];
  expect(customFieldsHtml(tpl(f), vacio)).toBe("");
  expect(customFieldsHtml(tpl(f, { hideEmpty: false }), vacio)).toBe('<div class="cf dest" style="text-align:center"></div>');
});
it("sin campos propios (o una config sin `custom`) no imprime nada y no lanza", () => {
  expect(customFieldsHtml(tpl([]), o)).toBe("");
  expect(customFieldsHtml(withConfig(defaultTemplate("picking"), { custom: undefined as unknown as CustomField[] }), o)).toBe("");
});
it("los campos salen en el orden de la plantilla, uno tras otro", () => {
  const f = ["uno", "dos", "tres"].map((t) => ({ ...base, type: "text" as const, text: t }));
  expect(Array.from(parse(customFieldsHtml(tpl(f), o)).querySelectorAll(".cf")).map((e) => e.textContent)).toEqual(["uno", "dos", "tres"]);
});
