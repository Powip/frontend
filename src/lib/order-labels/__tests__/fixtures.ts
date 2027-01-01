import { TextEncoder } from "node:util";
import { enrichLabelOrder, type LabelCompanyContext, type LabelRenderOrder } from "@/lib/order-labels/enrich";
import type { Measurer } from "@/lib/order-labels/paginator";
import type { LabelOrder, LabelOrderItem, LabelTemplate, LabelTemplatesResponse, LabelTipo, TemplateConfig } from "@/lib/order-labels/types";

// jsdom no trae TextEncoder y `qrcode` lo usa con cualquier texto que tenga minúsculas (la URL del QR): sin esto
// el QR sale vacío en los tests (y `cachedQrMatrix` guarda ese fallo). En el navegador siempre existe.
if (typeof globalThis.TextEncoder === "undefined") Object.defineProperty(globalThis, "TextEncoder", { value: TextEncoder, configurable: true });

const item = (nombre: string, variante: string | null, sku: string | null, precio_lista: number, cantidad = 1): LabelOrderItem =>
  ({ cantidad, nombre, variante, sku, precio_lista, series: null });
const NONE = { tracking: null, oficina: null, codigo_envio: null, clave: null, clave_oculta: false } as const;

// Canal y medios de pago van como códigos del sistema, igual que los manda ms-ventas (adenda de la auditoría, punto 7):
// el renderer los rotula («WhatsApp», «Yape», «Mercado Pago»). Los tres pedidos del mockup no tienen entrega programada
// ni referencia de la dirección.
export const ORD_158663: LabelOrder = {
  id: "o-158663", numero: "ORD-158663", fecha: "18/11/26", entrega: null, estado: "PREPARADO", store_id: "s-kunca", canal: "WHATSAPP",
  cliente: { nombre: "María Fernanda Quispe Huamán", telefono: "984 111 222", dni: "70123456" },
  modalidad: "agencia", agencia: "Shalom Andahuaylas", direccion: null, distrito: "Andahuaylas", provincia: "Andahuaylas", departamento: "Apurímac", referencia: null,
  courier_id: "cour-shalom", courier: "Shalom", almacen: "KUNCA", guia: "GE-202611-02552",
  tracking: "SH-998877", oficina: "Shalom Andahuaylas", codigo_envio: "123456", clave: "4821", clave_oculta: false,
  items: [item("Chompa Ovejera Kunca", "Beige / L", "SHOIMP-9NDOY4-BEI-L", 8900), item("Chompa Ovejera Kunca", "Beige / S", "SHOIMP-9NDOY4-BEI-S", 8900), item("Chompa Ovejera Kunca", "Beige / M", "SHOIMP-9NDOY4-BEI-M", 8900)],
  unidades: 3,
  montos: { productos: 26700, descuento: 6800, envio: 0, igv: 0, total: 19900, adelanto: 3000, por_cobrar: 16900 },
  tax_mode: "INCLUIDO", adelanto_metodo: "YAPE", metodo_pago: "YAPE", nota: "Llamar antes de despachar.",
};
export const ORD_158962: LabelOrder = {
  ...ORD_158663, ...NONE, id: "o-158962", numero: "ORD-158962", fecha: "19/11/26", store_id: "s-kcweb", canal: "WEB",
  cliente: { nombre: "César Rojas Llanos", telefono: "952 000 111", dni: "72000111" },
  agencia: "Shalom Arequipa (Av. Pumacahua)", distrito: "Arequipa", provincia: "Arequipa", departamento: "Arequipa", guia: null,
  items: [item("Chompa Ovejera Unisex", "Beige / L", null, 11500)], unidades: 1,
  montos: { productos: 11500, descuento: 0, envio: 0, igv: 0, total: 11500, adelanto: 0, por_cobrar: 11500 },
  adelanto_metodo: null, metodo_pago: "YAPE", nota: null,
};
export const ORD_155373: LabelOrder = {
  ...ORD_158663, ...NONE, id: "o-155373", numero: "ORD-155373", fecha: "13/11/26", store_id: "s-livii", canal: "WEB",
  cliente: { nombre: "Lucía Paredes Soto", telefono: "987 654 321", dni: "45678901" },
  modalidad: "domicilio", agencia: null, direccion: "Av. Caminos del Inca 1250, Dpto 302", distrito: "Santiago de Surco", provincia: "Lima", departamento: "Lima",
  courier_id: "cour-indriver", courier: "Indriver 1", almacen: "Central Breña", guia: "GE-202611-02481",
  items: [item("Blusa Lino Livii", "Blanco / S", "LIV-BLU-BLA-S", 5900), item("Blusa Lino Livii", "Blanco / M", "LIV-BLU-BLA-M", 5900), item("Pantalón Palazzo Livii", "Negro / M", "LIV-PAL-NEG-M", 7900), item("Top Básico Livii", "Arena / S", "LIV-TOP-ARE-S", 4500, 2), item("Vestido Midi Livii", "Terracota / L", "LIV-VES-TER-L", 12000), item("Cinturón Trenzado Livii", "Camel", "LIV-CIN-CAM", 3500)],
  unidades: 7,
  montos: { productos: 44200, descuento: 4200, envio: 1000, igv: 0, total: 41000, adelanto: 41000, por_cobrar: 0 },
  adelanto_metodo: "MERCADO_PAGO", metodo_pago: null, nota: "Empaque de regalo.",
};
/** Retiro en la tienda del negocio (`RETIRO_TIENDA`): sin agencia, dirección, ubicación, referencia ni courier (adenda punto 1). */
export const ORD_TIENDA: LabelOrder = {
  ...ORD_158962, id: "o-160001", numero: "ORD-160001", canal: "TIENDA_FISICA",
  modalidad: "tienda", agencia: null, direccion: null, distrito: null, provincia: null, departamento: null, referencia: null,
  courier_id: null, courier: null,
};

/** URL de la landing que el código pasa a `enrichLabelOrder` (en la app sale de NEXT_PUBLIC_LANDING_URL). */
export const LANDING = "https://powip.lat";
/** Empresa de la sesión (forma de `auth.company`) con tres tiendas: dos con logo y una sin. */
export const COMPANY: LabelCompanyContext = {
  name: "Corporacion Aranni SAC", cuit: "20XXXXXXXXX", billingAddress: "Jr. Iquique 807 - Breña", phone: "+51 947 424 006", logoUrl: null,
  stores: [
    { id: "s-kunca", name: "KUNCA", logo_url: "https://cdn.test/kunca.png" },
    { id: "s-livii", name: "LIVII", logo_url: "https://cdn.test/livii.png" },
    { id: "s-kcweb", name: "Kunca COD - web" },
  ],
};
export const renderOrder = (o: LabelOrder, company?: LabelCompanyContext): LabelRenderOrder => enrichLabelOrder(o, company ?? COMPANY, LANDING);

/** Bloques y campos de contratos §2 (con los de la adenda de la auditoría), en su orden. Solo para tests: el frontend no guarda defaults. */
const TEST_BLOCKS: Record<LabelTipo, [string, string[]][]> = {
  picking: [["cab", ["logo", "nombre", "razon"]], ["ident", ["qr", "barras", "numero", "fecha", "entrega", "estado"]], ["cobro", ["monto", "metodo", "adelanto"]],
    ["cliente", ["nombre", "telefono", "dni", "direccion", "referencia", "ubicacion", "canal"]], ["envio", ["courier", "modalidad", "almacen", "tracking", "oficina", "codigo", "clave"]],
    ["prod", ["check", "cantidad", "variante", "sku", "precio", "resumen", "series"]], ["tot", ["sub", "desc", "envio", "igv", "total", "adelanto", "cobrar"]], ["nota", ["nota"]], ["custom", []]],
  despacho: [["rem", ["logo", "nombre", "razon", "direccion", "telefono"]], ["cour", ["courier", "modalidad", "zona", "oficina", "codigo", "clave"]],
    ["dest", ["nombre", "dni", "telefono", "direccion", "referencia", "ubicacion"]], ["cobro", ["monto", "metodo"]], ["ident", ["qr", "barras", "numero", "guia", "items", "tracking", "tracking_grande"]],
    ["pie", ["powip", "seguimiento"]], ["custom", []]],
};
const OFF: Record<LabelTipo, Record<string, string[]>> = { picking: { cab: ["razon"], cliente: ["dni"] }, despacho: { rem: ["razon"], cobro: ["metodo"], ident: ["tracking_grande"] } };
export function defaultTemplate(tipo: LabelTipo, over: Partial<LabelTemplate> = {}): LabelTemplate {
  const blocks = TEST_BLOCKS[tipo].map(([id, fields]) => ({
    id, on: !(tipo === "despacho" && id === "cobro"),
    fields: Object.fromEntries(fields.map((k) => [k, !(OFF[tipo][id] ?? []).includes(k)])),
  }));
  return { id: null, tipo, courier_id: null, size: "10x15", a4_por_hoja: 4, header_mode: "tienda",
    config: { blocks, required: {}, labels: {}, custom: [], opts: { hideZero: true, hideEmpty: true, loc: "dpd" } },
    is_default: true, updated_at: null, ...over };
}
export const withConfig = (t: LabelTemplate, patch: Partial<TemplateConfig>): LabelTemplate => ({ ...t, config: { ...t.config, ...patch } });
export const setBlock = (t: LabelTemplate, id: string, patch: { on?: boolean; fields?: Record<string, boolean> }): LabelTemplate =>
  withConfig(t, { blocks: t.config.blocks.map((b) => b.id === id ? { ...b, on: patch.on ?? b.on, fields: { ...b.fields, ...patch.fields } } : b) });
export const shalomVariant = (over: Partial<LabelTemplate> = {}): LabelTemplate =>
  defaultTemplate("despacho", { id: "tpl-shalom", courier_id: "cour-shalom", is_default: false, size: "10x10", ...over });
export const templatesResponse = (over: Partial<LabelTemplatesResponse> = {}): LabelTemplatesResponse => ({
  picking: defaultTemplate("picking"), despacho: { general: defaultTemplate("despacho"), variants: [] },
  couriers: [{ id: "cour-shalom", name: "Shalom" }, { id: "cour-indriver", name: "Indriver 1" }],
  paper_sizes: [{ id: "ps-100x120", nombre: "Rollo 10 × 12", ancho_mm: 100, alto_mm: 120 }], ...over,
});
/**
 * Medidor falso del paginador (sin DOM): la carga de una etiqueta es 1 por producto (`.it`), 3 si lleva totales
 * (`data-blk="tot"`), 1 por pie «Continúa…» (`.cont`) y 1 por cabecera de continuación (`data-blk="cont-head"`);
 * desborda si la carga pasa la capacidad. `calls` cuenta las mediciones.
 */
export function fakeMeasurer(capacity: number): Measurer & { calls: number } {
  const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
  const m = {
    calls: 0,
    overflows(html: string): boolean {
      m.calls += 1;
      const load = count(html, /class="it"/g) + (html.includes('data-blk="tot"') ? 3 : 0)
        + count(html, /class="cont"/g) + count(html, /data-blk="cont-head"/g);
      return load > capacity;
    },
  };
  return m;
}
export const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
/** Texto visible: une los nodos de texto con un espacio (así `A<br>B` o `<div>A</div><div>B</div>` dan «A B»). */
export const text = (node: Node | null | undefined): string => {
  if (!node) return "";
  const walker = (node.ownerDocument ?? (node as Document)).createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  while (walker.nextNode()) parts.push(walker.currentNode.nodeValue ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
};
